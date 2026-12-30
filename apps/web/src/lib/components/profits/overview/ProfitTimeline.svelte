<script lang="ts">
	import { chartColors } from '#lib/charts.js';
	import type { OverviewCharts } from '#lib/profits/types.js';
	import { timelineOptions } from './chart-options.js';
	import ChartFigure, { type LoadChart } from './ChartFigure.svelte';

	let {
		charts,
		loadChart,
		class: className
	}: { charts: OverviewCharts; loadChart?: LoadChart; class?: string } = $props();

	const BUCKET_WORD = { day: 'day', week: 'week', month: 'month' } as const;
	const timeline = $derived(charts.timeline);
	const some = $derived(timeline.some((p) => p.realized !== 0));
	/** The axis of the total starts at zero, as the one of the columns does: ApexCharts' own hides how much it grew. */
	const fromZero = $derived(
		timeline.every((p) => p.cumulative >= 0)
			? { min: 0 }
			: timeline.every((p) => p.cumulative <= 0)
				? { max: 0 }
				: {}
	);
	/** Losses are a series of their own, so the legend and the tooltip name the red of their columns. */
	const columns = $derived(
		(
			[
				['Realized profit', 'gain', (v) => (v < 0 ? null : v)],
				['Realized loss', 'loss', (v) => (v < 0 ? v : null)]
			] satisfies [string, 'gain' | 'loss', (v: number) => number | null][]
		)
			.map(([name, color, pick]) => ({
				name: `${name} per ${BUCKET_WORD[charts.bucket]}`,
				color,
				data: timeline.map((p) => pick(p.realized))
			}))
			.filter((s) => s.color === 'gain' || s.data.some((v) => v !== null))
	);
</script>

<!-- Two charts: on one axis with the total of the period, the profit of a day is a line of a few pixels. -->
<div class={['@container', className]}>
	<div class="grid h-full gap-x-8 gap-y-6 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
		<ChartFigure
			key="profit"
			title="Profit over time"
			hint="Realized profit per {BUCKET_WORD[charts.bucket]}, by sale date."
			empty={some
				? null
				: 'No profit realized in this period yet. It shows here once you sell what your jobs made.'}
			height="clamp(14rem, 19cqi, 19.5rem)"
			{loadChart}
			class={some ? '' : 'col-span-full'}
			options={(dark, width, height) => {
				const c = chartColors(dark);
				return {
					...timelineOptions(charts, dark, width, 'bar', height, true),
					series: columns.map(({ name, data }) => ({ name, data })),
					colors: columns.map((s) => c[s.color])
				};
			}}
		/>
		{#if some}
			<ChartFigure
				key="total"
				title="Running total"
				hint="The same profit, added up over the period."
				empty={null}
				height="10rem"
				{loadChart}
				options={(dark, width, height) => {
					const o = timelineOptions(charts, dark, width, 'line', height);
					return {
						...o,
						yaxis: { ...o.yaxis, ...fromZero },
						series: [{ name: 'Running total', data: timeline.map((p) => p.cumulative) }],
						colors: [chartColors(dark).accent],
						stroke: { width: 2, curve: 'straight' },
						// Over a few buckets the line is short (over one, a single point): markers show where it is.
						markers: { size: timeline.length < 8 ? 5 : 0, strokeWidth: 0 }
					};
				}}
			/>
		{/if}
	</div>
</div>
