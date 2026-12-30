<script lang="ts">
	import { ArrowLeftOutline } from 'flowbite-svelte-icons';
	import CopyName from '#lib/components/CopyName.svelte';
	import BatchChart from '#lib/components/ledger/BatchChart.svelte';
	import ItemBatches from '#lib/components/ledger/ItemBatches.svelte';
	import ItemTrades from '#lib/components/ledger/ItemTrades.svelte';
	import { lastLedger } from '#lib/components/ledger/last-ledger.js';
	import { BACK } from '#lib/components/ledger/rows.js';
	import Isk from '#lib/components/profits/Isk.svelte';
	import { formatNumber } from '#lib/format.js';
	import type { LedgerActionResult } from '#lib/ledger/types.js';
	import Seo from '#lib/seo/Seo.svelte';
	import { blueprintIconUrl, typeIconUrl } from '#lib/site.js';

	let { data, form } = $props();

	const result = $derived(form as LedgerActionResult | null);
	/** Batches with a correction form on this page: their errors show next to the form. */
	const pageError = $derived(
		result?.error && !data.batches.rows.some((b) => b.correctionRef === result.ref) ? result.error : null
	);
	const empty = $derived(data.batches.total === 0 && data.trades.total === 0);
	const NO_VALUE = 'No market value for this item with your settings.';
	const STAT = 'text-base font-semibold text-ink';
	const VALUE_ESTIMATE =
		'What one unit sells for today with your settings (output hub, sell method, fees and taxes).';
</script>

<Seo
	title={data.item.name}
	description="What you paid for {data.item
		.name} and where it went, from your tracked trades, contracts and jobs."
	path="/profits/ledger/{data.item.typeId}"
	noindex
/>

<div class="space-y-8">
	<div class="space-y-5">
		<a href={lastLedger.href} class={BACK} data-back>
			<ArrowLeftOutline class="h-4 w-4" aria-hidden="true" />
			Back to the ledger
		</a>
		<header class="flex items-center gap-4">
			<img
				src={data.item.formula ? blueprintIconUrl(data.item.typeId, 64) : typeIconUrl(data.item.typeId, 64)}
				alt=""
				width="64"
				height="64"
				class="size-12 shrink-0 rounded-lg bg-surface sm:size-14"
			/>
			<div class="flex min-w-0 items-center gap-2">
				<h1 class="title-1 min-w-0" translate="no">{data.item.name}</h1>
				<CopyName name={data.item.name} class="" />
			</div>
		</header>

		{#if result?.notice || pageError}
			<div
				role={pageError ? 'alert' : 'status'}
				data-notice={pageError ? 'error' : 'ok'}
				class={['note', pageError ? 'tone-loss' : 'tone-gain']}
			>
				{pageError ?? result?.notice}
			</div>
		{/if}

		<div
			class={[
				'grid gap-4',
				!empty && 'md:grid-cols-[19rem_minmax(0,1fr)] xl:grid-cols-[26rem_minmax(0,1fr)]'
			]}
		>
			<section class={['card flex flex-col', empty && 'max-w-md']} aria-label="What you hold">
				<dl class="p-5" data-card="held">
					<dt class="label">Held now</dt>
					<dd class="figure mt-1 text-3xl sm:text-4xl" data-value={data.heldQuantity}>
						<span translate="no">{formatNumber(data.heldQuantity)}</span>
						<span class="text-base font-normal text-muted">{data.heldQuantity === 1 ? 'unit' : 'units'}</span>
					</dd>
				</dl>
				<dl class="rows border-t border-line">
					<div data-card="average">
						<dt class="label">Average paid per unit</dt>
						<dd class={STAT}><Isk value={data.averagePaid} missing="You hold none of this item." /></dd>
					</div>
					<div data-card="value">
						<dt class="label">Value today per unit</dt>
						<dd class={STAT}><Isk value={data.unitValue} estimated={VALUE_ESTIMATE} missing={NO_VALUE} /></dd>
					</div>
					<div data-card="gain">
						<dt class="label">{data.gain !== null && data.gain < 0 ? 'Loss' : 'Gain'} on what you hold</dt>
						<dd class={STAT}>
							<Isk
								value={data.gain}
								profit
								estimated={VALUE_ESTIMATE}
								missing={data.heldQuantity === 0 ? 'You hold none of this item.' : NO_VALUE}
							/>
						</dd>
					</div>
				</dl>
				<p class="mt-auto border-t border-line px-5 py-3 text-xs text-muted">
					Value today is what one unit sells for with your settings (output hub, sell method), after fees and
					taxes. Gain or loss is that value minus what you paid.
				</p>
			</section>
			{#if !empty}
				<section class="card min-w-0 p-4" aria-labelledby="paid">
					<h2 id="paid" class="title-3">What you paid per unit</h2>
					<BatchChart points={data.points} unitValue={data.unitValue} />
				</section>
			{/if}
		</div>
	</div>

	{#if empty}
		<div class="card space-y-4 p-5 text-sm" data-empty>
			<p class="max-w-prose">
				Nothing tracked for this item yet. Purchases, sales and jobs show up here after the next hourly sync
				of your connections.
			</p>
			<a href="/profits/ledger" class="btn">See all your trades</a>
		</div>
	{:else}
		<!-- Side by side from the width of a 1920 screen: before that the batches need the whole row. -->
		<div class="grid items-start gap-x-4 gap-y-8 min-[112rem]:grid-cols-[minmax(0,8fr)_minmax(0,5fr)]">
			<section class="min-w-0 space-y-3" aria-labelledby="batches">
				<div>
					<h2 id="batches" class="title-2">Batches</h2>
					<p class="mt-1 text-sm text-muted">
						Every quantity you got, oldest first. Jobs and sales take from the oldest batches first.
					</p>
				</div>
				<ItemBatches data={data.batches} typeId={data.item.typeId} form={result} />
			</section>

			<section class="min-w-0 space-y-3" aria-labelledby="trades">
				<div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
					<div>
						<h2 id="trades" class="title-2">Purchases and sales</h2>
						<p class="mt-1 text-sm text-muted">Newest first, on the market and by contract.</p>
					</div>
					<a
						href="/profits/ledger?type={data.item.typeId}"
						class="link text-sm pointer-coarse:py-3"
						data-ledger-link
					>
						Show in the ledger
					</a>
				</div>
				<ItemTrades
					data={data.trades}
					typeId={data.item.typeId}
					origins={data.batches.rows.map((b) => b.origin)}
				/>
			</section>
		</div>
	{/if}
</div>
