<script lang="ts">
	import type { ChartProps } from '@flowbite-svelte-plugins/chart';
	import type { Component } from 'svelte';
	import { CHART_ANIMATIONS, chartColors, containTooltips } from '#lib/charts.js';
	import { formatIsk, formatIskAxis, formatIskFull, formatNumber, formatUtc } from '#lib/format.js';
	import type { LedgerItemBatchPoint } from '#lib/ledger/types.js';
	import type { LotOrigin } from '@reactions/engine';
	import { isDark } from '#lib/theme.svelte.js';

	interface Props {
		/** Every batch, oldest first. */
		points: LedgerItemBatchPoint[];
		/** Value of one unit today (drawn as a line); null without a price. */
		unitValue: number | null;
		/** Test seam: resolves the chart component (defaults to the lazily loaded ApexCharts wrapper). */
		loadChart?: () => Promise<Component<ChartProps>>;
	}

	let {
		points,
		unitValue,
		// Dynamic import: ApexCharts touches `window` at import time, so it must stay out of the SSR bundle.
		loadChart = () => import('@flowbite-svelte-plugins/chart').then((m) => m.Chart as Component<ChartProps>)
	}: Props = $props();

	// Effects never run during SSR, so the chart is rendered client-side only (and only with batches).
	let Chart = $state<Component<ChartProps> | null>(null);
	// Follows the theme toggle: the chart recolours without a reload.
	const dark = $derived(isDark());
	let loading = false;

	$effect(() => {
		if (points.length === 0 || loading) return;
		loading = true;
		loadChart().then((c) => (Chart = c));
	});

	/**
	 * A batch in the colour of where it came from. The blue is the one of the bars: the accent and the violet
	 * are one colour to a colour-blind reader.
	 */
	const SOURCES: { name: string; color: 'input' | 'violet' | 'warn'; dot: string; origins: LotOrigin[] }[] = [
		{ name: 'Made by a job', color: 'input', dot: 'bg-share-input', origins: ['job'] },
		{
			name: 'Bought or entered by you',
			color: 'violet',
			dot: 'bg-violet',
			origins: ['transaction', 'contract', 'manual', 'correction']
		},
		{ name: 'Market estimate', color: 'warn', dot: 'bg-warn-fill', origins: ['market'] }
	];
	const sources = $derived(
		SOURCES.map((s) => ({ ...s, points: points.filter((p) => s.origins.includes(p.origin)) })).filter(
			(s) => s.points.length
		)
	);

	const DAY = 86_400_000;
	// The time axis runs a little past the first and last batch so their points are not cut at the edges.
	// Batches within a few days of each other (often all at the same second) get three days around them:
	// the axis shows dates rather than hours, and the points sit together in the middle.
	const range = $derived.by(() => {
		const first = points[0]?.at ?? 0;
		const span = (points.at(-1)?.at ?? 0) - first;
		const pad = span < 3 * DAY ? (3 * DAY - span) / 2 : span / 20;
		return { min: first - pad, max: first + span + pad };
	});

	/**
	 * The value axis from 0, in up to five round steps, past the dearest batch and past the value today:
	 * ApexCharts fits the axis to the dots only and leaves out a line above it.
	 */
	const axis = $derived.by(() => {
		const top = Math.max(...points.map((p) => p.unitCost), (unitValue ?? 0) * 1.05);
		if (!(top > 0)) return {};
		const power = 10 ** Math.floor(Math.log10(top / 5));
		const step = power * ([1, 2, 5].find((n) => n * power >= top / 5) ?? 10);
		const ticks = Math.ceil(top / step);
		return { max: ticks * step, tickAmount: ticks };
	});

	const options = $derived.by((): ChartProps['options'] => {
		const c = chartColors(dark);
		return {
			chart: {
				type: 'scatter',
				height: 240,
				fontFamily: 'inherit',
				background: 'transparent',
				toolbar: { show: false },
				zoom: { enabled: false },
				animations: CHART_ANIMATIONS
			},
			theme: { mode: dark ? 'dark' : 'light' },
			colors: sources.map((s) => c[s.color]),
			series: sources.map((s) => ({ name: s.name, data: s.points.map((p) => [p.at, p.unitCost]) })),
			// The ring in the surface colour keeps overlapping batches apart.
			markers: { size: 6, strokeWidth: 2, strokeColors: c.surface, hover: { sizeOffset: 2 } },
			fill: { opacity: 1 },
			dataLabels: { enabled: false },
			// The key stands below the chart, with the dashed line in it.
			legend: { show: false },
			grid: { borderColor: c.grid },
			xaxis: {
				type: 'datetime',
				...range,
				// A fixed day format repeated the same day on every hourly tick: let the range pick the unit.
				tickAmount: 6,
				axisBorder: { color: c.grid },
				axisTicks: { show: false },
				labels: {
					style: { colors: c.text },
					datetimeUTC: true,
					datetimeFormatter: { year: 'yyyy', month: "MMM 'yy", day: 'd MMM', hour: 'd MMM HH:mm' }
				},
				tooltip: { enabled: false }
			},
			yaxis: {
				min: 0,
				...axis,
				labels: { style: { colors: c.text }, formatter: (v: number) => formatIskAxis(v) }
			},
			annotations: {
				yaxis:
					unitValue === null
						? []
						: [
								{
									y: unitValue,
									borderColor: c.gain,
									strokeDashArray: 5,
									label: {
										text: `Value today ${formatIsk(unitValue)}`,
										borderColor: 'transparent',
										style: { color: c.gain, background: c.surface, fontSize: '12px' }
									}
								}
							]
			},
			tooltip: {
				theme: dark ? 'dark' : 'light',
				x: { formatter: (v: number) => formatUtc(v) },
				y: {
					formatter: (v: number, o?: { seriesIndex: number; dataPointIndex: number }) => {
						const p = o && sources[o.seriesIndex]?.points[o.dataPointIndex];
						return p ? `${formatIskFull(v)} each, ${formatNumber(p.quantity)} units` : formatIskFull(v);
					}
				}
			}
		};
	});
</script>

{#if points.length === 0}
	<p class="text-sm text-muted" data-empty>
		No batches yet. What you paid shows here once you buy or make this item.
	</p>
{:else}
	<figure data-chart="batches" {@attach containTooltips}>
		<figcaption class="sr-only">Unit price paid per batch over time</figcaption>
		{#if Chart}
			<!-- Recreated on a theme toggle: a live chart switching theme mode takes ApexCharts' own colours. -->
			{#key dark}<Chart {options} />{/key}
		{:else}
			<div class="h-60" aria-hidden="true"></div>
		{/if}
	</figure>
	<p class="text-xs text-muted">
		Each dot is a batch:
		{#each sources as s (s.name)}
			<span class="me-2 whitespace-nowrap" data-source={s.color}>
				<span class="me-1 inline-block size-2 rounded-full {s.dot}" aria-hidden="true"></span>{s.name}
			</span>
		{/each}
		{#if unitValue !== null}
			<span data-value-line={unitValue}>
				<span
					class="mx-1 inline-block w-4 border-t-2 border-dashed border-gain align-middle"
					aria-hidden="true"
				></span>The dashed line is what one unit sells for today:
				<span translate="no">{formatIsk(unitValue)}</span> (estimated).
			</span>
		{/if}
	</p>
{/if}
