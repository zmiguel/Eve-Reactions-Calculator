import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import CostShares, { type Share } from './CostShares.svelte';

const shares = (rest: number): Share[] => [
	{ part: 'inputs', label: 'Inputs', value: 80 },
	{ part: 'job', label: 'Job cost', value: 20 },
	{ part: 'rest', label: rest < 0 ? 'Loss' : 'Profit', value: rest }
];
const texts = (output: number, rest: number) => {
	const { container } = render(CostShares, { output, shares: shares(rest) });
	const items = [...container.querySelectorAll('li')].map((li) =>
		li.textContent!.replace(/\s+/g, ' ').trim()
	);
	return { items, label: container.querySelector('[role=img]')!.getAttribute('aria-label') };
};

describe('CostShares', () => {
	it('gives each share of the output in per cent', () => {
		expect(texts(200, 100)).toEqual({
			items: ['Inputs 80 40.0%', 'Job cost 20 10.0%', 'Profit 100 50.0%'],
			label: 'Inputs 40.0%, Job cost 10.0%, Profit 50.0%'
		});
	});

	it('gives only amounts at a loss, where the bar stands for the costs', () => {
		expect(texts(50, -50)).toEqual({
			items: ['Inputs 80', 'Job cost 20', 'Loss -50'],
			label: 'Inputs 80, Job cost 20, Loss -50'
		});
	});
});
