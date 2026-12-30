<script lang="ts">
	import { parseDecimal } from '#lib/settings/fields.js';

	interface Props {
		/** Form field name = dotted settings path; also the error key. */
		name: string;
		label: string;
		/** Null while empty, NaN while the text is no number. The server checks the range. */
		value: number | null;
		error?: string;
		/** Short help text (hidden while an error is shown). */
		hint?: string;
		disabled?: boolean;
		placeholder?: string;
		/** A row of a `.rows` card: label and hint at the start, the field at the end. */
		row?: boolean;
	}

	let {
		name,
		label,
		value = $bindable(),
		error,
		hint,
		disabled = false,
		placeholder,
		row = false
	}: Props = $props();

	const id = $props.id();
	/** The text as typed, for as long as it still says `value`. */
	let typed = $state('');
	const read = (text: string) => (text.trim() === '' ? null : parseDecimal(text));
	const text = $derived(
		Object.is(read(typed), value) ? typed : Number.isNaN(value) ? '' : String(value ?? '')
	);
	const describedBy = $derived(error ? `${id}-error` : hint ? `${id}-hint` : undefined);
</script>

<div class={row ? 'grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-6 gap-y-0.5' : 'space-y-1'}>
	<label for={id} class={row ? 'text-sm font-medium text-ink' : 'label block'}>{label}</label>
	<input
		{id}
		{name}
		type="text"
		inputmode="decimal"
		autocomplete="off"
		{disabled}
		{placeholder}
		bind:value={() => text, (v) => (value = read((typed = v)))}
		onchange={() => {
			// Left with "2,5" or "1,000", the field shows how that was read.
			if (!Number.isNaN(value)) typed = '';
		}}
		aria-invalid={error ? true : undefined}
		aria-describedby={describedBy}
		class={['field tabular-nums', row && 'sm:row-span-2']}
	/>
	{#if error}
		<p id={`${id}-error`} class={['text-xs text-loss', row && 'max-sm:col-span-2']}>{error}</p>
	{:else if hint}
		<p id={`${id}-hint`} class={['max-w-xl text-xs text-muted', row && 'max-sm:col-span-2']}>{hint}</p>
	{/if}
</div>
