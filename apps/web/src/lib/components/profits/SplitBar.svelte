<script lang="ts" module>
	export const SPLIT_TONE = {
		gain: 'bg-gain',
		accent: 'bg-accent',
		'share-fee': 'bg-share-fee',
		'share-unsold': 'bg-share-unsold'
	};

	export interface SplitSegment {
		label: string;
		value: number;
		tone: keyof typeof SPLIT_TONE;
	}
</script>

<script lang="ts">
	import { formatNumber } from '#lib/format.js';

	/**
	 * A thin stacked bar of parts of a whole (sold / used by later jobs / unsold); segments of 0 are left
	 * out. The tooltip and the screen reader text list every part, the legend those it shows.
	 */
	let {
		segments,
		size = 'sm',
		legend = false,
		format = formatNumber
	}: {
		segments: SplitSegment[];
		size?: 'sm' | 'md';
		legend?: boolean;
		format?: (value: number) => string;
	} = $props();

	const total = $derived(segments.reduce((s, x) => s + Math.max(0, x.value), 0));
	const shown = $derived(segments.filter((s) => s.value > 0));
	const text = $derived(segments.map((s) => `${format(s.value)} ${s.label}`).join(', '));
</script>

<span class="block" data-split>
	<span
		class="flex w-full gap-px overflow-hidden rounded-full bg-raised {size === 'md' ? 'h-2.5' : 'h-1.5'}"
		title={text}
		aria-hidden="true"
	>
		{#each shown as s (s.label)}
			<span
				class={SPLIT_TONE[s.tone]}
				style="width: {total ? (s.value / total) * 100 : 0}%"
				data-segment={s.label}
				data-value={s.value}
			></span>
		{/each}
	</span>
	{#if legend}
		<span class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
			{#each shown as s (s.label)}
				<span class="inline-flex items-center gap-1.5">
					<span class="inline-block size-2 rounded-full {SPLIT_TONE[s.tone]}"></span>
					<span class="font-medium text-ink tabular-nums" translate="no">{format(s.value)}</span>
					{s.label}
				</span>
			{:else}
				None
			{/each}
		</span>
	{:else}
		<span class="sr-only">{text}</span>
	{/if}
</span>
