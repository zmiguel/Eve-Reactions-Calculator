<script lang="ts">
	import { page } from '$app/state';
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import { formatIsk, formatNumber, formatUtc } from '#lib/format.js';
	import { actionHref } from '#lib/ledger/forms.js';
	import type { Paged } from '#lib/paging.js';
	import type { ReconcileActionResult, ReconcileInputRow } from '#lib/ledger/types.js';
	import ItemLink from './ItemLink.svelte';
	import { ROW } from './rows';
	import { savePrice } from './save-price.js';
	import UnitPriceForm from './UnitPriceForm.svelte';

	interface Props {
		data: Paged<ReconcileInputRow>;
		form?: ReconcileActionResult | null;
	}

	let { data, form = null }: Props = $props();

	const COLUMNS = 5;
	/** The form being sent (`ref` of a row or `type:<id>` of an item). */
	let busy = $state<string | null>(null);
	const submit = (key: string) => savePrice((sending) => (busy = sending ? key : null));
	const failed = (action: ReconcileActionResult['action'], ref: string) =>
		form?.action === action && form.ref === ref && form.error ? form.error : null;
</script>

<PagedTable
	{data}
	param="inputs"
	endpoint="/profits/data/reconcile-inputs"
	label="Job inputs without a purchase"
	noun="inputs"
	rowKey={(r) => r.ref}
>
	{#snippet head()}
		<tr class={ROW.head}>
			<th scope="col">Item and job</th>
			<th scope="col" class="num">Quantity</th>
			<th scope="col" class="num">Estimate</th>
			<th scope="col">How it was estimated</th>
			<th scope="col">Your price</th>
		</tr>
	{/snippet}
	{#snippet row(r: ReconcileInputRow)}
		<!-- An item of a single job is one row; with more, a heading names the item above its jobs. -->
		{const single = $derived(r.itemRows === 1)}
		{#if r.first && !single}
			{const key = $derived(`type:${r.item.typeId}`)}
			<tr class="max-sm:block max-sm:px-4 max-sm:pt-3" data-item-heading={r.item.typeId}>
				<td colspan={COLUMNS} class="pb-1! max-sm:block max-sm:px-0!">
					<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
						<div class="flex flex-wrap items-center gap-x-3">
							<ItemLink item={r.item} />
							<span class="text-xs text-muted">
								{formatNumber(r.itemRows)} jobs, {formatNumber(r.itemQuantity)} units
							</span>
						</div>
						<!-- With one estimate, its own "Use buy value" does the same. -->
						{#if r.itemConfirmable > 1}
							<form
								method="POST"
								action={actionHref(page.url, 'confirmAll')}
								{@attach submit(key)}
								data-confirm-all={r.item.typeId}
							>
								<input type="hidden" name="typeId" value={r.item.typeId} />
								<button type="submit" class="btn btn-accent btn-sm" disabled={busy === key}>
									Use buy value for all ({formatNumber(r.itemConfirmable)})
								</button>
							</form>
						{/if}
					</div>
					{#if failed('confirmAll', key)}
						<p class="mt-1 text-xs text-loss" role="alert">{failed('confirmAll', key)}</p>
					{/if}
				</td>
			</tr>
		{/if}
		<!-- The first job continues its item's heading: the line between rows separates the items. -->
		<tr
			class={[
				ROW.row,
				'align-middle! max-sm:grid-cols-[minmax(0,1fr)_auto]!',
				r.first && !single && 'border-t-0! max-sm:pt-1!'
			]}
			data-input={r.ref}
		>
			<th
				scope="row"
				class={['sm:min-w-52', !single && 'sm:ps-12!']}
				data-item-heading={single ? r.item.typeId : undefined}
			>
				<!-- On one line where the table has the room. -->
				<div class="@min-[96rem]:flex">
					{#if single}<div class="@min-[96rem]:w-64"><ItemLink item={r.item} /></div>{/if}
					<div class={[single && 'text-xs sm:ps-8 @min-[96rem]:ps-0! @min-[96rem]:leading-5']}>
						<a
							href="/profits/jobs/{r.jobId}"
							class="text-accent hover:underline pointer-coarse:-my-1 pointer-coarse:inline-block pointer-coarse:py-2.5"
							data-job-link={r.jobId}
						>
							{r.formula?.name ?? 'Unknown formula'}
						</a>
						<span
							class={[
								'text-xs text-muted',
								single ? 'max-sm:block sm:ms-1' : 'block @min-[96rem]:ms-1 @min-[96rem]:inline'
							]}
						>
							Started {formatUtc(r.startedAt)}
						</span>
					</div>
				</div>
			</th>
			<td class="num max-sm:hidden" translate="no">{formatNumber(r.quantity)}</td>
			<td class="num" translate="no">
				<span class="text-xs text-muted sm:hidden">Estimate</span>
				<Isk value={r.estimate} missing="No buy value was known when the job started." />
				<span class="block text-xs text-muted sm:hidden">× {formatNumber(r.quantity)}</span>
			</td>
			<td class="text-xs text-muted max-sm:col-span-2 sm:leading-5" data-estimate-text>
				{r.estimateText}
			</td>
			<td class="max-sm:col-span-2 sm:w-52 lg:w-84">
				{#if r.saved}
					<span class="text-xs text-ink-2" data-saved>
						Saved, recalculating: {formatIsk(r.saved.unitPrice)} ISK
					</span>
				{:else}
					<div class="flex flex-wrap items-start gap-2 sm:-my-1">
						<UnitPriceForm kind="job_input" ref={r.ref} item={r.item.name} {form} />
						{#if r.estimate !== null}
							<!-- On a phone level with the price field, below that field's label. -->
							<form
								method="POST"
								action={actionHref(page.url, 'confirm')}
								{@attach submit(r.ref)}
								class="min-[22.5rem]:max-sm:pt-5.5"
								data-confirm={r.ref}
							>
								<input type="hidden" name="ref" value={r.ref} />
								<button type="submit" class="btn btn-accent btn-sm" disabled={busy === r.ref}>
									Use buy value <span class="sr-only">for {r.item.name}</span>
								</button>
							</form>
						{/if}
						{#if failed('confirm', r.ref)}
							<p class="w-full text-xs text-loss" role="alert">{failed('confirm', r.ref)}</p>
						{/if}
					</div>
				{/if}
			</td>
		</tr>
	{/snippet}
</PagedTable>
