<script lang="ts" generics="T extends string">
	import type { Snippet } from 'svelte';
	import type { HTMLFieldsetAttributes } from 'svelte/elements';
	import type { Option } from '#lib/settings/fields.js';

	interface Props extends HTMLFieldsetAttributes {
		/** Form field name = dotted settings path; also the error key. */
		name: string;
		legend: string;
		value: T;
		items: Option<T>[];
		hint: string | Snippet;
		error?: string;
	}

	let { name, legend, value = $bindable(), items, hint, error, ...rest }: Props = $props();
</script>

<!-- Floated, a legend is an ordinary grid item; otherwise it keeps the first line for itself. -->
<fieldset class="grid min-w-0 items-center gap-x-6 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_auto]" {...rest}>
	<legend class="float-start text-sm font-medium text-ink">{legend}</legend>
	<div class="max-w-xl text-xs text-muted sm:row-start-2">
		{#if typeof hint === 'string'}{hint}{:else}{@render hint()}{/if}
		{#if error}<p class="mt-1 text-loss">{error}</p>{/if}
	</div>
	<div class="seg flex-wrap max-sm:mt-2 sm:col-start-2 sm:row-span-2 sm:row-start-1">
		{#each items as item (item.value)}
			<label>
				<input type="radio" {name} value={item.value} bind:group={value} class="sr-only" />
				{item.name}
			</label>
		{/each}
	</div>
</fieldset>
