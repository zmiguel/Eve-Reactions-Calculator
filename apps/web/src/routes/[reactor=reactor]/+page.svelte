<script lang="ts">
	import type { Reactor } from '@reactions/engine';
	import { SearchOutline } from 'flowbite-svelte-icons';
	import { onMount } from 'svelte';
	import { afterNavigate, snapshot } from '$app/navigation';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import DatePicker from '#lib/components/listing/DatePicker.svelte';
	import SettingsSummary from '#lib/components/listing/SettingsSummary.svelte';
	import TierSection from '#lib/components/listing/TierSection.svelte';
	import { rememberedSort } from '#lib/components/listing/views.js';
	import Seo from '#lib/seo/Seo.svelte';
	import { REACTOR_LABEL } from '#lib/site.js';

	let { data } = $props();

	const INTRO: Record<Reactor, string> = {
		composite:
			'Moon materials into the composites behind Tech II ships and modules. Buy the intermediates or run the full chain, sell unrefined products or reprocess them.',
		biochemical:
			'Harvested gas into boosters, from Synth to Strong, and Molecular-Forged materials. Full chain shows the profit of reacting every intermediate step yourself.',
		hybrid: 'Fullerene gas into the polymers of Tactical Destroyers and Strategic Cruisers.'
	};

	const label = $derived(REACTOR_LABEL[data.reactor]);
	const path = $derived(`/${data.reactor}`);
	let filter = $state('');
	// The page component stays when the reactor changes: a search belongs to one reactor.
	afterNavigate(({ from, to }) => {
		if (from?.params?.reactor !== to?.params?.reactor) filter = '';
	});
	snapshot({ id: 'list-filter', capture: () => filter, restore: (text: string) => (filter = text) });
	let search = $state<HTMLInputElement>();

	// svelte-ignore state_referenced_locally (a pick on this page is newer than its data)
	let sort = $state(rememberedSort(data.views));
	onMount(() => {
		sort = rememberedSort();
	});

	/** The tables with a reaction of that name, and how many each has. */
	const shown = $derived(
		(data.listing?.sections ?? [])
			.map((section) => ({
				...section,
				found: section.rows.filter((r) => r.name.toLowerCase().includes(filter.trim().toLowerCase())).length
			}))
			.filter((section) => section.found > 0)
	);
	const found = $derived(shown.reduce((sum, section) => sum + section.found, 0));

	/** What the colours of the bars mean, in their order. */
	const BAR_KEY = [
		['Inputs', 'size-2 rounded-full bg-share-input'],
		['Job cost', 'size-2 rounded-full bg-share-job'],
		['Fees and shipping', 'size-2 rounded-full bg-share-fee'],
		['Profit', 'size-2 rounded-full bg-gain'],
		['Loss', 'uncovered h-2 w-4 rounded-sm shadow-none']
	];

	/** The tables level with the sticky bar (just below it, at this height): two where they stand side by side. */
	const LEVEL = 160;
	// svelte-ignore state_referenced_locally (measured as soon as the page runs)
	let current = $state([data.listing?.sections[0]?.tier]);
	let jumped = '';
	function locate() {
		const boxes = shown.map(({ tier }) => ({
			tier,
			box: document.getElementById(tier)!.getBoundingClientRect()
		}));
		// The last tables cannot scroll up to the bar: at the end of the page the one jumped to counts.
		if (scrollY + innerHeight < document.documentElement.scrollHeight - 2) jumped = '';
		const at =
			boxes.find((b) => b.tier === jumped && b.box.top > LEVEL) ?? boxes.find((b) => b.box.bottom > LEVEL);
		current = boxes.filter((b) => b.box.top === at?.box.top && b.box.bottom > LEVEL).map((b) => b.tier);
	}
	$effect(locate);
</script>

<Seo
	title={`${label}s`}
	description={data.listing?.description ??
		`${label} reaction profits for EVE Online. ${INTRO[data.reactor]}`}
	{path}
	noindex={data.noindex}
/>

<svelte:window onscroll={locate} onresize={locate} />

<!-- Below `lg` the header has no reactor links (the tab bar has one Reactions tab), so the pages switch here. -->
<nav aria-label="Reactors" class="tabs mb-6 lg:hidden">
	{#each Object.entries(REACTOR_LABEL) as [reactor, name] (reactor)}
		<a href={`/${reactor}`} aria-current={reactor === data.reactor ? 'page' : undefined}>{name}</a>
	{/each}
</nav>

<!-- Built anew for each reactor and date: a browser's translation keeps the old words of a changed text. -->
{#key data.reactor}
	<PageHeader title={`${label} Reactions`}>
		{#snippet intro()}
			<!-- Two lines beside the prices and settings, which need their room for one line each. -->
			<span class="block xl:max-w-[34rem]">{INTRO[data.reactor]}</span>
		{/snippet}
		{#snippet aside()}
			{#if data.listing}
				<!-- Beside the intro from `xl`, so the list starts high up. -->
				<div
					class="flex flex-col gap-2 xl:max-w-[38rem] xl:items-end min-[95rem]:max-w-[55rem] min-[104rem]:max-w-none"
				>
					<div class="flex flex-wrap items-baseline gap-x-4 gap-y-2 xl:justify-end">
						{#key data.date}
							<p class="text-sm text-muted">
								{#if data.date}
									Daily average prices of <strong class="font-semibold text-ink">{data.date}</strong>.
									Reactions open at live prices.
								{:else}
									Live prices, updated {data.listing.pricesAge}
								{/if}
							</p>
						{/key}
						<DatePicker value={data.date} min={data.bounds.min} max={data.bounds.max} {path} />
					</div>
					<SettingsSummary settings={data.listing.settings} warnings={data.listing.warnings} />
				</div>
			{/if}
		{/snippet}
	</PageHeader>
{/key}

{#snippet tiers()}
	{#each shown as section (section.tier)}
		{const here = $derived(current.includes(section.tier))}
		<a
			href={`#${section.tier}`}
			aria-current={here ? 'true' : undefined}
			class={[
				'flex min-h-8 shrink-0 items-center gap-1.5 border-b-2 px-1 text-[0.8125rem] font-medium whitespace-nowrap focus-visible:-outline-offset-2 pointer-coarse:min-h-11',
				here ? 'border-accent text-accent' : 'border-transparent text-ink-2 hover:text-ink'
			]}
			onclick={() => {
				jumped = section.tier;
				requestAnimationFrame(locate);
			}}
		>
			{section.title}
			<span class="text-xs text-accent tabular-nums" aria-hidden="true">{section.found}</span>
		</a>
	{/each}
{/snippet}

{#snippet barKey(className: string)}
	<div class={['shrink-0 gap-x-3.5 text-xs text-ink-2', className]} aria-hidden="true" data-bar-key>
		{#each BAR_KEY as [name, swatch] (name)}
			<span class="flex items-center gap-1.5"><span class={swatch}></span>{name}</span>
		{/each}
	</div>
{/snippet}

{#if data.listing}
	{const listing = $derived(data.listing)}
	{#if listing.approximate}
		{#key data.date}
			<p role="note" class="note tone-warn mb-6">
				Approximate prices: no hub prices were recorded for some items on {data.date}, so the region's daily
				average from EVE market history is used as both buy and sell price.
			</p>
		{/key}
	{/if}

	{#if listing.sections.length > 1}
		<nav class="-mx-1 -mt-2 flex min-h-11 gap-3 overflow-x-auto sm:hidden" aria-label="Tiers">
			{@render tiers()}
		</nav>
	{/if}
	<div
		class="[--bar-h:3.25rem] [--listing-top:calc(var(--header-h)+var(--bar-h))] pointer-coarse:[--bar-h:3.75rem]"
	>
		<!--
			Stays under the header while the tables scroll: find a reaction, jump to a tier, read the bars. On a
			screen as low as a phone held sideways it scrolls away.
		-->
		<div
			class="top-(--header-h) z-20 -mx-1 mb-1 flex h-(--bar-h) items-center gap-5 bg-page px-1 sm:-mt-4 [@media(min-height:30rem)]:sticky"
			role="search"
		>
			<label class="relative w-full sm:w-72 sm:shrink-0">
				<span class="sr-only">Find a reaction</span>
				<SearchOutline
					class="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-muted"
					aria-hidden="true"
				/>
				<input
					bind:this={search}
					type="search"
					bind:value={filter}
					placeholder="Find a reaction"
					class="field ps-9!"
				/>
			</label>
			<p class="sr-only" role="status">
				{filter.trim() && found ? `${found} ${found === 1 ? 'reaction' : 'reactions'} found` : ''}
			</p>
			{#if listing.sections.length > 1}
				<nav class="hidden min-w-0 gap-3 overflow-x-auto sm:flex" aria-label="Tiers">
					{@render tiers()}
				</nav>
			{/if}
			{@render barKey('ms-auto hidden xl:flex')}
		</div>
		<!-- From here on the tables have bars; before `xl` the sticky bar has no room for their key. -->
		{@render barKey('mb-3 hidden min-[46.125rem]:flex xl:hidden')}
		<div class="grid grid-cols-1 items-start gap-x-6 gap-y-8 3xl:grid-cols-2">
			{#each listing.sections as section (section.tier)}
				<!--
					With an odd number of tables the first (most used) one takes the full width: no empty half. Where
					half of the page is a 1920 px table, only a table that stands alone does.
				-->
				<TierSection
					{section}
					reactor={data.reactor}
					defaults={data.defaultTabs}
					filter={filter.trim()}
					views={data.views}
					bind:sort
					class={shown.length % 2 === 1 && section.tier === shown[0].tier
						? ['3xl:col-span-2', shown.length > 1 && 'min-[210rem]:col-span-1']
						: undefined}
				/>
			{/each}
		</div>
		{#if shown.length === 0}
			<div class="card p-8 text-center text-sm text-muted" role="status">
				No {label.toLowerCase()} reaction is called “{filter}”.
				<button
					type="button"
					class="link cursor-pointer"
					onclick={() => {
						filter = '';
						search?.focus();
					}}
				>
					Clear the search
				</button>
			</div>
		{/if}
	</div>
{:else}
	<div class="note tone-warn" role="status">
		Market data is not available yet. Prices are refreshed every few minutes, please check back shortly.
	</div>
{/if}
