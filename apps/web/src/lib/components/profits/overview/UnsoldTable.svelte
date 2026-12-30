<script lang="ts">
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import { formatNumber } from '#lib/format.js';
	import type { Paged } from '#lib/paging.js';
	import type { UnsoldTableRow } from '#lib/profits/types.js';
	import { typeIconUrl } from '#lib/site.js';
	import NameCell from './NameCell.svelte';

	let { data }: { data: Paged<UnsoldTableRow> } = $props();

	const TODAY = "Today's market price with your calculator settings, after the fees of selling it.";
	const NO_PRICE = 'No market price today with your settings.';
</script>

<PagedTable {data} param="unsold" endpoint="/profits/data/unsold" label="Unsold output" noun="items">
	{#snippet head()}
		<tr>
			<th>Item</th>
			<th class="num @max-lg:hidden">Quantity</th>
			<th class="num @max-lg:hidden" title="Average cost of the units you hold">Your unit cost</th>
			<th class="num @max-lg:hidden" title={TODAY}>Unit value</th>
			<th class="num" title={TODAY}>Value today</th>
			<th class="num" title="Value today minus what the units cost you">Expected gain</th>
		</tr>
	{/snippet}
	{#snippet row(u: UnsoldTableRow)}
		<tr data-unsold={u.typeId}>
			<th scope="row" class="py-1!">
				<NameCell href="/profits/ledger/{u.typeId}" icon={typeIconUrl(u.typeId)} name={u.name} copy={u.name}>
					<span class="@lg:hidden">
						{formatNumber(u.quantity)}
						{u.quantity === 1 ? 'unit' : 'units'}
					</span>
				</NameCell>
			</th>
			<td class="num @max-lg:hidden">{formatNumber(u.quantity)}</td>
			<td class="num @max-lg:hidden"><Isk value={u.unitCost} /></td>
			<td class="num @max-lg:hidden"><Isk value={u.unitValue} estimated={TODAY} missing={NO_PRICE} /></td>
			<td class="num"><Isk value={u.value} estimated={TODAY} missing={NO_PRICE} /></td>
			<td class="num"><Isk value={u.gain} profit missing={NO_PRICE} /></td>
		</tr>
	{/snippet}
	{#snippet empty()}
		<p class="card p-5 text-sm text-muted" data-empty>
			You hold nothing your jobs made: everything was sold or used by later jobs.
		</p>
	{/snippet}
</PagedTable>
