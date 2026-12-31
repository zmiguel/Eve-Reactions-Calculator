<script lang="ts">
	import { ChevronRightOutline } from 'flowbite-svelte-icons';
	import type { Snippet } from 'svelte';
	import Estimated from '#lib/components/profits/Estimated.svelte';
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import Pill from '#lib/components/profits/Pill.svelte';
	import { formatIsk, formatIskFull, formatNumber, formatRelative, formatUtc } from '#lib/format.js';
	import { DIRECTION_BADGE, UNTRACKED, UNTRACKED_TEXT } from '#lib/ledger/source.js';
	import type { FeeSource } from '@reactions/engine';
	import type {
		LedgerActionResult,
		LedgerContractRow,
		LedgerItemType,
		LedgerManualRow,
		LedgerOwnerView,
		LedgerRow,
		LedgerTradeRow
	} from '#lib/ledger/types.js';
	import type { Paged } from '#lib/paging.js';
	import ContractJaniceForm from './ContractJaniceForm.svelte';
	import CorrectionForm from './CorrectionForm.svelte';
	import ItemLink from './ItemLink.svelte';
	import PriceSource from './PriceSource.svelte';
	import { ROW, ROW_SUMMARY, WIDTH } from './rows';

	interface Props {
		data: Paged<LedgerRow>;
		/** Last `correct`/`undo` result: keeps the form of a rejected price open with its error. */
		form?: LedgerActionResult | null;
		/** Shown instead of the table when no row matches. */
		empty?: Snippet;
	}

	let { data, form = null, empty }: Props = $props();

	const now = Date.now();
	const COLUMNS = 7;

	const rowKey = (row: LedgerRow) =>
		row.kind === 'market'
			? `market ${row.transactionId}`
			: row.kind === 'contract'
				? `contract ${row.contractId}`
				: `manual ${row.entryId}`;

	const FEE_SOURCE: Record<Exclude<FeeSource, 'none'>, string> = {
		journal: 'from the wallet journal',
		estimated: 'estimated from your settings'
	};

	/** Broker fee and sales tax of a trade, in words (no sales tax line on purchases). */
	function feeLines(row: LedgerTradeRow): string[] {
		if (row.direction === 'transfer') return [];
		const line = (name: string, amount: number | null, source: FeeSource | null) =>
			source === null
				? []
				: source === 'none'
					? [`${name}: none`]
					: [`${name}: ${formatIskFull(amount)}, ${FEE_SOURCE[source]}`];
		return [
			...line('Broker fee', row.brokerFee, row.brokerFeeSource),
			...(row.direction === 'sold' ? line('Sales tax', row.tax, row.taxSource) : [])
		];
	}

	/** Contracts whose items the user opened or closed: a saved price draws every row again. */
	let opened = $state<Record<number, boolean>>({});
	/** The last answer is about the contract or one of its items. */
	const answered = (row: LedgerContractRow) =>
		form !== null &&
		(form.ref === `contract:${row.contractId}` || row.items.some((i) => i.price?.ref === form.ref));

	/** The badge of a contract: the first price needing review, else its first tracked price, else its first. */
	function contractSource(row: LedgerContractRow) {
		const prices = row.items.flatMap((i) => (i.price ? [i.price] : []));
		return (
			prices.find((p) => p.needsReview) ?? prices.find((p) => p.sourceKind !== UNTRACKED) ?? prices[0] ?? null
		);
	}

	/** Price source with "Correct" in the corner beside it: neither moves when the other opens below. */
	const SOURCE = 'relative *:data-source:me-18';
</script>

<!-- After the item, the same in the ledger and in the table of a contract's items. -->
{#snippet columns()}
	<th scope="col" class={WIDTH.direction}>Direction</th>
	<th scope="col" class={['num', WIDTH.quantity]}>Quantity</th>
	<th scope="col" class={['num', WIDTH.unit]}>Unit price</th>
	<th scope="col" class={['num', WIDTH.total]}>Total</th>
	<th scope="col" class={WIDTH.source}>Price source</th>
{/snippet}

{#snippet item(t: LedgerItemType, untracked = false)}
	<th scope="row" class={ROW.name}><ItemLink item={t} {untracked} /></th>
{/snippet}

{#snippet date(at: number, owner: LedgerOwnerView)}
	{const name = $derived(owner.division ? `${owner.name} · ${owner.division}` : owner.name)}
	<!-- On a phone the owner stands before the date, as far as the line has room. -->
	<td
		class="{ROW.date} max-sm:flex max-sm:flex-row-reverse max-sm:flex-wrap max-sm:items-baseline max-sm:gap-x-1.5"
	>
		<span class="cursor-help whitespace-nowrap" title={formatUtc(at)} data-date={at}>
			{formatRelative(at, now)}
		</span>
		<span class="block text-xs text-muted max-lg:max-w-32 @min-[80rem]:hidden" translate="no">{name}</span>
	</td>
	<td class={ROW.owner} translate="no">{name}</td>
{/snippet}

{#snippet direction(key: string)}
	{const badge = $derived(DIRECTION_BADGE[key])}
	<td class={ROW.fact} data-direction={key}><Pill tone={badge.tone}>{badge.label}</Pill></td>
{/snippet}

<!-- A contract as a whole, or a transfer, has no quantity or unit price of its own. -->
{#snippet none()}
	<td class="num text-muted max-sm:hidden">–</td>
{/snippet}

{#snippet trade(row: LedgerTradeRow)}
	{const untracked = $derived(row.price.sourceKind === UNTRACKED)}
	{const estimated = $derived(
		!untracked &&
			row.direction !== 'transfer' &&
			(row.taxSource === 'estimated' || row.brokerFeeSource === 'estimated')
	)}
	<tr class={ROW.row} data-trade={row.transactionId} data-untracked={untracked || undefined}>
		{@render date(row.at, row.owner)}
		{@render item(row, untracked)}
		{@render direction(row.direction)}
		<td class={ROW.quantity} translate="no">{formatNumber(row.quantity)}</td>
		<td class={ROW.unit} translate="no">
			{#if untracked}
				<Isk value={null} missing={UNTRACKED_TEXT} />
			{:else}
				<span
					class="cursor-help"
					title={[`Before tax and fees: ${formatIskFull(row.grossUnitPrice)}`, ...feeLines(row)].join('\n')}
					data-unit-price
				>
					{formatIsk(row.price.unitPrice)}
				</span>{#if estimated}<Estimated
						reason="Broker fee or sales tax estimated from your settings, because no wallet journal row matches."
					/>{/if}
			{/if}
		</td>
		<td class={ROW.total} translate="no">
			<Isk value={untracked ? null : row.price.total} missing={UNTRACKED_TEXT} />
		</td>
		<td class={ROW.wide}>
			<div class={SOURCE}>
				<PriceSource
					kind={row.price.sourceKind}
					needsReview={row.price.needsReview}
					estimatedFees={estimated}
					text={row.price.sourceText}
					lines={feeLines(row)}
				/>
				{#if !untracked && (row.direction !== 'transfer' || row.price.correction)}
					<CorrectionForm
						kind="transaction"
						ref={row.price.ref}
						item={row.name}
						corner
						correctable={row.direction !== 'transfer'}
						correction={row.price.correction}
						{form}
					/>
				{/if}
			</div>
		</td>
	</tr>
{/snippet}

{#snippet contract(row: LedgerContractRow)}
	{const source = $derived(contractSource(row))}
	<tr class={ROW.row} data-contract={row.contractId}>
		{@render date(row.at, row.owner)}
		<th scope="row" class={ROW.name}>
			<span class="font-medium text-ink" data-contract-label>
				Contract · {formatNumber(row.itemCount)}
				{row.itemCount === 1 ? 'item' : 'items'}
			</span>
			{#if row.title}<span
					class="block max-w-xs truncate sm:max-lg:max-w-40 text-xs text-muted"
					title={row.title}
					data-title
				>
					{row.title}
				</span>{/if}
			{#if row.janiceCode}
				<a
					href="https://janice.e-351.com/a/{row.janiceCode}"
					class="link block text-xs"
					rel="noopener noreferrer"
					target="_blank"
					data-janice
				>
					{row.janiceOwn ? 'Your Janice appraisal' : 'Janice appraisal'}
					{row.janiceCode}
				</a>
			{/if}
		</th>
		{@render direction(row.direction)}
		{@render none()}
		{@render none()}
		<td class={ROW.total} translate="no"><Isk value={row.total} /></td>
		<td class={ROW.wide}>
			{#if source}
				<PriceSource
					kind={source.sourceKind}
					needsReview={row.needsReview}
					text={row.needsReview
						? 'At least one item of this contract needs review. Open the items below.'
						: source.sourceText}
				/>
			{:else}
				<span class="text-xs text-muted">
					Between your own characters and corporations, so no purchase or sale
				</span>
			{/if}
		</td>
	</tr>
	<!-- The items belong to the row above: no line between them, and they start under the contract's name. -->
	<tr
		class="border-t-0! [&:hover]:bg-transparent! max-sm:block max-sm:px-4 max-sm:pb-3 max-sm:*:p-0!"
		data-contract-items={row.contractId}
	>
		<td class="max-sm:hidden"></td>
		<td class={ROW.owner}></td>
		<td colspan={COLUMNS - 1} class="px-0! pt-0! max-sm:block">
			<details
				bind:open={() => opened[row.contractId] ?? answered(row), (open) => (opened[row.contractId] = open)}
				class="group/items"
				data-items
			>
				<summary class="{ROW_SUMMARY} sm:ms-2">
					<ChevronRightOutline
						class="-ms-1 h-4 w-4 transition-transform group-open/items:rotate-90"
						aria-hidden="true"
					/>
					Items of this contract ({formatNumber(row.itemCount)})
				</summary>
				<table class="mt-1 w-full" aria-label="Items of this contract">
					<thead>
						<tr class={ROW.head}>
							<th scope="col" class="ps-2!">Item</th>
							{@render columns()}
						</tr>
					</thead>
					<tbody>
						{#each row.items as line (`${line.typeId}:${line.incoming}`)}
							{const untracked = $derived(line.price?.sourceKind === UNTRACKED)}
							<tr
								class="{ROW.row} max-sm:px-0! sm:*:first:ps-2!"
								data-contract-item={line.typeId}
								data-untracked={untracked || undefined}
							>
								{@render item(line, untracked || line.unlisted)}
								{@render direction(line.incoming === null ? 'transfer' : line.incoming ? 'in' : 'out')}
								<td class={ROW.quantity} translate="no">{formatNumber(line.quantity)}</td>
								{#if line.price}
									<td class={ROW.unit} translate="no">
										<Isk
											value={untracked ? null : line.price.unitPrice}
											missing={untracked ? UNTRACKED_TEXT : null}
										/>
									</td>
									<td class={ROW.total} translate="no">
										<Isk
											value={untracked ? null : line.price.total}
											missing={untracked ? UNTRACKED_TEXT : null}
										/>
									</td>
									<td class={ROW.wide}>
										<div class={SOURCE}>
											<PriceSource
												kind={line.price.sourceKind}
												needsReview={line.price.needsReview}
												text={line.price.sourceText}
											/>
											{#if !untracked}
												<CorrectionForm
													kind="contract_item"
													ref={line.price.ref}
													item={line.name}
													corner
													correction={line.price.correction}
													{form}
												/>
											{/if}
										</div>
									</td>
								{:else}
									{@render none()}
									{@render none()}
									<td class="{ROW.wide} text-xs text-muted">No price: a transfer</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
				{#if row.items.some((i) => i.price && i.price.sourceKind !== UNTRACKED)}
					<ContractJaniceForm contract={row} {form} />
				{/if}
			</details>
		</td>
	</tr>
{/snippet}

{#snippet manual(row: LedgerManualRow)}
	<tr class={ROW.row} data-manual={row.entryId}>
		{@render date(row.at, { name: 'Entered by you', division: null })}
		{@render item(row)}
		{@render direction('bought')}
		<td class={ROW.quantity} translate="no">{formatNumber(row.quantity)}</td>
		<td class={ROW.unit} translate="no"><Isk value={row.unitPrice} /></td>
		<td class={ROW.total} translate="no"><Isk value={row.total} /></td>
		<td class={ROW.wide}>
			<div class="flex items-start justify-between gap-x-4 gap-y-1.5 max-lg:flex-wrap">
				<PriceSource
					kind="manual"
					text={row.note
						? `The price you entered. Your note: "${row.note}"`
						: 'The price you entered on Add purchases.'}
				/>
				<a
					href="/profits/ledger/add"
					class="{ROW_SUMMARY} mt-0! shrink-0 pointer-coarse:-mt-1.75!"
					data-manual-manage
				>
					Manage on Add purchases
				</a>
			</div>
		</td>
	</tr>
{/snippet}

<PagedTable {data} param="page" endpoint="/profits/data/ledger" label="Ledger" noun="rows" {rowKey} {empty}>
	{#snippet head()}
		<tr class={ROW.head}>
			<th scope="col" class={WIDTH.date}>Date</th>
			<th scope="col" class={[ROW.owner, WIDTH.owner]}>Owner</th>
			<th scope="col">Item</th>
			{@render columns()}
		</tr>
	{/snippet}
	{#snippet row(entry: LedgerRow)}
		{#if entry.kind === 'market'}
			{@render trade(entry)}
		{:else if entry.kind === 'contract'}
			{@render contract(entry)}
		{:else}
			{@render manual(entry)}
		{/if}
	{/snippet}
</PagedTable>
