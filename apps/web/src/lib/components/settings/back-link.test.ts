import { describe, expect, it } from 'vitest';
import { backLink } from './back-link';

const from = (path: string) => backLink(new URL(path, 'https://reactions.coalition.space'));

describe('backLink', () => {
	it('names the page the visitor came from and keeps its query', () => {
		expect(from('/composite?view=chain')).toEqual({
			href: '/composite?view=chain',
			label: 'Composite reactions'
		});
		expect(from('/composite/titanium-carbide')).toEqual({
			href: '/composite/titanium-carbide',
			label: 'the reaction'
		});
		expect(from('/')).toEqual({ href: '/', label: 'the home page' });
		expect(from('/planner')?.label).toBe('the planner');
		expect(from('/profits/jobs')?.label).toBe('Profits');
		expect(from('/about')?.label).toBe('the previous page');
	});

	it('stays on this site and takes only its own sections from the address', () => {
		const back = (href: string) => backLink(new URL(href));
		const site = 'https://reactions.coalition.space';
		for (const path of ['//example.invalid/x', '///example.invalid/x', '/\\example.invalid/x']) {
			const link = back(site + path)!;
			expect(new URL(link.href, site).origin).toBe(site);
			expect(link.label).toBe('the previous page');
		}
		expect(from('/constructor')?.label).toBe('the previous page');
		expect(from('/toString/1')?.label).toBe('the previous page');
	});

	it('is null on a direct visit and for the settings page itself (saving, importing)', () => {
		expect(backLink(null)).toBeNull();
		expect(from('/settings')).toBeNull();
		expect(from('/settings?notice=saved')).toBeNull();
	});
});
