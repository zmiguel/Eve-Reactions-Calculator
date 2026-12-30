import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paginate, pageParam, withPage } from '#lib/paging.js';
import { resetNavigation, shallowUrls } from '../../../test/shims/app/navigation';
import { page, resetPage, setPage } from '../../../test/shims/app/state';
import Harness from '../../../test/PagedTableHarness.svelte';

const items = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}` }));
/** Pages of ten, so that 23 items make three. */
const tens = (n: number, all = items) => paginate(all, n, 10);
const ids = (container: HTMLElement) =>
	[...container.querySelectorAll('[data-row]')].map((r) => Number(r.getAttribute('data-row')));

beforeEach(() => setPage({ url: 'https://reactions.coalition.space/profits?period=30&p=2' }));
afterEach(() => {
	resetPage();
	resetNavigation();
	vi.unstubAllGlobals();
});

describe('paging helpers', () => {
	it('slices the rows into pages and clamps the page', () => {
		expect(tens(3)).toMatchObject({ page: 3, pageCount: 3, total: 23 });
		expect(tens(3).rows.map((r) => r.id)).toEqual([21, 22, 23]);
		expect(tens(99).page).toBe(3);
		expect(tens(0).page).toBe(1);
		expect(paginate([], 4)).toEqual({ rows: [], page: 1, pageCount: 1, total: 0 });
	});

	it('reads and writes a page parameter, keeping the other parameters', () => {
		const url = new URL('https://x/profits?period=30&p=2');
		expect(pageParam(url, 'p')).toBe(2);
		expect(pageParam(new URL('https://x/?p=-1'), 'p')).toBe(1);
		expect(withPage(url, 'p', 3)).toBe('/profits?period=30&p=3');
		expect(withPage(url, 'p', 1)).toBe('/profits?period=30');
	});
});

describe('PagedTable', () => {
	it('renders the page with links that keep the other query parameters (works without JS)', () => {
		const { container } = render(Harness, { data: tens(2) });
		expect(ids(container)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
		expect(container.querySelector('[data-range]')?.textContent?.replace(/\s+/g, ' ')).toBe(
			'11 to 20 of 23 items'
		);
		expect(container.querySelector('a[rel="prev"]')?.getAttribute('href')).toBe('/profits?period=30');
		expect(container.querySelector('a[rel="next"]')?.getAttribute('href')).toBe('/profits?period=30&p=3');
	});

	it('Next fetches the next page from the endpoint and swaps the rows in place', async () => {
		const fetch = vi.fn(async () => Response.json(tens(3)));
		vi.stubGlobal('fetch', fetch);
		const { container } = render(Harness, { data: tens(2) });
		await fireEvent.click(container.querySelector('a[rel="next"]')!);
		await vi.waitFor(() => expect(ids(container)).toEqual([21, 22, 23]));
		expect(fetch).toHaveBeenCalledWith('/profits/data/test?period=30&p=3', {
			headers: { accept: 'application/json' }
		});
		expect(shallowUrls).toEqual(['/profits?period=30&p=3']);
		expect(container.querySelector('a[rel="next"]')).toBeNull();
	});

	it('a table that starts above the screen is shown from its first row again', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(tens(3)))
		);
		const { container } = render(Harness, { data: tens(2) });
		const box = container.querySelector('table')!.parentElement!;
		box.scrollIntoView = vi.fn();
		box.getBoundingClientRect = () => new DOMRect(0, -700, 800, 1500);
		await fireEvent.click(container.querySelector('a[rel="next"]')!);
		await vi.waitFor(() => expect(box.scrollIntoView).toHaveBeenCalled());
		expect(box.style.minHeight).toBe('');
	});

	it('on the last page the focus moves from Next, now plain text, to Previous', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(tens(3)))
		);
		const { container } = render(Harness, { data: tens(2) });
		const next = container.querySelector<HTMLAnchorElement>('a[rel="next"]')!;
		next.focus();
		await fireEvent.click(next);
		await vi.waitFor(() => expect(document.activeElement?.getAttribute('rel')).toBe('prev'));
	});

	it('Back to a page loaded in place shows its rows at once, from the history entry', () => {
		const third = tens(3);
		setPage({
			url: 'https://reactions.coalition.space/profits?period=30',
			shallow: { url: new URL('https://reactions.coalition.space/profits?period=30&p=3') },
			state: { tables: { p: third } }
		});
		vi.stubGlobal(
			'fetch',
			vi.fn(() => new Promise(() => {}))
		);
		const { container } = render(Harness, { data: tens(1) });
		expect(ids(container)).toEqual([21, 22, 23]);
		expect(page.state.tables?.p).toBe(third);
	});

	it('new data of another page than the address says loads the page of the address again', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(tens(3)))
		);
		const { container, rerender } = render(Harness, { data: tens(2) });
		await fireEvent.click(container.querySelector('a[rel="next"]')!);
		await vi.waitFor(() => expect(shallowUrls).toHaveLength(1));
		// A saved form loads the page of the first address again.
		await rerender({ data: tens(2) });
		await vi.waitFor(() => expect(ids(container)).toEqual([21, 22, 23]));
		expect(fetch).toHaveBeenLastCalledWith('/profits/data/test?period=30&p=3', expect.anything());
		// Other rows of the page the address names, as after a filter: those.
		setPage({ url: 'https://reactions.coalition.space/profits?period=7', shallow: null });
		await rerender({ data: tens(1, items.slice(0, 12)) });
		await vi.waitFor(() => expect(ids(container)[0]).toBe(1));
	});

	it('paging one table keeps the page of another table on the same page', async () => {
		setPage({ url: 'https://reactions.coalition.space/profits?period=30' });
		const fetch = vi.fn(async () => Response.json(tens(2)));
		vi.stubGlobal('fetch', fetch);
		const a = render(Harness, { data: tens(1), param: 'a' });
		const b = render(Harness, { data: tens(1), param: 'b' });
		await fireEvent.click(a.container.querySelector('a[rel="next"]')!);
		await vi.waitFor(() => expect(shallowUrls).toEqual(['/profits?period=30&a=2']));
		await fireEvent.click(b.container.querySelector('a[rel="next"]')!);
		await vi.waitFor(() => expect(shallowUrls).toHaveLength(2));
		expect(shallowUrls[1]).toBe('/profits?period=30&a=2&b=2');
		expect(fetch).toHaveBeenLastCalledWith('/profits/data/test?period=30&a=2&b=2', {
			headers: { accept: 'application/json' }
		});
		// The links (used without JS or to open in a new tab) carry both pages too.
		expect(a.container.querySelector('a[rel="prev"]')?.getAttribute('href')).toBe('/profits?period=30&b=2');
		expect(b.container.querySelector('a[rel="prev"]')?.getAttribute('href')).toBe('/profits?period=30&a=2');
	});

	it('a typed text and an open question stay with their row when a row above leaves the list', async () => {
		const { container, rerender } = render(Harness, { data: tens(1) });
		const field = (id: number) => container.querySelector<HTMLInputElement>(`[data-row="${id}"] input`)!;
		await fireEvent.input(field(1), { target: { value: 'one' } });
		await fireEvent.input(field(2), { target: { value: 'two' } });
		await rerender({ data: tens(1, items.slice(1)) });
		expect([field(2).value, field(3).value]).toEqual(['two', '']);
	});

	it('says the rows to a screen reader after a change of page or filters, not on load or after a save', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(tens(2)))
		);
		setPage({ url: 'https://reactions.coalition.space/profits/jobs' });
		const { container, rerender } = render(Harness, { data: tens(1), param: 'page' });
		const said = () => container.querySelector('[role="status"]')!.textContent;
		await rerender({ data: tens(1, items.slice(1)) });
		expect(said()).toBe('');
		await fireEvent.click(container.querySelector('a[rel="next"]')!);
		await vi.waitFor(() => expect(said()).toBe('11 to 20 of 23 items'));
		setPage({ url: 'https://reactions.coalition.space/profits/jobs?status=running' });
		await rerender({ data: paginate([], 1) });
		expect(said()).toBe('No items match these filters.');
	});

	it('hides the pager for a single page and shows the empty state without rows', () => {
		const one = render(Harness, { data: tens(1, items.slice(0, 4)) });
		expect(one.container.querySelector('[data-pager]')).toBeNull();
		one.unmount();
		const none = render(Harness, { data: paginate([], 1) });
		expect(none.container.querySelector('[data-empty]')).not.toBeNull();
		expect(none.container.querySelector('table')).toBeNull();
	});
});
