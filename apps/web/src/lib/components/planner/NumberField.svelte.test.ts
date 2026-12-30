import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import NumberField from './NumberField.svelte';

const field = () => screen.getByLabelText('Cycle days') as HTMLInputElement;

function setup(value = 7) {
	const onvalue = vi.fn((n: number) => view.rerender({ value: n }));
	const view = render(NumberField, {
		props: { 'aria-label': 'Cycle days', kind: 'decimal', value, min: 0.25, max: 30, unit: 'days', onvalue }
	});
	return onvalue;
}

describe('NumberField', () => {
	it('takes a decimal comma while typing', async () => {
		const onvalue = setup();
		await fireEvent.input(field(), { target: { value: '3,5' } });
		expect(onvalue).toHaveBeenLastCalledWith(3.5);
		await fireEvent.change(field());
		expect(field().value).toBe('3.5');
		expect(onvalue).toHaveBeenCalledOnce();
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('leaves a decimal that is still being typed as it is', async () => {
		const onvalue = setup(2.5);
		await fireEvent.input(field(), { target: { value: '2.' } });
		expect(field().value).toBe('2.');
		expect(onvalue).not.toHaveBeenCalled();
		await fireEvent.input(field(), { target: { value: `${field().value}7` } });
		expect(onvalue).toHaveBeenLastCalledWith(2.7);
		// Left like that, it counts.
		await fireEvent.input(field(), { target: { value: '3.0' } });
		await fireEvent.change(field());
		expect(onvalue).toHaveBeenLastCalledWith(3);
		expect(field().value).toBe('3');
	});

	it('corrects what is out of range when done, and says so', async () => {
		const onvalue = setup();
		await fireEvent.input(field(), { target: { value: '100' } });
		expect(onvalue).not.toHaveBeenCalled();
		await fireEvent.change(field());
		expect(onvalue).toHaveBeenLastCalledWith(30);
		expect(field().value).toBe('30');
		expect(screen.getByRole('alert').textContent).toBe('Highest is 30 days.');
		await fireEvent.change(field(), { target: { value: '0.1' } });
		expect(screen.getByRole('alert').textContent).toBe('Lowest is 0.25 days.');
	});

	it('keeps the value for text that is no number, silently for an emptied field', async () => {
		const onvalue = setup();
		await fireEvent.change(field(), { target: { value: '' } });
		expect(field().value).toBe('7');
		expect(screen.queryByRole('alert')).toBeNull();
		await fireEvent.change(field(), { target: { value: 'week' } });
		expect(field().value).toBe('7');
		expect(screen.getByRole('alert').textContent).toBe('Enter a number, like 3.5.');
		expect(onvalue).not.toHaveBeenCalled();
	});

	it('steps with the arrow keys within the limits', async () => {
		const onvalue = setup(29.5);
		await fireEvent.keyDown(field(), { key: 'ArrowUp' });
		expect(onvalue).toHaveBeenLastCalledWith(30);
		await fireEvent.keyDown(field(), { key: 'ArrowDown' });
		expect(onvalue).toHaveBeenLastCalledWith(29);
	});
});
