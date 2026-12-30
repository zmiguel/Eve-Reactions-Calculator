<script lang="ts">
	import { ChevronDownOutline } from 'flowbite-svelte-icons';
	import { untrack } from 'svelte';
	import type { PasteError, PasteResult } from '#lib/planner/parsePaste.js';

	interface Props {
		label: string;
		/** One-line help below the textarea. */
		hint: string;
		text: string;
		result: PasteResult;
		/** Word for a matched entry. */
		noun: 'item' | 'formula';
		placeholder?: string;
		/** Show the text field from the start. */
		open?: boolean;
	}

	let { label, hint, text = $bindable(), result, noun, placeholder, open = false }: Props = $props();

	const id = $props.id();
	const count = $derived(Object.keys(result.quantities).length);
	// Only the start: the field must not close again while its owner types in it.
	let expanded = $state(untrack(() => open));

	/** Lines shown at once: a pasted hangar is mostly items that no reaction uses. */
	const SHOWN = 5;
	const unknown = $derived(result.errors.filter((e) => e.reason === 'unknown_name'));
	const badQuantity = $derived(result.errors.filter((e) => e.reason === 'invalid_quantity'));
</script>

{#snippet lines(errors: PasteError[])}
	<ul translate="no">
		{#each errors as e (e.line)}<li>Line {e.line}: {e.text}</li>{/each}
	</ul>
{/snippet}

{#snippet problems(lead: string, errors: PasteError[])}
	{#if errors.length > 0}
		<div class="text-xs text-warn" data-paste-errors>
			<p>{lead}</p>
			{@render lines(errors.slice(0, SHOWN))}
			{#if errors.length > SHOWN}
				<details>
					<summary class="cursor-pointer hover:underline">and {errors.length - SHOWN} more</summary>
					{@render lines(errors.slice(SHOWN))}
				</details>
			{/if}
		</div>
	{/if}
{/snippet}

<details class="group" bind:open={expanded} data-paste={noun}>
	<summary
		class="flex cursor-pointer list-none items-center gap-2 py-1 text-[0.8125rem] pointer-coarse:min-h-11 pointer-coarse:text-sm [&::-webkit-details-marker]:hidden"
	>
		<span class="flex-1 font-medium text-ink">{label}</span>
		<span class="text-muted tabular-nums" translate="no">
			{count}
			{count === 1 ? noun : `${noun}s`}
			{#if result.errors.length > 0}
				· <span class="text-warn">{result.errors.length} not recognised</span>
			{/if}
		</span>
		<ChevronDownOutline class="h-4 w-4 shrink-0 text-muted group-open:rotate-180" aria-hidden="true" />
	</summary>
	<div class="space-y-1 pb-2">
		<textarea
			{id}
			rows="4"
			wrap="off"
			class="field block font-mono [tab-size:2] pointer-fine:text-xs"
			aria-label={label}
			aria-describedby="{id}-hint"
			spellcheck="false"
			{placeholder}
			bind:value={text}></textarea>
		<p id="{id}-hint" class="text-xs text-muted">{hint}</p>
		{@render problems('Not a quantity, line ignored:', badQuantity)}
		{@render problems(
			noun === 'item' ? 'Not used by any reaction, ignored:' : 'Not a known formula, ignored:',
			unknown
		)}
	</div>
</details>
