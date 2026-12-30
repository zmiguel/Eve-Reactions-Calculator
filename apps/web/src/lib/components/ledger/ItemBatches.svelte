<script lang="ts">
	import { ChevronRightOutline } from 'flowbite-svelte-icons';
	import { reactionName } from '#lib/components/jobs/name.js';
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import { formatNumber, formatRelative, formatUtc } from '#lib/format.js';
	import { ORIGIN_TEXT } from '#lib/ledger/source.js';
	import type { LedgerActionResult, LedgerItemLot } from '#lib/ledger/types.js';
	import type { Paged } from '#lib/paging.js';
	import { blueprintIconUrl } from '#lib/site.js';
	import CorrectionForm from './CorrectionForm.svelte';
	import { ROW, ROW_SUMMARY } from './rows';

	interface Props {
		data: Paged<LedgerItemLot>;
		typeId: number;
		/** Last `correct`/`undo` result of the page. */
		form?: LedgerActionResult | null;
	}

	let { data, typeId, form = null }: Props = $props();

	const now = Date.now();
</script>

<PagedTable
	{data}
	param="batches"
	endpoint="/profits/data/item-batches/{typeId}"
	label="Batches"
	noun="batches"
	rowKey={(lot) => lot.lotId}
>
	{#snippet empty()}
		<p class="card p-5 text-sm text-muted" data-empty="batches">
			No batches: nothing of this item was bought or made by your tracked characters and corporations.
		</p>
	{/snippet}
	{#snippet head()}
		<tr class={ROW.head}>
			<th scope="col">Acquired</th>
			<th scope="col">Where from</th>
			<th scope="col" class="num">Quantity</th>
			<th scope="col" class="num">Remaining</th>
			<th scope="col" class="num">Unit cost</th>
			<th scope="col">Price source</th>
			<th scope="col">Where it went</th>
		</tr>
	{/snippet}
	{#snippet row(lot: LedgerItemLot)}
		{const used = $derived(lot.quantity - lot.remaining)}
		<tr class="{ROW.row} max-sm:grid-cols-[minmax(0,1fr)_auto]!" data-lot={lot.lotId}>
			<th scope="row" class="whitespace-nowrap max-sm:row-start-2">
				<span class="cursor-help" title={formatUtc(lot.acquiredAt)}>
					{formatRelative(lot.acquiredAt, now)}
				</span>
			</th>
			<td class="text-ink max-sm:row-start-1 sm:min-w-32">
				<div data-origin={lot.origin} data-fuel-block-job={lot.fuelBlockJob ? '' : undefined}>
					{lot.fuelBlockJob ? 'Built in a fuel block job' : ORIGIN_TEXT[lot.origin]}
					{#if lot.jobId !== null}
						<span class="block text-xs text-muted">
							{lot.origin === 'job' ? '' : 'for '}<a
								href="/profits/jobs/{lot.jobId}"
								class="text-accent hover:underline pointer-coarse:-my-2.5 pointer-coarse:inline-block pointer-coarse:py-2.5"
								data-job-link={lot.jobId}
								translate="no"
							>
								{reactionName(lot.jobFormula)}
							</a>
						</span>
					{/if}
				</div>
			</td>
			<td class="num max-sm:hidden" translate="no">{formatNumber(lot.quantity)}</td>
			<td class="num max-sm:row-start-2">
				<span data-remaining>{formatNumber(lot.remaining)}</span>
				<span class="sm:hidden">of {formatNumber(lot.quantity)} left</span>
				<span
					class="ms-auto mt-1.5 block h-1 w-16 max-sm:hidden overflow-hidden rounded-full bg-raised"
					title="{formatNumber(lot.remaining)} of {formatNumber(lot.quantity)} left"
					aria-hidden="true"
				>
					<span
						class="block h-full rounded-full bg-accent"
						style="width: {lot.quantity > 0 ? (lot.remaining / lot.quantity) * 100 : 0}%"
					></span>
				</span>
			</td>
			<td class="num font-medium text-ink max-sm:row-start-1">
				<Isk
					value={lot.unitCost}
					estimated={lot.origin === 'market'
						? 'No purchase found: valued at the buy price when the job started. Correct it if you know what you paid, or add the purchase.'
						: null}
				/>
				<span class="text-xs font-normal text-muted sm:hidden">each</span>
			</td>
			<td class="text-xs text-muted max-sm:col-span-2 sm:leading-5 lg:w-[27rem]">
				<span class="block max-w-prose">{lot.priceSource}</span>
				{#if lot.correctionRef}
					<div class="mt-1.5">
						<CorrectionForm kind="job_input" ref={lot.correctionRef} undo={lot.corrected} {form} />
					</div>
				{/if}
			</td>
			<td class="text-xs max-sm:col-span-2 sm:leading-5">
				{#if lot.uses.length}
					<details class="group" data-uses={lot.lotId}>
						<summary class={ROW_SUMMARY}>
							{formatNumber(used)} used or sold
							<ChevronRightOutline
								class="h-4 w-4 transition-transform group-open:rotate-90"
								aria-hidden="true"
							/>
						</summary>
						<!-- The quantity first, one under the other: together they are the number above. -->
						<ul class="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 text-muted">
							{#each lot.uses as use (use.ref)}
								<li class="col-span-full grid grid-cols-subgrid" data-use={use.ref}>
									<span class="num text-ink-2">
										<span translate="no">{formatNumber(use.quantity)}</span> units
									</span>
									<span>
										{#if use.kind === 'job' && use.jobId !== null}
											<a href="/profits/jobs/{use.jobId}" class="text-accent hover:underline">
												{#if use.formula}
													<img
														src={blueprintIconUrl(use.formula.blueprintTypeId)}
														alt=""
														width="16"
														height="16"
														loading="lazy"
														class="me-0.5 inline-block h-4 w-4 rounded align-text-bottom"
													/>
												{/if}
												<span translate="no">{reactionName(use.formula?.name ?? null)}</span>
											</a>
											started
										{:else if use.kind === 'manufacturing' && use.jobId !== null}
											<span data-manufacturing={use.jobId}>
												{use.product ? `Used to manufacture ${use.product.name}` : 'Used in manufacturing'}
											</span>
										{:else if use.kind === 'consumed' && use.jobId !== null}
											<span data-consumed={use.jobId}>
												{use.product
													? `Used in manufacturing: ${use.product.name}`
													: 'Used in a manufacturing job'}
											</span>
										{:else}
											Sold
										{/if}
										{#if use.at !== null}
											<span class="whitespace-nowrap" title={formatUtc(use.at)}>
												{formatRelative(use.at, now)}
											</span>
										{/if}
										{#if use.kind === 'manufacturing' && use.unitValue !== null}
											counted at <Isk value={use.unitValue} /> each
										{:else if use.saleUnitPrice !== null}
											at <Isk value={use.saleUnitPrice} /> each
										{/if}
									</span>
								</li>
							{/each}
						</ul>
					</details>
				{:else}
					<span class="text-muted">{lot.remaining > 0 ? 'Still held' : 'Not recorded'}</span>
				{/if}
			</td>
		</tr>
	{/snippet}
</PagedTable>
