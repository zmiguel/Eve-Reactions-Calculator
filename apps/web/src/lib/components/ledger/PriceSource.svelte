<script lang="ts">
	import { ChevronRightOutline } from 'flowbite-svelte-icons';
	import Pill from '#lib/components/profits/Pill.svelte';
	import { sourceBadge, UNTRACKED, UNTRACKED_TEXT } from '#lib/ledger/source.js';
	import { ROW_SUMMARY } from './rows';

	interface Props {
		/** Engine `PriceSourceKind`. */
		kind: string;
		needsReview?: boolean;
		/** A market trade whose broker fee or sales tax was estimated. */
		estimatedFees?: boolean;
		/** The full source text, shown verbatim when opened. */
		text: string;
		/** More lines under the text (fee and tax breakdown). */
		lines?: string[];
	}

	let { kind, needsReview = false, estimatedFees = false, text, lines = [] }: Props = $props();

	const badge = $derived(sourceBadge(kind, needsReview, estimatedFees));
	/** "Not tracked" explains itself the same way everywhere, whatever text the ledger stored. */
	const shown = $derived(kind === UNTRACKED ? UNTRACKED_TEXT : text);
	const shownLines = $derived(kind === UNTRACKED ? [] : lines);
</script>

<!-- A table as wide as a 2560 screen gives has room for the text beside the badge. -->
<details class="group" data-source={kind}>
	<summary class="relative {ROW_SUMMARY}" title={shown}>
		<Pill tone={badge.tone}>{badge.label}</Pill>
		<ChevronRightOutline class="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden="true" />
		<span class="hidden text-muted @min-[140rem]:group-not-open:inline">{shown}</span>
		<span class="sr-only">Show where this price comes from</span>
	</summary>
	<div class="mt-1.5 max-w-prose space-y-0.5 text-xs text-muted">
		<p class="text-ink-2" data-source-text>{shown}</p>
		{#each shownLines as line (line)}
			<p data-source-line>{line}</p>
		{/each}
	</div>
</details>
