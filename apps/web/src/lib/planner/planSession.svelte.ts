import {
	planReactions,
	suggestFillPlan,
	type Dataset,
	type PlanInput,
	type PlanResult,
	type PlanTarget,
	type StockPlanInput
} from '@reactions/engine';
import { formatIsk } from '#lib/format.js';
import { formulaNameIndex, parsePaste, typeNameIndex } from './parsePaste';
import {
	buildBuyItems,
	fillOptions,
	fuelBlockTypeIds,
	hubDailyVolumes,
	inputMarket,
	ownRuns,
	plannerContext,
	regionNames,
	sharesSlots,
	targetFootprint,
	type InputMarket,
	type PlannerData,
	type SlotSharing,
	type TargetFootprint
} from './plan';
import { DEFAULT_STOCK_SEARCH_SECONDS, type PlannerState } from './state';

/** What the "Plan targets" results show; every field belongs to the same plan. */
export interface PlanView {
	readonly plan: PlanResult;
	/** Plan whose `horizon` the N-cycle shopping list shows (`plan`, or the same plan without stock). */
	readonly shoppingPlan: PlanResult;
	/** Each reaction's runs from the visitor's own targets; `null` without auto targets. */
	readonly ownRuns: ReadonlyMap<number, number> | null;
	/** The plan has stock of a type it buys or makes: the shopping list may subtract it or not. */
	readonly hasStock: boolean;
	/** The shopping list subtracts the stock. */
	readonly useStock: boolean;
	readonly totalSlots: number;
	readonly cycleDays: number;
	readonly dataset: Dataset;
	/** Formula name by blueprint type id. */
	readonly formulaNames: Record<number, string>;
	/** Names of the types without a market price. */
	readonly missing: string[];
	/** Profile warnings from the load (`HUB_UNAVAILABLE`, …). */
	readonly profileWarnings: string[];
	/** Name of each hub's region, by hub id. */
	readonly regions: Record<string, string>;
	/** Input and fallback hub shared by every profile; `null` when profiles differ. */
	readonly inputMarket: InputMarket | null;
	/** Fuel block type ids: drawn at the top of the material flow, like every material list. */
	readonly fuelTypeIds: ReadonlySet<number>;
}

/**
 * One saved plan put to work: what its absent fields mean, which stock it uses and everything computed
 * from it. Nothing is computed before it is read. `autoFill` and `setBuy` edit the saved plan in place.
 */
export class PlanSession implements PlanView {
	#data: () => PlannerData;
	#setup: () => PlannerState;

	constructor(data: () => PlannerData, setup: () => PlannerState) {
		this.#data = data;
		this.#setup = setup;
	}

	readonly mode = $derived.by(() => this.#setup().mode ?? 'targets');
	readonly totalSlots = $derived.by(() => this.#setup().slots);
	readonly cycleDays = $derived.by(() => this.#setup().cycleDays ?? this.#data().settings.cycleDays);
	readonly slotSharing: SlotSharing = $derived.by(() => this.#setup().slotSharing ?? 'auto');
	readonly useStock = $derived.by(() => this.#setup().shoppingUseStock ?? true);
	readonly allowUnownedFormulas = $derived.by(() => this.#setup().allowUnownedFormulas ?? false);
	readonly stockSearchSeconds = $derived.by(
		() => this.#setup().stockSearchSeconds ?? DEFAULT_STOCK_SEARCH_SECONDS
	);

	/** The pasted lists, read against the dataset. */
	#typeIndex = $derived.by(() => typeNameIndex(this.#data().dataset));
	#formulaIndex = $derived.by(() => formulaNameIndex(this.#data().dataset));
	readonly pastedStock = $derived.by(() => parsePaste(this.#setup().stockText, this.#typeIndex));
	readonly pastedFormulas = $derived.by(() => parsePaste(this.#setup().formulasText, this.#formulaIndex));

	/** No choice stored: the account's inventory when there is one. */
	readonly stockSource = $derived.by(
		() => this.#setup().stockSource ?? (this.#data().inventory ? 'account' : 'paste')
	);
	/** The inventory the plan uses; `null` = the pasted lists. */
	readonly inventory = $derived.by(() => (this.stockSource === 'account' ? this.#data().inventory : null));
	/** Set to the inventory but opened without one (a share link, another browser): the pasted lists apply. */
	readonly inventoryMissing = $derived.by(() => this.stockSource === 'account' && !this.#data().inventory);
	#stock = $derived.by(() => this.inventory?.stock ?? this.pastedStock.quantities);
	#ownedFormulas = $derived.by(() => this.inventory?.formulas ?? this.pastedFormulas.quantities);

	#ctx = $derived.by(() => plannerContext(this.#data(), this.cycleDays));
	#dailyVolumes = $derived.by(() => hubDailyVolumes(this.#data()));
	#input: PlanInput = $derived.by(() => {
		const { slots, targets, buy } = this.#setup();
		return {
			ctx: this.#ctx,
			totalSlots: slots,
			targets,
			buyInsteadOfBuild: buy,
			stock: this.#stock,
			ownedFormulas: this.#ownedFormulas,
			dailyVolumes: this.#dailyVolumes,
			shareSlots: sharesSlots(this.slotSharing, targets)
		};
	});

	readonly plan = $derived.by(() =>
		planReactions({ ...this.#input, horizonCycles: this.#setup().shoppingCycles })
	);
	readonly ownRuns = $derived.by(() => ownRuns(this.#input));
	readonly hasStock = $derived.by(() =>
		this.plan.reactions.some((r) =>
			[r.product, ...r.materials].some((item) => (this.#stock[item.typeId] ?? 0) > 0)
		)
	);
	readonly shoppingPlan = $derived.by(() =>
		this.hasStock && !this.useStock
			? planReactions({ ...this.#input, stock: {}, horizonCycles: this.plan.horizon.cycles })
			: this.plan
	);
	/** The intermediates to build or buy. */
	readonly buildBuy = $derived.by(() => buildBuyItems(this.plan, this.#setup().buy, this.#data().dataset));
	readonly missing = $derived.by(() =>
		this.plan.missingPrices.map((id) => this.dataset.types[id]?.name ?? `Type ${id}`)
	);

	readonly dataset = $derived.by(() => this.#data().dataset);
	readonly profileWarnings = $derived.by(() => this.#data().profileWarnings);
	readonly regions = $derived.by(() => regionNames(this.#data().hubs));
	readonly inputMarket = $derived.by(() => inputMarket(this.#data()));
	readonly formulaNames = $derived.by(() =>
		Object.fromEntries(this.dataset.reactions.map((r) => [r.blueprintTypeId, r.formulaName]))
	);
	readonly fuelTypeIds = $derived.by(() => fuelBlockTypeIds(this.dataset));

	/** What "Use what I have" plans with; `null` in the other mode. */
	readonly stockInput: StockPlanInput | null = $derived.by(() => {
		if (this.mode !== 'stock') return null;
		const { slots, stockCycles } = this.#setup();
		return {
			ctx: this.#ctx,
			totalSlots: slots,
			stock: this.#stock,
			ownedFormulas: this.#ownedFormulas,
			maxCycles: stockCycles,
			allowUnownedFormulas: this.allowUnownedFormulas,
			// Past it, the best plan found so far is the result (not proven optimal).
			timeLimitMs: this.stockSearchSeconds * 1000
		};
	});

	/** Slots `target` needs on its own. */
	footprint(target: PlanTarget): TargetFootprint {
		return targetFootprint(this.#input, target);
	}

	setBuy(typeId: number, buy: boolean) {
		const setup = this.#setup();
		const others = setup.buy.filter((id) => id !== typeId);
		setup.buy = buy ? [...others, typeId] : others;
	}

	#filled = $state<{ setup: string; changed: boolean; text: string } | null>(null);
	/** What the last auto-fill run did; `null` from the next change of the plan on. */
	readonly fillResult = $derived.by(() =>
		this.#filled?.setup === JSON.stringify(this.#setup()) ? this.#filled : null
	);

	/** Replaces the auto-fill targets with the best picks for the free slots. */
	autoFill() {
		const setup = this.#setup();
		// Auto-fill plans with shared slots unless they are off: freed slots and idle time get filled.
		const fill = suggestFillPlan(
			{ ...this.#input, shareSlots: this.slotSharing !== 'never' },
			fillOptions(setup.fillScope, setup.maxVolumePct)
		);
		const auto = fill.targets.filter((t) => t.auto);
		const before = JSON.stringify(setup);
		// The visitor's targets come back unchanged, as copies: their own objects keep the order helper's choice.
		setup.targets = [...setup.targets.filter((t) => !t.auto), ...auto];
		setup.buy = fill.buyInsteadOfBuild;
		const after = JSON.stringify(setup);
		const added = auto.length;
		this.#filled = {
			setup: after,
			changed: added > 0 && after !== before,
			text:
				added > 0 && after === before
					? 'Nothing changed. These are already the best picks.'
					: added > 0
						? `Auto-fill added ${added} ${added === 1 ? 'target' : 'targets'}. Profit per slot per day: ${formatIsk(this.plan.totals.profitPerSlotDay)}.`
						: this.plan.slotsRemaining === 0
							? 'Nothing added. No slot is free. Raise Slots or lower your targets.'
							: `Nothing added. No reaction of this choice makes a profit in the free slots within ${setup.maxVolumePct}% of its daily volume.`
		};
	}
}
