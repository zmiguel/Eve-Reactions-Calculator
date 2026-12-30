<script lang="ts">
	import { formatIsk, formatIskFull, formatNumber } from '#lib/format.js';
	import { MATERIAL_GROUPS } from '#lib/inventory/groups.js';
	import type { InventoryMaterialView, InventorySummaryView } from '#lib/inventory/types.js';
	import { blueprintIconUrl, typeIconUrl } from '#lib/site.js';

	let { summary }: { summary: InventorySummaryView } = $props();

	const groups = $derived(MATERIAL_GROUPS.filter((g) => summary.materials[g.role].length > 0));
	/** How many of the held units the ledger's lots cover, when not all of them. */
	const coverage = (item: InventoryMaterialView) =>
		item.paid && item.paid.covered < item.quantity
			? `for ${formatNumber(item.paid.covered)}, rest unknown`
			: null;
	const paidLink =
		'text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent pointer-coarse:py-3';
</script>

{#snippet head(title: string, hint?: string)}
	<tr>
		<th colspan={summary.showPaid ? 4 : 3} scope="rowgroup" class="pt-4! font-normal">
			<h3 class="title-3 inline">{title}</h3>
			{#if hint}<span class="ms-1.5 text-muted">{hint}</span>{/if}
		</th>
	</tr>
{/snippet}

{#snippet icon(src: string)}
	<img {src} alt="" width="24" height="24" loading="lazy" class="h-6 w-6 rounded" />
{/snippet}

{#if summary.empty === 'no_sources'}
	<p class="text-sm text-muted" data-empty="no_sources">
		Switch Inventory on for a connection. Once it is synced, choose the places to use and their items show up
		here.
	</p>
{:else if summary.empty === 'no_selection'}
	<p class="card p-5 text-sm text-muted" data-empty="no_selection">
		Nothing in the selected places. Tick the hangars to use under each connection and press Save places.
	</p>
{:else}
	<div class="card overflow-hidden">
		<div class="overflow-x-auto">
			<table class="data-table">
				<caption class="sr-only">Formulas and materials in the ticked places</caption>
				<thead>
					<tr>
						<th scope="col">Item</th>
						<th scope="col" class="num">Quantity</th>
						<th scope="col" class="num">Value</th>
						{#if summary.showPaid}
							<th scope="col" class="num max-sm:hidden">Paid per unit</th>
						{/if}
					</tr>
				</thead>
				{#if summary.formulas.length}
					<tbody data-group="formulas">
						{@render head('Formulas')}
						{#each summary.formulas as formula (formula.blueprintTypeId)}
							<tr data-type={formula.blueprintTypeId}>
								<td>
									<span class="flex items-center gap-2.5">
										{@render icon(blueprintIconUrl(formula.blueprintTypeId))}
										<span>
											<span class="font-medium text-ink" translate="no" data-field="name">
												{formula.name}
											</span>
											{#each formula.places as place (place)}
												<span class="block text-xs text-muted" translate="no">{place}</span>
											{/each}
										</span>
									</span>
								</td>
								<td class="num" translate="no" data-quantity>{formatNumber(formula.count)}</td>
								<td></td>
								{#if summary.showPaid}<td class="max-sm:hidden"></td>{/if}
							</tr>
						{/each}
					</tbody>
				{/if}
				{#each groups as group (group.role)}
					<tbody data-group={group.role} class="border-t border-line">
						{@render head(group.title, group.hint)}
						{#each summary.materials[group.role] as item (item.typeId)}
							<tr data-type={item.typeId}>
								<td class="py-1.5!">
									<span class="flex items-center gap-2.5">
										{@render icon(typeIconUrl(item.typeId))}
										<span>
											<span class="font-medium text-ink" translate="no" data-field="name">{item.name}</span>
											{#if item.paid}
												<span class="block text-xs text-muted sm:hidden">
													Paid
													<a href="/profits/ledger/{item.typeId}" class={paidLink} translate="no">
														{formatIsk(item.paid.unitCost)}
													</a>
													each {coverage(item)}
												</span>
											{:else if summary.showPaid}
												<span class="block text-xs text-muted sm:hidden">Paid unknown</span>
											{/if}
										</span>
									</span>
								</td>
								<td class="num" translate="no" data-quantity>{formatNumber(item.quantity)}</td>
								<td class="num" translate="no" title={formatIskFull(item.value)} data-value>
									{formatIsk(item.value)}
								</td>
								{#if summary.showPaid}
									<td class="num py-1.5! max-sm:hidden" data-paid>
										{#if item.paid}
											<a
												href="/profits/ledger/{item.typeId}"
												class={paidLink}
												translate="no"
												title={formatIskFull(item.paid.unitCost)}
											>
												{formatIsk(item.paid.unitCost)}
											</a>
											{#if coverage(item)}
												<span class="block text-xs text-muted" data-paid-covered>{coverage(item)}</span>
											{/if}
										{:else}
											<span class="text-muted">unknown</span>
										{/if}
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				{/each}
			</table>
		</div>
	</div>
	{#if groups.length}
		<details class="mt-3 text-sm text-muted">
			<summary class="w-fit cursor-pointer hover:text-ink">How values are worked out</summary>
			<p class="mt-1 max-w-prose">
				Values are what the items sell for at the market used by the reaction that makes them, or else the
				first reaction that uses them, after fees, tax and shipping. n/a means no price.
				{#if summary.showPaid}
					Paid is the average unit cost of what your profit tracking ledger still holds, oldest units used
					first.
				{/if}
			</p>
		</details>
	{/if}
{/if}
