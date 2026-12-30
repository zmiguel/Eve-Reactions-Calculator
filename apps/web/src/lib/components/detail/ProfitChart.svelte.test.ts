import { render, waitFor } from '@testing-library/svelte';
import type { Component } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { describe, expect, it, vi } from 'vitest';
import { chartColors } from '#lib/charts.js';
import ChartStub from '../../../test/ChartStub.svelte';
import ProfitChart from './ProfitChart.svelte';

// ApexCharts needs a real layout engine; the stub records the options each chart receives.
const loadChart = async () => ChartStub as unknown as Component<{ options: object }>;

const series = [
	{
		date: '2026-10-04',
		profitPerSlotDay: 4_000_000,
		outputValue: 90_000_000,
		inputCost: 80_000_000,
		approximate: true
	},
	{ date: '2026-10-05', profitPerSlotDay: null, outputValue: 91_000_000, inputCost: null, approximate: false }
];
const volumes = [
	{ date: '2026-10-03', volume: 1200 },
	{ date: '2026-10-04', volume: 1500 }
];

/** The days and values a chart stub received. */
const drawn = (stub: Element) =>
	(JSON.parse(stub.getAttribute('data-series')!) as { x: string; y: number | null }[]).map(({ x, y }) => [
		x,
		y
	]);

describe('ProfitChart', () => {
	it('shows an empty state without history', () => {
		const { container } = render(ProfitChart, { series: [], loadChart });
		expect(container.querySelector('[data-empty]')).not.toBeNull();
		expect(container.querySelector('[data-chart]')).toBeNull();
	});

	it('renders three charts client-side plus a data table fallback', async () => {
		const { container } = render(ProfitChart, { series, loadChart });
		expect([...container.querySelectorAll('[data-chart]')].map((c) => c.getAttribute('data-chart'))).toEqual([
			'profitPerSlotDay',
			'outputValue',
			'inputCost'
		]);
		await waitFor(() => expect(container.querySelectorAll('[data-chart-stub]')).toHaveLength(3));
		expect(drawn(container.querySelector('[data-chart-stub]')!)).toEqual([
			['2026-10-04', 4_000_000],
			['2026-10-05', null]
		]);

		const rows = [...container.querySelectorAll('[data-series-row]')];
		expect(rows).toHaveLength(2);
		expect(rows[1].textContent).toContain('n/a');
		expect(rows[0].textContent).toContain('80.00M');
		expect(container.querySelector('[data-field="volume"]')).toBeNull();
		// The first day used regional averages.
		expect(rows[0].querySelector('th')!.textContent).toBe('2026-10-04 ≈');
		expect(container.querySelector('[data-approximate]')!.textContent).toContain('1 of 2 days');
	});

	it('adds a traded volume chart on its own dates and a volume column to the table', async () => {
		const { container } = render(ProfitChart, { series, volumes, regionName: 'The Forge', loadChart });
		const volume = container.querySelector('[data-chart="volume"]')!;
		expect(volume.querySelector('figcaption')!.textContent).toBe('Traded per day, The Forge');
		await waitFor(() => expect(volume.querySelector('[data-chart-stub]')).not.toBeNull());
		expect(drawn(volume.querySelector('[data-chart-stub]')!)).toEqual([
			['2026-10-03', 1200],
			['2026-10-04', 1500]
		]);
		expect([...container.querySelectorAll('[data-field="volume"]')].map((c) => c.textContent)).toEqual([
			'1,500',
			'n/a'
		]);
	});

	it('draws losses in red: the whole line, or its part below zero when there are gains too', async () => {
		interface Options {
			chart: { events: { mounted?: (chart: object, state: object) => void } };
			series: { name: string; data: { fillColor: string }[] }[];
			colors: string[];
			plotOptions: { line?: { colors: { colorBelowThreshold: string } } };
			annotations: { yaxis: { y: number }[] };
		}
		const profitChart = async (profits: number[]) => {
			const seen: Options[] = [];
			const recorder = ((_: unknown, props: { options: Options }) => {
				seen.push(props.options);
				return {};
			}) as unknown as Component<{ options: object }>;
			const days = profits.map((p, i) => ({ ...series[0], date: `2026-10-0${i + 1}`, profitPerSlotDay: p }));
			render(ProfitChart, { series: days, loadChart: async () => recorder });
			await waitFor(() => expect(seen).toHaveLength(3));
			const { chart, colors, plotOptions, annotations, ...rest } = seen.find(
				(o) => o.series[0].name === 'Profit / slot / day'
			)!;
			return {
				color: colors[0],
				belowZero: plotOptions.line?.colors.colorBelowThreshold,
				lossArea: annotations.yaxis.length,
				days: rest.series[0].data.map((d) => d.fillColor),
				mounted: chart.events.mounted
			};
		};
		const c = chartColors(false);
		expect(await profitChart([5, 0, 3])).toEqual({
			color: c.gain,
			lossArea: 0,
			days: [c.gain, c.gain, c.gain]
		});
		expect(await profitChart([-5, 0, -3])).toMatchObject({ color: c.loss, lossArea: 0 });
		const { mounted, ...both } = await profitChart([-5, 3]);
		expect(both).toEqual({ color: c.gain, belowZero: c.loss, lossArea: 1, days: [c.loss, c.gain] });

		// The colour changes at zero on the plot, three quarters down, however much of it a piece of line covers.
		const el = document.createElement('div');
		el.innerHTML = '<svg><linearGradient x2="0" y2="1"><stop offset="0.2" /></linearGradient></svg>';
		mounted!({ el }, { globals: { gridHeight: 160, minY: -50, maxY: 150 } });
		const gradient = el.querySelector('linearGradient')!;
		expect(gradient.getAttribute('gradientUnits')).toBe('userSpaceOnUse');
		expect(gradient.getAttribute('y2')).toBe('160');
		expect(gradient.querySelector('stop')!.getAttribute('offset')).toBe('0.75');
	});

	it('is drawn at once where the system asks for less motion', async () => {
		vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(true);
		const drawn: { chart: { animations?: { enabled?: boolean } } }[] = [];
		const record = (_: unknown, props: { options: (typeof drawn)[number] }) => void drawn.push(props.options);
		render(ProfitChart, {
			series,
			loadChart: async () => record as unknown as Component<{ options: object }>
		});
		await waitFor(() => expect(drawn).toHaveLength(3));
		expect(drawn.map((o) => o.chart.animations?.enabled)).toEqual([false, false, false]);
		vi.restoreAllMocks();
	});

	it('shows only the volume chart when there is no price history yet', () => {
		const { container } = render(ProfitChart, { series: [], volumes, loadChart });
		expect([...container.querySelectorAll('[data-chart]')].map((c) => c.getAttribute('data-chart'))).toEqual([
			'volume'
		]);
		expect(container.querySelector('[data-empty]')).toBeNull();
	});

	it('replaces a chart whose metric has no value on any day with a note', async () => {
		const unpriced = series.map((p) => ({ ...p, profitPerSlotDay: null }));
		const { container } = render(ProfitChart, { series: unpriced, loadChart });
		await waitFor(() => expect(container.querySelectorAll('[data-chart-stub]')).toHaveLength(2));
		const panels = [...container.querySelectorAll('[data-chart]')].map((c) => [
			c.getAttribute('data-chart'),
			c.querySelector('[data-chart-stub]') !== null,
			c.querySelector('[data-no-values]') !== null
		]);
		expect(panels).toEqual([
			['profitPerSlotDay', false, true],
			['outputValue', true, false],
			['inputCost', true, false]
		]);
	});
});
