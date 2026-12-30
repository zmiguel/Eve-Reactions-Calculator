import type { ChartProps } from '@flowbite-svelte-plugins/chart';
import { render } from '@testing-library/svelte';
import type { Component } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { LedgerItemBatchPoint } from '#lib/ledger/types.js';
import ChartStub from '../../../test/ChartStub.svelte';
import BatchChart from './BatchChart.svelte';

// ApexCharts needs a real layout engine; the stub records the options the chart receives.
const loadChart = async () => ChartStub as unknown as Component<{ options: object }>;

const DAY = 86_400_000;
const points: LedgerItemBatchPoint[] = [
	{ at: 10 * DAY, unitCost: 120, quantity: 100, origin: 'transaction' },
	{ at: 12 * DAY, unitCost: 95.5, quantity: 40, origin: 'contract' },
	{ at: 15 * DAY, unitCost: 140, quantity: 10, origin: 'job' }
];

describe('BatchChart', () => {
	it('plots the unit cost of every batch by acquired date and source, with the value today as a line', async () => {
		const { container } = render(BatchChart, { points, unitValue: 110, loadChart });
		await vi.waitFor(() => expect(container.querySelector('[data-chart-stub]')).not.toBeNull());
		const series = JSON.parse(container.querySelector('[data-chart-stub]')!.getAttribute('data-series-all')!);
		expect(series).toEqual([
			{ name: 'Made by a job', data: [[15 * DAY, 140]] },
			{
				name: 'Bought or entered by you',
				data: [
					[10 * DAY, 120],
					[12 * DAY, 95.5]
				]
			}
		]);
		// The key names the colours in use, no others.
		expect([...container.querySelectorAll('[data-source]')].map((s) => s.textContent)).toEqual([
			'Made by a job',
			'Bought or entered by you'
		]);
		expect(container.querySelector('[data-value-line]')?.getAttribute('data-value-line')).toBe('110');
	});

	it.each([
		[110, 150, 3],
		[8000, 10_000, 5],
		[57.04, 150, 3],
		[null, 150, 3]
	])(
		'reaches past the dearest batch and the value today (%s) in round steps',
		async (unitValue, max, ticks) => {
			let options: ChartProps['options'];
			// The chart is a plain function component here: only what it is given counts.
			const loadChart = async () =>
				((_: unknown, props: ChartProps) =>
					void (options = props.options)) as unknown as Component<ChartProps>;
			render(BatchChart, { points, unitValue, loadChart });
			await vi.waitFor(() => expect(options).toBeDefined());
			expect(options!.yaxis).toMatchObject({ min: 0, max, tickAmount: ticks });
		}
	);

	it('has no value line without a price today', async () => {
		const { container } = render(BatchChart, { points, unitValue: null, loadChart });
		await vi.waitFor(() => expect(container.querySelector('[data-chart-stub]')).not.toBeNull());
		expect(container.querySelector('[data-value-line]')).toBeNull();
	});

	it('says what will show up when there are no batches, without loading the chart', () => {
		const load = vi.fn(loadChart);
		const { container } = render(BatchChart, { points: [], unitValue: 110, loadChart: load });
		expect(container.querySelector('[data-empty]')).not.toBeNull();
		expect(container.querySelector('[data-chart]')).toBeNull();
		expect(load).not.toHaveBeenCalled();
	});
});
