<script lang="ts">
	import { PLAN_MAX_HORIZON_CYCLES, type Dataset, type LineItem, type PlanResult } from '@reactions/engine';
	import { slotTime, type InputMarket, type ProductVolume, type SlotTime } from '#lib/planner/plan.js';
	import CopyName from '#lib/components/CopyName.svelte';
	import InfoNote from '#lib/components/InfoNote.svelte';
	import FlowDiagram from '#lib/components/detail/FlowDiagram.svelte';
	import { layoutPlanFlow } from '#lib/planner/flow.js';
	import LineItemsTable from '#lib/components/detail/LineItemsTable.svelte';
	import MultibuyButton from '#lib/components/detail/MultibuyButton.svelte';
	import {
		formatDuration,
		formatIsk,
		formatIskFull,
		formatNumber,
		formatPct,
		formatRunsPerSlot,
		formatSlotRuns,
		runsPerSlotTitle,
		toneClass
	} from '#lib/format.js';
	import { lineItemsMultibuy } from '#lib/multibuy.js';
	import { REACTOR_TIERS, typeIconUrl } from '#lib/site.js';
	import StartupNote from '#lib/components/StartupNote.svelte';
	import { phaseTitle } from '#lib/startup.js';
	import { PLAN_WARNING_TEXT } from '#lib/planner/warnings.js';
	import FormulasTable from './FormulasTable.svelte';
	import GroupedItemsTable from './GroupedItemsTable.svelte';
	import NumberField from './NumberField.svelte';
	import PlanSummary, { type Metric } from './PlanSummary.svelte';

	interface Props {
		plan: PlanResult;
		/** Item roles (fuel, raw, intermediate, product) group the stock not used. */
		dataset: Dataset;
		totalSlots: number;
		cycleDays: number;
		/** Formula name by blueprint type id. */
		formulaNames: Record<number, string>;
		/** Names of the types without a market price. */
		missing?: string[];
		/** Profile warnings from the load (`HUB_UNAVAILABLE`, …). */
		profileWarnings?: string[];
		/** Market of each product (output hub region and its average daily volume). */
		volumes?: Record<number, ProductVolume>;
		/** Market of each bought input (input hub region and its average daily volume). */
		purchaseVolumes?: Record<number, ProductVolume>;
		/** Input and fallback hub shared by every profile; `null` when profiles differ. */
		inputMarket?: InputMarket | null;
		/** Fuel block type ids: drawn at the top of the material flow, like every material list. */
		fuelTypeIds?: ReadonlySet<number>;
		/** Each reaction's runs from the visitor's own targets (auto targets left out); `null` without auto targets. */
		ownRuns?: ReadonlyMap<number, number> | null;
		/** Plan whose `horizon` the N-cycle shopping list shows (`plan`, or the same plan without stock). */
		shoppingPlan?: PlanResult;
		/** The plan has stock of a type it buys or makes: the shopping list offers "Subtract my stock". */
		hasStock?: boolean;
		/** The shopping list subtracts the stock. */
		useStock?: boolean;
		/** A new cycle count for the shopping list (1 to {@link PLAN_MAX_HORIZON_CYCLES}). */
		oncycles?: (cycles: number) => void;
		onusestock?: (on: boolean) => void;
	}

	let {
		plan,
		dataset,
		totalSlots,
		cycleDays,
		formulaNames,
		missing = [],
		profileWarnings = [],
		volumes = {},
		purchaseVolumes = {},
		inputMarket = null,
		fuelTypeIds = new Set(),
		ownRuns = null,
		shoppingPlan,
		hasStock = false,
		useStock = true,
		oncycles,
		onusestock
	}: Props = $props();

	const days = $derived(+cycleDays.toFixed(2));

	/** Selling or buying more than this share of the region's average daily volume is flagged. */
	const VOLUME_WARNING_PCT = 20;

	const t = $derived(plan.totals);
	/** Auto-fill's part of each product, per type id: extra units per cycle and their net value. */
	const autoFilled = $derived(new Map(plan.autoFilled.map((a) => [a.typeId, a])));
	const warnings = $derived.by(() => {
		const list: { code: string; text: string }[] = [];
		if (plan.warnings.includes('SLOTS_EXCEEDED'))
			list.push({
				code: 'SLOTS_EXCEEDED',
				text: `This plan needs ${formatNumber(plan.slotsUsed)} ${plan.slotsUsed === 1 ? 'slot' : 'slots'}, you have ${formatNumber(totalSlots)}. ${plan.reactions.some((r) => r.depth > 0) ? 'Raise Slots, lower your targets, or buy intermediates.' : 'Raise Slots or lower your targets.'}`
			});
		const inputName = inputMarket?.name ?? 'the input hub';
		const fallbackName = inputMarket?.fallbackName ?? 'the fallback hub';
		const shortItems = plan.purchasesPerCycle.filter(
			(p) => p.sources !== undefined && p.availableAtInputHub != null
		);
		for (const code of new Set([...plan.warnings, ...profileWarnings])) {
			if (code === 'SLOTS_EXCEEDED' || (code === 'INPUT_VOLUME_SHORT' && shortItems.length > 0)) continue;
			list.push({
				code,
				text:
					code === 'INPUT_VOLUME_SHORT'
						? `Initial purchases need more of some inputs than ${inputName} lists. The rest is priced at ${fallbackName}.`
						: (PLAN_WARNING_TEXT[code] ?? code)
			});
		}
		for (const p of shortItems) {
			const listed = p.availableAtInputHub!;
			list.push({
				code: 'INPUT_VOLUME_SHORT',
				text: `${p.name}: ${formatNumber(p.quantity)} needed per cycle, ${formatNumber(listed)} listed at ${inputName}, ${formatNumber(p.quantity - listed)} priced at ${fallbackName}.`
			});
		}
		if (missing.length > 0)
			list.push({
				code: 'MISSING_PRICES',
				text: `No market price for ${missing.join(', ')}. Profit and margin are not available.`
			});
		for (const o of plan.outputsPerCycle)
			if (o.dailyVolumeSharePct !== null && o.dailyVolumeSharePct > VOLUME_WARNING_PCT) {
				const market = volumes[o.typeId];
				const region = market ? `${market.regionName}'s` : "the region's";
				const regional = market?.volume ? ` (${formatNumber(market.volume)}/day)` : '';
				list.push({
					code: 'HIGH_VOLUME_SHARE',
					text: `${o.name}: ${formatNumber(o.quantity / cycleDays)}/day (${formatNumber(o.quantity)} per ${days}-day cycle) is ${formatPct(o.dailyVolumeSharePct)} of ${region} average daily volume${regional}, which may push the price down.`
				});
			}
		for (const p of plan.purchasesPerCycle)
			if (p.dailyVolumeSharePct !== null && p.dailyVolumeSharePct > VOLUME_WARNING_PCT) {
				const market = purchaseVolumes[p.typeId];
				const region = market ? `${market.regionName}'s` : "the region's";
				list.push({
					code: 'HIGH_INPUT_VOLUME_SHARE',
					text: `${p.name}: ${formatNumber(p.quantity)} per ${days}-day cycle is ${formatPct(p.dailyVolumeSharePct)} of ${region} traded volume over the same period, which may push the price up.`
				});
			}
		return list;
	});

	/** Bought inputs sourced on the market (contract purchases have neither listings nor a share). */
	const marketRows = $derived(
		plan.purchasesPerCycle.filter((p) => p.availableAtInputHub != null || p.dailyVolumeSharePct !== null)
	);
	const listedShort = (p: LineItem) => p.availableAtInputHub != null && p.availableAtInputHub < p.quantity;
	const highShare = (p: { dailyVolumeSharePct: number | null }) =>
		p.dailyVolumeSharePct !== null && p.dailyVolumeSharePct > VOLUME_WARNING_PCT;
	const scarce = $derived(marketRows.some((p) => listedShort(p) || highShare(p)));
	const showFallback = $derived(marketRows.some(listedShort));
	/** Units the input hub cannot supply, bought at the fallback hub instead. */
	const fallbackQty = (p: { quantity: number; availableAtInputHub?: number | null }) =>
		p.availableAtInputHub == null ? 0 : Math.max(0, p.quantity - p.availableAtInputHub);

	const reactionNames = $derived(new Map(plan.reactions.map((r) => [r.blueprintTypeId, r.name])));
	const phaseScale = $derived(Math.max(totalSlots, plan.slotsUsed, 1));
	/** Unrefined jobs replacing regular reactions; their byproducts are drawn in the material flow. */
	const unrefinedRoutes = $derived(
		plan.reactions
			.filter((r) => r.reprocess)
			.map((r) => ({
				id: r.blueprintTypeId,
				name: r.name,
				replaces: r.reprocess!.replaces.map((x) => x.regularName),
				step0:
					plan.startup.mode === 'step0' && plan.startup.step0!.blueprintTypeIds.includes(r.blueprintTypeId)
			}))
	);
	const shopping = $derived(shoppingPlan ?? plan);
	const horizon = $derived(shopping.horizon);
	/** What a list costs with fees and shipping; `null` when an item has no price. */
	const cost = (items: LineItem[]) =>
		items.some((i) => i.unitPrice === null)
			? null
			: items.reduce((a, i) => a + i.total + i.fees + i.shipping, 0);
	const horizonCost = $derived(cost(horizon.purchases));

	/** "What to buy": the lists to switch between. */
	const lists = $derived([
		{ id: 'cycle', label: 'Each cycle' },
		{ id: 'startup', label: 'Start-up and formulas' },
		{ id: 'horizon', label: 'Several cycles' },
		...(marketRows.length > 0 ? [{ id: 'market', label: 'Market availability' }] : [])
	]);
	let shownList = $state('cycle');
	const list = $derived(lists.some((l) => l.id === shownList) ? shownList : 'cycle');

	/** The cycles the shopping list covers, by phase of the plan it comes from. */
	const horizonNote = $derived.by(() => {
		const n = horizon.cycles;
		const steady = shopping.phases.at(-1)?.cycle ?? 1;
		const span = (from: number, to: number) => (from === to ? `cycle ${from}` : `cycles ${from} to ${to}`);
		const parts = [
			...(shopping.startup.mode === 'step0' ? ['step 0'] : []),
			...(steady > 1 ? [`build-up ${span(1, Math.min(n, steady - 1))}`] : []),
			...(n >= steady ? [`steady ${span(steady, n)}`] : [])
		];
		const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
		return `Covers ${list}.`;
	});

	const cycleSeconds = $derived(cycleDays * 86400);
	/** Slot time each reaction occupies per cycle, split into your targets' runs, auto-fill's and idle. */
	const slotTimes = $derived(
		new Map(
			plan.reactions.map((r) => [
				r.blueprintTypeId,
				slotTime(r, plan.sharedSlots, cycleSeconds, ownRuns ? (ownRuns.get(r.blueprintTypeId) ?? 0) : null)
			])
		)
	);
	const hasAuto = $derived(ownRuns !== null);
	/** Utilisation split over the plan's slot time: your targets, auto-fill (with auto targets), idle. */
	const utilisationSplit = $derived.by(() => {
		const total = plan.slotsUsed * cycleSeconds;
		if (total <= 0) return '';
		let yours = 0;
		let auto = 0;
		for (const s of slotTimes.values()) {
			yours += s.yours;
			auto += s.auto;
		}
		const idle = Math.max(0, total - yours - auto);
		const pct = (seconds: number) => formatPct((seconds / total) * 100);
		return [`yours ${pct(yours)}`, ...(hasAuto ? [`auto-fill ${pct(auto)}`] : []), `idle ${pct(idle)}`].join(
			' · '
		);
	});

	const slotDays = (seconds: number) => seconds / 86400;
	/** Slot-time bar segments of a reaction (seconds), in bar order. */
	const slotParts = (s: SlotTime) =>
		[
			{ key: 'yours', short: 'you', long: 'your targets', seconds: s.yours },
			{ key: 'auto', short: 'auto', long: 'auto-fill', seconds: s.auto },
			{ key: 'idle', short: 'idle', long: 'idle', seconds: s.idle }
		] as const;
	/**
	 * `you 13.2 · auto 1.7 · idle 6.1 d`: parts that round to 0.0 slot-days are left out; when all of them
	 * do, the largest reads `< 0.1`.
	 */
	const slotTimeText = (s: SlotTime) => {
		const parts = slotParts(s);
		const shown = parts.filter((p) => +slotDays(p.seconds).toFixed(1) > 0);
		if (shown.length === 0)
			return `${parts.reduce((a, b) => (b.seconds > a.seconds ? b : a)).short} < ${formatNumber(0.1, 1)} d`;
		return `${shown.map((p) => `${p.short} ${formatNumber(slotDays(p.seconds), 1)}`).join(' · ')} d`;
	};
	/** One part in its own column. */
	const partText = (seconds: number) =>
		seconds > 0 && slotDays(seconds) < 0.05 ? '< 0.1' : formatNumber(slotDays(seconds), 1);
	const tierTitles = new Map(
		Object.values(REACTOR_TIERS)
			.flat()
			.map((t) => [t.tier, t.title])
	);
	/** Slots a reaction's jobs sit in; the ones it shares with other reactions counted apart. */
	const slotsOf = (r: PlanResult['reactions'][number]) => {
		const slots = new Set(r.jobSlots);
		return {
			used: r.jobSlots ? slots.size : r.slots,
			shared: plan.sharedSlots.filter((s) => slots.has(s.slot)).length
		};
	};
	/** Jobs of its own that take turns in a slot: the slots alone would say too little, so each job counts. */
	const inTurn = (r: PlanResult['reactions'][number]) => r.runsPerSlot.length > slotsOf(r).used;
	const runsText = (r: PlanResult['reactions'][number]) =>
		(inTurn(r) ? formatSlotRuns : formatRunsPerSlot)(r.runsPerSlot);
	/** The most runs a slot makes, one job after the other. */
	const longestRuns = (r: PlanResult['reactions'][number]) => {
		const bySlot: Record<number, number> = {};
		r.runsPerSlot.forEach((n, i) => {
			const slot = r.jobSlots?.[i] ?? i;
			bySlot[slot] = (bySlot[slot] ?? 0) + n;
		});
		return Math.max(...Object.values(bySlot));
	};
	/** Narrow table: the runs in words, under the reaction's name. */
	const runsPhrase = (r: PlanResult['reactions'][number]) => {
		const word = Math.max(...r.runsPerSlot) === 1 ? 'run' : 'runs';
		const text = `${runsText(r)} ${word}`;
		if (inTurn(r)) return `${text}, in turn`;
		if (r.sharedRuns === undefined) return `${text} / slot`;
		return r.runsPerSlot.length === 1
			? `${text} in a shared slot`
			: `${text} / slot, ${formatNumber(r.sharedRuns)} in a shared slot`;
	};
	/**
	 * "Reactions to run" in groups you start together: by step (final products first, then each level of
	 * intermediates), first cycle and reaction type, each group headed by a separator row.
	 */
	const reactionGroups = $derived.by(() => {
		const tierOf = new Map(dataset.reactions.map((r) => [r.blueprintTypeId, r.tier]));
		const groups: { key: string; label: string; reactions: PlanResult['reactions'] }[] = [];
		for (const r of plan.reactions) {
			const tier = tierOf.get(r.blueprintTypeId);
			const key = `${r.depth}|${r.firstCycle}|${tier}`;
			let group = groups.find((g) => g.key === key);
			if (!group) {
				const step =
					r.depth === 0
						? 'Final products'
						: r.depth === 1
							? 'Intermediates'
							: `Intermediates, level ${r.depth}`;
				// "Intermediates · Intermediate" says nothing new: the type shows only when it differs.
				const type = tier && tier !== 'intermediate' ? ` · ${tierTitles.get(tier) ?? tier}` : '';
				group = { key, label: `${step}${type} · from cycle ${r.firstCycle}`, reactions: [] };
				groups.push(group);
			}
			group.reactions.push(r);
		}
		// A slot whose reactions take turns counts once; one that another group uses too is named, as both count it.
		return groups.map((g) => {
			const inGroup = (id: number) => g.reactions.some((r) => r.blueprintTypeId === id);
			return {
				...g,
				slots: plan.sharedSlots.length
					? new Set(g.reactions.flatMap((r) => r.jobSlots ?? [])).size
					: g.reactions.reduce((acc, r) => acc + slotsOf(r).used, 0),
				alsoElsewhere: plan.sharedSlots.filter(
					(s) =>
						s.jobs.some((j) => inGroup(j.blueprintTypeId)) && s.jobs.some((j) => !inGroup(j.blueprintTypeId))
				).length
			};
		});
	});
	const slotTimeTitle = (s: SlotTime) => {
		const parts = slotParts(s).filter((p) => p.seconds > 0);
		const total = parts.reduce((a, p) => a + p.seconds, 0);
		return `${parts.map((p) => `${p.long} ${formatNumber(slotDays(p.seconds), 3)}`).join(', ')} of ${formatNumber(slotDays(total), 3)} slot-days per cycle`;
	};
	const SLOT_SEGMENT: Record<'yours' | 'auto' | 'idle', string> = {
		yours: 'bg-accent',
		auto: 'bg-accent/30 text-accent/70 bg-[image:repeating-linear-gradient(45deg,currentColor_0_2px,transparent_2px_5px)]',
		idle: 'bg-raised'
	};
	const slotLegend = $derived([
		{ key: 'yours' as const, short: 'You', label: 'your targets' },
		...(hasAuto ? [{ key: 'auto' as const, short: 'Auto', label: 'auto-fill' }] : []),
		{ key: 'idle' as const, short: 'Idle', label: 'idle' }
	]);

	const runs = (n: number) => `${formatNumber(n)} ${n === 1 ? 'run' : 'runs'}`;
	/** Jobs of a shared slot in run order: two that touch stay apart for colour-blind readers too. */
	const JOB_COLOURS = [
		'bg-accent-fill text-white',
		'bg-share-fee text-black',
		'bg-share-job text-white',
		'bg-share-fee text-black'
	];
	const jobColour = (j: number) => JOB_COLOURS[j % JOB_COLOURS.length];
	const IDLE_SLOT =
		'bg-raised bg-[image:repeating-linear-gradient(-45deg_in_srgb,var(--color-line-strong)_0_1px,transparent_1px_6px)]';
	/** A shared slot's steps in order: each job (reaction, runs, duration), then the idle time left. */
	const sharedSteps = (slot: PlanResult['sharedSlots'][number]) => [
		...slot.jobs.map((j, i) => ({
			name: j.name,
			detail: `${runs(j.runs)} (${formatDuration(j.seconds)})`,
			seconds: j.seconds,
			colour: jobColour(i)
		})),
		...(Math.round(slot.idleSeconds) > 0
			? [
					{
						name: 'Idle',
						detail: formatDuration(slot.idleSeconds),
						seconds: slot.idleSeconds,
						colour: IDLE_SLOT
					}
				]
			: [])
	];

	const isk = (n: number | null) => ({ text: formatIsk(n), title: formatIskFull(n) });
	const lead: Metric = $derived({
		label: 'Profit / slot / day',
		...isk(t.profitPerSlotDay),
		hint: 'Profit per cycle ÷ (slots used × cycle days)',
		tone: toneClass(t.profitPerSlotDay)
	});
	const results: Metric[] = $derived([
		{ label: 'Profit / cycle', ...isk(t.profitPerCycle), tone: toneClass(t.profitPerCycle) },
		{ label: 'Profit / day', ...isk(t.profitPerDay), tone: toneClass(t.profitPerDay) },
		{ label: 'Margin', text: formatPct(t.marginPct), tone: toneClass(t.marginPct) }
	]);
	const formulaCost = $derived(plan.formulasToBuy.reduce((a, f) => a + (f.unitPrice ?? 0) * f.count, 0));
	const facts: Metric[] = $derived([
		{
			label: 'Initial investment',
			...isk(t.initialInvestment),
			hint: 'Build-up and first steady cycle purchases (minus stock), their job costs and formulas',
			note: formulaCost > 0 ? `incl. ${formatIsk(formulaCost)} formulas` : undefined
		},
		{
			label: 'Recurring / cycle',
			...isk(t.recurringInvestment),
			hint: 'Purchases and job costs of one steady cycle'
		},
		{
			label: 'Slots used',
			text: `${formatNumber(plan.slotsUsed)} / ${formatNumber(totalSlots)}`,
			tone: plan.slotsUsed > totalSlots ? 'text-loss' : undefined,
			field: 'slotsUsed',
			fill: plan.slotsUsed / totalSlots,
			note:
				plan.slotsUsed > totalSlots
					? `${formatNumber(plan.slotsUsed - totalSlots)} over`
					: `${formatNumber(plan.slotsRemaining)} remaining`,
			noteField: 'slotsRemaining'
		},
		{
			label: 'Utilisation of used slots',
			text: formatPct(plan.utilisation * 100),
			title: `${formatDuration(plan.slotSecondsBusy)} busy of ${formatDuration(plan.slotsUsed * cycleDays * 86400)} slot time`,
			note: utilisationSplit,
			noteField: 'utilisationSplit'
		}
	]);
	/** One steady cycle's output split into what it pays for. */
	const balance = $derived.by(() => {
		if (t.profitPerCycle === null) return null;
		const sum = (items: LineItem[], of: (i: LineItem) => number) => items.reduce((a, i) => a + of(i), 0);
		const fees = (i: LineItem) => i.fees + i.shipping;
		return {
			output: sum(plan.outputsPerCycle, (i) => i.total),
			caption: 'output per cycle',
			shares: [
				{ part: 'inputs' as const, label: 'Inputs', value: sum(plan.purchasesPerCycle, (i) => i.total) },
				{ part: 'job' as const, label: 'Job cost', value: t.jobCostPerCycle },
				{
					part: 'fees' as const,
					label: 'Fees and shipping',
					value: sum(plan.purchasesPerCycle, fees) + sum(plan.outputsPerCycle, fees)
				},
				{ part: 'rest' as const, label: t.profitPerCycle < 0 ? 'Loss' : 'Profit', value: t.profitPerCycle }
			]
		};
	});

	/** What a quantity target asked for, where whole runs make more. */
	const askedOf = (o: PlanResult['outputsPerCycle'][number]) =>
		o.requested !== undefined && o.requested !== o.quantity ? o.requested : null;
	const showAsked = $derived(plan.outputsPerCycle.some((o) => askedOf(o) !== null));
	/** Hidden in a card as narrow as a phone; the facts that matter move under the row's name. */
	const wide = '@max-lg:hidden';
	/** The same for the outputs, whose many columns need more room where touch keeps them apart. */
	const outWide = '@max-lg:hidden pointer-coarse:@max-[54rem]:hidden';
	const outNarrow = 'pointer-fine:@lg:hidden pointer-coarse:@min-[54rem]:hidden';

	/** Shows a half-visible choice, moving only its own row: the window getting its focus back fires this too. */
	function scrollRowTo(event: FocusEvent & { currentTarget: HTMLElement }) {
		const row = event.currentTarget;
		const [r, c] = [row, event.target as Element].map((el) => el.getBoundingClientRect());
		// Past the padding of `seg` too, or its end stays faded.
		row.scrollLeft += Math.min(0, c.left - r.left - 2) + Math.max(0, c.right - r.right + 2);
	}
</script>

<div class="space-y-6" data-results>
	<div class="space-y-3">
		<PlanSummary {lead} {results} {balance} {facts} />
		{#if warnings.length > 0}
			<ul class="note tone-warn space-y-0.5 px-3 py-1.5 text-[0.8125rem]" aria-label="Warnings">
				{#each warnings as w (w.code + w.text)}
					<li data-warning={w.code}>{w.text}</li>
				{/each}
			</ul>
		{/if}
	</div>

	<!-- Side by side once there is room: what to run and what to buy. -->
	<div
		class="grid grid-cols-[minmax(0,1fr)] items-start gap-x-5 gap-y-6 @min-[70rem]:grid-cols-[minmax(0,29fr)_minmax(0,22fr)]"
	>
		<section class="space-y-2" aria-labelledby="plan-reactions">
			<h2 id="plan-reactions" class="title-2 leading-7!">Reactions to run</h2>
			<div class="@container card overflow-hidden">
				<div class="overflow-x-auto">
					<table class="data-table">
						<thead>
							<tr>
								<th scope="col" class="name">Reaction</th>
								<th scope="col" class="num">Slots</th>
								<th scope="col" class={['num', wide]}>Runs / slot</th>
								<th scope="col" class={['num', wide]} title="Until the jobs of a slot end">Duration</th>
								<th scope="col" class="w-24 @max-[40rem]:hidden">Slot-days</th>
								{#each slotLegend as part (part.key)}
									<th scope="col" class={['num', wide]} title="Slot-days per cycle: {part.label}">
										<span
											class={['me-0.5 inline-block size-2 rounded-xs', SLOT_SEGMENT[part.key]]}
											aria-hidden="true"
										></span>
										{part.short}
									</th>
								{/each}
							</tr>
						</thead>
						{#each reactionGroups as group (group.key)}
							<tbody translate="no" data-plan-group>
								<tr class="border-t border-line bg-raised/50">
									<th
										scope="rowgroup"
										colspan={5 + slotLegend.length}
										class="py-0.5! text-xs font-medium text-ink-2"
									>
										<span translate="yes">{group.label}</span>
										<span class="font-normal text-muted">
											· {formatNumber(group.slots)}
											{group.slots === 1 ? 'slot' : 'slots'}{group.alsoElsewhere > 0
												? `, ${group.alsoElsewhere} shared with another group`
												: ''}
										</span>
									</th>
								</tr>
								{#each group.reactions as r (r.blueprintTypeId)}
									{const st = $derived(slotTimes.get(r.blueprintTypeId)!)}
									{const runsTitle = $derived(
										`${runsPerSlotTitle(r.runsPerSlot, inTurn(r) ? 'job' : 'slot')}${
											r.sharedRuns === undefined
												? ''
												: `; the job of ${runs(r.sharedRuns)} shares a slot with another reaction`
										}`
									)}
									{const slots = $derived(slotsOf(r))}
									{const duration = $derived(formatDuration(longestRuns(r) * r.runTimeSeconds))}
									<tr
										data-plan-reaction={r.blueprintTypeId}
										data-depth={r.depth}
										data-first-cycle={r.firstCycle}
									>
										<th scope="row" class="name">
											<span class="flex items-center gap-2">
												{@render icon(r.product.typeId)}
												<span class="min-w-0">
													<span class="flex items-center font-medium text-ink">
														<span class="@lg:truncate" title={r.name} data-field="name">{r.name}</span>
														{@render copy(r.product.name)}
													</span>
													<!-- Narrow: the hidden columns, under the name. -->
													<span
														class="block text-xs font-normal text-muted tabular-nums @lg:hidden"
														title={runsTitle}
													>
														{runsPhrase(r)} · {duration}
													</span>
													<span class="block font-normal @lg:hidden">{@render slotBar(st, true)}</span>
												</span>
											</span>
										</th>
										<td
											class="num font-medium text-ink"
											title={slots.shared > 0
												? `${slots.shared === slots.used ? 'Shared' : `${slots.shared} shared`}: reactions take turns in the slot, see Shared slots`
												: undefined}
											data-field="slots"
										>
											{formatNumber(slots.used)}
										</td>
										<td class={['num', wide]} title={runsTitle} data-field="runs">
											{runsText(r)}
											{#if r.sharedRuns !== undefined}
												<span class="text-xs text-accent">shared</span>
											{:else if inTurn(r)}
												<span class="text-xs text-accent">in turn</span>
											{/if}
										</td>
										<td
											class={['num', wide]}
											title="{runs(longestRuns(r))} × {formatDuration(r.runTimeSeconds)}"
											data-field="duration"
										>
											{duration}
										</td>
										<td class="@max-[40rem]:hidden" title={slotTimeTitle(st)} data-field="slotTime">
											{@render slotBar(st)}
										</td>
										{#each slotLegend as part (part.key)}
											<td class={['num ps-0!', wide]} title={slotTimeTitle(st)} data-field={part.key}>
												{partText(st[part.key])}
											</td>
										{/each}
									</tr>
								{/each}
							</tbody>
						{/each}
					</table>
				</div>
				<p
					class="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-xs text-muted @min-[40rem]:hidden"
					data-slot-legend
				>
					<span>Slot time per cycle, in slot-days:</span>
					{#each slotLegend as part (part.key)}
						<span class="inline-flex items-center gap-1.5">
							<span class={['inline-block h-2 w-4 rounded-sm', SLOT_SEGMENT[part.key]]} aria-hidden="true"
							></span>{part.label}
						</span>
					{/each}
				</p>
				<ol
					class="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 border-t border-line px-3 py-1.5 text-[0.8125rem]"
					aria-label="Phases"
					data-phases
				>
					{#each plan.phases as phase (phase.cycle)}
						<li
							class="col-span-3 grid grid-cols-subgrid items-center"
							translate="no"
							data-phase={phase.label}
							title={phase.blueprintTypeIds.map((id) => reactionNames.get(id)).join(', ')}
						>
							<span class="text-ink">
								{phase.label === 'step_0'
									? 'Step 0'
									: `Cycle ${phase.cycle}${phase.label === 'steady' ? '+' : ''}`}
							</span>
							<span class="h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden="true">
								<span
									class={[
										'block h-full rounded-full',
										phase.slots > totalSlots
											? 'bg-loss'
											: phase.label === 'steady'
												? 'bg-accent'
												: 'bg-warn-fill'
									]}
									style:width="{Math.min(100, (phase.slots / phaseScale) * 100)}%"
								></span>
							</span>
							<span class="whitespace-nowrap text-muted tabular-nums">
								<span class="font-medium text-ink">{formatNumber(phase.slots)}</span>
								{phase.slots === 1 ? 'slot' : 'slots'} · {phase.label === 'steady'
									? 'steady'
									: phase.label === 'step_0'
										? 'once'
										: 'build-up'}
							</span>
						</li>
					{/each}
				</ol>
			</div>

			{#if unrefinedRoutes.length > 0}
				<InfoNote name="unrefined-routes">
					<h3 class="font-semibold text-ink">Unrefined routes</h3>
					<p class="mt-0.5">
						These intermediates are made by their Unrefined reaction and reprocessing. The material flow below
						shows where the reprocessing byproducts go.
					</p>
					<ul class="mt-1 space-y-0.5">
						{#each unrefinedRoutes as route (route.id)}
							<li data-unrefined-route={route.id}>
								{route.replaces.join(', ')} <span role="img" aria-label="replaced by">→</span>
								<span class="font-medium text-ink">{route.name}</span>
								{#if route.step0}
									<span class="text-accent">· runs once in step 0</span>
								{/if}
							</li>
						{/each}
					</ul>
				</InfoNote>
			{/if}
		</section>

		<section class="space-y-2" aria-labelledby="plan-purchases">
			<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<h2 id="plan-purchases" class="title-2">What to buy</h2>
				<div class="seg" role="group" aria-labelledby="plan-purchases" onfocusin={scrollRowTo}>
					{#each lists as l (l.id)}
						<button type="button" aria-pressed={list === l.id} onclick={() => (shownList = l.id)}>
							{l.label}
							{#if l.id === 'market' && scarce}
								<span class="size-2 rounded-full bg-warn-fill" title="Some items are scarce" data-scarce
								></span>
								<span class="sr-only">(some items are scarce)</span>
							{/if}
						</button>
					{/each}
				</div>
			</div>

			<!-- Every list stays in the page (hidden), so switching keeps its state. -->
			<div class={[list !== 'cycle' && 'hidden']} data-plan-cycle>
				{@render purchases(
					'Shopping list per cycle',
					hasStock ? 'Stock not subtracted.' : null,
					plan.purchasesPerCycle,
					'Nothing to buy.',
					true
				)}
			</div>

			<div class={['space-y-3', list !== 'startup' && 'hidden']} data-plan-startup>
				<p class="text-sm text-muted">
					Bought once, minus your stock: the formulas, then one list per cycle until the plan runs steadily.
				</p>
				<StartupNote startup={plan.startup} names={reactionNames} />
				<section class="@container card overflow-hidden" aria-labelledby="plan-formulas">
					<h3 id="plan-formulas" class="title-3 px-3 py-1.5">Formulas to buy</h3>
					{#if plan.formulasToBuy.length === 0}
						<p class="px-3 pb-2 text-[0.8125rem] text-muted">You own every formula this plan needs.</p>
					{:else}
						<FormulasTable
							formulas={plan.formulasToBuy.map((f) => ({
								...f,
								name: formulaNames[f.blueprintTypeId] ?? String(f.blueprintTypeId)
							}))}
						/>
					{/if}
				</section>
				{#each plan.phases as phase (phase.cycle)}
					<div data-startup-phase={phase.cycle}>
						{@render purchases(
							phase.label === 'steady' ? `Cycle ${phase.cycle}, steady` : phaseTitle(phase),
							null,
							phase.purchases,
							'Nothing to buy. Stock or earlier reprocessing covers it.'
						)}
					</div>
				{/each}
			</div>

			<div class={['card overflow-hidden', list !== 'horizon' && 'hidden']} data-plan-shopping>
				<div class="space-y-1.5 border-b border-line px-3 py-1.5">
					<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
						<h3 id="plan-shopping" class="title-3">
							Shopping list for
							<span translate="no">
								{horizon.cycles}
								{horizon.cycles === 1 ? 'cycle' : 'cycles'}
							</span>
						</h3>
						<MultibuyButton text={lineItemsMultibuy(horizon.purchases)} />
					</div>
					<div class="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[0.8125rem] text-ink-2">
						<div class="flex flex-wrap items-center gap-x-2">
							<label for="plan-shopping-cycles">Cycles</label>
							<NumberField
								id="plan-shopping-cycles"
								class="w-16!"
								value={horizon.cycles}
								min={1}
								max={PLAN_MAX_HORIZON_CYCLES}
								unit="cycles"
								onvalue={(cycles) => oncycles?.(cycles)}
								data-field="shoppingCycles"
							/>
						</div>
						{#if hasStock}
							<label class="flex cursor-pointer items-center gap-2 pointer-coarse:min-h-11">
								<input
									type="checkbox"
									class="check"
									checked={useStock}
									onchange={(e) => onusestock?.(e.currentTarget.checked)}
									data-field="shoppingUseStock"
								/>
								Subtract my stock
							</label>
						{/if}
						<p class="flex flex-wrap gap-x-5 text-muted" data-shopping-totals>
							<span>
								Purchases with fees
								<strong
									class="font-semibold text-ink tabular-nums"
									translate="no"
									title={formatIskFull(horizonCost)}
									data-field="shoppingTotal"
								>
									{formatIsk(horizonCost)}
								</strong>
							</span>
							<span>
								Job costs
								<strong
									class="font-semibold text-ink tabular-nums"
									translate="no"
									title={formatIskFull(horizon.jobCost)}
									data-field="shoppingJobCost"
								>
									{formatIsk(horizon.jobCost)}
								</strong>
							</span>
						</p>
					</div>
					<p class="text-xs text-muted" data-shopping-note>
						{#key horizonNote}<span>{horizonNote}</span>{/key}
						{#if hasStock && useStock}
							<span>
								Your stock is subtracted across all of them. Intermediates you hold replace runs of the
								reactions that make them, and those runs' inputs.
							</span>
						{/if}
					</p>
				</div>
				<LineItemsTable
					title={hasStock && useStock ? 'Purchases, minus stock' : 'Purchases'}
					items={horizon.purchases}
					hideTitle
					emptyText="Nothing to buy. Stock or earlier reprocessing covers it."
					sources={false}
				/>
			</div>

			{#if marketRows.length > 0}
				<section
					class={['@container card overflow-hidden', list !== 'market' && 'hidden']}
					aria-labelledby="plan-market"
				>
					<h3 id="plan-market" class="title-3 px-3 py-1.5">
						Market availability{inputMarket ? ` at ${inputMarket.name}` : ''}
					</h3>
					<div class="overflow-x-auto">
						<table class="data-table">
							<thead>
								<tr>
									<th scope="col" class="name">Item</th>
									<th scope="col" class="num">Needed <span class={wide}>per cycle</span></th>
									<th scope="col" class={['num', wide]} title="Units listed for sale at the input hub">
										Listed
									</th>
									{#if showFallback}
										<th scope="col" class={['num', wide]}>
											From {inputMarket?.fallbackName ?? 'fallback'}
										</th>
									{/if}
									<th
										scope="col"
										class="num"
										title="Needed per cycle ÷ units traded in the region over one cycle (30-day average)"
									>
										Share <span class={wide}>of region volume</span>
									</th>
								</tr>
							</thead>
							<tbody translate="no">
								{#each marketRows as p (p.typeId)}
									{const market = $derived(purchaseVolumes[p.typeId])}
									{const listed = $derived(p.availableAtInputHub ?? null)}
									{const short = $derived(listedShort(p))}
									<tr data-purchase={p.typeId}>
										<th scope="row" class="name">
											<span class="flex items-center gap-2 text-ink">
												{@render icon(p.typeId)}
												<span class="min-w-0">
													<span class="flex items-center">
														<span class="@lg:truncate" title={p.name}>{p.name}</span>
														{@render copy(p.name)}
													</span>
													<span
														class={[
															'block text-xs tabular-nums @lg:hidden',
															short ? 'text-warn' : 'text-muted'
														]}
													>
														{listed === null
															? 'listing not known'
															: `${formatNumber(listed)} listed`}{fallbackQty(p) > 0
															? `, ${formatNumber(fallbackQty(p))} from ${inputMarket?.fallbackName ?? 'fallback'}`
															: ''}
													</span>
												</span>
											</span>
										</th>
										<td class="num" data-field="needed">{formatNumber(p.quantity)}</td>
										<td class={['num', wide, short && 'text-warn']} data-field="listed">
											{listed === null ? 'n/a' : formatNumber(listed)}
										</td>
										{#if showFallback}
											<td class={['num', wide]} data-field="fallback">
												{fallbackQty(p) > 0 ? formatNumber(fallbackQty(p)) : 'n/a'}
											</td>
										{/if}
										<td
											class={['num', highShare(p) && 'font-semibold text-loss']}
											data-field="volumeShare"
											title={market?.volume
												? `${formatNumber(market.volume)}/day traded in ${market.regionName}`
												: 'No volume data for this region'}
										>
											{formatPct(p.dailyVolumeSharePct)}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			{/if}
		</section>
	</div>

	{#if plan.sharedSlots.length > 0}
		<section class="space-y-2" aria-labelledby="plan-shared-slots" data-shared-slots>
			<div class="flex flex-wrap items-baseline gap-x-4">
				<h2 id="plan-shared-slots" class="title-2">Shared slots</h2>
				<p class="text-[0.8125rem] text-muted">
					Start the first job. When it ends, start the next one in the same slot. Every job uses materials of
					the cycle before, so the order is safe across slots.
				</p>
			</div>
			<!-- One line per slot: its cycle as a bar, then the steps; many steps or long names take a second line. -->
			<ol
				class="card grid grid-cols-[minmax(0,1fr)] overflow-hidden text-[0.8125rem] [&>li]:-mt-px [&>li]:border-t [&>li]:border-line @min-[110rem]:grid-cols-2 @min-[110rem]:[&>li:nth-child(even)]:border-s"
			>
				{#each plan.sharedSlots as slot, i (i)}
					{const steps = $derived(sharedSteps(slot))}
					<li
						class="px-3 py-1 hover:bg-raised/80 @max-4xl:space-y-1 @4xl:grid @4xl:grid-cols-[10rem_minmax(0,1fr)] @4xl:items-center @4xl:gap-x-3"
						data-shared-slot
					>
						<div class="flex h-3 gap-px overflow-hidden rounded-sm" aria-hidden="true">
							{#each steps as step, s (s)}
								<div
									class={['min-w-0 last:flex-1', step.colour]}
									style:width="{Math.min(100, (step.seconds / cycleSeconds) * 100)}%"
									title="{step.name}: {step.detail}"
									data-job={slot.jobs[s]?.blueprintTypeId}
								></div>
							{/each}
						</div>
						<p
							class="flex flex-wrap items-center gap-x-1.5 text-muted tabular-nums"
							translate="no"
							data-field="instruction"
						>
							{#each steps as step, s (s)}
								<!-- As wide as most jobs, so they stand in columns. -->
								<span
									class={['whitespace-nowrap', s < slot.jobs.length && '@4xl:min-w-72 @min-[80rem]:min-w-76']}
								>
									{#if s > 0}
										<span class="font-semibold text-accent" aria-hidden="true">→</span><span class="sr-only">
											then
										</span>
									{/if}
									<span data-step>
										<span class={['me-1 inline-block size-2.5 rounded-sm', step.colour]} aria-hidden="true"
										></span><span class="text-ink">{step.name}</span>
										{step.detail}
									</span>
								</span>
							{/each}
						</p>
					</li>
				{/each}
			</ol>
		</section>
	{/if}

	<div class="@container space-y-6">
		<div
			class={[
				'grid grid-cols-[minmax(0,1fr)] items-start gap-x-5 gap-y-6',
				plan.surplusPerCycle.length > 0 && '@min-[76rem]:grid-cols-[minmax(0,1fr)_minmax(28rem,0.45fr)]'
			]}
		>
			<section class="space-y-2" aria-labelledby="plan-outputs">
				<h2 id="plan-outputs" class="title-2">Outputs per cycle</h2>
				<div class="@container card overflow-hidden">
					<div class="overflow-x-auto">
						<table class="data-table">
							<thead>
								<tr>
									<th scope="col" class="name">Product</th>
									<th scope="col" class="num">Per cycle</th>
									{#if showAsked}
										<th
											scope="col"
											class={['num', outWide]}
											title="Units your Qty / cycle targets asked for. The rest of the last run is sold with them"
										>
											Asked
										</th>
									{/if}
									{#if autoFilled.size > 0}
										<th
											scope="col"
											class={['num', outWide]}
											title="Added by auto-fill (idle slots and slot time)"
										>
											Auto-fill
										</th>
									{/if}
									<th scope="col" class={['num', outWide]} title="Per cycle ÷ {days} cycle days">
										Sold / day
									</th>
									<th
										scope="col"
										class={['num', outWide]}
										title="30-day average units traded per day in the output hub's region"
									>
										Region daily volume
									</th>
									<th scope="col" class={['num', outWide]} title="Sold per day ÷ region daily volume">
										Share
									</th>
									<th scope="col" class={['num', outWide]}>Value</th>
									<th scope="col" class="num" title="After broker fees, sales tax and shipping">Net</th>
								</tr>
							</thead>
							<tbody translate="no">
								{#each plan.outputsPerCycle as o (o.typeId)}
									{const auto = $derived(autoFilled.get(o.typeId))}
									{const high = $derived(highShare(o))}
									{const market = $derived(volumes[o.typeId])}
									{const asked = $derived(askedOf(o))}
									<tr data-output={o.typeId}>
										<th scope="row" class="name">
											<span class="flex items-center gap-2 text-ink">
												{@render icon(o.typeId, '@max-xs:hidden')}
												<span class="min-w-0">
													<span class="flex items-center">
														<span class="@lg:truncate" title={o.name}>{o.name}</span>
														{@render copy(o.name)}
													</span>
												</span>
											</span>
										</th>
										<td class="num" data-field="perCycle">{formatNumber(o.quantity)}</td>
										{#if showAsked}
											<td class={['num', outWide]} data-field="requested">
												{asked === null ? '' : formatNumber(asked)}
											</td>
										{/if}
										{#if autoFilled.size > 0}
											<td
												class={['num', outWide]}
												title={auto && `Net ${formatIskFull(auto.value)}`}
												data-field="autoFilled"
											>
												{auto ? `+${formatNumber(auto.units)}` : ''}
											</td>
										{/if}
										<td class={['num', outWide]} data-field="perDay">
											{formatNumber(o.quantity / cycleDays)}
										</td>
										<td class={['num', outWide]} title={market?.regionName} data-field="regionVolume">
											{market?.volume ? formatNumber(market.volume) : 'n/a'}
											{#if market}<span class="ms-1.5 text-xs text-muted @max-[54rem]:hidden">
													{market.regionName}
												</span>{/if}
										</td>
										<td
											class={['num', outWide, high && 'font-semibold text-loss']}
											data-field="volumeShare"
											title={o.dailyVolumeSharePct === null ? 'No volume data for this region' : undefined}
										>
											{formatPct(o.dailyVolumeSharePct)}
										</td>
										<td class={['num', outWide]} title={formatIskFull(o.unitPrice === null ? null : o.total)}>
											{o.unitPrice === null ? 'n/a' : formatIsk(o.total)}
										</td>
										<td class="num font-medium text-ink" title={formatIskFull(o.total - o.fees - o.shipping)}>
											{o.unitPrice === null ? 'n/a' : formatIsk(o.total - o.fees - o.shipping)}
											{#if o.unitPrice !== null}
												<span class={['block text-xs font-normal text-muted', outNarrow]}>
													gross {formatIsk(o.total)}
												</span>
											{/if}
										</td>
									</tr>
									<!-- Narrow: the hidden columns, over the full width below. -->
									<tr class={['border-t-0!', outNarrow]}>
										<td
											colspan="3"
											class={['pt-0! text-xs tabular-nums', high ? 'text-loss' : 'text-muted']}
											data-output-facts
										>
											{formatNumber(o.quantity / cycleDays)} / day,
											{market?.volume
												? `${formatPct(o.dailyVolumeSharePct)} of the ${formatNumber(market.volume)} traded in ${market.regionName}`
												: 'no volume data'}{asked === null ? '' : `, ${formatNumber(asked)} asked`}{auto
												? `, ${formatNumber(auto.units)} by auto-fill`
												: ''}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			</section>

			{#if plan.surplusPerCycle.length > 0}
				<section class="space-y-2" aria-labelledby="plan-left-over">
					<h2 id="plan-left-over" class="title-2">Left over per cycle</h2>
					<div class="card overflow-hidden">
						<LineItemsTable
							title="Surplus per cycle"
							items={plan.surplusPerCycle}
							hideTitle
							costs={false}
							volume={false}
						/>
					</div>
				</section>
			{/if}
		</div>
		<!-- May be a whole inventory: over the full width, in columns. -->
		{#if plan.unusedStock.length > 0}
			<GroupedItemsTable
				id="plan-unused-stock"
				title="Stock not used"
				items={plan.unusedStock}
				{dataset}
				marker="unused-stock"
			/>
		{/if}
	</div>

	{#if plan.reactions.length > 0}
		<section class="space-y-2" aria-labelledby="plan-flow" data-plan-flow>
			<div class="flex flex-wrap items-baseline gap-x-4">
				<h2 id="plan-flow" class="title-2">Material flow</h2>
				<p class="text-[0.8125rem] text-muted">
					One steady cycle: what every reaction consumes and where it comes from.
					{#if plan.reactions.some((r) => r.reprocess)}
						<span>
							Dashed green arrows run from each unrefined reaction back to the raw material its reprocessing
							also yields. That amount is reused the next cycle instead of bought.
						</span>
					{/if}
				</p>
			</div>
			<FlowDiagram
				layout={(width) => layoutPlanFlow(plan, fuelTypeIds, width)}
				title="Material flow of the plan"
				scope="plan"
			/>
		</section>
	{/if}
</div>

<!-- Lies over the cell's padding, so no name wraps and no row grows for it. -->
{#snippet copy(name: string)}
	<CopyName {name} overlay />
{/snippet}

{#snippet icon(typeId: number, className = '')}
	<img
		src={typeIconUrl(typeId)}
		alt=""
		width="20"
		height="20"
		loading="lazy"
		class="h-5 w-5 rounded {className}"
	/>
{/snippet}

{#snippet slotBar(st: SlotTime, withText = false)}
	{const occupied = $derived(st.yours + st.auto + st.idle)}
	<span class="flex items-center gap-x-2">
		<span
			class={['flex h-2 overflow-hidden rounded-sm bg-raised', withText ? 'w-16' : 'w-full']}
			aria-hidden="true"
		>
			{#each slotParts(st) as part (part.key)}
				{#if part.seconds > 0 && occupied > 0}
					<span
						class={['h-full', SLOT_SEGMENT[part.key]]}
						style:width="{(part.seconds / occupied) * 100}%"
						data-part={part.key}
					></span>
				{/if}
			{/each}
		</span>
		{#if withText}
			<span class="text-xs text-muted tabular-nums" data-field="slotTimeText">
				{slotTimeText(st)}
			</span>
		{/if}
	</span>
{/snippet}

<!-- One list to buy: its name, what it costs and the multibuy copy above the items. -->
{#snippet purchases(
	title: string,
	note: string | null,
	items: LineItem[],
	emptyText: string,
	hideTitle = false
)}
	<div class="card overflow-hidden">
		<div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-3 py-1.5">
			<h3 class={hideTitle ? 'sr-only' : 'title-3'}>{title}</h3>
			<p class="me-auto text-[0.8125rem] text-muted">
				{#if items.length > 0}
					<span class="tabular-nums" translate="no">
						{items.length}
						{items.length === 1 ? 'item' : 'items'},
						<span title={formatIskFull(cost(items))}>{formatIsk(cost(items))}</span>
					</span>
					<span>with fees</span>{#if note}<span>. {note}</span>{/if}
				{:else}<span>{emptyText}</span>{/if}
			</p>
			<MultibuyButton text={lineItemsMultibuy(items)} />
		</div>
		{#if items.length > 0}
			<LineItemsTable {title} {items} hideTitle sources={false} />
		{/if}
	</div>
{/snippet}
