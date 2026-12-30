<script lang="ts">
	import type { Option } from '#lib/settings/fields.js';

	interface Props {
		/** Form field name = dotted settings path; also the error key. */
		name: string;
		label: string;
		value: string;
		items: Option[];
		error?: string;
		/** Short help text below the field (hidden while an error is shown). */
		hint?: string;
		/** `no` for names from the game: the browser's translation leaves them alone. */
		translate?: 'no';
	}

	let { name, label, value = $bindable(), items, error, hint, translate }: Props = $props();

	const id = $props.id();
	const describedBy = $derived(error ? `${id}-error` : hint ? `${id}-hint` : undefined);
</script>

<div class="space-y-1">
	<label for={id} class="label block">{label}</label>
	<select
		{id}
		{name}
		bind:value
		aria-invalid={error ? true : undefined}
		aria-describedby={describedBy}
		{translate}
		class="field"
	>
		{#each items as item (item.value)}
			<option value={item.value}>{item.name}</option>
		{/each}
	</select>
	{#if error}
		<p id={`${id}-error`} class="text-xs text-loss">{error}</p>
	{:else if hint}
		<p id={`${id}-hint`} class="text-xs text-muted">{hint}</p>
	{/if}
</div>
