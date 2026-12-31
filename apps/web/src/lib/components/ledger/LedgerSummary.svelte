<script lang="ts">
	import { page } from '$app/state';
	import Estimated from '#lib/components/profits/Estimated.svelte';
	import { formatIsk, formatIskFull, formatNumber } from '#lib/format.js';
	import type { LedgerSummary } from '#lib/ledger/types.js';

	interface Props {
		summary: LedgerSummary;
		/** The "Needs review only" filter is on. */
		reviewOnly: boolean;
		/** Job inputs without a price, which no row of the ledger shows; 0 leaves the note out. */
		missingInputs?: number;
	}

	let { summary, reviewOnly, missingInputs = 0 }: Props = $props();

	/** The current page with the review filter switched on or off (back to the first page). */
	const reviewHref = (on: boolean) => {
		const url = new URL(page.url.href);
		url.searchParams.delete('page');
		for (const key of [...url.searchParams.keys()]) if (key.startsWith('/')) url.searchParams.delete(key);
		if (on) url.searchParams.set('review', '1');
		else url.searchParams.delete('review');
		return url.pathname + url.search;
	};

	const shown = (fees: [string, number][]) => fees.filter(([, value]) => value !== 0);
	/** Broker fees and sales tax are part of what the rows cost or earned; the others are on top. */
	const inTrades = $derived(
		shown([
			['Broker fees', summary.fees.brokerFees],
			['Sales tax', summary.fees.salesTax]
		])
	);
	const onTop = $derived(
		shown([
			['Contract fees', summary.fees.contractFees],
			['Other market fees (not matched to a tracked trade)', summary.fees.otherMarketFees]
		])
	);
	const feesSplit = $derived(
		[...inTrades, ...onTop].map(([name, value]) => `${name}: ${formatIskFull(value)}`)
	);

	const FIGURE = 'figure mt-1 text-2xl';
	const NOTE = 'mt-1.5 text-xs text-muted';
	const review = $derived(summary.reviewCount > 0);
</script>

{#snippet split(fees: [string, number][])}
	{#each fees as [name, value], i (name)}
		{i ? ', ' : ''}{i ? name.toLowerCase() : name}
		<span class="text-ink-2 tabular-nums" translate="no">{formatIsk(value)}</span>{/each}
{/snippet}

<section class="card" aria-label="Totals" data-summary>
	<dl class="grid grid-cols-2 gap-x-6 gap-y-5 px-5 py-4 lg:grid-cols-4">
		<div data-card="bought">
			<dt class="label">Bought</dt>
			<dd class={FIGURE} title={formatIskFull(summary.bought)} data-value={summary.bought} translate="no">
				{formatIsk(summary.bought)}
			</dd>
			<dd class={NOTE}>Paid for purchases, broker fees included</dd>
		</div>
		<div data-card="sold">
			<dt class="label">Sold</dt>
			<dd class={FIGURE} title={formatIskFull(summary.sold)} data-value={summary.sold} translate="no">
				{formatIsk(summary.sold)}
			</dd>
			<dd class={NOTE}>Received for sales, after sales tax and broker fees</dd>
		</div>
		<div data-card="fees">
			<dt class="label">Fees and taxes paid</dt>
			<dd class={FIGURE} translate="no">
				<span
					class={feesSplit.length ? 'cursor-help' : ''}
					title={feesSplit.length ? feesSplit.join('\n') : formatIskFull(summary.fees.total)}
					data-value={summary.fees.total}
				>
					{formatIsk(summary.fees.total)}
				</span>{#if summary.fees.estimated}<Estimated
						reason="Some broker fees or sales tax are estimated from your settings, because the wallet journal had no matching row."
					/>{/if}
			</dd>
			{#if inTrades.length}
				<dd class={NOTE}>{@render split(inTrades)}, already part of Bought and Sold</dd>
			{/if}
			{#if onTop.length}<dd class={NOTE}>{@render split(onTop)}</dd>{/if}
		</div>
		<div
			data-card="review"
			class={[review && '-m-2 rounded-lg bg-warn-soft p-2 ring-1 ring-warn/50 ring-inset']}
		>
			<dt class="label">Needs review</dt>
			<dd class="flex flex-wrap items-baseline gap-x-3">
				<span class={[FIGURE, review && 'text-warn']} data-value={summary.reviewCount} translate="no">
					{formatNumber(summary.reviewCount)}
				</span>
				{#if review}
					<!-- One link for both ways, so that it keeps the keyboard focus. -->
					<a
						href={reviewHref(!reviewOnly)}
						class={reviewOnly ? 'link text-sm' : 'btn btn-sm bg-warn-soft text-warn hover:bg-warn/25'}
						data-sveltekit-reset="false"
						data-review-link
					>
						{reviewOnly ? 'Show everything' : 'Show them'}
					</a>
				{/if}
			</dd>
			<dd class={NOTE}>
				{review ? 'Prices the ledger could not work out reliably' : 'No trade needs a check'}
				{#if missingInputs > 0}
					<a href="/profits/ledger/reconcile" class="link block w-fit" data-missing-inputs>
						{formatNumber(missingInputs)}
						{missingInputs === 1 ? 'job input has' : 'job inputs have'} no purchase price
					</a>
				{/if}
			</dd>
		</div>
	</dl>
</section>
