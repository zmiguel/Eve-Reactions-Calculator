<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { lastLedger } from '#lib/components/ledger/last-ledger.js';
	import LedgerFilters from '#lib/components/ledger/LedgerFilters.svelte';
	import { toFilters } from '#lib/ledger/forms.js';
	import LedgerSummary from '#lib/components/ledger/LedgerSummary.svelte';
	import LedgerTable from '#lib/components/ledger/LedgerTable.svelte';
	import { formatRelative, formatUtc } from '#lib/format.js';
	import type { LedgerActionResult } from '#lib/ledger/types.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	const result = $derived(form as LedgerActionResult | null);
	/** Prices with a correction form and contracts with a Janice form on this page: their errors show next to the form. */
	const formRefs = $derived(
		new Set(
			data.rows.rows.flatMap((r) =>
				r.kind === 'market'
					? [r.price.ref]
					: r.kind === 'contract'
						? [`contract:${r.contractId}`, ...r.items.flatMap((i) => (i.price ? [i.price.ref] : []))]
						: []
			)
		)
	);
	const pageError = $derived(result?.error && !formRefs.has(result.ref) ? result.error : null);
	/** Without a filter (but `review`), no row to review leaves only job inputs among the missing prices. */
	const missingInputs = $derived(
		data.summary.reviewCount === 0 &&
			Object.entries(data.filters).every(([name, f]) => !f || name === 'review')
			? data.missingCount
			: 0
	);
	const now = Date.now();

	beforeNavigate(({ to }) => {
		if (!to?.route.id?.startsWith('/profits/ledger/')) return;
		const { pathname, search } = page.shallow?.url ?? page.url;
		lastLedger.href = pathname + search;
	});
</script>

<Seo
	title="Ledger"
	description="Trades and contracts tracked for your EVE Online Reactions Calculator account, with the price of each."
	path="/profits/ledger"
	noindex
/>

<PageHeader
	title="Ledger"
	intro="Every trade and contract of your tracked characters and corporations, and the purchases you entered, each with the price used. Open a price source to see how it was worked out, and correct it when it is wrong."
>
	{#snippet aside()}
		<p class="text-sm text-muted" data-rebuilt>
			{#if data.dirty}
				Waiting to be recalculated
			{:else if data.rebuiltAt}
				Results recalculated <span title={formatUtc(data.rebuiltAt)}>
					{formatRelative(data.rebuiltAt, now)}
				</span>
			{:else}
				Not calculated yet
			{/if}
		</p>
		<div class="flex flex-wrap gap-2">
			<a
				href="/profits/ledger/reconcile"
				class={['btn', data.missingCount > 0 && 'bg-warn-soft text-warn hover:bg-warn/25']}
				data-missing-prices={data.missingCount}
			>
				Missing prices ({data.missingCount})
			</a>
			<a href="/profits/ledger/add" class="btn" data-add-purchases>Add purchases</a>
		</div>
	{/snippet}
</PageHeader>

<div class="space-y-5">
	{#if result?.notice || pageError}
		<div
			role={pageError ? 'alert' : 'status'}
			data-notice={pageError ? 'error' : 'ok'}
			class={['note', pageError ? 'tone-loss' : 'tone-gain']}
		>
			{pageError ?? result?.notice}
		</div>
	{/if}

	{#if !data.tracked}
		<section class="card space-y-2 p-5" data-empty="none">
			<h2 class="title-3">Nothing tracked yet</h2>
			<p class="max-w-prose text-sm text-muted">
				Profit tracking syncs your connections every hour. At the first sync, trades and contracts reach back
				30 days, so your recent history shows up here shortly. See how each connection is doing on <a
					href="/account/connections"
					class="link"
				>
					Connections
				</a>.
			</p>
		</section>
	{:else}
		<LedgerFilters
			filters={data.filters}
			types={data.types}
			connections={data.connections}
			none={data.rows.total === 0}
		/>
		<LedgerSummary summary={data.summary} reviewOnly={data.filters.review} {missingInputs} />
		<section aria-label="Trades and contracts" class="space-y-2.5">
			<LedgerTable data={data.rows} form={result}>
				{#snippet empty()}
					<div class="card space-y-3 p-6 text-sm" data-empty="filtered">
						<p>Nothing matches these filters.</p>
						<a href="/profits/ledger" class="btn" data-sveltekit-reset="false" onclick={toFilters}>
							Clear filters
						</a>
					</div>
				{/snippet}
			</LedgerTable>
			{#if data.rows.total}
				<p class="text-xs text-muted">
					Unit prices are net. Purchases include broker fees, and sales are after sales tax and fees. The
					totals above count the rows of every page.
				</p>
			{/if}
		</section>
	{/if}
</div>
