<script lang="ts">
	import type { Reactor } from '@reactions/engine';
	import { formatIsk, formatIskFull, formatPct } from '#lib/format.js';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import ReactorBoard from '#lib/components/home/ReactorBoard.svelte';
	import type { InputMove } from '#lib/components/home/types.js';
	import RankedList from '#lib/components/listing/RankedList.svelte';
	import type { RankedListItem } from '#lib/components/listing/types.js';
	import Seo from '#lib/seo/Seo.svelte';
	import { REACTOR_LABEL, SITE_NAME, SITE_URL } from '#lib/site.js';

	let { data } = $props();

	const TITLE = 'Home';
	const FALLBACK_DESCRIPTION =
		'Live profit for every EVE Online reaction: composite, biochemical and hybrid, single step or full chain, with your own settings.';
	const jsonLd = [
		{ '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: `${SITE_URL}/` },
		{
			'@context': 'https://schema.org',
			'@type': 'WebApplication',
			name: SITE_NAME,
			url: `${SITE_URL}/`,
			applicationCategory: 'UtilitiesApplication',
			operatingSystem: 'Web',
			offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
		}
	];

	const BOARD_SUBTITLE: Partial<Record<Reactor, string>> = {
		biochemical: 'Boosters and molecular-forged',
		hybrid: 'Polymers'
	};

	const inputItem = (m: InputMove): RankedListItem => ({
		key: m.typeId,
		name: m.name,
		productTypeId: m.typeId,
		value: `${m.pct > 0 ? '+' : ''}${formatPct(m.pct)}`,
		valueTitle: `30-day average ${formatIskFull(m.price30d)}, last 5 days ${formatIskFull(m.price5d)}`,
		// Dearer inputs cost the visitor: red.
		sign: -m.pct,
		detail: `${formatIsk(m.price5d)} ISK · ${m.reactors.map((r) => REACTOR_LABEL[r]).join(', ')}`
	});
</script>

<Seo title={TITLE} description={data.home?.description ?? FALLBACK_DESCRIPTION} path="/" {jsonLd} />

<PageHeader title="EVE Online reaction profits">
	{#snippet intro()}
		<!-- Two lines where only then the figures of the page fit beside it. -->
		<span class="block min-[89rem]:max-w-[27rem] min-[110rem]:max-w-none">
			Every composite, biochemical and hybrid reaction at live prices, with your own structure, rigs, system,
			hubs and fees.
		</span>
	{/snippet}
	{#snippet aside()}
		{#if data.home}
			{const home = $derived(data.home)}
			<dl class="me-5 flex flex-wrap gap-x-8 gap-y-3 text-sm" aria-label="Data status">
				<div>
					<dt class="label">Prices updated</dt>
					<dd class="font-medium text-ink">
						<time datetime={new Date(home.status.pricesUpdatedAt).toISOString()}>
							{home.status.pricesAge}
						</time>
					</dd>
				</div>
				<div>
					<dt class="label">Averages over</dt>
					<dd class="font-medium text-ink tabular-nums">
						{#if home.window}
							{home.window.days} days, {home.window.from} to {home.window.to}
						{:else}
							n/a
						{/if}
					</dd>
				</div>
				<div>
					<dt class="label">Cost index</dt>
					{#each home.status.systems as system (system.systemName + system.costIndex)}
						<dd class="font-medium text-ink tabular-nums">
							{system.systemName}
							{system.costIndexMissing ? 'n/a' : formatPct(system.costIndex * 100, 2)}
						</dd>
					{/each}
				</div>
				<div>
					<dt class="label">Game data</dt>
					<dd class="font-medium text-ink tabular-nums">
						{home.status.reactionCount} reactions, build {home.status.sdeBuild}
					</dd>
				</div>
			</dl>
			<a href="/settings" class="btn">Change settings</a>
		{/if}
	{/snippet}
</PageHeader>

{#if data.home}
	{const home = $derived(data.home)}
	<!-- From `3xl` five cards of one width in a row; the shared rows (subgrid) start them at one height. -->
	<div class="grid grid-cols-1 gap-x-4 gap-y-10 3xl:grid-cols-5 3xl:gap-y-4">
		<section
			aria-labelledby="boards-title"
			class="3xl:col-span-3 3xl:row-span-2 3xl:grid 3xl:grid-rows-subgrid"
		>
			<div>
				<h2 id="boards-title" class="title-2">Best to build</h2>
				<p class="mt-1 text-sm text-muted">
					Final products by average profit per slot per day
					{home.window ? `over the last ${home.window.days} days` : ''}.
				</p>
			</div>
			<div class="max-3xl:mt-3">
				<div class="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
					{#each home.boards as board (board.reactor)}
						<ReactorBoard
							{board}
							subtitle={BOARD_SUBTITLE[board.reactor]}
							days={home.window?.days ?? 0}
							maxSharePct={home.maxSharePct}
							defaults={data.defaultTabs}
							views={data.views}
						/>
					{/each}
				</div>
				<details class="mt-3 text-sm text-muted">
					<summary class="w-fit cursor-pointer py-1 pointer-coarse:py-3 hover:text-ink">
						How this ranking works
					</summary>
					<p class="mt-1 max-w-prose">
						Each day is priced at the daily average prices of your hubs, with your settings and the current
						cost index. A product is listed when it was profitable on at least half of those days and its
						region trades enough to absorb at least one slot ({home.maxSharePct}% of the daily volume).
						{#if home.window?.approximate}
							Where a hub has no daily price, the region's average is used.
						{/if}
					</p>
				</details>
			</div>
		</section>

		<section
			aria-labelledby="inputs-title"
			class="3xl:col-span-2 3xl:row-span-2 3xl:grid 3xl:grid-rows-subgrid"
		>
			<div>
				<h2 id="inputs-title" class="title-2">Input prices</h2>
				<p class="mt-1 text-sm text-muted">
					What the full chains of these products buy: the last 5 days against the last 30, in your input hub's
					region.
				</p>
			</div>
			{#if home.inputs.available}
				<div class="grid items-start gap-4 max-3xl:mt-3 md:grid-cols-2">
					<RankedList
						title="Rising"
						items={home.inputs.up.map(inputItem)}
						empty={`No input rose by ${home.inputs.minPct}% or more.`}
					/>
					<RankedList
						title="Falling"
						items={home.inputs.down.map(inputItem)}
						empty={`No input fell by ${home.inputs.minPct}% or more.`}
					/>
				</div>
			{:else}
				<p class="card p-4 text-sm text-muted max-3xl:mt-3 3xl:self-start">
					Market statistics are not available yet.
				</p>
			{/if}
		</section>
	</div>
{:else}
	<div class="note tone-warn" role="status">
		Market data is not available yet. Prices are refreshed every few minutes, please check back shortly.
	</div>
{/if}
