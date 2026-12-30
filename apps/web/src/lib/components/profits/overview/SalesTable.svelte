<script lang="ts">
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import Pill from '#lib/components/profits/Pill.svelte';
	import { formatNumber, formatRelative, formatUtc } from '#lib/format.js';
	import type { Paged } from '#lib/paging.js';
	import type { SaleTableRow } from '#lib/profits/types.js';
	import { typeIconUrl } from '#lib/site.js';
	import NameCell from './NameCell.svelte';

	let { data, now }: { data: Paged<SaleTableRow>; now: number } = $props();

	const NO_BATCH = 'No tracked batch: these units were bought or made before tracking started.';
	const ORIGIN = {
		made: ['green', 'Made', 'Made by your jobs'],
		bought: ['purple', 'Resold', 'Items you bought, sold again'],
		mixed: ['blue', 'Made and resold', 'Partly made by your jobs, partly bought']
	} as const;
</script>

{#snippet origin(s: SaleTableRow)}
	{#if s.origin}
		{const [tone, text, title] = $derived(ORIGIN[s.origin])}
		<Pill {tone} {title}>{text}</Pill>
	{/if}
{/snippet}

<PagedTable {data} param="sales" endpoint="/profits/data/sales" label="Recent sales" noun="sales">
	{#snippet head()}
		<tr>
			<th>Item</th>
			<th class="@max-2xl:hidden" title="Whether your jobs made it or you bought it">Origin</th>
			<th class="num">Quantity</th>
			<th class="num @max-lg:hidden" title="Sale price after tax and broker fees">Net unit price</th>
			<th class="num @max-lg:hidden" title="What the units cost you (oldest batches first)">
				Your unit cost
			</th>
			<th class="num">Profit</th>
		</tr>
	{/snippet}
	{#snippet row(s: SaleTableRow)}
		<tr data-sale={s.ref}>
			<th scope="row" class="py-1!">
				<NameCell href="/profits/ledger/{s.typeId}" icon={typeIconUrl(s.typeId)} name={s.name} copy={s.name}>
					<!-- Behind the name there is room for the short date only. -->
					<span class="@3xl:hidden" title={formatRelative(s.at, now)}>{formatUtc(s.at)}</span>
					<span class="@max-3xl:hidden" title={formatUtc(s.at)}>{formatRelative(s.at, now)}</span>
					<span class="@max-lg:hidden">·</span>
					<span class="whitespace-nowrap">
						{s.kind}
						<span class="ms-0.5 @2xl:hidden">{@render origin(s)}</span>
					</span>
				</NameCell>
			</th>
			<td class="@max-2xl:hidden">{@render origin(s)}</td>
			<td class="num">
				{formatNumber(s.quantity)}
				<span class="block text-xs text-muted @lg:hidden">at <Isk value={s.netUnitPrice} /></span>
				{#if s.unitCost !== null}
					<span class="block text-xs text-muted @lg:hidden">cost <Isk value={s.unitCost} /></span>
				{/if}
			</td>
			<td class="num @max-lg:hidden"><Isk value={s.netUnitPrice} /></td>
			<td class="num @max-lg:hidden"><Isk value={s.unitCost} missing={NO_BATCH} /></td>
			<td class="num">
				<Isk value={s.profit} profit missing={NO_BATCH} />
				{#if s.profit !== null && s.untrackedQty > 0}
					<span class="block text-xs text-muted" title={NO_BATCH} data-untracked>
						for {formatNumber(s.quantity - s.untrackedQty)} of {formatNumber(s.quantity)}
					</span>
				{/if}
			</td>
		</tr>
	{/snippet}
	{#snippet empty()}
		<p class="card p-5 text-sm text-muted" data-empty>
			No sales in this period. Sales show here after the next sync of your wallets and contracts.
		</p>
	{/snippet}
</PagedTable>
