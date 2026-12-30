<script lang="ts" module>
	import type { InputSourceKind } from '#lib/profits/types.js';

	/** Names and colours of the input sources, in the order they are listed. Striped: only an estimate. */
	export const INPUT_SOURCE: Record<InputSourceKind, { label: string; color: string }> = {
		transaction: { label: 'Market purchases', color: 'bg-share-input' },
		contract: { label: 'Contracts', color: 'bg-share-contract' },
		manual: { label: 'Entered purchases', color: 'bg-share-manual' },
		job: { label: 'Made by your jobs', color: 'bg-gain' },
		market: {
			label: 'Market estimate (no purchase record)',
			color: 'bg-[image:repeating-linear-gradient(45deg,var(--color-warn-fill)_0_3px,transparent_3px_5px)]'
		},
		correction: { label: 'Your corrections', color: 'bg-share-correction' }
	};
</script>

<script lang="ts">
	import { chartColors } from '#lib/charts.js';
	import { formatIsk, formatIskFull, formatPct } from '#lib/format.js';
	import type { OverviewCharts } from '#lib/profits/types.js';
	import { bucketTitle, timelineOptions } from './chart-options.js';
	import ChartFigure, { type LoadChart } from './ChartFigure.svelte';

	let { charts, loadChart }: { charts: OverviewCharts; loadChart?: LoadChart } = $props();

	const timeline = $derived(charts.timeline);
	const hasMoney = $derived(
		timeline.some((p) => p.salesIncome !== 0 || p.purchases !== 0 || p.jobCosts !== 0)
	);
	const inputTotal = $derived(charts.inputSources.reduce((s, x) => s + x.cost, 0));
</script>

<div class="space-y-4">
	<ChartFigure
		key="money"
		title="Money in and out"
		hint="Sales income above the line, what you paid for purchases and job costs below it."
		empty={hasMoney ? null : 'No sales, purchases or job costs in this period.'}
		height="clamp(15.5rem, 30cqi, 20.5rem)"
		{loadChart}
		class="card p-4"
		options={(dark, width, height) => {
			const c = chartColors(dark);
			return {
				...timelineOptions(charts, dark, width, 'bar', height, true),
				series: [
					{ name: 'Sales income', data: timeline.map((p) => p.salesIncome) },
					// `0 -` instead of `-`: no `-0 ISK` in the tooltip.
					{ name: 'Purchases', data: timeline.map((p) => 0 - p.purchases) },
					{ name: 'Job costs', data: timeline.map((p) => 0 - p.jobCosts) }
				],
				colors: [c.gain, c.input, c.job]
			};
		}}
	/>
	<figure class="card p-4" data-chart="inputs">
		<figcaption>
			<span class="title-3 block">Where input costs come from</span>
			<span class="block text-xs text-muted">
				Input cost of the jobs started in this period, by where the materials came from.
			</span>
		</figcaption>
		{#if charts.inputSources.length === 0}
			<p class="py-6 text-center text-sm text-muted" data-empty>No job started in this period.</p>
		{:else}
			<p class="mt-3 text-xl font-semibold text-ink" title={formatIskFull(inputTotal)} translate="no">
				{formatIsk(inputTotal)}
			</p>
			<div class="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
				{#each charts.inputSources as slice (slice.kind)}
					<span
						class="min-w-0.5 {INPUT_SOURCE[slice.kind].color}"
						style:flex-grow={slice.cost / inputTotal}
						title="{INPUT_SOURCE[slice.kind].label}: {formatIskFull(slice.cost)}"
					></span>
				{/each}
			</div>
			<ul class="mt-3 max-w-md space-y-1.5 text-sm text-muted">
				{#each charts.inputSources as slice (slice.kind)}
					<li class="flex items-center gap-2" data-slice={slice.kind}>
						<span class="size-2.5 shrink-0 rounded-full {INPUT_SOURCE[slice.kind].color}" aria-hidden="true"
						></span>
						<span class="flex-1">{INPUT_SOURCE[slice.kind].label}</span>
						<span class="font-medium text-ink tabular-nums" title={formatIskFull(slice.cost)} translate="no">
							{formatIsk(slice.cost)}
						</span>
						<span class="w-10 text-end tabular-nums" translate="no">
							{slice.cost / inputTotal < 0.005 ? '<1%' : formatPct((slice.cost / inputTotal) * 100, 0)}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</figure>
</div>
{#if hasMoney || timeline.some((p) => p.realized !== 0)}
	<details class="mt-3 text-sm">
		<summary class="w-fit cursor-pointer py-1 text-muted hover:text-ink pointer-coarse:py-3">
			Data table of the charts
		</summary>
		<div class="card mt-2 overflow-x-auto">
			<table class="data-table">
				<thead>
					<tr>
						<th>Date</th>
						<th class="num">Realized profit</th>
						<th class="num">Running total</th>
						<th class="num">Sales income</th>
						<th class="num">Purchases</th>
						<th class="num">Job costs</th>
					</tr>
				</thead>
				<tbody>
					{#each timeline as p (p.label)}
						<tr data-bucket={p.label}>
							<th scope="row" class="whitespace-nowrap">{bucketTitle(p.label, charts.bucket)}</th>
							{#each [p.realized, p.cumulative, p.salesIncome, p.purchases, p.jobCosts] as value, i (i)}
								<td class="num" title={formatIskFull(value)} translate="no">{formatIsk(value)}</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
{/if}
