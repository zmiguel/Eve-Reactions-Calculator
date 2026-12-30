<script lang="ts">
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import Pill from '#lib/components/profits/Pill.svelte';
	import { formatNumber, formatRelative, formatUtc } from '#lib/format.js';
	import { DIRECTION_BADGE, UNTRACKED, UNTRACKED_TEXT } from '#lib/ledger/source.js';
	import type { LotOrigin } from '@reactions/engine';
	import type { LedgerItemTrade } from '#lib/ledger/types.js';
	import type { Paged } from '#lib/paging.js';
	import PriceSource from './PriceSource.svelte';
	import { ROW } from './rows';

	interface Props {
		data: Paged<LedgerItemTrade>;
		typeId: number;
		/** Where the item's batches come from (any order, repeats allowed): words the empty state. */
		origins?: readonly LotOrigin[];
	}

	let { data, typeId, origins = [] }: Props = $props();

	/** Where batches come from, in the order the sentence lists them. */
	const ORIGIN_WORDS: [LotOrigin, string][] = [
		['job', 'your jobs'],
		['correction', 'your price corrections of job inputs'],
		['market', 'market estimates of job inputs'],
		['manual', 'purchases you entered'],
		['transaction', 'market trades'],
		['contract', 'contracts']
	];

	/** The origins of the item's batches, in the order the sentence lists them. */
	const listed = $derived(ORIGIN_WORDS.filter(([o]) => origins.includes(o)));
	/** "Its batches come from your jobs and your price corrections of job inputs." */
	const batchesFrom = $derived.by(() => {
		const words = listed.map(([, w]) => w);
		if (!words.length) return '';
		const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
		return ` Its batches come from ${list}.`;
	});

	const now = Date.now();
	const KIND = { market: 'Market', contract: 'Contract' } as const;
</script>

<PagedTable
	{data}
	param="trades"
	endpoint="/profits/data/item-trades/{typeId}"
	label="Purchases and sales"
	noun="trades"
	rowKey={(trade) => `${trade.ref} ${trade.direction}`}
>
	{#snippet empty()}
		<p
			class="card p-5 text-sm text-muted"
			data-empty="trades"
			data-batches-from={listed.map(([o]) => o).join(' ')}
		>
			No purchases or sales of this item yet.{batchesFrom}
		</p>
	{/snippet}
	{#snippet head()}
		<tr class={ROW.head}>
			<th scope="col">Date</th>
			<th scope="col">Direction</th>
			<th scope="col">Kind</th>
			<th scope="col" class="num">Quantity</th>
			<th scope="col" class="num">Unit price</th>
			<th scope="col" class="num">Total</th>
			<th scope="col">Price source</th>
		</tr>
	{/snippet}
	{#snippet row(trade: LedgerItemTrade)}
		{const badge = $derived(DIRECTION_BADGE[trade.direction])}
		{const untracked = $derived(trade.sourceKind === UNTRACKED)}
		<tr class={ROW.row} data-trade={trade.ref} data-untracked={untracked || undefined}>
			<th scope="row" class="{ROW.date} whitespace-nowrap">
				<span class="cursor-help" title={formatUtc(trade.at)}>{formatRelative(trade.at, now)}</span>
			</th>
			<td class="max-sm:row-start-1"><Pill tone={badge.tone}>{badge.label}</Pill></td>
			<td class="max-sm:col-span-2 max-sm:row-start-1">{KIND[trade.kind]}</td>
			<td class={ROW.quantity} translate="no">{formatNumber(trade.quantity)}</td>
			<td class="{ROW.unit} max-sm:col-span-2">
				<Isk
					value={untracked ? null : trade.unitPrice}
					missing={untracked
						? UNTRACKED_TEXT
						: 'No price: a transfer between your own characters and corporations'}
					estimated={trade.estimatedFees && !untracked
						? 'Broker fee or sales tax estimated from your settings.'
						: null}
				/>
			</td>
			<td class={ROW.total}>
				<Isk
					value={untracked || trade.unitPrice === null ? null : trade.unitPrice * trade.quantity}
					missing={untracked ? UNTRACKED_TEXT : null}
				/>
			</td>
			<td class={ROW.wide}>
				{#if trade.sourceKind !== null && trade.sourceText !== null}
					<PriceSource
						kind={trade.sourceKind}
						needsReview={trade.needsReview}
						estimatedFees={trade.estimatedFees}
						text={trade.sourceText}
					/>
				{:else}
					<span class="text-xs text-muted">Between your own characters and corporations</span>
				{/if}
			</td>
		</tr>
	{/snippet}
</PagedTable>
