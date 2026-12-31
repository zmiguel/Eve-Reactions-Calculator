<script lang="ts">
	import { formatNumber, formatPct } from '#lib/format.js';
	import type { AttentionItem } from '#lib/profits/types.js';

	/** What needs the user's attention; each item links to where it is fixed. Nothing renders without items. */
	let { items }: { items: AttentionItem[] } = $props();

	const plural = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`;

	function view(item: AttentionItem): { href: string; text: string; action: string } {
		switch (item.kind) {
			case 'review':
				return {
					href: '/profits/ledger?review=1',
					text: `${plural(item.count, 'price needs', 'prices need')} your review.`,
					action: 'Review on the Ledger tab'
				};
			case 'estimates':
				return {
					href: '/profits/jobs',
					text: `Inputs of ${plural(item.jobs, 'job', 'jobs')} had no purchase record, so ${formatPct(item.share * 100, 0)} of their input cost is a market estimate.`,
					action: 'See the jobs'
				};
			case 'streams':
				return {
					href: '/account/connections',
					text: `${plural(item.connections, 'connection has', 'connections have')} tracking data that could not be read.`,
					action: 'Check your connections'
				};
		}
	}
</script>

{#if items.length > 0}
	<section aria-label="Needs your attention" class="note tone-warn">
		<ul class="space-y-1">
			{#each items as item (item.kind)}
				{const v = $derived(view(item))}
				<li class="flex flex-wrap items-baseline gap-x-2" data-attention={item.kind}>
					{#key v.text}<span>{v.text}</span>{/key}
					<a href={v.href} class="link font-medium pointer-coarse:py-2">{v.action}</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}
