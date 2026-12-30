import type { createApiReference } from '@scalar/api-reference';
import { SITE_URL } from '#lib/site.js';

/** The OpenAPI document the `/api` reference renders. */
export const OPENAPI_URL = '/api/v2/openapi.json';

type ScalarConfiguration = Exclude<Parameters<typeof createApiReference>[1], unknown[]>;

/**
 * Scalar theme (`theme: 'none'`): the site's design tokens (`app.css`), which switch between light and dark
 * themselves. Scalar scopes colours to `body.light-mode` / `body.dark-mode`; `--scalar-custom-header-height`
 * keeps its sticky sidebar below the fixed header.
 */
export const SCALAR_CSS = `
.scalar-app {
	--scalar-font: var(--font-sans, ui-sans-serif, system-ui, sans-serif);
	--scalar-font-code: var(--font-mono, ui-monospace, monospace);
	--scalar-custom-header-height: var(--header-h);
	--scalar-radius: 6px;
	--scalar-radius-lg: 8px;
	--scalar-radius-xl: 12px;
	--scalar-paragraph: 14px;
	--scalar-page-description: 15px;
	--scalar-heading-1: 22px;
	--scalar-heading-2: 18px;
}
.light-mode, .dark-mode {
	--scalar-background-1: var(--color-page);
	--scalar-background-2: var(--color-surface);
	--scalar-background-3: var(--color-raised);
	--scalar-background-accent: var(--color-accent-soft);
	--scalar-color-1: var(--color-ink);
	--scalar-color-2: var(--color-ink-2);
	--scalar-color-3: var(--color-muted);
	--scalar-color-accent: var(--color-accent);
	--scalar-color-blue: var(--color-accent);
	--scalar-border-color: var(--color-line);
	--scalar-link-color: var(--color-accent);
	--scalar-link-color-hover: var(--color-accent);
	--scalar-button-1: var(--color-accent-fill);
	--scalar-button-1-hover: var(--color-accent-hover);
	--scalar-button-1-color: #fff;
	--scalar-sidebar-background-1: var(--color-page);
	--scalar-sidebar-item-active-background: var(--color-raised);
	--scalar-sidebar-item-hover-background: var(--color-raised);
	--scalar-sidebar-color-active: var(--color-ink);
	--scalar-sidebar-search-background: var(--color-well);
}
`;

/**
 * Scalar API reference configuration for `/api`: the site theme in the current colour mode, no
 * Scalar dark-mode toggle, and nothing that talks to Scalar's services (telemetry, agent, MCP,
 * developer toolbar, hosted client/proxy, web fonts). Off production the current origin is offered
 * first so "Test request" hits the server the page came from.
 */
export function scalarConfig(dark: boolean, origin: string): ScalarConfiguration {
	return {
		url: OPENAPI_URL,
		layout: 'modern',
		theme: 'none',
		customCss: SCALAR_CSS,
		withDefaultFonts: false,
		forceDarkModeState: dark ? 'dark' : 'light',
		hideDarkModeToggle: true,
		hideClientButton: true,
		documentDownloadType: 'direct',
		defaultHttpClient: { targetKey: 'shell', clientKey: 'curl' },
		featuredClients: ['shell/curl', 'js/fetch', 'node/fetch', 'python/requests', 'php/guzzle'],
		telemetry: false,
		showDeveloperTools: 'never',
		agent: { disabled: true },
		mcp: { disabled: true },
		...(origin === SITE_URL
			? {}
			: {
					servers: [
						{ url: origin, description: 'This server' },
						{ url: SITE_URL, description: 'Production' }
					]
				})
	};
}

/**
 * Scalar writes `history.pushState({})` / `replaceState({})` (sidebar clicks, scroll-spy hashes). An
 * entry without SvelteKit's `sveltekit:*` keys breaks Back from another page (SvelteKit then only
 * rewrites the URL and keeps the other page on screen), so while Scalar is mounted its writes inherit
 * the current entry's keys. SvelteKit's own writes pass through unchanged.
 */
function keepRouterState(): () => void {
	const { pushState, replaceState } = history;
	const wrap = (write: History['pushState']): History['pushState'] =>
		function (this: History, state, unused, url) {
			const own =
				state !== null &&
				typeof state === 'object' &&
				Object.keys(state).some((key) => key.startsWith('sveltekit:'));
			return write.call(this, own ? state : { ...history.state, ...state }, unused, url);
		};
	history.pushState = wrap(pushState);
	history.replaceState = wrap(replaceState);
	return () => {
		history.pushState = pushState;
		history.replaceState = replaceState;
	};
}

/**
 * Loads Scalar (client only, its own chunk) into `el` and keeps its colour mode on the site theme:
 * Scalar paints through `body.dark-mode` / `body.light-mode`, `ThemeToggle` flips `html.dark`.
 * Resolves to a cleanup function.
 */
export async function mountScalar(el: HTMLElement): Promise<() => void> {
	const [{ createApiReference }] = await Promise.all([
		import('@scalar/api-reference'),
		import('@scalar/api-reference/style.css')
	]);
	const html = document.documentElement;
	const body = document.body;
	const restoreHistory = keepRouterState();
	const reference = createApiReference(el, scalarConfig(html.classList.contains('dark'), location.origin));
	const sync = () => {
		const dark = html.classList.contains('dark');
		body.classList.toggle('dark-mode', dark);
		body.classList.toggle('light-mode', !dark);
	};
	sync();
	// Watching `body` too re-applies the site mode if Scalar resets the class (e.g. on an OS theme change).
	const observer = new MutationObserver(sync);
	observer.observe(html, { attributes: true, attributeFilter: ['class'] });
	observer.observe(body, { attributes: true, attributeFilter: ['class'] });
	return () => {
		observer.disconnect();
		reference.destroy();
		restoreHistory();
		body.classList.remove('dark-mode', 'light-mode');
	};
}
