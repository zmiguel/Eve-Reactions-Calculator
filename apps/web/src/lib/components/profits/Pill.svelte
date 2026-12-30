<script lang="ts" module>
	export type PillTone = 'blue' | 'green' | 'red' | 'gray' | 'amber' | 'purple';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	/** A small status label; the tone carries the meaning (same colors on every profits page). */
	let { tone, title, children }: { tone: PillTone; title?: string; children: Snippet } = $props();

	const TONE: Record<PillTone, string> = {
		blue: 'tone-accent',
		green: 'tone-gain',
		red: 'tone-loss',
		gray: '',
		amber: 'tone-warn',
		purple: 'tone-violet'
	};
</script>

<span class={['badge', TONE[tone], title && 'cursor-help']} {title} data-pill={tone}>
	{@render children()}
</span>
