import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SORT, remember, remembered, rememberedSort } from './views';

afterEach(() => vi.unstubAllGlobals());

describe('remembered views', () => {
	it('reads known values from the cookie of the request and ignores junk', () => {
		const sent = 'composite:chain.<b>:x.home-hybrid:single.synth:<script>.sort:marginPct-asc';
		expect(remembered('composite', ['single', 'chain'], sent)).toBe('chain');
		expect(remembered('composite', ['single', 'reprocessed'], sent)).toBeNull();
		expect(remembered('synth', ['single'], sent)).toBeNull();
		expect(rememberedSort(sent)).toBe('marginPct-asc');
		for (const junk of ['', '..::', 'sort:', 'sort:price-desc', 'sort:profit-up', '__proto__:chain'])
			expect(rememberedSort(junk)).toBe(DEFAULT_SORT);
	});

	it('reads and updates the cookie of the browser when nothing was sent', () => {
		const document = { cookie: 'rc_theme=dark; rc_views=composite:chain.junk' };
		vi.stubGlobal('document', document);
		expect(remembered('composite', ['single', 'chain'])).toBe('chain');
		remember('sort', 'profit-desc');
		expect(document.cookie).toBe(
			'rc_views=composite:chain.sort:profit-desc; Path=/; Max-Age=31536000; SameSite=Lax; Secure'
		);
	});
});
