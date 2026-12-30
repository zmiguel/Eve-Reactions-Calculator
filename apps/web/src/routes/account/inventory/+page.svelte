<script lang="ts">
	import { refreshAll } from '$app/navigation';
	import InventoryPlaces from '#lib/components/account/InventoryPlaces.svelte';
	import InventorySummary from '#lib/components/account/InventorySummary.svelte';
	import Section from '#lib/components/account/Section.svelte';
	import SyncStatus from '#lib/components/account/SyncStatus.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { formatIsk, formatIskFull, formatNumber } from '#lib/format.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	/** Seconds between data refreshes while a connection is queued or syncing. */
	const REFRESH_SECONDS = 10;
	$effect(() => {
		if (!data.refreshing) return;
		const timer = setInterval(() => void refreshAll(), REFRESH_SECONDS * 1000);
		return () => clearInterval(timer);
	});

	const failed = $derived(Boolean(form?.error) || form?.notice?.ok === false);

	type Source = (typeof data.sources)[number];
	const bucketsOf = (s: Source) => s.places.flatMap((p) => p.buckets);
	const picked = (s: Source) => bucketsOf(s).filter((b) => b.selected).length;
	/** The summary counts connections with data: synced, or failed after an earlier sync. */
	const counts = (s: Source) => s.status === 'ok' || s.status === 'error';
	const leftOut = $derived(data.sources.filter((s) => !counts(s) && picked(s) > 0));
	const total = (sources: Source[], of: (s: Source) => number) => sources.reduce((n, s) => n + of(s), 0);
	const materials = $derived(Object.values(data.summary.materials).flat().length);
	const facts = $derived([
		[
			'Places counted',
			`${total(data.sources.filter(counts), picked)} of ${total(data.sources, (s) => bucketsOf(s).length)}`
		],
		['Formulas', formatNumber(data.summary.formulas.reduce((n, f) => n + f.count, 0))],
		['Different materials', formatNumber(materials)]
	]);
</script>

<Seo
	title="Inventory"
	description="Assets of your characters and corporations, synced for your EVE Online Reactions Calculator account."
	path="/account/inventory"
	noindex
/>

<PageHeader
	title="Inventory"
	intro="Formulas and materials your characters and corporations already have, read from EVE Online. The planner can start from them."
/>

{#if form?.notice || form?.error}
	<div
		role={failed ? 'alert' : 'status'}
		data-notice={failed ? 'error' : 'ok'}
		class={['note mb-6', failed ? 'tone-loss' : 'tone-gain']}
	>
		{form?.error ?? form?.notice?.text}
	</div>
{/if}

{#if data.sources.length}
	{#if leftOut.length}
		<ul class="note tone-warn mb-6 space-y-1" data-left-out>
			{#each leftOut as source (source.sourceId)}
				<li>
					<strong class="font-semibold text-ink" translate="no">{source.ownerName}</strong>
					{source.status === 'denied'
						? 'cannot be read: its places are left out of the total and the list.'
						: 'is syncing: its places are left out of the total and the list until that is done.'}
				</li>
			{/each}
		</ul>
	{/if}
	{#if !data.summary.empty}
		<div class="card mb-8 flex flex-wrap items-end gap-x-10 gap-y-4 p-5">
			{#if materials}
				<dl title={formatIskFull(data.summary.totalValue)}>
					<dt class="label">Total value</dt>
					<dd class="figure mt-1 text-3xl sm:text-4xl" translate="no" data-total>
						{formatIsk(data.summary.totalValue)}
					</dd>
				</dl>
			{/if}
			<dl class="flex flex-wrap gap-x-8 gap-y-3">
				{#each facts as [label, value] (label)}
					<div>
						<dt class="label">{label}</dt>
						<dd class="mt-0.5 text-xl font-semibold text-ink tabular-nums" translate="no">{value}</dd>
					</div>
				{/each}
			</dl>
		</div>
	{/if}

	<div
		class="grid items-start gap-x-8 gap-y-10 lg:grid-cols-[23rem_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
	>
		<Section title="Places">
			{#snippet aside()}
				{#if data.refreshing}
					<span class="text-sm text-muted" data-refresh>Updating every {REFRESH_SECONDS} s</span>
				{/if}
			{/snippet}
			{#snippet intro()}
				<p>
					Tick what counts as your stock. Sync on
					<a href="/account/connections" class="link">Connections</a>.
				</p>
			{/snippet}
			<div class="space-y-4">
				{#each data.sources as source (source.sourceId)}
					<article class="card" data-source={source.sourceId} aria-label={source.ownerName}>
						<div class="px-4 py-3.5">
							<h3 class="title-3" translate="no">{source.ownerName}</h3>
							<p class="mb-1.5 text-sm text-muted">
								{source.kind === 'corporation' ? 'Corporation assets' : 'Personal assets'}
							</p>
							<p data-status>
								<SyncStatus {source} status={source.status} syncedAt={source.lastSyncedAt} />
							</p>
						</div>
						{#if source.places.length || source.lastSyncedAt}
							<InventoryPlaces
								sourceId={source.sourceId}
								characterName={source.characterName}
								places={source.places}
							/>
						{/if}
					</article>
				{/each}
			</div>
		</Section>

		<Section title="What you have" intro="Everything in the ticked places, by its role in reactions.">
			{#if data.summary.empty && leftOut.length}
				<p class="card p-5 text-sm text-muted">Nothing in the other ticked places.</p>
			{:else}
				<InventorySummary summary={data.summary} />
			{/if}
		</Section>
	</div>
{:else}
	<div class="card max-w-prose p-5" data-no-connections>
		<h2 class="title-2 mb-2">No inventory yet</h2>
		<InventorySummary summary={data.summary} />
		<a href="/account/connections" class="btn btn-primary mt-4">Open Connections</a>
	</div>
{/if}
