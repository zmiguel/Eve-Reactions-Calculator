import type { ChartProps } from '@flowbite-svelte-plugins/chart';
import { CHART_ANIMATIONS, chartColors } from '#lib/charts.js';
import { formatIskAxis, formatIskFull } from '#lib/format.js';
import type { OverviewCharts } from '#lib/profits/types.js';

/** What every chart of the overview shares; ApexCharts cannot read the CSS tokens, so by theme. */
export function baseOptions(
	dark: boolean,
	type: 'line' | 'bar',
	height: number,
	stacked = false
): ChartProps['options'] {
	const c = chartColors(dark);
	return {
		chart: {
			type,
			height,
			stacked,
			fontFamily: 'inherit',
			background: 'transparent',
			toolbar: { show: false },
			zoom: { enabled: false },
			animations: CHART_ANIMATIONS,
			foreColor: c.text,
			// No strip under the axis: the card around the chart has its own padding.
			parentHeightOffset: 0
		},
		theme: { mode: dark ? 'dark' : 'light' },
		dataLabels: { enabled: false },
		// Full strength: ApexCharts draws bars at 85 %, which is no longer the colour of the token.
		fill: { opacity: 1 },
		grid: { borderColor: c.grid },
		legend: {
			position: 'top',
			horizontalAlign: 'left',
			labels: { colors: c.text },
			markers: { shape: 'square', size: 5, strokeWidth: 0 }
		},
		// Anywhere over a column shows every value of it.
		tooltip: {
			theme: dark ? 'dark' : 'light',
			shared: true,
			intersect: false,
			// ApexCharts leaves out the line of a value that formats to null: a series without a value here.
			y: { formatter: (v: number | null) => (v === null ? null! : formatIskFull(v)) }
		}
	};
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Axis label of a bucket (`YYYY-MM-DD` for days and weeks, `YYYY-MM`): `8 Oct`, or `Oct 2026`. */
function tickLabel(label: string): string {
	const [year, month, day] = label.split('-').map(Number);
	return day === undefined ? `${MONTHS[month - 1]} ${year}` : `${day} ${MONTHS[month - 1]}`;
}
/** Name of a bucket in tooltips and tables: `8 Oct 2026`, `Week of 6 Oct 2026`, `Oct 2026`. */
export function bucketTitle(label: string, bucket: OverviewCharts['bucket']): string {
	if (bucket === 'month') return tickLabel(label);
	return `${bucket === 'week' ? 'Week of ' : ''}${tickLabel(label)} ${label.slice(0, 4)}`;
}

/** {@link baseOptions} of a chart over the timeline: a column per day, week or month, ISK upwards. */
export function timelineOptions(
	charts: OverviewCharts,
	dark: boolean,
	width: number,
	type: 'line' | 'bar',
	height: number,
	stacked = false
): NonNullable<ChartProps['options']> {
	const base = baseOptions(dark, type, height, stacked);
	const c = chartColors(dark);
	const labels = charts.timeline.map((p) => p.label);
	// Every n-th bucket is labelled, as many as fit beside the value axis (about 80px with padding): about
	// 56px a label (`28 Sep`), 76px for months (`Sep 2026`).
	const step = Math.ceil(
		labels.length / Math.max(2, Math.floor((width - 80) / (charts.bucket === 'month' ? 76 : 56)))
	);
	return {
		...base,
		// Columns stay slim when there are few of them.
		plotOptions: {
			bar: {
				columnWidth: `${Math.max(2, Math.min(40, Math.round((0.65 * (width - 80)) / labels.length)))}px`
			}
		},
		xaxis: {
			type: 'category',
			categories: labels,
			axisBorder: { color: c.grid },
			axisTicks: { show: false },
			labels: {
				// Also named here: a chart that takes new data forgets `foreColor`.
				style: { colors: c.text },
				rotate: 0,
				// ApexCharts also calls it with values that are no bucket (undefined while sizing the axis).
				formatter: (label: string) => {
					const i = labels.indexOf(label);
					return i >= 0 && i % step === 0 ? tickLabel(label) : '';
				}
			},
			tooltip: { enabled: false }
		},
		yaxis: { labels: { style: { colors: c.text }, formatter: (v: number) => formatIskAxis(v) } },
		tooltip: {
			...base?.tooltip,
			x: {
				formatter: (_: unknown, o?: { dataPointIndex: number }) =>
					bucketTitle(labels[o?.dataPointIndex ?? 0], charts.bucket)
			}
		}
	};
}
