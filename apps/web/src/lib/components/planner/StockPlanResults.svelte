<script lang="ts">
	import type { Dataset, LineItem, PlanItem, StockPlan } from '@reactions/engine';
	import type { InputMarket } from '#lib/planner/plan.js';
	import CopyName from '#lib/components/CopyName.svelte';
	import InfoNote from '#lib/components/InfoNote.svelte';
	import LineItemsTable from '#lib/components/detail/LineItemsTable.svelte';
	import MultibuyButton from '#lib/components/detail/MultibuyButton.svelte';
	import {
		formatIsk,
		formatIskFull,
		formatNumber,
		formatRunsPerSlot,
		runsPerSlotTitle,
		toneClass
	} from '#lib/format.js';
	import { lineItemsMultibuy } from '#lib/multibuy.js';
	import { groupByRole } from '#lib/inventory/groups.js';
	import { PLAN_WARNING_TEXT } from '#lib/planner/warnings.js';
	import { typeIconUrl } from '#lib/site.js';
	import FormulasTable from './FormulasTable.svelte';
	import GroupedItemsTable from './GroupedItemsTable.svelte';
	import PlanSummary, { type Metric } from './PlanSummary.svelte';

	interface Props {
		plan: StockPlan;
		/** The search is done (`false` while a better plan may still replace this one). */
		final?: boolean;
		/** Item roles (fuel, raw, intermediate, product) group the item lists. */
		dataset: Dataset;
		totalSlots: number;
		/** "Allow formulas I don't own": formulas to buy are listed. */
		allowUnownedFormulas: boolean;
		/** Profile warnings from the load (`HUB_UNAVAILABLE`, …). */
		profileWarnings?: string[];
		/** Input and fallback hub shared by every profile; `null` when profiles differ. */
		inputMarket?: InputMarket | null;
	}

	let {
		plan,
		final = true,
		dataset,
		totalSlots,
		allowUnownedFormulas,
		profileWarnings = [],
		inputMarket = null
	}: Props = $props();

	const t = $derived(plan.totals);
	const showFormulas = $derived(allowUnownedFormulas && plan.formulasToBuy.length > 0);
	/** What the plan buys, for the note above the lists. */
	const listedBelow = $derived(
		[plan.fuelToBuy.length > 0 && 'fuel blocks', showFormulas && 'formulas'].filter(Boolean).join(' and ')
	);

	const warnings = $derived.by(() => {
		const list: { code: string; text: string }[] = [];
		for (const code of new Set([...plan.warnings, ...profileWarnings]))
			list.push({
				code,
				text:
					code === 'UNPRICED_STOCK'
						? `No market price (valued at 0, used only when a reaction needs them): ${groupByRole(
								dataset,
								plan.unpricedStock
							)
								.map((g) => `${g.title}: ${g.items.map((i) => i.name).join(', ')}`)
								.join('; ')}.`
						: code === 'INPUT_VOLUME_SHORT'
							? `${inputMarket?.name ?? 'The input hub'} lists fewer fuel blocks than needed. The rest is priced at ${inputMarket?.fallbackName ?? 'the fallback hub'}.`
							: code === 'UNPRICED_FUEL'
								? `Some fuel blocks to buy have no price at ${inputMarket?.fallbackName ?? 'the fallback hub'}. The fuel cost leaves them out, so value added is too high.`
								: (PLAN_WARNING_TEXT[code] ?? code)
			});
		return list;
	});

	/** What a reaction makes, by blueprint type id. */
	const products = $derived(new Map(dataset.reactions.map((r) => [r.blueprintTypeId, r.product.typeId])));

	/** Every item of `lists` summed per type, in first-seen order. */
	function sumItems(lists: readonly (readonly PlanItem[])[]): PlanItem[] {
		const items: PlanItem[] = [];
		for (const item of lists.flat()) {
			const seen = items.find((i) => i.typeId === item.typeId);
			if (seen) seen.quantity += item.quantity;
			else items.push({ typeId: item.typeId, name: item.name, quantity: item.quantity });
		}
		return items;
	}
	const consumed = $derived(sumItems(plan.cycles.map((c) => c.consumed)));
	const produced = $derived(sumItems(plan.cycles.map((c) => c.produced)));
	/** Cycles up to the last one with jobs; later ones are not needed and are not shown. */
	const shownCycles = $derived.by(() => {
		let last = plan.cycles.length;
		while (last > 0 && plan.cycles[last - 1].jobs.length === 0) last--;
		return plan.cycles.slice(0, last);
	});

	const isk = (n: number | null) => ({ text: formatIsk(n), title: formatIskFull(n) });
	const lead: Metric = $derived({
		label: 'Value added',
		...isk(t.valueAdded),
		hint: 'Value produced minus value consumed, fuel, job costs and formulas',
		tone: toneClass(t.valueAdded)
	});
	const results: Metric[] = $derived([
		{
			label: 'Profit / slot / day',
			...isk(t.profitPerSlotDay),
			hint: 'Value added ÷ (slots used × cycle days, summed over the cycles)',
			tone: toneClass(t.profitPerSlotDay)
		}
	]);
	/** The value of the products split into what they cost and what is added. */
	const balance = $derived({
		output: t.valueProduced,
		caption: 'value produced',
		shares: [
			{
				part: 'inputs' as const,
				label: 'Value consumed',
				value: t.valueConsumed,
				hint: 'net sale value of the stock and products the jobs use'
			},
			{ part: 'job' as const, label: 'Job costs', value: t.jobCost },
			{ part: 'fuel' as const, label: 'Fuel cost', value: t.fuelCost, hint: 'fuel blocks to buy' },
			...(t.formulaCost > 0
				? [
						{
							part: 'formulas' as const,
							label: 'Formulas to buy',
							value: t.formulaCost,
							hint: 'bought once, then yours'
						}
					]
				: []),
			{ part: 'rest' as const, label: 'Value added', value: t.valueAdded }
		]
	});
	/** Hidden in a narrow card; under the row's name instead. */
	const wide = '@max-lg:hidden';
</script>

<div class="space-y-6" data-stock-results>
	<div class="space-y-2">
		<PlanSummary {lead} {results} {balance} />

		{#if final && !plan.optimal}
			<InfoNote name="not-optimal">
				This is the best plan found within the search's time limit. A better one may exist.
			</InfoNote>
		{/if}

		{#if warnings.length > 0}
			<ul class="note tone-warn space-y-0.5 px-3 py-1.5 text-[0.8125rem]" aria-label="Warnings">
				{#each warnings as w (w.code + w.text)}
					<li data-warning={w.code}>{w.text}</li>
				{/each}
			</ul>
		{/if}
	</div>

	<div class="grid grid-cols-[minmax(0,1fr)] items-start gap-x-5 gap-y-6 @5xl:grid-cols-2">
		<section class="space-y-2" aria-labelledby="stock-jobs">
			<div class="flex flex-wrap items-baseline gap-x-4">
				<h2 id="stock-jobs" class="title-2">Jobs per cycle</h2>
				{#if shownCycles.length < plan.cycles.length}
					<p class="text-[0.8125rem] text-muted" data-stock-cycles-needed>
						{#key `${shownCycles.length}/${plan.cycles.length}`}
							<span>
								No further cycles are needed. Everything is done by cycle {shownCycles.length} of the {plan
									.cycles.length} chosen.
							</span>
						{/key}
					</p>
				{/if}
			</div>
			<div class="@container card overflow-hidden">
				<div class="overflow-x-auto">
					<table class="data-table">
						<thead>
							<tr>
								<th scope="col" class="name">Reaction</th>
								<th scope="col" class="num">Slots</th>
								<th scope="col" class={['num', wide]}>Runs / slot</th>
								<th scope="col" class={['num', wide]}>Runs</th>
								<th scope="col" class="num">Job cost</th>
							</tr>
						</thead>
						{#each shownCycles as cycle (cycle.cycle)}
							<tbody data-stock-cycle={cycle.cycle}>
								<tr class="border-t border-line bg-raised/50">
									<th scope="rowgroup" colspan="5" class="py-0.5! text-xs font-medium text-ink-2">
										Cycle {cycle.cycle}
										<span class="font-normal text-muted">
											· <span translate="no" data-field="slotsUsed">
												{formatNumber(cycle.slotsUsed)} / {formatNumber(totalSlots)} slots · job costs
												{formatIsk(cycle.jobCost)}
											</span>
										</span>
									</th>
								</tr>
								{#each cycle.jobs as job (job.blueprintTypeId)}
									<tr translate="no" data-stock-job={job.blueprintTypeId}>
										<th scope="row" class="name">
											<span class="flex items-center gap-2">
												<img
													src={typeIconUrl(products.get(job.blueprintTypeId)!)}
													alt=""
													width="20"
													height="20"
													loading="lazy"
													class="h-5 w-5 rounded"
												/>
												<span class="min-w-0">
													<span class="flex items-center font-medium text-ink">
														<span class="@lg:truncate" title={job.name} data-field="name">{job.name}</span>
														<!-- Lies over the cell padding: no taller row, no wrapped name. -->
														<CopyName name={job.name} overlay />
													</span>
													<!-- Narrow: the hidden columns, under the name. -->
													<span class="block text-xs text-muted tabular-nums @lg:hidden">
														{formatRunsPerSlot(job.runsPerSlot)}
														{Math.max(...job.runsPerSlot) === 1 ? 'run' : 'runs'} / slot
													</span>
												</span>
											</span>
										</th>
										<td class="num font-medium text-ink" data-field="slots">{formatNumber(job.slots)}</td>
										<td class={['num', wide]} title={runsPerSlotTitle(job.runsPerSlot)} data-field="runs">
											{formatRunsPerSlot(job.runsPerSlot)}
										</td>
										<td class={['num', wide]}>{formatNumber(job.runs)}</td>
										<td class="num" title={formatIskFull(job.jobCost)}>{formatIsk(job.jobCost)}</td>
									</tr>
								{:else}
									<tr>
										<td colspan="5" class="text-muted">No jobs this cycle.</td>
									</tr>
								{/each}
							</tbody>
						{/each}
					</table>
				</div>
			</div>
		</section>

		<div class="space-y-6">
			<section class="space-y-2" aria-labelledby="stock-fuel" data-stock-fuel>
				<div>
					<h2 id="stock-fuel" class="title-2">Fuel blocks to buy</h2>
					<p class="mt-0.5 text-[0.8125rem] text-muted" data-stock-note>
						{#key listedBelow}
							<span>
								Nothing else is bought. The jobs use your stock and the products of earlier cycles{listedBelow
									? `, plus the ${listedBelow} listed below`
									: ''}. Job costs are paid as each job starts.
							</span>
						{/key}
					</p>
				</div>
				{#if plan.fuelToBuy.length === 0}
					<p class="card px-3 py-2 text-[0.8125rem] text-ink-2">
						No fuel blocks to buy. Your stock covers every cycle.
					</p>
				{:else}
					{#if shownCycles.length > 1}
						<div class="card overflow-hidden" data-stock-fuel-all>
							{@render fuel('All cycles', plan.fuelToBuy)}
						</div>
					{/if}
					<div class="card divide-y divide-line overflow-hidden">
						{#each shownCycles as cycle (cycle.cycle)}
							<div data-stock-fuel-cycle={cycle.cycle}>
								{@render fuel(`Cycle ${cycle.cycle}`, cycle.fuel)}
							</div>
						{/each}
					</div>
				{/if}
			</section>

			{#if showFormulas}
				<section class="space-y-2" aria-labelledby="stock-formulas" data-stock-formulas>
					<h2 id="stock-formulas" class="title-2">Formulas to buy</h2>
					<div class="@container card overflow-hidden">
						<FormulasTable formulas={plan.formulasToBuy} />
					</div>
				</section>
			{/if}
		</div>
	</div>

	<section class="space-y-2" aria-labelledby="stock-materials">
		<h2 id="stock-materials" class="title-2">Materials</h2>
		<div class="grid items-start gap-x-5 gap-y-4 @2xl:grid-cols-2">
			<div class="space-y-4">
				<GroupedItemsTable
					id="stock-consumed"
					title="Consumed"
					items={consumed}
					{dataset}
					marker="stock-consumed"
				/>
				<GroupedItemsTable
					id="stock-produced"
					title="Produced"
					items={produced}
					{dataset}
					marker="stock-produced"
				/>
			</div>
			{#if plan.leftover.length > 0}
				<GroupedItemsTable
					id="stock-leftover"
					title="Held at the end"
					items={plan.leftover}
					{dataset}
					marker="stock-leftover"
				/>
			{/if}
		</div>
	</section>
</div>

{#snippet fuel(title: string, items: LineItem[])}
	<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3 py-1.5">
		<h3 class="title-3">{title}</h3>
		{#if items.length === 0}
			<p class="text-[0.8125rem] text-muted">No fuel blocks to buy this cycle.</p>
		{:else}
			<MultibuyButton text={lineItemsMultibuy(items)} />
		{/if}
	</div>
	{#if items.length > 0}
		<div class="border-t border-line">
			<LineItemsTable {title} {items} hideTitle sources={false} />
		</div>
	{/if}
{/snippet}
