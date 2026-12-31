<script lang="ts">
	import {
		STOCK_PLAN_DEFAULT_MAX_CYCLES,
		STOCK_PLAN_MAX_CYCLES,
		isFuelBlock,
		planReactions,
		suggestFillPlan,
		type PlanInput,
		type StockPlan,
		type StockPlanInput
	} from '@reactions/engine';
	import { ArrowDownOutline, ChevronDownOutline } from 'flowbite-svelte-icons';
	import { onMount, untrack } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import SettingsSummary from '#lib/components/listing/SettingsSummary.svelte';
	import InfoNote from '#lib/components/InfoNote.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { formatIsk, formatNumber, toneClass } from '#lib/format.js';
	import { formulaNameIndex, parsePaste, typeNameIndex } from '#lib/planner/parsePaste.js';
	import {
		buildBuyItems,
		dailyVolumes,
		fillOptions,
		hubDailyVolumes,
		inputMarket,
		inputVolumes,
		ownRuns,
		plannerContext,
		productVolumes,
		sharesSlots,
		targetFootprint,
		type PlannerData,
		type SlotSharing
	} from '#lib/planner/plan.js';
	import { reactionSlots, MAX_SKILL_LEVEL } from '#lib/planner/slots.js';
	import {
		DEFAULT_STOCK_SEARCH_SECONDS,
		MAX_STOCK_SEARCH_SECONDS,
		MIN_STOCK_SEARCH_SECONDS,
		MAX_SLOTS,
		decodeShare,
		emptyState,
		encodeShare,
		type PlannerState
	} from '#lib/planner/state.js';
	import { PlanBook } from '#lib/planner/planBook.svelte.js';
	import { PLANS_KEY, type PlanStorage } from '#lib/planner/plans.js';
	import { planOnThread, workerStockPlanner, type StockPlanner } from '#lib/planner/stockPlanner.js';
	import AutoFillButton from './AutoFillButton.svelte';
	import NumberField from './NumberField.svelte';
	import PlanBar from './PlanBar.svelte';
	import PlannerPaste from './PlannerPaste.svelte';
	import PlannerInventory from './PlannerInventory.svelte';
	import PlannerResults from './PlannerResults.svelte';
	import StockPlanResults from './StockPlanResults.svelte';
	import PlannerTargets from './PlannerTargets.svelte';

	interface Props {
		data: PlannerData;
		/** `?s=` share code to open next to the saved plans. */
		share?: string | null;
		/** Persistence (default `localStorage`); test seam. */
		storage?: PlanStorage;
		/** Runs "Use what I have" plans (default: a Web Worker, else this thread); test seam. */
		planStock?: StockPlanner;
	}

	let { data, share = null, storage, planStock }: Props = $props();

	const book = new PlanBook();
	/** The plan shown; its fields are edited in place and saved by the effect below. */
	const setup = $derived(book.active.state);
	/** The plan of the opened share link: kept nowhere (and `?s=` stays) until its first edit. */
	const fromShare = $derived(book.active.place === 'shared');
	let ready = $state(false);
	let shareInvalid = $state(false);

	onMount(() => {
		let store: PlanStorage | undefined;
		try {
			store = storage ?? window.localStorage;
		} catch {
			store = undefined; // storage disabled (privacy mode)
		}
		let cancelled = false;
		(async () => {
			// Going back to a page whose shared plan was kept: `page.url` still has `?s=`, the address bar not.
			const code = new URLSearchParams(window.location.search).has('s') ? share : null;
			const shared = code ? await decodeShare(code) : null;
			if (cancelled) return;
			if (share && !code) loadOwnSettings();
			shareInvalid = code !== null && shared === null;
			book.open(store, data.savedPlans ?? [], shared?.state ?? null);
			ready = true;
		})();
		return () => (cancelled = true);
	});

	/** The shared plan is this browser's now: `?s=` goes, without loading the page again. */
	function dropShare() {
		void goto(new URL(withShare(null), page.url.href), { shallow: true, replace: true, state: page.state });
	}

	$effect(() => {
		if (!ready) return;
		const wasShared = untrack(() => fromShare);
		if (book.track(book.active) && wasShared) dropShare();
	});

	function keepShared() {
		book.keepInBrowser(book.active);
		dropShare();
	}

	/** Loads the page again without the share link, whose settings it may be using. */
	function loadOwnSettings() {
		void goto(withShare(null), { replace: true, reset: false, refreshAll: true });
	}

	// The visitor's other plans are planned with their own settings.
	let shownId: string | null = null;
	$effect(() => {
		const id = book.active.id;
		if (!ready) return;
		const switched = shownId !== null && shownId !== id;
		shownId = id;
		if (switched && untrack(() => share || data.sharedSettings)) untrack(loadOwnSettings);
	});

	// Edits reach the account a moment later: leaving the page waits for them, or asks when they cannot.
	beforeNavigate((navigation) => {
		const { to, willUnload, cancel } = navigation;
		if (!book.unsaved || (!willUnload && to?.route.id === page.route.id)) return;
		if (navigation.type === 'leave')
			cancel(); // the browser asks
		else if (willUnload || book.stuck) {
			if (!confirm('Your last changes are not saved to your account. Leave anyway?')) cancel();
		} else {
			cancel();
			void book.flush().then(() => {
				if (navigation.type === 'popstate') history.go(navigation.delta);
				else if (to) void goto(to.url.href);
			});
		}
	});

	const cycleDays = $derived(setup.cycleDays ?? data.settings.cycleDays);
	const ctx = $derived(plannerContext(data, cycleDays));
	const typeIndex = $derived(typeNameIndex(data.dataset));
	const formulaIndex = $derived(formulaNameIndex(data.dataset));
	const stock = $derived(parsePaste(setup.stockText, typeIndex));
	const owned = $derived(parsePaste(setup.formulasText, formulaIndex));
	// No choice stored: the account's inventory when there is one. A plan set to the inventory opened
	// without one (a share link, another browser) falls back to the pasted lists.
	const stockSource = $derived(setup.stockSource ?? (data.inventory ? 'account' : 'paste'));
	const inventory = $derived(stockSource === 'account' ? data.inventory : null);
	const inventoryMissing = $derived(stockSource === 'account' && !data.inventory);
	const volumes = $derived(productVolumes(data));
	const purchaseVolumes = $derived(inputVolumes(data));
	const slotSharing = $derived(setup.slotSharing ?? 'auto');
	const input: PlanInput = $derived({
		ctx,
		totalSlots: setup.slots,
		targets: setup.targets,
		buyInsteadOfBuild: setup.buy,
		stock: inventory ? inventory.stock : stock.quantities,
		ownedFormulas: inventory ? inventory.formulas : owned.quantities,
		dailyVolumes: dailyVolumes(volumes),
		inputDailyVolumes: hubDailyVolumes(data),
		shareSlots: sharesSlots(slotSharing, setup.targets)
	});
	const plan = $derived(planReactions({ ...input, horizonCycles: setup.shoppingCycles }));
	/** Each reaction's runs from the visitor's own targets; `null` without auto targets. */
	const own = $derived(ownRuns(input));
	/** The plan holds stock of a type it buys or makes: the shopping list may subtract it or not. */
	const hasStock = $derived(
		plan.reactions.some((r) =>
			[r.product, ...r.materials].some((item) => (input.stock[item.typeId] ?? 0) > 0)
		)
	);
	const useStock = $derived(setup.shoppingUseStock ?? true);
	// The same cycles planned without the stock; computed only while the toggle is off.
	const shoppingPlan = $derived(
		hasStock && !useStock ? planReactions({ ...input, stock: {}, horizonCycles: plan.horizon.cycles }) : plan
	);
	const buildBuy = $derived(buildBuyItems(plan, setup.buy, data.dataset));
	const formulaNames = $derived(
		Object.fromEntries(data.dataset.reactions.map((r) => [r.blueprintTypeId, r.formulaName]))
	);
	const missing = $derived(plan.missingPrices.map((id) => data.dataset.types[id]?.name ?? `Type ${id}`));
	const mode = $derived(setup.mode ?? 'targets');
	const stockSearchSeconds = $derived(setup.stockSearchSeconds ?? DEFAULT_STOCK_SEARCH_SECONDS);
	const stockInput: StockPlanInput | null = $derived(
		mode === 'stock'
			? {
					ctx,
					totalSlots: setup.slots,
					stock: inventory ? inventory.stock : stock.quantities,
					ownedFormulas: inventory ? inventory.formulas : owned.quantities,
					maxCycles: setup.stockCycles,
					allowUnownedFormulas: setup.allowUnownedFormulas ?? false,
					// Past it, the best plan found so far is the result (not proven optimal).
					timeLimitMs: stockSearchSeconds * 1000
				}
			: null
	);

	// "Use what I have" plans in a Web Worker (the search runs for seconds); without one (server render,
	// tests) on this thread.
	let stockPlanner: StockPlanner = planOnThread;
	onMount(() => {
		if (planStock) {
			stockPlanner = planStock;
			return;
		}
		if (typeof Worker === 'undefined') return;
		const worker = workerStockPlanner();
		stockPlanner = worker.plan;
		return worker.dispose;
	});
	/** Plan shown: the latest run's best so far or result, else the previous run's (dimmed). */
	let stockPlan = $state<StockPlan | null>(null);
	/** A run is pending or searching. */
	let planning = $state(false);
	/** `stockPlan` belongs to the run in progress (a plan found so far). */
	let incumbentShown = $state(false);
	let stockFailed = $state(false);
	/** Input changes wait this long before planning, so typing does not start a run per keystroke. */
	const STOCK_DEBOUNCE_MS = 250;
	$effect(() => {
		// Plain data (no state proxies), so it clones into the worker as is.
		const input = ready ? stockInput : null;
		if (!input) {
			planning = false;
			return;
		}
		planning = true;
		incumbentShown = false;
		// Only the latest request counts: a change aborts the run in flight (terminating its worker).
		const controller = new AbortController();
		const timer = setTimeout(
			() =>
				stockPlanner(input, controller.signal, (incumbent) => {
					if (controller.signal.aborted) return;
					stockPlan = incumbent;
					incumbentShown = true;
				}).then(
					(result) => {
						if (controller.signal.aborted) return;
						stockPlan = result;
						stockFailed = false;
						planning = false;
					},
					() => {
						if (controller.signal.aborted) return;
						stockFailed = true;
						planning = false;
					}
				),
			untrack(() => stockPlan) ? STOCK_DEBOUNCE_MS : 0
		);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});
	// Another plan's result is no preview of this one.
	$effect.pre(() => {
		void book.active.id;
		stockPlan = null;
		stockFailed = false;
	});
	const stockJobs = $derived(stockPlan?.cycles.some((c) => c.jobs.length > 0) ?? false);
	/** Cycles slider position: the chosen count, else the engine's default for this stock (the last plan's). */
	const stockCyclesShown = $derived(
		setup.stockCycles ?? stockPlan?.maxCycles ?? STOCK_PLAN_DEFAULT_MAX_CYCLES
	);

	const fuelTypeIds = $derived(
		new Set(
			Object.values(data.dataset.types)
				.filter((t) => isFuelBlock(data.dataset, t.typeId))
				.map((t) => t.typeId)
		)
	);

	// Slot calculator (local only).
	let characters = $state(1);
	let massReactions = $state(MAX_SKILL_LEVEL);
	let advancedMassReactions = $state(MAX_SKILL_LEVEL);
	const helperSlots = $derived(reactionSlots(characters, massReactions, advancedMassReactions));

	/** What the last auto-fill run did; gone with the next change of the plan. */
	let filled = $state<{ setup: string; changed: boolean; text: string } | null>(null);
	const fillResult = $derived(filled?.setup === JSON.stringify(setup) ? filled : null);

	function autoFill() {
		// Auto-fill plans with shared slots unless they are off: freed slots and idle time get filled.
		const fill = suggestFillPlan(
			{ ...input, shareSlots: slotSharing !== 'never' },
			fillOptions(setup.fillScope, setup.maxVolumePct)
		);
		const before = JSON.stringify(setup);
		// The visitor's targets come back unchanged, as copies: their own objects keep the order helper's choice.
		setup.targets = [...setup.targets.filter((t) => !t.auto), ...fill.targets.filter((t) => t.auto)];
		setup.buy = fill.buyInsteadOfBuild;
		const after = JSON.stringify(setup);
		const added = fill.targets.filter((t) => t.auto).length;
		filled = {
			setup: after,
			changed: added > 0 && after !== before,
			text:
				added > 0 && after === before
					? 'Nothing changed. These are already the best picks.'
					: added > 0
						? `Auto-fill added ${added} ${added === 1 ? 'target' : 'targets'}. Profit per slot per day: ${formatIsk(plan.totals.profitPerSlotDay)}.`
						: plan.slotsRemaining === 0
							? 'Nothing added. No slot is free. Raise Slots or lower your targets.'
							: `Nothing added. No reaction of this choice makes a profit in the free slots within ${setup.maxVolumePct}% of its daily volume.`
		};
	}

	const SLOT_SHARING_OPTIONS: { id: SlotSharing; label: string }[] = [
		{ id: 'always', label: 'Always' },
		{ id: 'auto', label: 'With auto-fill' },
		{ id: 'never', label: 'Never' }
	];

	// Paste examples in EVE's inventory copy format (attribute strings cannot hold a tab).
	const STOCK_EXAMPLE = 'Carbon Polymers\t12,345';
	const FORMULAS_EXAMPLE = 'Carbon Polymers Reaction Formula\t2';

	const overCapacity = $derived(mode === 'targets' && plan.slotsUsed > setup.slots);

	function clear() {
		const used = setup.targets.length > 0 || setup.stockText !== '' || setup.formulasText !== '';
		if (
			used &&
			!confirm(
				`Clear "${book.active.name}"? Its targets, pasted lists and options are removed. This cannot be undone.`
			)
		)
			return;
		book.active.state = {
			...emptyState(),
			slots: setup.slots,
			cycleDays: setup.cycleDays,
			stockSource: setup.stockSource,
			mode: setup.mode,
			slotSharing: setup.slotSharing
		};
	}

	function toggleBuy(typeId: number, buy: boolean) {
		setup.buy = buy ? [...new Set([...setup.buy, typeId])] : setup.buy.filter((id) => id !== typeId);
	}

	let shareStatus = $state<'idle' | 'copied' | 'failed'>('idle');
	let shareUrl = $state('');
	// Encoded ahead of the click: browsers allow clipboard writes only within the user's gesture.
	// The link carries the settings this plan is computed with, so the recipient sees the same numbers.
	$effect(() => {
		const json = JSON.stringify(setup); // reads (and tracks) every field
		const settings = data.settings;
		// The source in use (not the inventory itself), so a recipient without one sees the fallback note.
		const source = stockSource;
		if (!ready) return;
		let stale = false;
		const shared: PlannerState = JSON.parse(json);
		if (source === 'account') shared.stockSource = source;
		encodeShare(shared, settings).then((code) => {
			if (!stale) shareUrl = `${window.location.origin}/planner?s=${code}`;
		});
		return () => (stale = true);
	});

	/** The current URL with `?s=` set to `code`, or removed (the stored plan opens). */
	function withShare(code: string | null): string {
		const url = new URL(page.url.href);
		if (code === null) url.searchParams.delete('s');
		else url.searchParams.set('s', code);
		return url.pathname + url.search;
	}
	// Until its first edit the shared plan is not stored, so the visitor's settings need the plan in the
	// link; afterwards the stored plan is that plan.
	const ownSettingsHref = $derived(
		data.sharedSettings && withShare(!ready || fromShare ? data.sharedSettings.planCode : null)
	);

	async function copyShare() {
		try {
			await navigator.clipboard.writeText(shareUrl);
			shareStatus = 'copied';
		} catch {
			shareStatus = 'failed';
		}
	}
	$effect(() => {
		if (shareStatus !== 'copied') return;
		const timer = setTimeout(() => (shareStatus = 'idle'), 2500);
		return () => clearTimeout(timer);
	});

	const inputsAsOf = $derived(data.inputPrices ?? data.prices);
	const stamp = (iso: string) => (iso.length > 10 ? `${iso.slice(0, 16).replace('T', ' ')} UTC` : iso);

	/** The values behind "More options", shown while it is closed. */
	const optionsInUse = $derived(
		[
			...(mode === 'stock'
				? [`Search time ${stockSearchSeconds} s`]
				: [`Auto-fill to ${setup.maxVolumePct}% of volume`]),
			data.inputsDaysAgo === 0
				? 'current prices'
				: `inputs of ${data.inputsDaysAgo} ${data.inputsDaysAgo === 1 ? 'day' : 'days'} ago`
		].join(' · ')
	);
	/** The result the bar below the inputs shows. */
	const headline = $derived(
		mode === 'stock'
			? stockPlan && stockJobs && { label: 'Value added', value: stockPlan.totals.valueAdded }
			: plan.reactions.length > 0 && { label: 'Profit / slot / day', value: plan.totals.profitPerSlotDay }
	);

	/**
	 * A panel taller than the window scrolls with the page, up or down, until its next end shows. Pinned by
	 * one edge instead, it would jump whenever its height changes, away from the button that was clicked.
	 */
	let panelHeight = $state(0);
	let panelOffset = $state(0);
	let lastScroll = 0;
	let results: HTMLElement | undefined = $state();
	/** The summary card has scrolled out of the window: the bar shows its headline then, on wide screens too. */
	let summaryGone = $state(false);
	/** Its headline is in the window: the bar above it, on phones, would say the same number twice. */
	let summaryShown = $state(false);
	const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
	function findSummary() {
		const summary = results?.querySelector('.card')?.getBoundingClientRect();
		summaryGone = !!summary && summary.bottom < 3 * remPx();
		summaryShown = !!summary && !summaryGone && summary.top < window.innerHeight - 9 * remPx();
	}
	// A new plan and a form that grows move the card without a scroll.
	$effect(() => {
		void [panelHeight, headline];
		untrack(findSummary);
	});
	function onScroll() {
		findSummary();
		const rem = remPx();
		const hidden = Math.max(0, panelHeight + 5 * rem - window.innerHeight);
		panelOffset = Math.min(0, Math.max(-hidden, panelOffset + lastScroll - window.scrollY));
		lastScroll = window.scrollY;
	}

	const roomText = $derived(
		`${formatNumber(setup.slots)} ${setup.slots === 1 ? 'slot' : 'slots'} and a ${cycleDays}-day cycle`
	);

	const CYCLES_HINT =
		'One cycle is one round of reaction jobs of your cycle length. Later cycles can use what earlier ones made.';
	const group = 'space-y-2 px-3 py-2.5';
	/** A level of one digit: no room for the arrows (its arrow keys work). */
	const skill =
		'field px-1! text-center tabular-nums [appearance:textfield]! [&::-webkit-inner-spin-button]:appearance-none';
	/** How far a slider is filled, for `range`. */
	const fillTo = (value: number, min: number, max: number) => `${((value - min) / (max - min)) * 100}%`;
</script>

<svelte:document
	onvisibilitychange={() => {
		if (document.visibilityState === 'hidden') void book.flush();
	}}
/>
<svelte:window
	onscroll={onScroll}
	onresize={onScroll}
	onstorage={(e) => e.key === PLANS_KEY && book.takeStored()}
/>

{#snippet room()}
	<div class={group}>
		<div class="flex flex-wrap items-center gap-x-5 gap-y-1">
			<div class="flex flex-wrap items-center gap-x-2">
				<label for="planner-slots" class="label">Slots</label>
				<NumberField
					id="planner-slots"
					class="w-18!"
					value={setup.slots}
					min={0}
					max={MAX_SLOTS}
					unit="slots"
					aria-invalid={overCapacity || undefined}
					aria-describedby={overCapacity ? 'planner-slots-over' : undefined}
					onvalue={(slots) => (setup.slots = slots)}
				/>
				{#if overCapacity}
					<span id="planner-slots-over" class="text-xs font-medium text-loss" translate="no">
						plan needs {formatNumber(plan.slotsUsed)}
					</span>
				{/if}
			</div>
			<div class="flex flex-wrap items-center gap-x-2">
				<label for="planner-cycle" class="label">Cycle days</label>
				<NumberField
					id="planner-cycle"
					class="w-16!"
					kind="decimal"
					value={cycleDays}
					min={0.25}
					max={30}
					unit="days"
					onvalue={(days) => (setup.cycleDays = days === data.settings.cycleDays ? null : days)}
				/>
				{#if cycleDays !== data.settings.cycleDays}
					<button
						type="button"
						class="link cursor-pointer text-xs pointer-coarse:min-h-11"
						title="Back to the cycle length of your settings: {data.settings.cycleDays} days"
						onclick={() => {
							setup.cycleDays = null;
							document.getElementById('planner-cycle')?.focus(); // this button goes away
						}}
					>
						Reset
					</button>
				{/if}
			</div>
		</div>
		<!-- Wraps when the panel is narrow or the text is enlarged. -->
		<fieldset
			class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-muted"
			title="1 slot per character, plus 1 per skill level"
		>
			<legend class="sr-only">Slots of your characters: 1 each, plus 1 per skill level</legend>
			<label class="flex items-center gap-1.5">
				Characters
				<input type="number" min="0" step="1" class="field w-11! tabular-nums" bind:value={characters} />
			</label>
			<label class="flex items-center gap-1.5">
				<abbr title="Mass Reactions">MR</abbr>
				<input
					type="number"
					min="0"
					max={MAX_SKILL_LEVEL}
					step="1"
					class="{skill} w-9! pointer-coarse:w-11!"
					title="Level of the Mass Reactions skill"
					aria-label="MR, Mass Reactions level"
					bind:value={massReactions}
				/>
			</label>
			<label class="flex items-center gap-1.5">
				<abbr title="Advanced Mass Reactions">AMR</abbr>
				<input
					type="number"
					min="0"
					max={MAX_SKILL_LEVEL}
					step="1"
					class="{skill} w-9! pointer-coarse:w-11!"
					title="Level of the Advanced Mass Reactions skill"
					aria-label="AMR, Advanced Mass Reactions level"
					bind:value={advancedMassReactions}
				/>
			</label>
			<button
				type="button"
				class="btn ms-auto px-2!"
				title="Use as total slots"
				onclick={() => (setup.slots = Math.min(MAX_SLOTS, helperSlots))}
			>
				<span>Use <span translate="no">{helperSlots}</span></span>
			</button>
			<!-- A pointer gets it as the tooltip of the row, a screen reader as its name. -->
			<p class="basis-full text-xs pointer-fine:hidden" aria-hidden="true">
				1 slot per character, plus 1 per level of Mass Reactions (MR) and Advanced Mass Reactions (AMR).
			</p>
		</fieldset>
		{#if mode === 'stock'}
			<div class="flex flex-wrap items-center gap-x-2" data-stock-options>
				<label for="planner-stock-cycles" class="label" title={CYCLES_HINT}> Cycles </label>
				<input
					id="planner-stock-cycles"
					type="range"
					min="1"
					max={STOCK_PLAN_MAX_CYCLES}
					step="1"
					value={stockCyclesShown}
					oninput={(e) => (setup.stockCycles = Number(e.currentTarget.value))}
					class="range flex-[1_1_8rem]"
					aria-describedby="planner-stock-cycles-hint"
					style:--fill={fillTo(stockCyclesShown, 1, STOCK_PLAN_MAX_CYCLES)}
				/>
				<output
					for="planner-stock-cycles"
					class="min-w-5 text-end text-sm font-semibold text-ink tabular-nums"
					translate="no"
				>
					{stockCyclesShown}
				</output>
				{#if setup.stockCycles === undefined}
					<span class="text-xs text-muted">(default)</span>
				{:else}
					<button
						type="button"
						class="link cursor-pointer text-xs pointer-coarse:min-h-11"
						onclick={() => {
							setup.stockCycles = undefined;
							document.getElementById('planner-stock-cycles')?.focus(); // this button goes away
						}}
					>
						Use default
					</button>
				{/if}
				<p id="planner-stock-cycles-hint" class="basis-full text-xs text-muted pointer-fine:sr-only">
					{CYCLES_HINT}
				</p>
			</div>
		{:else}
			<div
				class="flex flex-wrap items-center gap-x-3 gap-y-1"
				title="Leftover runs of different reactions take turns in one slot."
			>
				<h2 class="label" id="planner-slot-sharing">Shared slots</h2>
				<div
					class="seg"
					role="group"
					aria-labelledby="planner-slot-sharing"
					aria-describedby="planner-slot-sharing-hint"
				>
					{#each SLOT_SHARING_OPTIONS as option (option.id)}
						<button
							type="button"
							aria-pressed={slotSharing === option.id}
							onclick={() => (setup.slotSharing = option.id)}
						>
							{option.label}
						</button>
					{/each}
				</div>
				<!-- A pointer gets it as the tooltip of the row. -->
				<p id="planner-slot-sharing-hint" class="text-xs text-muted pointer-fine:sr-only">
					Leftover runs of different reactions take turns in one slot.
				</p>
			</div>
		{/if}
	</div>
{/snippet}

{#snippet source()}
	<div class={group}>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h2 class="title-3" id="planner-stock-source">Stock and formulas</h2>
			{#if data.inventory}
				<span class="seg" role="group" aria-labelledby="planner-stock-source">
					<button
						type="button"
						aria-pressed={stockSource === 'account'}
						onclick={() => (setup.stockSource = 'account')}
					>
						My inventory
					</button>
					<button
						type="button"
						aria-pressed={stockSource === 'paste'}
						onclick={() => (setup.stockSource = 'paste')}
					>
						Pasted lists
					</button>
				</span>
			{/if}
		</div>
		{#if inventory}
			<PlannerInventory {inventory} />
		{:else}
			<div class="divide-y divide-line">
				<PlannerPaste
					label="Stock"
					noun="item"
					hint="Paste from your EVE inventory (Name, tab, quantity per line); {mode === 'stock'
						? 'the plan puts this stock to use'
						: 'stock reduces the initial purchases'}."
					placeholder={STOCK_EXAMPLE}
					bind:text={setup.stockText}
					result={stock}
					open={mode === 'stock'}
				/>
				<PlannerPaste
					label="Owned formulas"
					noun="formula"
					hint="Paste formula names with counts; {mode === 'stock'
						? 'each owned formula runs one slot per cycle'
						: 'owned formulas are not bought'}."
					placeholder={FORMULAS_EXAMPLE}
					bind:text={setup.formulasText}
					result={owned}
					open={mode === 'stock'}
				/>
			</div>
		{/if}
		{#if mode === 'stock'}
			<div>
				<label
					class="flex cursor-pointer items-center gap-2 text-[0.8125rem] text-ink pointer-coarse:min-h-11 pointer-coarse:text-sm"
				>
					<input
						type="checkbox"
						class="check"
						checked={setup.allowUnownedFormulas ?? false}
						onchange={(e) => (setup.allowUnownedFormulas = e.currentTarget.checked)}
					/>
					Allow formulas I don't own
				</label>
				<p class="mt-0.5 text-xs text-muted">
					Puts your stock to use over the chosen cycles. Only fuel blocks are bought{setup.allowUnownedFormulas
						? ', plus the formulas the plan needs'
						: ', and reactions need an owned formula'}.
				</p>
			</div>
		{/if}
	</div>
{/snippet}

<!-- No plan: what to do, and how a plan works in columns that fill the results' width. -->
{#snippet empty(title: string, next: string, facts: [string, string][])}
	<div class="card px-6 py-8" data-empty>
		<h2 class="title-2">{title}</h2>
		<p class="mt-1.5 max-w-prose text-[0.9375rem] text-ink-2">{next}</p>
		<dl class="mt-6 grid gap-x-10 gap-y-5 text-sm @2xl:grid-cols-3">
			{#each facts as [term, fact] (term)}
				<div class="border-t-2 border-accent pt-3">
					<dt class="font-semibold text-ink">{term}</dt>
					<dd class="mt-1 text-ink-2">{fact}</dd>
				</div>
			{/each}
		</dl>
	</div>
{/snippet}

{#snippet chevron()}
	<ChevronDownOutline class="h-4 w-4 shrink-0 text-muted group-open:rotate-180" aria-hidden="true" />
{/snippet}

<PageHeader title="Reaction planner">
	{#snippet intro()}
		{#if data.inputsDaysAgo > 0}
			<span>
				What to run, buy and sell each cycle, with inputs at the prices of
				<span class="text-warn" data-old-prices>
					{stamp(inputsAsOf.asOf)} ({data.inputsDaysAgo}
					{data.inputsDaysAgo === 1 ? 'day' : 'days'} ago)
				</span>, outputs at current prices.
			</span>
		{:else}
			<span>What to run, buy and sell each cycle, at the prices of {stamp(data.prices.asOf)}.</span>
		{/if}
	{/snippet}
	{#snippet aside()}
		{#if data.settingsSummary}
			<SettingsSummary
				settings={data.settingsSummary}
				warnings={(mode === 'stock' ? stockJobs : plan.reactions.length > 0) ? [] : data.profileWarnings}
			/>
		{:else}
			<p class="text-sm text-muted">
				Per-reactor settings in use · <a href="/settings" class="link font-medium">Edit settings</a>
			</p>
		{/if}
	{/snippet}
</PageHeader>

<div class="dense space-y-3">
	<noscript><p class="note mb-5 tone-warn">The planner needs JavaScript.</p></noscript>
	<PlanBar
		{book}
		loggedIn={data.savedPlans !== null}
		loginHref="/auth/login?purpose=login&returnTo={encodeURIComponent(withShare(fromShare ? share : null))}"
		onkeep={keepShared}
	>
		{#snippet actions()}
			<button
				type="button"
				class="btn btn-plain btn-sm"
				disabled={!shareUrl}
				onclick={copyShare}
				data-rybbit-event="share_link_copy"
				data-rybbit-prop-kind="planner"
			>
				{shareStatus === 'copied' ? 'Link copied' : 'Share'}
			</button>
			<button
				type="button"
				class="btn btn-plain btn-sm"
				title="Remove the targets, pasted lists and options of this plan"
				onclick={clear}
			>
				Clear
			</button>
		{/snippet}
	</PlanBar>

	<p class="sr-only" role="status">
		{#key fillResult}
			<span>{shareStatus === 'copied' ? 'Share link copied.' : (fillResult?.text ?? '')}</span>
		{/key}
	</p>
	{#if shareInvalid}
		<p class="note tone-warn" role="alert">The shared plan could not be opened, so your own plan is shown.</p>
	{/if}
	{#if shareStatus === 'failed'}
		<label class="label block">
			Clipboard unavailable: copy this link
			<input
				readonly
				class="field mt-1 font-mono"
				aria-label="Share link"
				value={shareUrl}
				onfocus={(e) => e.currentTarget.select()}
			/>
		</label>
	{/if}
	{#if data.sharedSettings && ownSettingsHref}
		<InfoNote name="shared-settings">
			This plan uses the settings it was shared with, which differ from yours.
			<a href={ownSettingsHref} class="font-medium underline">Use my settings</a> ·
			<a href="/settings?import={data.sharedSettings.importCode}" class="font-medium underline">
				Review these settings
			</a>
		</InfoNote>
	{/if}
	{#if inventoryMissing}
		<InfoNote name="inventory-fallback">
			This plan takes stock and formulas from an account inventory, but you have no synced inventory here.
			Your pasted lists are used instead.
		</InfoNote>
	{/if}

	<!-- No scroll anchoring: when a note above comes or goes, the browser would scroll, and the panel with it. -->
	<div
		class="grid grid-cols-[minmax(0,1fr)] items-start gap-6 [overflow-anchor:none] lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[28rem_minmax(0,1fr)]"
	>
		<section
			class="[&_:is(input,select,button,summary,textarea)]:scroll-mb-20 lg:sticky"
			style:top="calc(var(--header-h) + 1rem + {panelOffset}px)"
			aria-label="Plan inputs"
			bind:offsetHeight={panelHeight}
		>
			<div class="card divide-y divide-line">
				<div class="p-2">
					<div class="seg flex!" role="group" aria-label="Planner mode">
						<button type="button" aria-pressed={mode === 'targets'} onclick={() => (setup.mode = 'targets')}>
							Plan targets
						</button>
						<button type="button" aria-pressed={mode === 'stock'} onclick={() => (setup.mode = 'stock')}>
							Use what I have
						</button>
					</div>
				</div>

				{@render room()}
				{#if mode === 'stock'}
					{@render source()}
				{:else}
					<div class={group}>
						{#key book.active.id}
							<PlannerTargets
								bind:targets={setup.targets}
								reactions={data.dataset.reactions}
								footprint={(t) => targetFootprint(input, t)}
								loading={!ready}
							>
								{#snippet actions()}
									<AutoFillButton bind:scope={setup.fillScope} onfill={autoFill} />
									{#if fillResult && !fillResult.changed}
										{#key fillResult}
											<p class="basis-full text-xs text-warn" data-fill-note>{fillResult.text}</p>
										{/key}
									{/if}
								{/snippet}
							</PlannerTargets>
						{/key}
					</div>

					{#if buildBuy.length > 0}
						<div class="{group} @container">
							<h2 class="title-3">Intermediates</h2>
							<!-- Two columns where every name fits beside its buttons. -->
							<ul
								class={[
									'gap-x-3 text-[0.8125rem] pointer-coarse:text-sm',
									buildBuy.every((item) => item.name.length <= 21) &&
										'pointer-fine:@min-[23rem]:columns-2 pointer-fine:text-xs pointer-coarse:@min-[33rem]:columns-2'
								]}
								aria-label="Build or buy intermediates"
							>
								{#each buildBuy as item (item.typeId)}
									<li
										class="flex break-inside-avoid items-center justify-between gap-1.5 py-px"
										data-build-buy={item.typeId}
									>
										<span class="min-w-0 truncate text-ink" title={item.name} translate="no">
											{item.name}
										</span>
										<span class="seg shrink-0 pointer-fine:*:min-h-5.5 pointer-fine:*:px-1!">
											<button
												type="button"
												aria-pressed={!item.buy}
												aria-label="Build {item.name}"
												onclick={() => toggleBuy(item.typeId, false)}
											>
												Build
											</button>
											<button
												type="button"
												aria-pressed={item.buy}
												aria-label="Buy {item.name}"
												onclick={() => toggleBuy(item.typeId, true)}
											>
												Buy
											</button>
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{@render source()}
				{/if}

				<!-- Rarely changed; closed, it shows the values in use. -->
				<details class="group px-3 py-2" data-more-options>
					<summary
						class="flex cursor-pointer list-none items-center gap-2 text-[0.8125rem] pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden"
					>
						<span class="font-medium whitespace-nowrap text-ink">More options</span>
						<span
							class="min-w-0 flex-1 truncate text-end text-xs text-muted"
							title={optionsInUse}
							translate="no"
						>
							{optionsInUse}
						</span>
						{@render chevron()}
					</summary>
					<div class="space-y-3 pt-2">
						{#if mode === 'stock'}
							<div>
								<div class="flex items-center justify-between gap-2">
									<label for="planner-stock-search" class="label">Search time</label>
									<output
										for="planner-stock-search"
										class="text-sm font-semibold text-ink tabular-nums"
										translate="no"
									>
										{stockSearchSeconds} s
									</output>
								</div>
								<input
									id="planner-stock-search"
									type="range"
									min={MIN_STOCK_SEARCH_SECONDS}
									max={MAX_STOCK_SEARCH_SECONDS}
									step="5"
									value={stockSearchSeconds}
									oninput={(e) => (setup.stockSearchSeconds = Number(e.currentTarget.value))}
									class="range my-0.5 block"
									style:--fill={fillTo(
										stockSearchSeconds,
										MIN_STOCK_SEARCH_SECONDS,
										MAX_STOCK_SEARCH_SECONDS
									)}
								/>
								<p class="text-xs text-muted">
									Runs in your browser and shows the best plan found so far while it searches.
								</p>
							</div>
						{:else}
							<div>
								<div class="flex flex-wrap items-center gap-x-2">
									<label for="planner-max-volume" class="label flex-1">
										Auto-fill: max share of daily volume
									</label>
									<NumberField
										id="planner-max-volume"
										aria-describedby="planner-max-volume-hint"
										kind="decimal"
										class="w-20!"
										value={setup.maxVolumePct}
										min={1}
										max={100}
										onvalue={(pct) => (setup.maxVolumePct = pct)}
									/>
									<span class="text-sm text-muted">%</span>
								</div>
								<p class="mt-1 text-xs text-muted" id="planner-max-volume-hint">
									Per product, sold per day vs the region's 30-day average. Products without volume data get
									one line.
								</p>
							</div>
						{/if}
						<form method="GET" action="/planner" data-sveltekit-reset="false">
							{#if fromShare && share}
								<!-- An unedited shared plan is not stored yet; keep it (and its settings) open. -->
								<input type="hidden" name="s" value={share} />
							{/if}
							<div class="flex flex-wrap items-center gap-2 text-sm">
								<label for="planner-days-ago" class="label">Inputs priced</label>
								<input
									id="planner-days-ago"
									name="inputsDaysAgo"
									type="number"
									min="0"
									max="60"
									step="1"
									class="field w-18! tabular-nums"
									value={data.inputsDaysAgo}
								/>
								<span class="label">days ago</span>
								<button type="submit" class="btn">Apply</button>
								{#if data.inputsDaysAgo > 0}
									<a href={fromShare && share ? `/planner?s=${share}` : '/planner'} class="link">Now</a>
								{/if}
							</div>
							<p class="mt-1 text-xs text-muted" data-inputs-as-of>
								Inputs: {data.inputsDaysAgo === 0 ? 'current prices' : 'prices'} of {stamp(
									inputsAsOf.asOf
								)}{inputsAsOf.approximate ? ' (approximate, daily averages)' : ''} · outputs: current
							</p>
						</form>
					</div>
				</details>
			</div>

			<!-- The answer stays in view while the inputs scroll. Phones: the results are below them. -->
			{#if headline}
				<a
					href="#plan-results"
					class={[
						'bottom-[calc(var(--tabbar-h)+0.5rem)] z-10 mt-3 flex items-center justify-between gap-4 rounded-xl border border-line-strong bg-raised px-4 py-2 [@media(min-height:30rem)]:sticky',
						!summaryGone && 'lg:hidden',
						// Keeps its place: nothing moves under the finger.
						summaryShown && 'max-lg:invisible'
					]}
					data-result-bar
				>
					<span>
						<span class="block text-xs text-muted">{headline.label}</span>
						<span
							class={[
								'font-semibold tabular-nums',
								toneClass(headline.value) || 'text-ink',
								planning && !incumbentShown && 'opacity-50'
							]}
							translate="no"
						>
							{formatIsk(headline.value)}
						</span>
					</span>
					<span class="flex items-center gap-1.5 text-sm font-medium text-accent">
						See results <ArrowDownOutline class="h-4 w-4 lg:rotate-180" aria-hidden="true" />
					</span>
				</a>
			{/if}
		</section>

		<section
			bind:this={results}
			id="plan-results"
			class={[
				'@container relative min-w-0',
				// Tall until the results are in, or a reload (also of a tab the browser put to sleep) could not go
				// back to where the visitor was.
				(!ready || (mode === 'stock' && !stockPlan && !stockFailed)) && 'min-h-[1000vh] noscript:min-h-0'
			]}
			aria-label="Plan results"
		>
			{#if !ready}
				<!-- The saved plans are read in the browser: "Nothing planned yet" would look like a lost plan. -->
				<p class="card px-6 py-8 text-sm text-muted noscript:hidden">Loading your plan…</p>
			{:else if mode === 'stock'}
				<!-- Over a shown plan it lies in the card's corner, so the plan stays where it is. -->
				<p
					class={stockFailed && !planning
						? 'note tone-loss mb-3'
						: ['text-sm font-medium text-ink-2', stockPlan ? 'absolute end-5 top-2.5 z-10' : 'mb-3']}
					role="status"
					aria-live="polite"
					data-stock-status
				>
					{#if planning && incumbentShown}
						<span>Looking for a better plan…</span>
					{:else if planning || (!stockPlan && !stockFailed)}
						<span>Planning…</span>
					{:else if stockFailed}
						<span>Planning failed. Change an input to try again.</span>
					{/if}
				</p>
				{#if stockPlan}
					<div
						class="transition-opacity {planning && !incumbentShown ? 'opacity-50' : ''}"
						aria-busy={planning}
						data-stock-plan
					>
						{#if stockJobs}
							<StockPlanResults
								plan={stockPlan}
								final={!planning}
								dataset={data.dataset}
								totalSlots={setup.slots}
								allowUnownedFormulas={setup.allowUnownedFormulas ?? false}
								inputMarket={inputMarket(data)}
								profileWarnings={data.profileWarnings}
							/>
						{:else}
							{@render empty(
								'No reaction can run on this stock',
								`For ${roomText}, paste your stock and owned formulas, or use My inventory${data.inventory ? '' : ' when you are logged in'}.`,
								[
									[
										'Materials',
										'A reaction runs when your stock or earlier cycles hold its inputs. Fuel blocks are bought.'
									],
									[
										'Formulas',
										setup.allowUnownedFormulas
											? 'Formulas you do not own can be bought. The plan lists them.'
											: `You need to own its formula. Turn on "Allow formulas I don't own" to also use reactions whose formula you would buy.`
									],
									[
										'Cycles',
										'Later cycles can use what earlier ones made, so more cycles allow longer chains.'
									]
								]
							)}
						{/if}
					</div>
				{/if}
			{:else if plan.reactions.length > 0}
				<PlannerResults
					{plan}
					dataset={data.dataset}
					totalSlots={setup.slots}
					{cycleDays}
					{formulaNames}
					{missing}
					{volumes}
					{purchaseVolumes}
					inputMarket={inputMarket(data)}
					profileWarnings={data.profileWarnings}
					{fuelTypeIds}
					{shoppingPlan}
					ownRuns={own}
					{hasStock}
					{useStock}
					oncycles={(cycles) => (setup.shoppingCycles = cycles)}
					onusestock={(on) => (setup.shoppingUseStock = on)}
				/>
			{:else}
				{@render empty('Nothing planned yet', `You have ${roomText}. Add a target or use Auto-fill best.`, [
					['Lines', 'Each line keeps one slot on the final product, every cycle.'],
					[
						'Intermediates',
						'They get their own slots and start one cycle earlier. Switch one to Buy to purchase it instead.'
					],
					['Stock and formulas', 'What you own is not bought again, which lowers the initial investment.']
				])}
			{/if}
		</section>
	</div>
</div>
