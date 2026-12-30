import { render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InventoryPageData, InventorySourcePlacesView } from '#lib/inventory/types.js';
import { refreshAllCalls, resetNavigation } from '../../../test/shims/app/navigation';
import { resetPage, setPage } from '../../../test/shims/app/state';
import Page from './+page.svelte';

const NOW = Date.UTC(2026, 9, 12, 12);
const JITA = 60003760;

const alpha: InventorySourcePlacesView = {
	sourceId: 1,
	kind: 'character',
	ownerName: 'Alpha',
	characterName: 'Alpha',
	status: 'ok',
	lastSyncedAt: Date.UTC(2026, 9, 12, 11, 59),
	places: [
		{
			locationId: JITA,
			kind: 'station',
			name: 'Jita IV - Moon 4 - Caldari Navy Assembly Plant',
			systemName: 'Jita',
			buckets: [{ bucket: 'hangar', label: 'Hangar', selected: true, formulas: 1, materials: 2 }]
		}
	]
};

const seedCorp: InventorySourcePlacesView = {
	sourceId: 2,
	kind: 'corporation',
	ownerName: 'Seed Corp',
	characterName: 'Alpha',
	status: 'pending',
	lastSyncedAt: null,
	places: []
};

function data(overrides: Partial<InventoryPageData> = {}) {
	const page: InventoryPageData = {
		sources: [alpha, seedCorp],
		summary: {
			formulas: [],
			materials: { fuel: [], raw: [], intermediate: [], product: [] },
			totalValue: 0,
			showPaid: false,
			empty: 'no_selection'
		},
		refreshing: false,
		...overrides
	};
	return { user: { characterId: 90000001, name: 'Alpha', isAdmin: false }, ...page };
}

function renderPage(pageData = data(), form: unknown = null) {
	return render(Page, { props: { data: pageData, form, params: {} } as never });
}

beforeEach(() => {
	vi.useFakeTimers({ now: NOW });
	resetNavigation();
	setPage({ url: 'https://reactions.coalition.space/account/inventory' });
});

afterEach(() => {
	vi.useRealTimers();
	resetPage();
	document.head.innerHTML = '';
});

describe('/account/inventory page', () => {
	it('is noindex and lists the places of each connection with its status, and the summary', () => {
		const { container } = renderPage();
		expect(document.title).toContain('Inventory');
		expect(document.head.innerHTML).toContain('noindex');
		const [first, second] = [...container.querySelectorAll('article[data-source]')];
		expect([first, second].map((a) => a?.getAttribute('aria-label'))).toEqual(['Alpha', 'Seed Corp']);

		const status = first!.querySelector('[data-status]')!;
		expect(status.textContent).toContain('Synced 1 min ago');
		expect(status.querySelector('time')?.getAttribute('title')).toBe('2026-10-12 11:59 UTC');
		expect(first!.querySelector('form[action="?/select"]')?.getAttribute('data-places')).toBe('1');
		expect(
			[...first!.querySelectorAll<HTMLInputElement>('[data-place] input[type="checkbox"]')].map((i) => [
				i.value,
				i.checked
			])
		).toEqual([[`${JITA}:hangar`, true]]);

		// Never synced and nothing found yet: the status line only.
		expect(second!.querySelector('[data-status]')?.textContent).toContain('Not synced yet');
		expect(second!.querySelector('form[action="?/select"]')).toBeNull();
		expect(second!.querySelector('[data-no-places]')).toBeNull();

		expect(container.querySelector('[data-no-connections]')).toBeNull();
		expect(container.querySelector('[data-empty="no_selection"]')).not.toBeNull();
		// Connections are managed on their own page.
		expect(
			container.querySelector('form[action="?/sync"], form[action="?/remove"], form[action="?/add"]')
		).toBeNull();
	});

	it('leads with the total value once the ticked places hold something', () => {
		const raw = {
			typeId: 16634,
			name: 'Atmospheric Gases',
			quantity: 10,
			unitValue: 5,
			value: 50,
			paid: null
		};
		const { container, unmount } = renderPage(
			data({
				summary: {
					formulas: [{ blueprintTypeId: 46166, name: 'Formula', count: 2, places: [] }],
					materials: { fuel: [], raw: [raw], intermediate: [], product: [] },
					totalValue: 46_468_000,
					showPaid: false,
					empty: null
				}
			})
		);
		expect(container.querySelector('[data-total]')?.textContent).toBe('46.47M');
		const facts = [...container.querySelectorAll('dl dt')].map((dt) => [
			dt.textContent,
			dt.nextElementSibling!.textContent
		]);
		expect(facts.slice(1)).toEqual([
			['Places counted', '1 of 1'],
			['Formulas', '2'],
			['Different materials', '1']
		]);
		unmount();
		expect(renderPage().container.querySelector('[data-total]')).toBeNull();
	});

	it('while a connection syncs, says that its places are left out and does not count them', () => {
		const fuel = {
			typeId: 4051,
			name: 'Nitrogen Fuel Block',
			quantity: 1,
			unitValue: 5,
			value: 5,
			paid: null
		};
		const summary = {
			...data().summary,
			materials: { fuel: [fuel], raw: [], intermediate: [], product: [] },
			empty: null
		};
		const syncing = { ...seedCorp, status: 'running' as const, places: alpha.places };
		const counted = (container: HTMLElement) =>
			container.querySelectorAll('dl')[1]!.querySelector('dd')!.textContent;

		const { container, unmount } = renderPage(data({ sources: [alpha, syncing], summary }));
		expect(container.querySelector('[data-left-out]')!.textContent).toMatch(/Seed Corp\s+is syncing/);
		expect(counted(container)).toBe('1 of 2');
		unmount();

		const after = renderPage(data({ sources: [alpha, { ...syncing, status: 'ok' }], summary }));
		expect(after.container.querySelector('[data-left-out]')).toBeNull();
		expect(counted(after.container)).toBe('2 of 2');
	});

	it('a synced connection without places says so', () => {
		const { container } = renderPage(data({ sources: [{ ...alpha, places: [] }] }));
		expect(container.querySelector('[data-no-places]')).not.toBeNull();
	});

	it('without connections, links to the Connections page', () => {
		const { container } = renderPage(
			data({
				sources: [],
				summary: { ...data().summary, empty: 'no_sources' }
			})
		);
		expect(container.querySelector('article[data-source]')).toBeNull();
		expect(container.querySelector('[data-no-connections] a')?.getAttribute('href')).toBe(
			'/account/connections'
		);
		expect(container.querySelector('[data-empty="no_sources"]')).not.toBeNull();
	});

	it('shows the notice of a save', () => {
		const { container } = renderPage(data(), { notice: { ok: true, text: 'Selection saved.' } });
		const notice = container.querySelector('[data-notice]')!;
		expect([notice.getAttribute('role'), notice.getAttribute('data-notice')]).toEqual(['status', 'ok']);
	});

	it('refreshes the page data every 10 s while refreshing, then stops', async () => {
		const view = renderPage(data({ refreshing: true }));
		await tick();
		expect(screen.getByText('Updating every 10 s')).toBeTruthy();
		await vi.advanceTimersByTimeAsync(25_000);
		expect(refreshAllCalls).toEqual([NOW + 10_000, NOW + 20_000]);

		await view.rerender({ data: data() } as never);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(refreshAllCalls).toHaveLength(2);
		expect(screen.queryByText('Updating every 10 s')).toBeNull();
	});

	it('does not refresh when nothing syncs, and stops when the page is left', async () => {
		renderPage();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(refreshAllCalls).toEqual([]);

		const view = renderPage(data({ refreshing: true }));
		await tick();
		view.unmount();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(refreshAllCalls).toEqual([]);
	});
});
