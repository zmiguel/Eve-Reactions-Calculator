/** Cookie with what the visitor last picked on the reaction lists and home boards; the page writes it. */
export const VIEWS_COOKIE = 'rc_views';

/** `composite:chain.home-hybrid:single.sort:marginPct-desc` as a map; parts of another shape are dropped. */
const parse = (text: string) =>
	new Map(
		text
			.split('.')
			.map((part) => /^([\w-]+):([\w-]+)$/.exec(part))
			.filter((m) => m !== null)
			.map((m) => [m[1], m[2]])
	);

const browserCookie = () =>
	document.cookie
		.split('; ')
		.find((c) => c.startsWith(`${VIEWS_COOKIE}=`))
		?.slice(VIEWS_COOKIE.length + 1) ?? '';

/**
 * The remembered pick for `key`, if it is one of the `known` values (the cookie can hold anything).
 * A component starts with the cookie of the request (`sent`), so that it takes over the server's HTML
 * unchanged, and once mounted reads the browser's own, which is newer after a navigation within the site
 * or when the HTML comes from the browser's cache.
 */
export function remembered<T extends string>(
	key: string,
	known: readonly T[],
	sent = browserCookie()
): T | null {
	const value = parse(sent).get(key);
	return known.find((k) => k === value) ?? null;
}

export function remember(key: string, value: string) {
	const picks = [...parse(browserCookie()).set(key, value)].map(([k, v]) => `${k}:${v}`).join('.');
	document.cookie = `${VIEWS_COOKIE}=${picks}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}

export const SORT_KEYS = [
	'name',
	'profitPerSlotDay',
	'marginPct',
	'profit',
	'inputCost',
	'jobCost',
	'outputValue',
	'runs',
	'slots'
] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type Sort = `${SortKey}-${'asc' | 'desc'}`;
export const DEFAULT_SORT: Sort = 'profitPerSlotDay-desc';

/** Column and direction of the reaction lists: one choice for all of them. */
export const rememberedSort = (sent?: string): Sort =>
	remembered(
		'sort',
		SORT_KEYS.flatMap((k): Sort[] => [`${k}-asc`, `${k}-desc`]),
		sent
	) ?? DEFAULT_SORT;
