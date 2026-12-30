import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { compositeData, homeData } from '../test/listing-pages';
import HomePage from './+page.svelte';
import ReactorPage from './[reactor=reactor]/+page.svelte';

const html = (body: string) => body.replace(/<!--.*?-->/gs, '').replace(/\s+/g, ' ');
const views = 'composite:chain.home-composite:chain.sort:marginPct-desc';

/** Picked on another visit: the server's HTML already has them, so nothing jumps when the page starts. */
describe('remembered views (server-rendered)', () => {
	it('sorts a reaction list and opens its tab by the cookie of the request', () => {
		const order = (data: object) =>
			html(render(ReactorPage, { props: { data } } as never).body).match(/(?<=data-field="name">)[^<]+/g);
		expect(order(compositeData)).toEqual(['Ferrogel', 'Titanium Carbide', 'Carbon Fiber']);
		expect(order({ ...compositeData, views })).toEqual(['Titanium Carbide', 'Ferrogel', 'Carbon Fiber']);
		const page = html(render(ReactorPage, { props: { data: { ...compositeData, views } } } as never).body);
		expect(page).toMatch(/aria-pressed="true"> ?Full chain/);
		expect(page).toMatch(/aria-sort="descending">(?:(?!<\/th>).)*<button[^>]*> ?Margin/s);
	});

	it('opens a home board on the view of the cookie', () => {
		expect(render(HomePage, { props: { data: homeData } } as never).body).not.toContain('Sylramic Fibers');
		expect(render(HomePage, { props: { data: { ...homeData, views } } } as never).body).toContain(
			'Sylramic Fibers'
		);
	});
});
