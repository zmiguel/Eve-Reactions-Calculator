<script lang="ts">
	import { onMount } from 'svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Seo from '#lib/seo/Seo.svelte';
	import { SITE_URL } from '#lib/site.js';
	import { OPENAPI_URL, mountScalar } from '#lib/scalar.js';

	const api = (path: string) => `${SITE_URL}/api/v2/${path}`;
	const SHEETS = [
		{ label: 'Composite profits', path: 'profits?reactor=composite&format=csv' },
		{
			label: 'Jita prices of Caesarium Cadmide and Titanium Carbide',
			path: 'prices?hub=jita&types=16663,16671&format=csv'
		},
		{
			label: 'Composite full chains with optimal slots, your system and broker fee',
			path: 'profits?reactor=composite&view=chain&slots=optimal&system=671-ST&broker=1.5&format=csv'
		},
		{
			label: 'Daily Jita price history of Caesarium Cadmide',
			path: 'prices/history?hub=jita&type=16663&format=csv'
		}
	].map((s) => ({ label: s.label, formula: `=IMPORTDATA("${api(s.path)}")` }));

	/** Scalar section anchor of the profits endpoint (lists every settings parameter). */
	const PROFITS_ANCHOR = '#tag/profits/GET/api/v2/profits';

	let copy = $state<{ index: number; ok: boolean } | null>(null);
	const codes: HTMLElement[] = $state([]);

	async function copyFormula(index: number) {
		try {
			await navigator.clipboard.writeText(SHEETS[index].formula);
			copy = { index, ok: true };
		} catch {
			// No clipboard permission (or no secure context): select the formula for manual copying.
			copy = { index, ok: false };
			const range = document.createRange();
			range.selectNodeContents(codes[index]);
			getSelection()?.removeAllRanges();
			getSelection()?.addRange(range);
		}
	}

	$effect(() => {
		if (!copy?.ok) return;
		const timer = setTimeout(() => (copy = null), 2000);
		return () => clearTimeout(timer);
	});

	let reference: HTMLDivElement;
	let status = $state<'loading' | 'ready' | 'failed'>('loading');

	onMount(() => {
		let cleanup: (() => void) | undefined;
		let destroyed = false;
		mountScalar(reference).then(
			(dispose) => {
				if (destroyed) return dispose();
				cleanup = dispose;
				status = 'ready';
			},
			() => (status = 'failed')
		);
		return () => {
			destroyed = true;
			cleanup?.();
		};
	});
</script>

<Seo
	title="API"
	description="Free JSON and CSV API for EVE Online reaction profits, recipes, market prices, price history, cost indices and slot planning. Works with Google Sheets IMPORTDATA."
	path="/api"
/>

{#snippet mono(text: string)}
	<code class="font-mono text-[0.8125rem] break-words text-accent">{text}</code>
{/snippet}

<PageHeader
	title="API v2"
	intro="Reaction profits, recipes, prices and cost indices as JSON or CSV. Free and anonymous, without a key or login."
>
	{#snippet aside()}
		<dl class="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1 text-sm">
			<dt class="label">Base URL</dt>
			<dd>{@render mono(SITE_URL)}</dd>
			<dt class="label">OpenAPI 3.1</dt>
			<dd><a href={OPENAPI_URL} class="link font-mono text-[0.8125rem]">{OPENAPI_URL}</a></dd>
		</dl>
	{/snippet}
</PageHeader>

<div class="grid gap-x-4 gap-y-10 lg:grid-cols-5">
	<section aria-labelledby="overview-title" class="lg:col-span-2">
		<h2 id="overview-title" class="title-2">Overview</h2>
		<p class="mt-1 text-sm text-muted">What every endpoint has in common.</p>
		<dl
			class="card mt-4 divide-y divide-line text-sm text-ink-2 *:grid *:grid-cols-[5.5rem_minmax(0,1fr)] *:gap-x-4 *:px-5 *:py-3"
		>
			<div>
				<dt class="text-muted">Format</dt>
				<dd>JSON by default. Tabular endpoints also answer CSV with {@render mono('format=csv')}.</dd>
			</div>
			<div>
				<dt class="text-muted">Rate limit</dt>
				<dd>
					<strong class="font-semibold text-ink">120 requests per minute per IP</strong>, then 429
					{@render mono('RATE_LIMITED')} with {@render mono('Retry-After: 60')}.
				</dd>
			</div>
			<div>
				<dt class="text-muted">Markets</dt>
				<dd>
					Only <strong class="font-semibold text-ink">public market hubs</strong> (<a
						href="/api/v2/hubs"
						class="link"
					>
						/api/v2/hubs
					</a>). Private structure markets answer like unknown hubs (404).
				</dd>
			</div>
			<div>
				<dt class="text-muted">CORS</dt>
				<dd>Open: {@render mono('Access-Control-Allow-Origin: *')}.</dd>
			</div>
			<div>
				<dt class="text-muted">Version 1</dt>
				<dd>API v1 was removed. Every {@render mono('/api/v1/…')} URL answers 410.</dd>
			</div>
		</dl>
	</section>

	<section aria-labelledby="sheets-title" class="lg:col-span-3" id="google-sheets">
		<h2 id="sheets-title" class="title-2">Google Sheets</h2>
		<p class="mt-1 text-sm text-muted">
			Paste a formula into a cell. The CSV header lands in that row, with one row per item below.
		</p>
		<div class="card mt-4 divide-y divide-line">
			{#each SHEETS as s, i (s.formula)}
				<div class="px-5 py-3">
					<div class="flex items-center justify-between gap-4">
						<p class="text-sm font-medium text-ink">{s.label}</p>
						<button
							type="button"
							class="btn btn-sm"
							aria-label="Copy formula: {s.label}"
							onclick={() => copyFormula(i)}
						>
							{copy?.index === i && copy.ok ? 'Copied' : 'Copy'}
						</button>
					</div>
					<code
						bind:this={codes[i]}
						class="mt-1 block font-mono text-xs leading-relaxed break-all text-muted select-all"
					>
						{s.formula}
					</code>
				</div>
			{/each}
		</div>
		<p class="mt-3 max-w-prose text-sm text-muted">
			Sheets caches IMPORTDATA results for about an hour, and every sheet counts towards the 120 requests per
			minute. Settings (system, structure, rigs, fees, hubs, shipping…) are URL parameters. See
			<a href={PROFITS_ANCHOR} class="link">GET /api/v2/profits</a> below for the full list.
		</p>
		<p role="status" class="mt-1 min-h-5 text-sm text-muted">
			{#if copy?.ok}
				Formula copied to the clipboard
			{:else if copy}
				Clipboard unavailable. The formula is selected, press Ctrl+C.
			{/if}
		</p>
	</section>
</div>

<section aria-label="API reference" class="mt-10 border-t border-line pt-6">
	{#if status !== 'ready'}
		<p class="text-sm text-muted">
			{#if status === 'failed'}
				The interactive reference could not be loaded. The full description is the
				<a href={OPENAPI_URL} class="link">OpenAPI document</a>.
			{:else}
				Loading the API reference…
				<noscript>It needs JavaScript. The full description is the OpenAPI document linked above.</noscript>
			{/if}
		</p>
	{/if}
	<div bind:this={reference}></div>
</section>
