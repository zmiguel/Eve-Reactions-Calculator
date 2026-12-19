import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

/**
 * Copies `.dev.vars.<mode>` (or else `.dev.vars`) into `process.env` for `vite dev`, without overriding
 * the shell. The adapter's dev platform reads the secrets that cloudflare.config.ts declares only from
 * `process.env` (sveltejs/kit#17968); `vite preview` reads these files itself.
 */
function loadDevVars(mode: string) {
	const file = [`.dev.vars.${mode}`, '.dev.vars']
		.map((name) => new URL(name, import.meta.url))
		.find((url) => existsSync(url));
	if (!file) return;
	for (const [key, value] of Object.entries(parseEnv(readFileSync(file, 'utf8')))) {
		process.env[key] ??= value;
	}
}

export default defineConfig(({ command, isPreview, mode }) => {
	if (command === 'serve' && !isPreview) loadDevVars(mode);
	return {
		plugins: [
			tailwindcss(),
			sveltekit({
				preprocess: vitePreprocess(),
				// Bindings come from cloudflare.config.ts. Local data is shared with the updater (`wrangler dev
				// --persist-to ../../.wrangler/state`); CLOUDFLARE_PERSIST points `vite dev` and `vite preview`
				// at another local state instead (scripts/e2e-server.ts, scripts/dev-seeded.ts).
				adapter: adapter({
					persistState: { path: process.env.CLOUDFLARE_PERSIST ?? '../../.wrangler/state' }
				}),

				// Only pages that opt in (`export const prerender = true`) are prerendered; links to SSR pages are not crawled.
				prerender: { crawl: false }
			})
		],
		// Compile-time flags of Vue's esm-bundler build (Scalar's API reference on /api is a Vue app).
		define: {
			__VUE_OPTIONS_API__: 'true',
			__VUE_PROD_DEVTOOLS__: 'false',
			__VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false'
		}
	};
});
