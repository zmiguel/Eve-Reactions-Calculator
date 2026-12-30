<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '#lib/forms.js';
	import { page } from '$app/state';
	import Confirm from '#lib/components/account/Confirm.svelte';
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import { formatNumber, formatUtc } from '#lib/format.js';
	import type { ManualActionResult, ManualEntryView } from '#lib/ledger/types.js';
	import { actionHref } from '#lib/ledger/forms.js';
	import type { Paged } from '#lib/paging.js';
	import ItemLink from './ItemLink.svelte';
	import { ROW } from './rows';

	interface Props {
		data: Paged<ManualEntryView>;
		/** Last action result of the page: a failed delete shows its error on its row. */
		form?: ManualActionResult | null;
	}

	let { data, form = null }: Props = $props();

	let removing = $state<number | null>(null);
</script>

<PagedTable
	{data}
	param="page"
	endpoint="/profits/data/manual-entries"
	label="Your purchases"
	noun="purchases"
	rowKey={(entry) => entry.entryId}
>
	{#snippet empty()}
		<p class="card p-5 text-sm text-muted" data-empty="entries">
			You have not entered any purchases yet. The ones you add above are listed here.
		</p>
	{/snippet}
	{#snippet head()}
		<tr class={ROW.head}>
			<!-- Widths in parts of the card, as in the ledger: the columns stand still from page to page. -->
			<th scope="col" class="@min-[60rem]:w-[14cqw]">Date</th>
			<th scope="col">Item</th>
			<th scope="col" class="num @min-[60rem]:w-[9cqw]">Quantity</th>
			<th scope="col" class="num @min-[60rem]:w-[9cqw]">Unit price</th>
			<th scope="col" class="num @min-[60rem]:w-[9cqw]">Total</th>
			<th scope="col" class="num @min-[60rem]:w-[10cqw]">Left</th>
			<th scope="col" class="@min-[60rem]:w-[20cqw]">Note</th>
			<th scope="col" class="@min-[60rem]:w-28"><span class="sr-only">Delete</span></th>
		</tr>
	{/snippet}
	{#snippet row(entry: ManualEntryView)}
		<!-- Unmarked while the question is open: the card is not cut to its round corners then. -->
		<tr class="{ROW.row} has-[[data-confirm][open]]:bg-transparent!" data-entry={entry.entryId}>
			<td class="whitespace-nowrap max-sm:col-span-3 max-sm:row-start-3 max-sm:text-xs max-sm:text-muted">
				{formatUtc(entry.at)}
			</td>
			<th scope="row" class={ROW.name}>
				<ItemLink item={entry} />
			</th>
			<td class={ROW.quantity} translate="no">{formatNumber(entry.quantity)}</td>
			<td class="{ROW.unit} max-sm:col-span-2"><Isk value={entry.unitPrice} /></td>
			<td class={ROW.total}><Isk value={entry.total} /></td>
			<td class="num max-sm:col-start-4 max-sm:row-start-2">
				<span data-left>
					{#if entry.remaining === null}
						<span class="text-xs text-muted">Not calculated yet</span>
					{:else}
						{formatNumber(entry.remaining)}
					{/if}
				</span>
				{#if entry.remaining !== null}<span class="sm:hidden">left</span>{/if}
			</td>
			<td class="text-xs text-muted max-sm:col-span-3 max-sm:row-start-4 sm:leading-5">
				{entry.note ?? ''}
			</td>
			<td class="text-end max-sm:col-start-4 max-sm:row-span-2 max-sm:row-start-3">
				<div class="-me-2.5 inline-block text-start sm:-my-1">
					<Confirm
						label="Delete…"
						name="Delete {formatNumber(entry.quantity)} {entry.name}…"
						warning="Delete this purchase? Your results are recalculated without it."
					>
						<form
							method="POST"
							action={actionHref(page.url, 'remove')}
							{@attach enhance(() => {
								removing = entry.entryId;
								return async ({ result, update }) => {
									await update({ navigate: false });
									removing = null;
									// Its row is gone: the focus goes to the notice of the page.
									await tick();
									if (result.type === 'success')
										document.querySelector<HTMLElement>('[data-notice]')?.focus();
								};
							})}
						>
							<input type="hidden" name="entryId" value={entry.entryId} />
							<button
								type="submit"
								class="btn btn-danger-fill"
								disabled={removing === entry.entryId}
								data-delete={entry.entryId}
							>
								Delete purchase
							</button>
						</form>
					</Confirm>
				</div>
				{#if form?.action === 'remove' && form.entryId === entry.entryId && form.error}
					<p class="mt-1.5 text-xs text-loss" role="alert">{form.error}</p>
				{/if}
			</td>
		</tr>
	{/snippet}
</PagedTable>
