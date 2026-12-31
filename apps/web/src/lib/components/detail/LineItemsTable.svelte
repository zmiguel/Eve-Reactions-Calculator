<script lang="ts">
	import type { LineItem } from '@reactions/engine';
	import CopyName from '#lib/components/CopyName.svelte';
	import { formatIsk, formatIskFull, formatNumber } from '#lib/format.js';
	import { typeIconUrl } from '#lib/site.js';

	interface Props {
		title: string;
		items: LineItem[];
		/** Show fee and shipping columns (off for surplus, which is valued but not sold); all-zero ones are hidden. */
		costs?: boolean;
		feesLabel?: string;
		/** Show the volume column. */
		volume?: boolean;
		/** Heading level of the title (4 inside a step card). */
		level?: 3 | 4;
		/** The caller shows the title itself (e.g. in tabs): keep it as the section's name only. */
		hideTitle?: boolean;
		emptyText?: string;
		/** Show the "Available" column: units listed for sale at the input hub (bought inputs). */
		available?: boolean;
		/** Hub name by hub id, for the per-market split of bought inputs (`sources`). */
		markets?: Record<string, string>;
		/** Show the per-market split under the item name (the planner shows it in its own table). */
		sources?: boolean;
	}

	let {
		title,
		items,
		costs = true,
		feesLabel = 'Fees',
		volume = true,
		level = 3,
		hideTitle = false,
		emptyText = 'Nothing to show.',
		available = false,
		markets = {},
		sources = true
	}: Props = $props();

	/** A card as narrow as a phone shows some columns under the name instead; one of four columns needs less room. */
	const slim = $derived(!costs && !volume && !available);
	const wide = $derived(slim ? '@max-[24rem]:hidden' : '@max-lg:hidden');
	const narrow = $derived(slim ? '@min-[24rem]:hidden' : '@lg:hidden');
	const name = $derived(
		slim ? '@min-[24rem]:w-[58%] @min-[24rem]:max-w-0 @min-[24rem]:whitespace-nowrap' : 'name'
	);

	const totals = $derived({
		total: items.some((i) => i.unitPrice === null) ? null : items.reduce((a, i) => a + i.total, 0),
		fees: items.reduce((a, i) => a + i.fees, 0),
		shipping: items.reduce((a, i) => a + i.shipping, 0),
		volume: items.reduce((a, i) => a + i.volume, 0)
	});
	const showFees = $derived(costs && items.some((i) => i.fees !== 0));
	const showShipping = $derived(costs && items.some((i) => i.shipping !== 0));
	/** Narrow: the sums of the hidden columns, under "Total", so the visible amounts still add up. */
	const totalsNote = $derived(
		[
			volume ? `${formatNumber(totals.volume, 2)} m³` : '',
			showFees ? `${formatIsk(totals.fees)} ${feesLabel.toLowerCase()}` : '',
			showShipping ? `${formatIsk(totals.shipping)} shipping` : ''
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

<!-- Columns follow the width of the table, not of the window: the planner shows it in a narrower column. -->
<section aria-label={title} class="@container">
	{#if !hideTitle}
		<svelte:element this={`h${level}`} class="title-3 px-4 pb-1 in-[.dense]:px-3">
			{title}
		</svelte:element>
	{/if}
	{#if items.length === 0}
		<p class="px-4 text-sm text-muted">{emptyText}</p>
	{:else}
		<div class="overflow-x-auto">
			<table class="data-table">
				<thead>
					<tr>
						<th scope="col" class={name}>Item</th>
						<th scope="col" class="num">Quantity</th>
						{#if available}
							<th scope="col" class={['num', wide]} title="Units listed for sale at the input hub">
								Available
							</th>
						{/if}
						<th scope="col" class={['num', wide]}>Unit price</th>
						<th scope="col" class="num">Total</th>
						{#if showFees}
							<th scope="col" class={['num', wide]}>{feesLabel}</th>
						{/if}
						{#if showShipping}
							<th scope="col" class={['num', wide]}>Shipping</th>
						{/if}
						{#if volume}
							<th scope="col" class={['num', wide]}>Volume m³</th>
						{/if}
					</tr>
				</thead>
				<!-- Names and amounts stay as they are when the browser translates the page. -->
				<tbody translate="no">
					{#each items as item (item.typeId)}
						{const listed = $derived(item.availableAtInputHub ?? null)}
						{const short = $derived(available && listed !== null && listed < item.quantity)}
						<tr data-type-id={item.typeId}>
							<th scope="row" class={name}>
								<span class="flex items-center gap-2 text-ink">
									<img
										src={typeIconUrl(item.typeId)}
										alt=""
										width="20"
										height="20"
										loading="lazy"
										class="h-5 w-5 rounded"
									/>
									<span class="min-w-0">
										<span class="flex items-center">
											<span class={slim ? '@min-[24rem]:truncate' : '@lg:truncate'} title={item.name}>
												{item.name}
											</span>
											<!-- Lies over the cell padding: no taller row, no wrapped name. -->
											<CopyName name={item.name} overlay />
										</span>
										<!-- Narrow: the hidden columns that matter, under the name. -->
										<span class={['block text-xs text-muted tabular-nums', narrow]}>
											{item.unitPrice === null ? 'no price' : `${formatIsk(item.unitPrice)} each`}
											{#if volume}· {formatNumber(item.volume, 2)}&nbsp;m³{/if}
											{#if short}<span class="text-warn">· {formatNumber(listed!)} listed</span>{/if}
										</span>
										{#if sources && item.sources}
											<span
												class="block text-xs whitespace-normal text-warn tabular-nums"
												title="Bought per market"
												data-sources
											>
												{item.sources
													.map(
														(s) =>
															`${formatNumber(s.quantity)} ${markets[s.hubId] ?? s.hubId}${s.unitPrice === null ? ' (no price)' : ''}`
													)
													.join(' · ')}
											</span>
										{/if}
									</span>
								</span>
							</th>
							<td class="num">{formatNumber(item.quantity)}</td>
							{#if available}
								<td
									class={['num', wide, short && 'text-warn']}
									title={listed === null ? 'Not known' : undefined}
									data-field="available"
								>
									{listed === null ? 'n/a' : formatNumber(listed)}
								</td>
							{/if}
							<td class={['num', wide]} title={formatIskFull(item.unitPrice)}>
								{#if item.unitPrice === null}
									<span class="text-warn" title="No market price">n/a</span>
								{:else}
									{formatIsk(item.unitPrice)}
								{/if}
							</td>
							<td class="num" title={formatIskFull(item.total)}>
								{item.unitPrice === null ? 'n/a' : formatIsk(item.total)}
							</td>
							{#if showFees}
								<td class={['num', wide]} title={formatIskFull(item.fees)}>{formatIsk(item.fees)}</td>
							{/if}
							{#if showShipping}
								<td class={['num', wide]} title={formatIskFull(item.shipping)}>
									{formatIsk(item.shipping)}
								</td>
							{/if}
							{#if volume}
								<td class={['num', wide]}>{formatNumber(item.volume, 2)}</td>
							{/if}
						</tr>
					{/each}
				</tbody>
				<tfoot translate="no">
					<tr data-totals>
						<th scope="row">
							<span translate="yes">Total</span>
							<span class={['block text-xs font-normal text-muted tabular-nums', narrow]} data-totals-note>
								{totalsNote}
							</span>
						</th>
						<td class="num"></td>
						{#if available}
							<td class={['num', wide]}></td>
						{/if}
						<td class={['num', wide]}></td>
						<td class="num" title={formatIskFull(totals.total)} data-total>{formatIsk(totals.total)}</td>
						{#if showFees}
							<td class={['num', wide]} title={formatIskFull(totals.fees)} data-fees>
								{formatIsk(totals.fees)}
							</td>
						{/if}
						{#if showShipping}
							<td class={['num', wide]} title={formatIskFull(totals.shipping)} data-shipping>
								{formatIsk(totals.shipping)}
							</td>
						{/if}
						{#if volume}
							<td class={['num', wide]}>{formatNumber(totals.volume, 2)}</td>
						{/if}
					</tr>
				</tfoot>
			</table>
		</div>
	{/if}
</section>
