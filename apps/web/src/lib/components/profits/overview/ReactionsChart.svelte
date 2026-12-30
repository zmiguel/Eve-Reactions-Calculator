<script lang="ts">
	import { chartColors } from '#lib/charts.js';
	import { formatIskAxis } from '#lib/format.js';
	import type { OverviewCharts } from '#lib/profits/types.js';
	import { baseOptions } from './chart-options.js';
	import ChartFigure, { type LoadChart } from './ChartFigure.svelte';

	let { charts, loadChart }: { charts: OverviewCharts; loadChart?: LoadChart } = $props();

	const UNSOLD = "unsold at today's value";
	/** A series each for gains and losses, so the legend and the tooltip name the colour of the bar. */
	const series = $derived(
		(
			[
				['Realized', 'gain', (r) => Math.max(0, r.realized)],
				[`Not yet realized (${UNSOLD})`, 'unsold', (r) => Math.max(0, r.unrealized)],
				['Realized loss', 'loss', (r) => Math.min(0, r.realized)],
				[`Loss not yet realized (${UNSOLD})`, 'lossSoft', (r) => Math.min(0, r.unrealized)]
			] satisfies [
				string,
				keyof ReturnType<typeof chartColors>,
				(r: OverviewCharts['reactions'][0]) => number
			][]
		)
			.map(([name, color, pick]) => ({ name, color, data: charts.reactions.map((r) => pick(r) || null) }))
			.filter((s, i) => i < 2 || s.data.some((v) => v !== null))
	);
</script>

<ChartFigure
	key="reactions"
	title="Profit by reaction"
	hint="The formulas with the highest expected profit."
	empty={charts.reactions.length > 0 ? null : 'No job ended in this period.'}
	height="{Math.max(200, 80 + charts.reactions.length * 50)}px"
	{loadChart}
	class="card p-4"
	options={(dark, width, height) => {
		const c = chartColors(dark);
		// Product names beside the bars get up to 140px on a phone, 220px otherwise; value ticks about 70px apart.
		const nameWidth = width < 480 ? 140 : 220;
		return {
			...baseOptions(dark, 'bar', height, true),
			series: series.map(({ name, data }) => ({ name, data })),
			colors: series.map((s) => c[s.color]),
			plotOptions: { bar: { horizontal: true, barHeight: '22px' } },
			grid: { borderColor: c.grid, xaxis: { lines: { show: true } }, yaxis: { lines: { show: false } } },
			xaxis: {
				categories: charts.reactions.map((r) => r.name),
				tickAmount: Math.min(6, Math.max(2, Math.floor((width - nameWidth - 40) / 70))),
				axisBorder: { show: false },
				axisTicks: { show: false },
				labels: { style: { colors: c.text }, formatter: (v: string) => formatIskAxis(Number(v)) }
			},
			yaxis: { labels: { style: { colors: c.text }, maxWidth: nameWidth } }
		};
	}}
/>
