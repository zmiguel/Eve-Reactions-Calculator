import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beforeNavigateHooks, gotoCalls, resetNavigation } from '../../../test/shims/app/navigation';
import DatePicker from './DatePicker.svelte';

const props = { min: '2025-09-01', max: '2026-10-05', path: '/biochemical' };
const input = () => screen.getByLabelText('Prices as of') as HTMLInputElement;
/** What a browser sends for each complete date. */
async function enter(value: string) {
	await fireEvent.input(input(), { target: { value } });
	await fireEvent.change(input());
}

beforeEach(() => resetNavigation());
afterEach(() => vi.useRealTimers());

describe('DatePicker', () => {
	it('renders the bounds and the current value', () => {
		render(DatePicker, { ...props, value: '2026-10-01' });
		expect(input().type).toBe('date');
		expect(input().min).toBe('2025-09-01');
		expect(input().max).toBe('2026-10-05');
		expect(input().value).toBe('2026-10-01');
	});

	it('navigates to ?date=YYYY-MM-DD when a date in range is picked', async () => {
		render(DatePicker, { ...props, value: null });
		await enter('2026-10-03');
		expect(gotoCalls.map((c) => c.url)).toEqual(['/biochemical?date=2026-10-03']);
	});

	it.each(['2026-10-06', '2025-08-31'])('does not navigate for %s outside the bounds', async (value) => {
		render(DatePicker, { ...props, value: null });
		await enter(value);
		expect(gotoCalls).toEqual([]);
		expect(screen.getByText('Pick a date between 2025-09-01 and 2026-10-05.')).toBeTruthy();
		expect(input().getAttribute('aria-invalid')).toBe('true');
	});

	it('leaves the field alone while a date is typed and takes it after a pause', async () => {
		vi.useFakeTimers();
		render(DatePicker, { ...props, value: '2026-10-01' });
		// Chrome fires `change` for every digit of the day and the year.
		for (const value of ['2026-10-03', '0002-10-03', '0020-10-03', '0202-10-03', '2026-10-03']) {
			await fireEvent.keyDown(input());
			await enter(value);
			vi.advanceTimersByTime(300);
			expect([input().value, input().getAttribute('aria-invalid')]).toEqual([value, 'false']);
			expect(gotoCalls).toEqual([]);
		}
		vi.advanceTimersByTime(700);
		expect(gotoCalls).toEqual([{ url: '/biochemical?date=2026-10-03', opts: { reset: false } }]);
	});

	it('waits for the rest of a year however slowly it is typed', async () => {
		vi.useFakeTimers();
		render(DatePicker, { ...props, value: null });
		await fireEvent.keyDown(input());
		await enter('0002-10-03');
		vi.advanceTimersByTime(5000);
		expect([input().value, gotoCalls.length]).toEqual(['0002-10-03', 0]);
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('drops a typed date when a link is followed before the pause is over', async () => {
		vi.useFakeTimers();
		render(DatePicker, { ...props, value: null });
		await fireEvent.keyDown(input());
		await enter('2026-10-03');
		for (const leave of beforeNavigateHooks) leave({});
		vi.advanceTimersByTime(5000);
		expect(gotoCalls).toEqual([]);
	});

	it('returns to live prices when cleared or via the button, which hands on the focus', async () => {
		render(DatePicker, { ...props, value: '2026-10-01' });
		await enter('');
		await fireEvent.click(screen.getByRole('button', { name: 'Live prices' }));
		expect(document.activeElement).toBe(input());
		expect(gotoCalls.map((c) => c.url)).toEqual(['/biochemical', '/biochemical']);
	});

	it('hides the live button when already live', () => {
		render(DatePicker, { ...props, value: null });
		expect(screen.queryByRole('button', { name: 'Live prices' })).toBeNull();
	});
});
