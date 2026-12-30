import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { compositeData, homeData, reactorData } from '../test/listing-pages';
import HomePage from './+page.svelte';
import ReactorPage from './[reactor=reactor]/+page.svelte';

afterEach(() => {
	document.head.innerHTML = '';
	// A picked view is remembered in a cookie.
	document.cookie = 'rc_views=; Path=/; Max-Age=0';
});

const board = (reactor: string) => document.querySelector(`[data-board="${reactor}"]`) as HTMLElement;

describe('home page', () => {
	it('renders SEO, status, reactor boards with view tabs and input moves', async () => {
		render(HomePage, { data: homeData } as never);
		expect(document.title).toBe('Home | EVE Reactions Calculator');
		expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
			homeData.home.description
		);
		const ld = JSON.parse(document.head.querySelector('script[type="application/ld+json"]')!.textContent!);
		expect(ld.map((x: { '@type': string }) => x['@type'])).toEqual(['WebSite', 'WebApplication']);
		expect(ld[1]).toMatchObject({
			applicationCategory: 'UtilitiesApplication',
			operatingSystem: 'Web',
			offers: { '@type': 'Offer', price: '0' }
		});
		expect(screen.getByText('5 min ago')).toBeTruthy();
		expect(screen.getByText('7 days, 2026-09-29 to 2026-10-05')).toBeTruthy();
		expect(screen.getByText(/Ignoitton\s+4\.12%/)).toBeTruthy();
		expect(screen.getByText(/3421648/)).toBeTruthy();

		const composite = board('composite');
		const row = composite.querySelector('[data-testid="board-row"]')!;
		const text = (key: string) =>
			row.querySelector(`[data-field="${key}"]`)!.textContent!.replace(/\s+/g, ' ').trim();
		expect(['name', 'average', 'days', 'market', 'now'].map(text)).toEqual([
			'Fullerides',
			'3.00M',
			'7/7 days',
			'room for 12 slots',
			'2.50M'
		]);
		expect(screen.getByRole('link', { name: /^Fullerides/ }).getAttribute('href')).toBe(
			'/composite/fullerides'
		);

		await fireEvent.click(screen.getAllByRole('button', { name: 'Full chain' })[0]);
		expect(screen.queryByRole('link', { name: /^Fullerides/ })).toBeNull();
		expect(screen.getByRole('link', { name: /^Sylramic Fibers/ }).getAttribute('href')).toBe(
			'/composite/sylramic-fibers?view=chain'
		);
		// A chain priced with unrefined routes (setting on) opens on the tab that shows them.
		expect(screen.getByRole('link', { name: /^Ferrogel/ }).getAttribute('href')).toBe(
			'/composite/ferrogel?view=unrefined'
		);
		// A reaction without a chain is ranked with its buy-inputs numbers and says so.
		const odd = screen.getByRole('link', { name: /^Odd Composite/ });
		expect(odd.getAttribute('href')).toBe('/composite/odd-composite');
		expect(odd.parentElement!.textContent).toContain('Buy inputs');

		expect(board('biochemical').textContent).toContain(
			'No product was profitable on most of the last 7 days.'
		);
		expect(board('biochemical').querySelector('[data-thin-note]')!.textContent).toContain(
			'2 more are profitable'
		);
		expect(board('hybrid').querySelector('[role="group"]')).toBeNull();
		expect(board('hybrid').textContent).toContain('n/a');

		expect(screen.getByText('+13.8%').className).toContain('text-loss');
		expect(screen.getByText('-13.0%').className).toContain('text-gain');
		expect(screen.getByText('Hydrocarbons').tagName).toBe('SPAN');
	});

	it('opens boards on the full chain when that is the default view', () => {
		render(HomePage, { data: { ...homeData, defaultTabs: { view: 'chain', output: 'product' } } } as never);
		expect(screen.getAllByRole('button', { name: 'Full chain' })[0].getAttribute('aria-pressed')).toBe(
			'true'
		);
		expect(screen.getByRole('link', { name: /^Sylramic Fibers/ }).getAttribute('href')).toBe(
			'/composite/sylramic-fibers'
		);
	});

	it('opens a board on the view picked last and remembers the next pick', async () => {
		document.cookie = 'rc_views=home-composite:chain; Path=/';
		render(HomePage, { data: homeData } as never);
		await tick();
		expect(screen.getByRole('link', { name: /^Sylramic Fibers/ })).toBeTruthy();
		await fireEvent.click(screen.getAllByRole('button', { name: 'Buy inputs' })[0]);
		expect(document.cookie).toContain('home-composite:single');
	});

	it('says when there is no price history or market statistics', () => {
		const data = {
			home: {
				...homeData.home,
				window: null,
				inputs: { up: [], down: [], minPct: 1, available: false }
			}
		};
		render(HomePage, { data } as never);
		expect(screen.getAllByText('No daily price history yet.')).toHaveLength(3);
		expect(screen.getByText('Market statistics are not available yet.')).toBeTruthy();
		expect(screen.getByText('n/a')).toBeTruthy();
	});

	it('shows the data-missing state', () => {
		render(HomePage, { data: { home: null } } as never);
		expect(screen.getByRole('status').textContent).toContain('Market data is not available yet');
	});
});

describe('reactor page', () => {
	it('renders title, intro, canonical, settings chip and tier sections', () => {
		render(ReactorPage, { data: reactorData(null, false) } as never);
		expect(document.title).toBe('Hybrids | EVE Reactions Calculator');
		expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
			'https://reactions.coalition.space/hybrid'
		);
		expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
		expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hybrid Reactions');
		expect(screen.getByText(/Live prices, updated 2 min ago/)).toBeTruthy();
		expect(screen.getByRole('link', { name: /Tatara/ }).getAttribute('href')).toBe('/settings');
		expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('Polymers');
		expect(screen.queryByRole('note')).toBeNull();
	});

	it('is noindex with an approximate notice for historical dates', () => {
		render(ReactorPage, { data: reactorData('2026-09-06', true) } as never);
		expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
		expect(screen.getByRole('note').textContent).toContain('Approximate prices');
		expect(screen.getByText('2026-09-06')).toBeTruthy();
	});

	it('shows the data-missing state', () => {
		render(ReactorPage, {
			data: { ...reactorData(null, false), listing: null }
		} as never);
		expect(screen.getByRole('status').textContent).toContain('Market data is not available yet');
	});

	it('changes the title and the price line on a page the browser has translated', async () => {
		const { rerender } = render(ReactorPage, { data: compositeData } as never);
		const heading = () => screen.getByRole('heading', { level: 1 });
		/** Like Chrome: the words move into elements the page does not know. */
		const translate = () => {
			const texts = document.createTreeWalker(heading().closest('header')!, NodeFilter.SHOW_TEXT);
			const nodes: Text[] = [];
			while (texts.nextNode()) nodes.push(texts.currentNode as Text);
			for (const node of nodes) {
				const font = document.createElement('font');
				font.textContent = node.data;
				node.replaceWith(font);
			}
		};
		translate();
		await rerender({ data: reactorData('2026-09-06', false) } as never);
		expect(heading().textContent).toBe('Hybrid Reactions');
		expect(screen.queryByText(/Live prices, updated/)).toBeNull();
		translate();
		await rerender({ data: reactorData('2026-09-07', false) } as never);
		expect(screen.getByText('2026-09-07')).toBeTruthy();
		expect(screen.queryByText('2026-09-06')).toBeNull();
	});

	const names = () =>
		screen.getAllByTestId('reaction-row').map((tr) => tr.querySelector('[data-field="name"]')!.textContent);

	it('opens with the view and sorting picked last and remembers the next ones', async () => {
		document.cookie = 'rc_views=composite:chain.sort:marginPct-desc; Path=/';
		render(ReactorPage, { data: compositeData } as never);
		await tick();
		expect(screen.getByRole('button', { name: /^Full chain/ }).getAttribute('aria-pressed')).toBe('true');
		expect(names()).toEqual(['Titanium Carbide', 'Ferrogel', 'Carbon Fiber']);
		const sorted = () => screen.getAllByRole('columnheader').filter((h) => h.ariaSort !== 'none');
		expect(sorted().map((h) => h.querySelector('button')!.textContent!.trim().split(' ')[0])).toEqual([
			'Margin',
			'Margin'
		]);

		await fireEvent.click(screen.getAllByRole('button', { name: /^Reaction/ })[1]);
		expect(names()).toEqual(['Ferrogel', 'Titanium Carbide', 'Carbon Fiber']);
		expect(document.cookie).toContain('composite:chain.sort:name-asc');
	});

	it('offers only the tables a search leaves, says how many reactions it found, and clears it', async () => {
		render(ReactorPage, { data: compositeData } as never);
		const tiers = () =>
			[...document.querySelectorAll('nav[aria-label="Tiers"]')[0].querySelectorAll('a')].map((a) =>
				a.textContent!.replace(/\s+/g, ' ').trim()
			);
		expect(tiers()).toEqual(['Composite 2', 'Intermediate 1']);
		const search = screen.getByRole('searchbox');
		await fireEvent.input(search, { target: { value: 'fiber' } });
		expect(tiers()).toEqual(['Intermediate 1']);
		expect(names()).toEqual(['Carbon Fiber']);
		expect(screen.getByText('1 reaction found').getAttribute('role')).toBe('status');

		await fireEvent.input(search, { target: { value: 'zzz' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Clear the search' }));
		expect(names()).toHaveLength(3);
		expect(document.activeElement).toBe(search);
	});
});
