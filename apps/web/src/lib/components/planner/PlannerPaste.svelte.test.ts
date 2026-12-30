import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import PlannerPaste from './PlannerPaste.svelte';

const props = {
	label: 'Stock',
	hint: 'Paste from your inventory.',
	noun: 'item' as const,
	text: 'Cobalt\t5\nPlutonium\t3\nCadmium\t1,2',
	result: {
		quantities: { 16640: 5 },
		errors: [
			{ line: 2, text: 'Plutonium', reason: 'unknown_name' as const },
			{ line: 3, text: '1,2', reason: 'invalid_quantity' as const }
		]
	}
};

const problems = (container: HTMLElement) =>
	[...container.querySelectorAll('[data-paste-errors]')].map((e) =>
		e.textContent!.replace(/\s+/g, ' ').trim()
	);

describe('PlannerPaste', () => {
	it('summarises matched entries and lists every unrecognised line', () => {
		const { container } = render(PlannerPaste, { props });
		expect(container.querySelector('summary')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
			'Stock 1 item · 2 not recognised'
		);
		expect((screen.getByRole('textbox', { name: 'Stock' }) as HTMLTextAreaElement).value).toBe(props.text);
		expect(problems(container)).toEqual([
			'Not a quantity, line ignored: Line 3: 1,2',
			'Not used by any reaction, ignored: Line 2: Plutonium'
		]);
	});

	it('folds a long list of unknown lines', () => {
		const errors = Array.from({ length: 30 }, (_, i) => ({
			line: i + 1,
			text: `Ore ${i + 1}`,
			reason: 'unknown_name' as const
		}));
		const { container } = render(PlannerPaste, { props: { ...props, result: { quantities: {}, errors } } });
		expect(container.querySelectorAll('[data-paste-errors] > ul > li')).toHaveLength(5);
		const rest = container.querySelector<HTMLDetailsElement>('[data-paste-errors] details')!;
		expect(rest.open).toBe(false);
		expect(rest.querySelector('summary')!.textContent).toBe('and 25 more');
		expect(rest.querySelectorAll('li')).toHaveLength(25);
	});

	it('stays open while its text is typed and recognised', async () => {
		const empty = { quantities: {}, errors: [] };
		const { container, rerender } = render(PlannerPaste, { props: { ...props, text: '', result: empty } });
		const panel = container.querySelector<HTMLDetailsElement>('[data-paste]')!;
		panel.open = true;
		await fireEvent(panel, new Event('toggle'));
		await rerender({ text: 'Cobalt', result: { quantities: { 16640: 1 }, errors: [] } });
		expect(container.querySelector('summary')!.textContent).toMatch(/1\s+item/);
		expect(panel.open).toBe(true);
	});

	it('pluralises the count and shows no error list when everything matched', () => {
		const { container } = render(PlannerPaste, {
			props: {
				...props,
				noun: 'formula' as const,
				label: 'Owned formulas',
				result: { quantities: { 1: 1, 2: 3 }, errors: [] }
			}
		});
		expect(container.querySelector('summary')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
			'Owned formulas 2 formulas'
		);
		expect(screen.queryByRole('list')).toBeNull();
	});
});
