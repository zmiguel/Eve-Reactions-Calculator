/**
 * Test shim for `$app/state` (web-components project). `page` is a plain object; tests set the current
 * URL with `setPage({ url })` before rendering and call `resetPage()` afterwards (import by relative path).
 */
import { SvelteMap } from 'svelte/reactivity';

type PageState = {
	url: URL;
	params: Record<string, string>;
	route: { id: string | null };
	status: number;
	error: App.Error | null;
	data: Record<string, unknown>;
	form: unknown;
	state: App.PageState;
	shallow: { url: URL } | null;
};

const initial = (): PageState => ({
	url: new URL('http://localhost/'),
	params: {},
	route: { id: null },
	status: 200,
	error: null,
	data: {},
	form: null,
	state: {},
	shallow: null
});

/** The address after a shallow `goto`, reactive as in SvelteKit: every table on the page follows it. */
const shallow = new SvelteMap<'now', PageState['shallow']>();

export const page: PageState = Object.defineProperty(initial(), 'shallow', {
	enumerable: true,
	get: () => shallow.get('now') ?? null,
	set: (value: PageState['shallow']) => void shallow.set('now', value)
});

export function setPage(next: Partial<Omit<PageState, 'url'>> & { url?: string | URL }) {
	const { url, ...rest } = next;
	Object.assign(page, rest);
	if (url !== undefined) page.url = new URL(url, 'http://localhost/');
}

export function resetPage() {
	Object.assign(page, initial());
}

export const navigating = { from: null, to: null, type: null, willUnload: null, delta: null, complete: null };

export const updated = {
	current: false,
	check: async () => false
};
