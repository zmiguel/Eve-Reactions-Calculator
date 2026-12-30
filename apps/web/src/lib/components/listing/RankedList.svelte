<script lang="ts">
	import { toneClass } from '#lib/format.js';
	import { typeIconUrl } from '#lib/site.js';
	import type { RankedListItem } from './types';

	interface Props {
		title: string;
		items: RankedListItem[];
		empty: string;
	}

	let { title, items, empty }: Props = $props();
</script>

<div class="card @container overflow-hidden">
	<!-- As high as the head of a board: from `3xl` they stand in one row. -->
	<h3 class="title-3 flex min-h-14 items-center px-4">{title}</h3>
	{#if items.length === 0}
		<p class="px-4 pb-4 text-sm text-muted">{empty}</p>
	{:else}
		<!-- The columns of the rows below. -->
		<p
			class="flex gap-3 border-y border-line px-4 py-2 text-xs whitespace-nowrap text-muted"
			aria-hidden="true"
		>
			<span class="w-8">Input<span class="@lg:hidden">, 5-day average</span></span>
			<span class="flex flex-1 gap-3 *:flex-1">
				<span></span><span class="hidden @lg:block">5-day average</span>
			</span>
			<span class="min-w-16 text-end">vs 30 days</span>
		</p>
		<ol class="divide-y divide-line text-sm">
			{#each items as item (item.key)}
				<li class="flex items-center gap-3 px-4 py-2 @lg:py-1">
					<img
						src={typeIconUrl(item.productTypeId)}
						width="32"
						height="32"
						loading="lazy"
						alt=""
						class="h-8 w-8 rounded"
					/>
					<span class="min-w-0 flex-1 @lg:flex @lg:items-baseline @lg:gap-3 @lg:*:flex-1">
						<span class="block font-medium text-ink" translate="no">{item.name}</span>
						{#if item.detail}
							<span class="block text-xs text-muted">{item.detail}</span>
						{/if}
					</span>
					<span
						title={item.valueTitle}
						translate="no"
						class={[
							'text-end font-semibold whitespace-nowrap tabular-nums @lg:min-w-16',
							toneClass(item.sign)
						]}
					>
						{item.value}
					</span>
				</li>
			{/each}
		</ol>
	{/if}
</div>
