<script lang="ts">
	import type { ChartProps } from '@flowbite-svelte-plugins/chart';
	import { onMount, tick, type Component } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { CHART_ANIMATIONS, chartColors, containTooltips } from '#lib/charts.js';
	import { formatIsk, formatIskAxis, formatIskFull, formatNumber } from '#lib/format.js';
	import type { SeriesPoint, VolumePoint } from '#lib/server/series.js';
	import { isDark } from '#lib/theme.svelte.js';

	interface Props {
		series: SeriesPoint[];
		/** Units of the product traded per day in `regionName`. */
		volumes?: VolumePoint[];
		regionName?: string;
		/** Test seam: resolves the chart component (defaults to the lazily loaded ApexCharts wrapper). */
		loadChart?: () => Promise<Component<ChartProps>>;
	}

	let {
		series,
		volumes = [],
		regionName = 'the region',
		// Dynamic import: ApexCharts touches `window` at import time, so it must stay out of the SSR bundle.
		loadChart = () => import('@flowbite-svelte-plugins/chart').then((m) => m.Chart as Component<ChartProps>)
	}: Props = $props();

	type Metric = 'profitPerSlotDay' | 'outputValue' | 'inputCost';
	type Colour = 'gain' | 'loss' | 'orange' | 'input' | 'violet';
	const metrics: { key: Metric; title: string; color: Colour }[] = [
		{ key: 'profitPerSlotDay', title: 'Profit / slot / day', color: 'gain' },
		{ key: 'outputValue', title: 'Output value', color: 'orange' },
		{ key: 'inputCost', title: 'Input cost', color: 'input' }
	];

	interface Panel {
		key: string;
		title: string;
		color: Colour;
		dates: string[];
		values: (number | null)[];
		axis: (v: number) => string;
		full: (v: number) => string;
	}

	const approximateDates = $derived(new Set(series.filter((p) => p.approximate).map((p) => p.date)));

	const volumeByDate = $derived(new Map(volumes.map((p) => [p.date, p.volume])));

	const panels = $derived<Panel[]>([
		...(series.length === 0 ? [] : metrics).map((m) => ({
			key: m.key,
			title: m.title,
			color: m.color,
			dates: series.map((p) => p.date),
			values: series.map((p) => p[m.key]),
			axis: formatIskAxis,
			full: (v: number) => formatIskFull(v)
		})),
		...(volumes.length > 0
			? [
					{
						key: 'volume',
						title: `Traded per day, ${regionName}`,
						color: 'violet' as const,
						dates: volumes.map((p) => p.date),
						values: volumes.map((p) => p.volume),
						axis: formatIskAxis,
						full: (v: number) => `${formatNumber(v)} units`
					}
				]
			: [])
	]);

	// onMount never runs during SSR, so the chart is rendered client-side only.
	let Chart = $state<Component<ChartProps> | null>(null);
	// Follows the theme toggle: the charts recolour without a reload.
	const dark = $derived(isDark());

	/** Only the first draw grows in: a theme toggle recreates the charts. */
	let animate = !prefersReducedMotion.current;

	onMount(async () => {
		Chart = await loadChart();
		await tick();
		animate = false;
	});

	/** Profits on some days and losses on others. */
	const mixed = (panel: Panel) =>
		panel.key === 'profitPerSlotDay' && panel.values.some((v) => v! > 0) && panel.values.some((v) => v! < 0);

	/**
	 * ApexCharts fits the two colours of such a line to every unbroken piece of it, so with days missing a
	 * profit is painted red. Measured on the plot instead, the colour changes at zero in every piece.
	 */
	function changeColourAtZero({ el }: { el: Element }, { globals }: { globals: Record<string, never> }) {
		const { gridHeight, minY, maxY } = globals as Record<string, number>;
		for (const gradient of el.querySelectorAll('linearGradient')) {
			for (const [name, value] of Object.entries({ x1: 0, y1: 0, x2: 0, y2: gridHeight }))
				gradient.setAttribute(name, String(value));
			gradient.setAttribute('gradientUnits', 'userSpaceOnUse');
			for (const stop of gradient.querySelectorAll('stop'))
				stop.setAttribute('offset', String(maxY / (maxY - minY)));
		}
	}

	function options(panel: Panel): ChartProps['options'] {
		const c = chartColors(dark);
		const values = panel.values.filter((v) => v !== null);
		const loss = panel.key === 'profitPerSlotDay' && values.some((v) => v < 0);
		const line = c[loss && !mixed(panel) ? 'loss' : panel.color];
		const tone = (v: number | null) => (v === null ? 'transparent' : v < 0 ? c.loss : line);
		const dot = mixed(panel) ? ['var(--dot)'] : undefined;
		const long = Date.parse(panel.dates.at(-1)!) - Date.parse(panel.dates[0]) > 120 * 86_400_000;
		// Traded units are counts per day: columns. The ISK values are levels: a line.
		const type = panel.key === 'volume' ? 'bar' : mixed(panel) ? 'line' : 'area';
		return {
			chart: {
				type,
				height: 220,
				fontFamily: 'inherit',
				background: 'transparent',
				toolbar: { show: false },
				zoom: { enabled: false },
				animations: { ...CHART_ANIMATIONS, enabled: animate },
				events: mixed(panel)
					? {
							mounted: changeColourAtZero,
							updated: changeColourAtZero,
							// The dot under the pointer takes the colour of its day.
							mouseMove: (
								_: MouseEvent,
								{ el }: { el: HTMLElement },
								{ dataPointIndex }: { dataPointIndex: number }
							) => el.style.setProperty('--dot', tone(panel.values[dataPointIndex]))
						}
					: {}
			},
			theme: { mode: dark ? 'dark' : 'light' },
			colors: [line],
			// Losses are red, as everywhere: the whole line, or its part below zero when there are gains too.
			plotOptions: mixed(panel)
				? { line: { colors: { threshold: 0, colorAboveThreshold: c.gain, colorBelowThreshold: c.loss } } }
				: {},
			annotations: {
				yaxis: mixed(panel)
					? [{ y: 0, y2: 10 * Math.min(...values), borderColor: c.loss, fillColor: c.loss, opacity: 0.12 }]
					: []
			},
			series: [
				{
					name: panel.title,
					// A lone day between missing ones is a dot, which takes the colour of its own point only.
					data: panel.values.map((y, i) => ({
						x: panel.dates[i],
						y,
						fillColor: tone(y),
						strokeColor: tone(y)
					}))
				}
			],
			markers: { colors: dot },
			dataLabels: { enabled: false },
			// Straight segments: a smoothed line would show values between the days that never were.
			stroke: { curve: 'straight', width: type === 'bar' ? 0 : 2 },
			fill:
				type !== 'area'
					? { type: 'solid', opacity: 1 }
					: { type: 'gradient', gradient: { opacityFrom: 0.25, opacityTo: 0 } },
			grid: { borderColor: c.grid },
			xaxis: {
				// A datetime axis picks readable ticks for any range (category labels overlap on narrow charts).
				type: 'datetime',
				axisBorder: { color: c.grid },
				axisTicks: { show: false },
				labels: {
					style: { colors: c.text },
					datetimeUTC: true,
					// The range "All" is longer than a year; in 90 days the start of a month is a day among others.
					datetimeFormatter: { year: 'yyyy', month: long ? "MMM 'yy" : 'd MMM', day: 'd MMM' }
				},
				tooltip: { enabled: false }
			},
			yaxis: { labels: { style: { colors: c.text }, formatter: panel.axis } },
			tooltip: {
				theme: dark ? 'dark' : 'light',
				// Anywhere above a day, not only on its bar.
				shared: true,
				intersect: false,
				x: {
					formatter: (_: number, o?: { dataPointIndex: number }) => {
						const date = panel.dates[o?.dataPointIndex ?? -1] ?? '';
						return approximateDates.has(date) && panel.key !== 'volume' ? `${date} ≈` : date;
					}
				},
				// The panel's title names the value.
				y: { title: { formatter: () => '' }, formatter: panel.full },
				marker: { fillColors: dot }
			}
		};
	}
</script>

{#if series.length === 0 && volumes.length === 0}
	<p class="text-sm text-muted" data-empty>
		No price history for this period yet. Daily history builds up as prices are collected.
	</p>
{:else}
	<div
		class="grid grid-cols-1 gap-3 md:grid-cols-2 {panels.length > 3 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}"
		{@attach containTooltips}
	>
		{#each panels as panel (panel.key)}
			<figure class="card p-4 pb-1" data-chart={panel.key}>
				<figcaption class="title-3">{panel.title}</figcaption>
				{#if panel.values.every((v) => v === null)}
					<!-- ApexCharts cannot scale an axis without values. -->
					<p class="flex h-[220px] items-center justify-center text-sm text-muted" data-no-values>
						No values for this period.
					</p>
				{:else if Chart}
					<!-- Recreated on a theme toggle: a live chart switching theme mode takes ApexCharts' own colours. -->
					<!-- And when the line changes its kind, which a live chart cannot. -->
					{#key `${dark} ${mixed(panel)}`}<Chart options={options(panel)} />{/key}
				{:else}
					<div class="h-[220px]" aria-hidden="true"></div>
				{/if}
			</figure>
		{/each}
	</div>
	{#if approximateDates.size > 0}
		<p class="mt-2 text-xs text-muted" data-approximate>
			<span translate="no">{approximateDates.size}</span> of
			<span translate="no">{series.length}</span> days (≈ in the tooltip and the table) use the region's average
			daily trade price where no hub prices were collected, for buying and selling alike.
		</p>
	{/if}
	{#if series.length > 0}
		<details class="mt-2 text-sm">
			<summary class="w-fit cursor-pointer py-1 pointer-coarse:py-3 text-muted hover:text-ink">
				Data table (<span translate="no">{series.length}</span> days)
			</summary>
			<div class="card mt-2 max-w-4xl overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">Date</th>
							{#each metrics as metric (metric.key)}
								<th scope="col" class="num">{metric.title}</th>
							{/each}
							{#if volumes.length > 0}
								<th scope="col" class="num">Traded</th>
							{/if}
						</tr>
					</thead>
					<tbody translate="no">
						{#each series as point (point.date)}
							<tr data-series-row={point.date}>
								<th
									scope="row"
									class="whitespace-nowrap"
									title={point.approximate ? 'Region average prices' : undefined}
								>
									{point.date}{point.approximate ? ' ≈' : ''}
								</th>
								{#each metrics as metric (metric.key)}
									<td class="num">{formatIsk(point[metric.key])}</td>
								{/each}
								{#if volumes.length > 0}
									<td class="num" data-field="volume">
										{formatNumber(volumeByDate.get(point.date) ?? null)}
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</details>
	{/if}
{/if}
