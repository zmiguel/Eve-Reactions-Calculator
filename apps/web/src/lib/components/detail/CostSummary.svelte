<script lang="ts">
	import type { ReactionResult } from '@reactions/engine';
	import {
		formatDuration,
		formatIsk,
		formatIskFull,
		formatNumber,
		formatPct,
		toneClass
	} from '#lib/format.js';
	import type { ProductionStep } from './steps';

	interface Props {
		result: Pick<ReactionResult, 'totals' | 'jobCost' | 'inputs' | 'outputs' | 'runs' | 'allocation'>;
		steps: ProductionStep[];
	}

	let { result, steps }: Props = $props();

	interface Row {
		key: string;
		label: string;
		text: string;
		title?: string;
		strong?: boolean;
		tone?: number | null;
	}
	/** The whole calculation as a receipt: cost build-up, sale and slot time; zero shipping rows are left out. */
	const columns = $derived.by<{ title: string; rows: Row[] }[]>(() => {
		const t = result.totals;
		const j = result.jobCost;
		const unpricedInputs = result.inputs.some((i) => i.unitPrice === null);
		const unpricedOutputs = result.outputs.some((o) => o.unitPrice === null);
		const a = result.allocation;
		// Optimal slots: one job per slot.
		const jobs = steps.reduce(
			(acc, s) => acc + s.jobs.reduce((n, { node }) => n + (node.runsPerSlot?.length ?? 1), 0),
			0
		);
		const isk = (n: number | null) => ({ text: formatIsk(n), title: formatIskFull(n) });
		return [
			{
				title: 'Costs',
				rows: [
					{ key: 'inputCost', label: 'Purchases', ...isk(unpricedInputs ? null : t.inputCost) },
					{ key: 'inputFees', label: 'Broker fees', ...isk(unpricedInputs ? null : t.inputFees) },
					...(t.inputShipping === 0
						? []
						: [{ key: 'inputShipping', label: 'Input shipping', ...isk(t.inputShipping) }]),
					{
						key: 'jobCost',
						label: 'Job cost',
						text: formatIsk(t.jobCost),
						title: `System ${formatIskFull(j.systemCost)} + facility tax ${formatIskFull(j.facilityTax)} + SCC ${formatIskFull(j.scc)}`
					},
					{ key: 'totalCost', label: 'Total cost', ...isk(unpricedInputs ? null : t.totalCost), strong: true }
				]
			},
			{
				title: 'Sale',
				rows: [
					{ key: 'outputValue', label: 'Output value', ...isk(unpricedOutputs ? null : t.outputValue) },
					{
						key: 'outputFees',
						label: 'Sales tax & broker fees',
						...isk(unpricedOutputs ? null : t.outputFees)
					},
					...(t.outputShipping === 0
						? []
						: [{ key: 'outputShipping', label: 'Output shipping', ...isk(t.outputShipping) }]),
					{ key: 'profit', label: 'Profit', ...isk(t.profit), strong: true, tone: t.profit }
				]
			},
			{
				title: 'Slot time',
				rows: [
					{
						key: 'jobs',
						label: steps.length > 1 ? `Jobs (${steps.length} steps)` : 'Jobs',
						text: formatNumber(jobs)
					},
					a
						? {
								key: 'slotTime',
								label: `Slot time (${a.slotsUsed} slots × ${a.cycleDays} d)`,
								text: formatDuration(a.slotsUsed * a.cycleDays * 86400),
								title: `${formatDuration(t.slotSeconds)} busy (${formatPct(a.utilisation * 100)})`
							}
						: {
								key: 'slotTime',
								label: 'Total slot time',
								text: formatDuration(t.slotSeconds),
								title: `${formatNumber(t.slotSeconds / 86400, 2)} slot-days`
							},
					{
						key: 'profitPerRun',
						label: `Profit / run (${formatNumber(result.runs)} runs)`,
						...isk(t.profitPerRun),
						tone: t.profitPerRun
					}
				]
			}
		];
	});
</script>

<section class="card @container p-5 pb-4 text-sm" aria-labelledby="summary-title">
	<h2 id="summary-title" class="title-3">Costs and sale</h2>
	<!-- A receipt; with the room of the widest screens, its three parts side by side. -->
	<div class="mt-2 grid divide-line @max-3xl:divide-y @3xl:mt-3 @3xl:grid-cols-3 @3xl:divide-x" data-summary>
		{#each columns as column (column.title)}
			<section
				aria-label={column.title}
				class="py-2.5 first:pt-0 last:pb-0 @3xl:px-6 @3xl:py-0 @3xl:first:ps-0 @3xl:last:pe-0"
			>
				<dl class="space-y-1 @3xl:space-y-2.5">
					<!-- By label: one that changes (the number of steps) is a new row, also on a translated page. -->
					{#each column.rows as row (row.label)}
						<div class="flex justify-between gap-4">
							<dt class={row.strong ? 'font-medium text-ink' : 'text-muted'}>{row.label}</dt>
							<dd
								class={[
									'tabular-nums',
									row.strong && 'font-semibold',
									(row.tone !== undefined && toneClass(row.tone)) || 'text-ink'
								]}
								title={row.title || undefined}
								translate="no"
								data-summary-field={row.key}
							>
								{row.text}
							</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/each}
	</div>
</section>
