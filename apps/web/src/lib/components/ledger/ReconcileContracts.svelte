<script lang="ts">
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import Pill from '#lib/components/profits/Pill.svelte';
	import { formatIskFull, formatNumber, formatUtc } from '#lib/format.js';
	import { DIRECTION_BADGE } from '#lib/ledger/source.js';
	import type { Paged } from '#lib/paging.js';
	import type { ReconcileActionResult, ReconcileContractRow } from '#lib/ledger/types.js';
	import ItemLink from './ItemLink.svelte';
	import { ROW } from './rows';
	import UnitPriceForm from './UnitPriceForm.svelte';

	interface Props {
		data: Paged<ReconcileContractRow>;
		form?: ReconcileActionResult | null;
	}

	let { data, form = null }: Props = $props();
</script>

<PagedTable
	{data}
	param="contracts"
	endpoint="/profits/data/reconcile-contracts"
	label="Contract items to check"
	noun="items"
	rowKey={(r) => `${r.ref} ${r.incoming}`}
>
	{#snippet head()}
		<tr class={ROW.head}>
			<th scope="col">Item</th>
			<th scope="col">Contract</th>
			<th scope="col" class="num">Quantity</th>
			<th scope="col" class="num">Unit price now</th>
			<th scope="col">Why it needs a check</th>
			<th scope="col">Your price</th>
		</tr>
	{/snippet}
	{#snippet row(r: ReconcileContractRow)}
		{const badge = $derived(DIRECTION_BADGE[r.incoming ? 'in' : 'out'])}
		<tr class="{ROW.row} align-middle! max-sm:grid-cols-[minmax(0,1fr)_auto]!" data-contract-item={r.ref}>
			<th scope="row" class="sm:min-w-40">
				<ItemLink item={r.item} />
			</th>
			<td class="max-sm:col-span-2 max-sm:row-start-2" data-contract-label>
				<Pill tone={badge.tone}>{badge.label}</Pill>
				<span class="max-sm:whitespace-nowrap lg:whitespace-nowrap">{formatUtc(r.at)}</span>
				{#if r.title}
					<span class="mt-0.5 block max-w-xs truncate text-xs text-muted" title={r.title}>{r.title}</span>
				{/if}
			</td>
			<td class="num max-sm:col-span-2 max-sm:row-start-3 max-sm:text-start" translate="no">
				{formatNumber(r.quantity)} <span class="sm:hidden">units</span>
			</td>
			<td class="num font-medium text-ink max-sm:col-start-2 max-sm:row-start-1" translate="no">
				<Isk value={r.unitPrice} />
				<span class="text-xs font-normal text-muted sm:hidden">each</span>
			</td>
			<td class="text-xs text-muted max-sm:col-span-2 sm:leading-5 lg:w-72">{r.sourceText}</td>
			<td class="max-sm:col-span-2 sm:w-60">
				{#if r.saved}
					<span class="text-xs text-ink-2" data-saved>
						Saved, recalculating: {formatIskFull(r.saved.unitPrice)}
					</span>
				{:else}
					<div class="sm:-my-1">
						<UnitPriceForm kind="contract_item" ref={r.ref} item={r.item.name} {form} />
					</div>
				{/if}
			</td>
		</tr>
	{/snippet}
</PagedTable>
