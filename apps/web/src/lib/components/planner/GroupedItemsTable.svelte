<script lang="ts">
	import type { Dataset, PlanItem } from '@reactions/engine';
	import CopyName from '#lib/components/CopyName.svelte';
	import { formatNumber } from '#lib/format.js';
	import { groupByRole } from '#lib/inventory/groups.js';
	import { typeIconUrl } from '#lib/site.js';

	interface Props {
		/** Heading id (the section is labelled by it). */
		id: string;
		title: string;
		items: readonly PlanItem[];
		dataset: Dataset;
		/** Marker attribute of the section (`data-<marker>`) for tests and styling hooks. */
		marker: string;
	}

	let { id, title, items, dataset, marker }: Props = $props();

	const groups = $derived(groupByRole(dataset, items));
</script>

<section class="@container card overflow-hidden" aria-labelledby={id} {...{ [`data-${marker}`]: '' }}>
	<h3 {id} class="title-3 border-b border-line px-3 py-1.5">{title}</h3>
	{#each groups as group (group.role)}
		<div class="not-last:border-b not-last:border-line" data-group={group.role}>
			<h4
				id="{id}-{group.role}"
				class="border-b border-line bg-raised/50 px-3 py-0.5 text-xs font-medium text-ink-2"
			>
				{group.title}
			</h4>
			<!-- In columns when its card has room for them, so an amount stands near its name. -->
			<ul
				class="-mb-px text-[0.8125rem] leading-5 tabular-nums [column-rule:1px_solid_var(--color-line)] @lg:columns-2 @lg:gap-0 @4xl:columns-3 @7xl:columns-4"
				aria-labelledby="{id}-{group.role}"
				translate="no"
			>
				{#each group.items as item (item.typeId)}
					<li
						class="group flex break-inside-avoid items-center gap-2 border-b border-line px-3 py-0.5 hover:bg-raised/80"
						data-type-id={item.typeId}
					>
						<img
							src={typeIconUrl(item.typeId)}
							alt=""
							width="20"
							height="20"
							loading="lazy"
							class="h-5 w-5 shrink-0 rounded"
						/>
						<span class="flex min-w-0 items-center text-ink">
							<span class="truncate" title={item.name}>{item.name}</span>
							<!-- Lies over the space beside it: no taller row, no wrapped name. -->
							<CopyName
								name={item.name}
								overlay
								class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
							/>
						</span>
						<span class="ms-auto ps-2 text-ink-2">{formatNumber(item.quantity)}</span>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</section>
