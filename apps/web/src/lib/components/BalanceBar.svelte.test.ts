import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import BalanceBar from './BalanceBar.svelte';

const bar = (props: { output: number; inputs: number; job: number; fees?: number; label?: string }) =>
	render(BalanceBar, props).container.querySelector<HTMLElement>('[data-balance]')!;
const widths = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('span')].map((s) => s.style.width);

describe('BalanceBar', () => {
	it('fills the bar with the costs and leaves the rest as profit', () => {
		const el = bar({ output: 200, inputs: 100, job: 10, fees: 20 });
		expect(el.dataset.balance).toBe('gain');
		expect(widths(el)).toEqual(['50%', '5%', '10%', '']);
	});

	it('at a loss, marks the part of the cost the sale does not cover', () => {
		const el = bar({ output: 100, inputs: 190, job: 10 });
		expect(el.dataset.balance).toBe('loss');
		expect(widths(el)).toEqual(['95%', '5%', '50%']);
	});

	it('shows neither profit nor loss when the sale just covers the costs', () => {
		expect(widths(bar({ output: 100, inputs: 90, job: 10 }))).toEqual(['90%', '10%']);
	});

	it('is an image only with a label', () => {
		expect(bar({ output: 1, inputs: 1, job: 0 }).getAttribute('aria-hidden')).toBe('true');
		const labelled = bar({ output: 1, inputs: 1, job: 0, label: 'Inputs 100%' });
		expect([labelled.getAttribute('role'), labelled.getAttribute('aria-label')]).toEqual([
			'img',
			'Inputs 100%'
		]);
	});
});
