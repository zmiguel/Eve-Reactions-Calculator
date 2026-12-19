<script lang="ts">
	import { PLAN_MAX_HORIZON_CYCLES, type Dataset, type PlanResult } from '@reactions/engine';
	import { slotTime, type InputMarket, type ProductVolume, type SlotTime } from '#lib/planner/plan.js';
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
		runsPerSlotTitle
	} from '#lib/format.js';
	import { lineItemsMultibuy } from '#lib/multibuy.js';
	import { REACTOR_TIERS, blueprintIconUrl, typeIconUrl } from '#lib/site.js';
	import StartupNote from '#lib/components/StartupNote.svelte';
	import { phaseTitle } from '#lib/startup.js';
	import { PLAN_WARNING_TEXT } from '#lib/planner/warnings.js';
	import GroupedItemsTable from './GroupedItemsTable.svelte';

	interface Props {
		plan: PlanResult;
		/** Item roles (fuel, raw, intermediate, product) group the stock not used. */
		dataset: Dataset;
		totalSlots: number;
		cycleDays: number;
		/** Blueprint type id → formula name. */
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
				text: `This plan needs ${plan.slotsUsed} slots but only ${totalSlots} are available.`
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
						? `Initial purchases need more of some inputs than ${inputName} lists; the rest is priced at ${fallbackName}.`
						: (PLAN_WARNING_TEXT[code] ?? code)
			});
		}
		for (const p of shortItems) {
			const listed = p.availableAtInputHub!;
			list.push({
				code: 'INPUT_VOLUME_SHORT',
				text: `${p.name}: ${formatNumber(p.quantity)} needed per cycle, ${formatNumber(listed)} listed at ${inputName}; ${formatNumber(p.quantity - listed)} priced at ${fallbackName}.`
			});
		}
		if (missing.length > 0)
			list.push({
				code: 'MISSING_PRICES',
				text: `No market price for ${missing.join(', ')}: profit and margin are not available.`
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
	const showFallback = $derived(
		marketRows.some((p) => p.availableAtInputHub != null && p.availableAtInputHub < p.quantity)
	);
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
	const horizonCost = $derived(
		horizon.purchases.some((i) => i.unitPrice === null)
			? null
			: horizon.purchases.reduce((a, i) => a + i.total + i.fees + i.shipping, 0)
	);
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

	function setCycles(el: HTMLInputElement) {
		const n = el.valueAsNumber;
		const cycles = Number.isFinite(n)
			? Math.min(PLAN_MAX_HORIZON_CYCLES, Math.max(1, Math.floor(n)))
			: horizon.cycles;
		el.value = String(cycles);
		if (cycles !== horizon.cycles) oncycles?.(cycles);
	}

	const usedPct = $derived(Math.min(100, (plan.slotsUsed / Math.max(totalSlots, 1)) * 100));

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
	const tierTitles = new Map(
		Object.values(REACTOR_TIERS)
			.flat()
			.map((t) => [t.tier, t.title])
	);
	/**
	 * "Reactions to run" in groups you start together: by step (final products first, then each level of
	 * intermediates), first cycle and reaction type, each group headed by a separator row.
	 */
	const reactionGroups = $derived.by(() => {
		const tierOf = new Map(dataset.reactions.map((r) => [r.blueprintTypeId, r.tier]));
		const groups: { key: string; label: string; slots: number; reactions: PlanResult['reactions'] }[] = [];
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
				group = { key, label: `${step}${type} · from cycle ${r.firstCycle}`, slots: 0, reactions: [] };
				groups.push(group);
			}
			group.slots += r.slots;
			group.reactions.push(r);
		}
		return groups;
	});
	const slotTimeTitle = (s: SlotTime) => {
		const parts = slotParts(s).filter((p) => p.seconds > 0);
		const total = parts.reduce((a, p) => a + p.seconds, 0);
		return `${parts.map((p) => `${p.long} ${formatNumber(slotDays(p.seconds), 3)}`).join(', ')} of ${formatNumber(slotDays(total), 3)} slot-days per cycle`;
	};
	const SLOT_SEGMENT: Record<'yours' | 'auto' | 'idle', string> = {
		yours: 'bg-primary-600 dark:bg-primary-500',
		auto: 'bg-primary-300 text-white/60 dark:bg-primary-700 dark:text-primary-300/50 bg-[image:repeating-linear-gradient(45deg,currentColor_0_2px,transparent_2px_6px)]',
		idle: 'bg-gray-200 text-gray-400 dark:bg-gray-600 dark:text-gray-400 bg-[image:repeating-linear-gradient(-45deg,currentColor_0_1px,transparent_1px_5px)]'
	};

	const runs = (n: number) => `${formatNumber(n)} ${n === 1 ? 'run' : 'runs'}`;
	/** A shared slot's steps in order: each job (reaction, runs, duration), then the idle time left. */
	function sharedSteps(slot: PlanResult['sharedSlots'][number]): string[] {
		const steps = slot.jobs.map(
			(j, i) => `${j.name}${i === 0 ? '' : ':'} ${runs(j.runs)} (${formatDuration(j.seconds)})`
		);
		if (Math.round(slot.idleSeconds) > 0) steps.push(`Idle ${formatDuration(slot.idleSeconds)}`);
		return steps;
	}
	/** Shades of a shared slot's jobs, in run order. */
	const JOB_SHADES = [
		'bg-primary-700 text-white dark:bg-primary-600',
		'bg-primary-400 text-gray-900 dark:bg-primary-400',
		'bg-primary-200 text-gray-900 dark:bg-primary-200',
		'bg-teal-500 text-gray-900 dark:bg-teal-400'
	];

	type Tone = 'profit' | 'plain';
	const cards = $derived.by(() => {
		const isk = (n: number | null) => ({ text: formatIsk(n), title: formatIskFull(n) });
		return [
			{
				label: 'Utilisation',
				text: formatPct(plan.utilisation * 100),
				title: `${formatDuration(plan.slotSecondsBusy)} busy of ${formatDuration(plan.slotsUsed * cycleDays * 86400)} slot time`,
				hint: '',
				value: plan.utilisation,
				tone: 'plain'
			},
			{
				label: 'Recurring / cycle',
				...isk(t.recurringInvestment),
				hint: 'Purchases and job costs of one steady cycle',
				value: t.recurringInvestment,
				tone: 'plain'
			},
			{
				label: 'Initial investment',
				...isk(t.initialInvestment),
				hint: 'Build-up and first steady cycle purchases (minus stock), their job costs and formulas',
				value: t.initialInvestment,
				tone: 'plain'
			},
			{
				label: 'Profit / cycle',
				...isk(t.profitPerCycle),
				hint: '',
				value: t.profitPerCycle,
				tone: 'profit'
			},
			{ label: 'Profit / day', ...isk(t.profitPerDay), hint: '', value: t.profitPerDay, tone: 'profit' },
			{
				label: 'Profit / slot / day',
				...isk(t.profitPerSlotDay),
				hint: 'Profit per cycle ÷ (slots used × cycle days)',
				value: t.profitPerSlotDay,
				tone: 'profit'
			},
			{
				label: 'Margin',
				text: formatPct(t.marginPct),
				title: '',
				hint: '',
				value: t.marginPct,
				tone: 'profit'
			}
		] satisfies {
			label: string;
			text: string;
			title: string;
			hint: string;
			value: number | null;
			tone: Tone;
		}[];
	});

	const toneClass = (tone: Tone, value: number | null) =>
		tone === 'plain' || value === null || value === 0
			? 'text-gray-900 dark:text-white'
			: value > 0
				? 'text-green-600 dark:text-green-400'
				: 'text-red-600 dark:text-red-300';

	const h3 = 'text-sm font-semibold text-gray-800 dark:text-gray-200';
	const table =
		'w-full overflow-hidden rounded-lg border border-gray-200 bg-white text-left text-sm dark:border-gray-700 dark:bg-gray-800';
	const thead = 'bg-gray-100 text-xs text-gray-700 uppercase dark:bg-gray-900 dark:text-gray-400';
	const row =
		'border-t border-gray-200 text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-700';
	const th = 'px-3 py-1.5 text-right whitespace-nowrap';
	const td = 'px-3 py-1 text-right tabular-nums whitespace-nowrap';
</script>

<div class="space-y-4" data-results>
	<dl class="grid grid-cols-2 gap-2 sm:grid-cols-4">
		<div class="rounded-lg bg-white px-3 py-2 dark:bg-gray-700" data-metric="slots">
			<dt class="text-xs font-medium text-gray-600 uppercase dark:text-gray-300">Slots used</dt>
			<dd class="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-2 whitespace-nowrap tabular-nums">
				<span
					class="text-lg font-bold {plan.slotsUsed > totalSlots
						? 'text-red-600 dark:text-red-300'
						: 'text-gray-900 dark:text-white'}"
					data-field="slotsUsed"
				>
					{plan.slotsUsed} / {totalSlots}
				</span>
				<span class="text-xs text-gray-600 dark:text-gray-300" data-field="slotsRemaining">
					{plan.slotsRemaining} remaining
				</span>
			</dd>
			<div class="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-600" aria-hidden="true">
				<div
					class="h-full rounded-full {plan.slotsUsed > totalSlots ? 'bg-red-500' : 'bg-primary-500'}"
					style="width: {usedPct}%"
				></div>
			</div>
		</div>
		{#each cards as card (card.label)}
			<div class="rounded-lg bg-white px-3 py-2 dark:bg-gray-700" data-metric={card.label}>
				<dt
					class="text-xs font-medium whitespace-nowrap text-gray-600 uppercase dark:text-gray-300"
					title={card.hint || undefined}
				>
					{card.label}
				</dt>
				<dd
					class="mt-0.5 text-lg font-bold whitespace-nowrap tabular-nums {toneClass(card.tone, card.value)}"
					title={card.title || undefined}
				>
					{card.text}
				</dd>
				{#if card.label === 'Utilisation' && utilisationSplit}
					<dd
						class="text-[0.6875rem] leading-tight text-gray-600 tabular-nums dark:text-gray-300"
						data-field="utilisationSplit"
					>
						{utilisationSplit}
					</dd>
				{/if}
			</div>
		{/each}
	</dl>

	{#if warnings.length > 0}
		<ul class="space-y-1 text-sm" aria-label="Warnings">
			{#each warnings as w (w.code + w.text)}
				<li
					class="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
					data-warning={w.code}
				>
					{w.text}
				</li>
			{/each}
		</ul>
	{/if}

	<section class="space-y-2" aria-labelledby="plan-reactions">
		<h3 id="plan-reactions" class={h3}>Reactions to run</h3>
		<div class="overflow-x-auto">
			<table class={table}>
				<thead class={thead}>
					<tr>
						<th scope="col" class="px-3 py-1.5">Reaction</th>
						<th scope="col" class={th}>Slots</th>
						<th scope="col" class={th}>Runs / slot</th>
						<th scope="col" class={th}>Duration / slot</th>
						<th
							scope="col"
							class="px-3 py-1.5 whitespace-nowrap"
							title="Slot-days per cycle: your targets{hasAuto ? ' · auto-fill' : ''} · idle"
						>
							Slot time
						</th>
					</tr>
				</thead>
				{#each reactionGroups as group (group.key)}
					<tbody data-plan-group>
						<tr class="border-y border-gray-300 bg-gray-200 dark:border-gray-600 dark:bg-gray-700">
							<th
								scope="rowgroup"
								colspan="5"
								class="px-3 py-1 text-left text-xs font-semibold text-gray-700 uppercase dark:text-gray-200"
							>
								{group.label}
								<span class="ms-1 font-normal text-gray-600 normal-case dark:text-gray-300">
									· {group.slots}
									{group.slots === 1 ? 'slot' : 'slots'}
								</span>
							</th>
						</tr>
						{#each group.reactions as r (r.blueprintTypeId)}
							{const st = $derived(slotTimes.get(r.blueprintTypeId)!)}
							{const occupied = $derived(st.yours + st.auto + st.idle)}
							<tr
								class={row}
								data-plan-reaction={r.blueprintTypeId}
								data-depth={r.depth}
								data-first-cycle={r.firstCycle}
							>
								<td class="px-3 py-1 font-medium whitespace-nowrap" data-field="name">{r.name}</td>
								<td class={td} data-field="slots">{r.slots}</td>
								<td
									class={td}
									title="{runsPerSlotTitle(r.runsPerSlot)}{r.sharedRuns === undefined
										? ''
										: `; the job of ${runs(r.sharedRuns)} shares a slot with another reaction`}"
									data-field="runs"
								>
									{formatRunsPerSlot(r.runsPerSlot)}{r.sharedRuns === undefined ? '' : ' (shared)'}
								</td>
								<td
									class={td}
									title="{formatNumber(Math.max(...r.runsPerSlot))} runs × {formatDuration(r.runTimeSeconds)}"
								>
									{formatDuration(Math.max(...r.runsPerSlot) * r.runTimeSeconds)}
								</td>
								<td class="px-3 py-1 whitespace-nowrap" title={slotTimeTitle(st)} data-field="slotTime">
									<span class="flex items-center gap-2">
										<span
											class="flex h-2.5 w-16 shrink-0 overflow-hidden rounded-sm bg-gray-100 dark:bg-gray-700"
											aria-hidden="true"
										>
											{#each slotParts(st) as part (part.key)}
												{#if part.seconds > 0 && occupied > 0}
													<span
														class="h-full {SLOT_SEGMENT[part.key]}"
														style="width: {(part.seconds / occupied) * 100}%"
														data-part={part.key}
													></span>
												{/if}
											{/each}
										</span>
										<span
											class="text-xs text-gray-600 tabular-nums dark:text-gray-300"
											data-field="slotTimeText"
										>
											{slotTimeText(st)}
										</span>
									</span>
								</td>
							</tr>
						{/each}
					</tbody>
				{/each}
			</table>
		</div>
		<p
			class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-300"
			data-slot-legend
		>
			<span>Slot time per cycle, in slot-days:</span>
			<span class="inline-flex items-center gap-1">
				<span class="inline-block h-2.5 w-4 rounded-sm {SLOT_SEGMENT.yours}" aria-hidden="true"></span>your
				targets
			</span>
			{#if hasAuto}
				<span class="inline-flex items-center gap-1">
					<span class="inline-block h-2.5 w-4 rounded-sm {SLOT_SEGMENT.auto}" aria-hidden="true"
					></span>auto-fill
				</span>
			{/if}
			<span class="inline-flex items-center gap-1">
				<span class="inline-block h-2.5 w-4 rounded-sm {SLOT_SEGMENT.idle}" aria-hidden="true"></span>idle
			</span>
		</p>

		{#if unrefinedRoutes.length > 0}
			<InfoNote name="unrefined-routes">
				<h3 class="font-semibold">Unrefined routes</h3>
				<p class="mt-0.5">
					These intermediates are made by their Unrefined reaction and reprocessing; the material flow below
					shows where the reprocessing byproducts go.
				</p>
				<ul class="mt-1 space-y-0.5">
					{#each unrefinedRoutes as route (route.id)}
						<li data-unrefined-route={route.id}>
							{route.replaces.join(', ')} <span role="img" aria-label="replaced by">→</span>
							<span class="font-medium">{route.name}</span>
							{#if route.step0}
								<span class="text-blue-700 dark:text-blue-300">· runs once in step 0</span>
							{/if}
						</li>
					{/each}
				</ul>
			</InfoNote>
		{/if}

		<ol class="space-y-1 text-sm" aria-label="Phases" data-phases>
			{#each plan.phases as phase (phase.cycle)}
				<li
					class="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-2"
					data-phase={phase.label}
					title={phase.blueprintTypeIds.map((id) => reactionNames.get(id)).join(', ')}
				>
					<span class="text-gray-600 dark:text-gray-300">
						{phase.label === 'step_0'
							? 'Step 0'
							: `Cycle ${phase.cycle}${phase.label === 'steady' ? '+' : ''}`}
					</span>
					<span class="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-600" aria-hidden="true">
						<span
							class="block h-full rounded-full {phase.label === 'steady' ? 'bg-primary-500' : 'bg-amber-500'}"
							style="width: {Math.min(100, (phase.slots / phaseScale) * 100)}%"
						></span>
					</span>
					<span class="whitespace-nowrap tabular-nums">
						<span class="font-medium text-gray-900 dark:text-gray-100">{phase.slots}</span>
						{phase.slots === 1 ? 'slot' : 'slots'} ·
						<span class="text-gray-600 dark:text-gray-300">
							{phase.label === 'steady' ? 'steady' : phase.label === 'step_0' ? 'once' : 'build-up'}
						</span>
					</span>
				</li>
			{/each}
		</ol>
	</section>

	{#if plan.sharedSlots.length > 0}
		<section class="space-y-2" aria-labelledby="plan-shared-slots" data-shared-slots>
			<h3 id="plan-shared-slots" class={h3}>Shared slots</h3>
			<p class="text-sm text-gray-600 dark:text-gray-300">
				These slots run more than one reaction in a cycle: start the first job, and when it ends change the
				slot to the next one. The order is safe across slots: every job uses materials made in the cycle
				before, and every job ends within its cycle.
			</p>
			<ol class="space-y-2">
				{#each plan.sharedSlots as slot, i (i)}
					<li class="rounded-lg bg-white p-3 dark:bg-gray-700" data-shared-slot>
						<div
							class="flex h-7 overflow-hidden rounded-md bg-gray-100 text-xs font-medium dark:bg-gray-600"
							aria-hidden="true"
						>
							{#each slot.jobs as job, j (j)}
								<div
									class="flex min-w-0 shrink-0 items-center gap-1 px-1 {JOB_SHADES[
										j % JOB_SHADES.length
									]} {j > 0 ? 'border-l-2 border-white dark:border-gray-700' : ''}"
									style="width: {Math.min(100, (job.seconds / cycleSeconds) * 100)}%"
									title="{job.name}: {runs(job.runs)}, {formatDuration(job.seconds)}"
									data-job={job.blueprintTypeId}
								>
									<img
										src={blueprintIconUrl(job.blueprintTypeId)}
										alt=""
										width="16"
										height="16"
										loading="lazy"
										class="shrink-0 rounded-sm"
									/>
									<span class="truncate">{job.name}</span>
								</div>
							{/each}
							{#if Math.round(slot.idleSeconds) > 0}
								<div
									class="min-w-0 flex-1 border-l-2 border-white bg-[image:repeating-linear-gradient(-45deg,currentColor_0_1px,transparent_1px_5px)] text-gray-300 dark:border-gray-700 dark:text-gray-400"
									title="Idle {formatDuration(slot.idleSeconds)}"
								></div>
							{/if}
						</div>
						<p
							class="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-gray-800 dark:text-gray-200"
							data-field="instruction"
						>
							{#each sharedSteps(slot) as step, s (s)}
								{#if s > 0}
									<span class="text-primary-600 dark:text-primary-400 font-semibold" aria-hidden="true">
										→
									</span><span class="sr-only">then</span>
								{/if}
								<span class="whitespace-nowrap">{step}</span>
							{/each}
						</p>
					</li>
				{/each}
			</ol>
		</section>
	{/if}

	{#if plan.reactions.length > 0}
		<section class="space-y-2" aria-labelledby="plan-flow" data-plan-flow>
			<h3 id="plan-flow" class={h3}>Material flow</h3>
			<p class="text-sm text-gray-600 dark:text-gray-300">
				One steady cycle: what every reaction consumes and where it comes from.
				{#if plan.reactions.some((r) => r.reprocess)}
					Green arrows run from each unrefined reaction back to the raw material its reprocessing also yields;
					that amount is reused the next cycle instead of bought.
				{/if}
			</p>
			<FlowDiagram
				layout={layoutPlanFlow(plan, fuelTypeIds)}
				title="Material flow of the plan"
				scope="plan"
			/>
		</section>
	{/if}

	<section class="space-y-1">
		<LineItemsTable
			title="Shopping list per cycle"
			items={plan.purchasesPerCycle}
			emptyText="Nothing to buy."
			sources={false}
		/>
		<MultibuyButton text={lineItemsMultibuy(plan.purchasesPerCycle)} />
	</section>

	<section class="space-y-2" aria-labelledby="plan-startup" data-plan-startup>
		<h3 id="plan-startup" class={h3}>Start-up purchases, minus stock</h3>
		<StartupNote startup={plan.startup} names={reactionNames} />
		{#each plan.phases as phase (phase.cycle)}
			<div class="space-y-1" data-startup-phase={phase.cycle}>
				<LineItemsTable
					title={phase.label === 'steady' ? `Cycle ${phase.cycle}, first steady cycle` : phaseTitle(phase)}
					items={phase.purchases}
					level={4}
					emptyText="Nothing to buy: stock or earlier reprocessing covers it."
					sources={false}
				/>
				<MultibuyButton text={lineItemsMultibuy(phase.purchases)} />
			</div>
		{/each}
	</section>

	<section class="space-y-2" aria-labelledby="plan-shopping" data-plan-shopping>
		<h3 id="plan-shopping" class={h3}>
			Shopping list for {horizon.cycles}
			{horizon.cycles === 1 ? 'cycle' : 'cycles'}
		</h3>
		<div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-700 dark:text-gray-200">
			<label class="flex items-center gap-2">
				Cycles
				<input
					type="number"
					min="1"
					max={PLAN_MAX_HORIZON_CYCLES}
					step="1"
					class="focus:border-primary-500 focus:ring-primary-500 h-8 w-20 rounded-md border border-gray-300 bg-gray-50 px-2 py-1 text-sm text-gray-900 tabular-nums dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
					value={horizon.cycles}
					onchange={(e) => setCycles(e.currentTarget)}
					data-field="shoppingCycles"
				/>
			</label>
			{#if hasStock}
				<label class="flex items-center gap-2">
					<input
						type="checkbox"
						class="text-primary-600 focus:ring-primary-500 h-4 w-4 rounded border-gray-300 dark:border-gray-600 dark:bg-gray-800"
						checked={useStock}
						onchange={(e) => onusestock?.(e.currentTarget.checked)}
						data-field="shoppingUseStock"
					/>
					Subtract my stock
				</label>
			{/if}
		</div>
		<p class="text-xs text-gray-500 dark:text-gray-400" data-shopping-note>
			{horizonNote}
			{#if hasStock && useStock}
				Your stock is subtracted across all of them; intermediates you hold replace runs of the reactions that
				make them, and those runs' inputs.
			{/if}
		</p>
		<LineItemsTable
			title={hasStock && useStock ? 'Purchases, minus stock' : 'Purchases'}
			items={horizon.purchases}
			level={4}
			emptyText="Nothing to buy: stock or earlier reprocessing covers it."
			sources={false}
		/>
		<div class="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-sm" data-shopping-totals>
			<span class="text-gray-600 dark:text-gray-300">
				Purchases: <strong
					class="text-gray-900 tabular-nums dark:text-white"
					title={formatIskFull(horizonCost)}
					data-field="shoppingTotal"
				>
					{formatIsk(horizonCost)}
				</strong>
			</span>
			<span class="text-gray-600 dark:text-gray-300">
				Job costs: <strong
					class="text-gray-900 tabular-nums dark:text-white"
					title={formatIskFull(horizon.jobCost)}
					data-field="shoppingJobCost"
				>
					{formatIsk(horizon.jobCost)}
				</strong>
			</span>
			<MultibuyButton text={lineItemsMultibuy(horizon.purchases)} />
		</div>
	</section>

	{#if marketRows.length > 0}
		<section class="space-y-1" aria-labelledby="plan-market">
			<h3 id="plan-market" class={h3}>
				Market availability{inputMarket ? ` at ${inputMarket.name}` : ''}
			</h3>
			<div class="overflow-x-auto">
				<table class={table}>
					<thead class={thead}>
						<tr>
							<th scope="col" class="px-3 py-1.5">Item</th>
							<th scope="col" class={th}>Needed per cycle</th>
							<th scope="col" class={th} title="Units listed for sale at the input hub">Listed</th>
							{#if showFallback}
								<th scope="col" class={th}>From {inputMarket?.fallbackName ?? 'fallback'}</th>
							{/if}
							<th
								scope="col"
								class={th}
								title="Needed per cycle ÷ units traded in the region over one cycle (30-day average)"
							>
								Share of region volume
							</th>
						</tr>
					</thead>
					<tbody>
						{#each marketRows as p (p.typeId)}
							{const market = $derived(purchaseVolumes[p.typeId])}
							{const listed = $derived(p.availableAtInputHub ?? null)}
							{const high = $derived(
								p.dailyVolumeSharePct !== null && p.dailyVolumeSharePct > VOLUME_WARNING_PCT
							)}
							<tr class={row} data-purchase={p.typeId}>
								<td class="px-3 py-1">
									<span class="flex items-center gap-2 whitespace-nowrap">
										<img
											src={typeIconUrl(p.typeId)}
											alt=""
											width="20"
											height="20"
											loading="lazy"
											class="h-5 w-5 rounded"
										/>
										{p.name}
									</span>
								</td>
								<td class={td} data-field="needed">{formatNumber(p.quantity)}</td>
								<td
									class="{td} {listed !== null && listed < p.quantity
										? 'text-amber-700 dark:text-amber-400'
										: ''}"
									data-field="listed"
								>
									{listed === null ? 'n/a' : formatNumber(listed)}
								</td>
								{#if showFallback}
									<td class={td} data-field="fallback">
										{fallbackQty(p) > 0 ? formatNumber(fallbackQty(p)) : 'n/a'}
									</td>
								{/if}
								<td
									class="{td} {high ? 'font-semibold text-red-600 dark:text-red-300' : ''}"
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

	<section class="space-y-1" aria-labelledby="plan-formulas">
		<h3 id="plan-formulas" class={h3}>Formulas to buy</h3>
		{#if plan.formulasToBuy.length === 0}
			<p class="text-sm text-gray-500 dark:text-gray-400">You own every formula this plan needs.</p>
		{:else}
			<div class="overflow-x-auto">
				<table class={table}>
					<thead class={thead}>
						<tr>
							<th scope="col" class="px-3 py-1.5">Formula</th>
							<th scope="col" class={th}>Count</th>
							<th scope="col" class={th}>Unit price</th>
							<th scope="col" class={th}>Total</th>
						</tr>
					</thead>
					<tbody>
						{#each plan.formulasToBuy as f (f.blueprintTypeId)}
							<tr class={row} data-formula={f.blueprintTypeId}>
								<td class="px-3 py-1">
									<span class="flex items-center gap-2 whitespace-nowrap">
										<img
											src={blueprintIconUrl(f.blueprintTypeId)}
											alt=""
											width="20"
											height="20"
											loading="lazy"
											class="h-5 w-5 rounded"
										/>
										{formulaNames[f.blueprintTypeId] ?? f.blueprintTypeId}
									</span>
								</td>
								<td class={td}>{f.count}</td>
								<td class={td} title={formatIskFull(f.unitPrice)}>{formatIsk(f.unitPrice)}</td>
								<td class={td} title={formatIskFull(f.unitPrice === null ? null : f.unitPrice * f.count)}>
									{formatIsk(f.unitPrice === null ? null : f.unitPrice * f.count)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>

	<section class="space-y-1" aria-labelledby="plan-outputs">
		<h3 id="plan-outputs" class={h3}>Outputs per cycle</h3>
		<div class="overflow-x-auto">
			<table class={table}>
				<thead class={thead}>
					<tr>
						<th scope="col" class="px-3 py-1.5">Product</th>
						<th scope="col" class={th}>Per cycle</th>
						<th scope="col" class={th} title="Per cycle ÷ {days} cycle days">Sold / day</th>
						<th scope="col" class={th} title="30-day average units traded per day in the output hub's region">
							Region daily volume
						</th>
						<th scope="col" class={th} title="Sold per day ÷ region daily volume">Share</th>
						<th scope="col" class={th}>Value</th>
						<th scope="col" class={th} title="After broker fees, sales tax and shipping">Net</th>
					</tr>
				</thead>
				<tbody>
					{#each plan.outputsPerCycle as o (o.typeId)}
						{const auto = $derived(autoFilled.get(o.typeId))}
						{const high = $derived(
							o.dailyVolumeSharePct !== null && o.dailyVolumeSharePct > VOLUME_WARNING_PCT
						)}
						{const market = $derived(volumes[o.typeId])}
						<tr class={row} data-output={o.typeId}>
							<td class="px-3 py-1">
								<span class="flex items-center gap-2 whitespace-nowrap">
									<img
										src={typeIconUrl(o.typeId)}
										alt=""
										width="20"
										height="20"
										loading="lazy"
										class="h-5 w-5 rounded"
									/>
									{o.name}
								</span>
							</td>
							<td class={td} data-field="perCycle">
								{formatNumber(o.quantity)}
								{#if o.requested !== undefined && o.requested !== o.quantity}
									<span
										class="block text-xs text-gray-500 dark:text-gray-400"
										title="Units your Qty / cycle targets asked for; the rest of the last run is sold with them"
										data-field="requested"
									>
										asked {formatNumber(o.requested)}
									</span>
								{/if}
								{#if auto}
									<span
										class="block text-xs text-gray-500 dark:text-gray-400"
										title="Added by auto-fill (idle slots and slot time); net {formatIskFull(auto.value)}"
										data-field="autoFilled"
									>
										Auto-fill +{formatNumber(auto.units)}
									</span>
								{/if}
							</td>
							<td class={td} data-field="perDay">{formatNumber(o.quantity / cycleDays)}</td>
							<td class={td} data-field="regionVolume">
								{market?.volume ? formatNumber(market.volume) : 'n/a'}
								{#if market}<span class="ms-1 text-xs text-gray-500 dark:text-gray-400">
										{market.regionName}
									</span>{/if}
							</td>
							<td
								class="{td} {high ? 'font-semibold text-red-600 dark:text-red-300' : ''}"
								data-field="volumeShare"
								title={o.dailyVolumeSharePct === null ? 'No volume data for this region' : undefined}
							>
								{formatPct(o.dailyVolumeSharePct)}
							</td>
							<td class={td} title={formatIskFull(o.unitPrice === null ? null : o.total)}>
								{o.unitPrice === null ? 'n/a' : formatIsk(o.total)}
							</td>
							<td class={td} title={formatIskFull(o.total - o.fees - o.shipping)}>
								{o.unitPrice === null ? 'n/a' : formatIsk(o.total - o.fees - o.shipping)}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	{#if plan.surplusPerCycle.length > 0}
		<LineItemsTable title="Surplus per cycle" items={plan.surplusPerCycle} costs={false} volume={false} />
	{/if}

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
