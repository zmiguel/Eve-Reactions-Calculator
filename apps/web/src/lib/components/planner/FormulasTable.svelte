<script lang="ts">
	import CopyName from '#lib/components/CopyName.svelte';
	import { formatIsk, formatIskFull, formatNumber } from '#lib/format.js';
	import { blueprintIconUrl } from '#lib/site.js';

	interface Props {
		formulas: { blueprintTypeId: number; name: string; count: number; unitPrice: number | null }[];
	}

	let { formulas }: Props = $props();
</script>

<table class="data-table">
	<thead>
		<tr>
			<th scope="col" class="name @lg:w-[55%]!">Formula</th>
			<th scope="col" class="num">Count</th>
			<th scope="col" class="num @max-lg:hidden">Unit price</th>
			<th scope="col" class="num">Total</th>
		</tr>
	</thead>
	<tbody translate="no">
		{#each formulas as f (f.blueprintTypeId)}
			{const total = $derived(f.unitPrice === null ? null : f.unitPrice * f.count)}
			<tr data-formula={f.blueprintTypeId}>
				<th scope="row" class="name">
					<span class="flex items-center gap-2 text-ink">
						<img
							src={blueprintIconUrl(f.blueprintTypeId)}
							alt=""
							width="20"
							height="20"
							loading="lazy"
							class="h-5 w-5 rounded"
						/>
						<span class="min-w-0">
							<span class="flex items-center">
								<span class="@lg:truncate" title={f.name}>{f.name}</span>
								<!-- Lies over the cell padding: no taller row, no wrapped name. -->
								<CopyName name={f.name} overlay />
							</span>
							<span class="block text-xs text-muted tabular-nums @lg:hidden">
								{formatIsk(f.unitPrice)} each
							</span>
						</span>
					</span>
				</th>
				<td class="num">{formatNumber(f.count)}</td>
				<td class="num @max-lg:hidden" title={formatIskFull(f.unitPrice)}>{formatIsk(f.unitPrice)}</td>
				<td class="num" title={formatIskFull(total)}>{formatIsk(total)}</td>
			</tr>
		{/each}
	</tbody>
</table>
