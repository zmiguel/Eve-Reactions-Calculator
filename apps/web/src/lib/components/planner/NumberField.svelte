<script lang="ts" module>
	import { formatNumber } from '#lib/format.js';
	import { parseQuantity } from '#lib/planner/parsePaste.js';
	import { parseDecimal } from '#lib/settings/fields.js';

	/** How each kind of number is typed. Text fields take what a browser's number field refuses: `3,5`, `2.5m`. */
	const KINDS = {
		whole: { type: 'number', read: Number, show: String, hint: 'Enter a whole number.' },
		decimal: {
			type: 'text',
			read: parseDecimal,
			show: String,
			hint: 'Enter a number, like 3.5.'
		},
		quantity: {
			type: 'text',
			read: (text: string) => parseQuantity(text) || NaN,
			show: (n: number) => formatNumber(n),
			hint: 'Enter an amount, like 2,500,000 or 2.5m.'
		}
	} as const;
</script>

<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLInputAttributes, 'value' | 'min' | 'max'> {
		value: number;
		min: number;
		max: number;
		kind?: keyof typeof KINDS;
		/** What the limits count, for the note (`days`). */
		unit?: string;
		/** Apply only when done: for a value whose field moves once it changes. */
		lazy?: boolean;
		onvalue: (value: number) => void;
	}

	let {
		value,
		min,
		max,
		kind = 'whole',
		unit = '',
		lazy = false,
		onvalue,
		class: className,
		...rest
	}: Props = $props();

	const { type, read, show, hint } = $derived(KINDS[kind]);
	/** Why the field does not hold what was typed; gone once the value changes. */
	let note = $state<{ text: string; value: number } | null>(null);

	const limit = (word: string, n: number) =>
		`${word} is ${n.toLocaleString('en-US')}${unit ? ` ${unit}` : ''}.`;
	const keep = (n: number) => Math.min(max, Math.max(min, n));

	/** Valid values apply while typing (a quantity, which is written with separators, when done); the rest is corrected when done. */
	function check(el: HTMLInputElement, done: boolean) {
		const empty = el.value.trim() === '' && !el.validity.badInput;
		const typed = empty || el.validity.badInput ? NaN : read(el.value.trim());
		const kept = keep(kind === 'decimal' ? typed : Math.floor(typed));
		if (kept === typed) note = null;
		if (!done && (kept !== typed || lazy || kind === 'quantity')) return;
		// `2.` or `3.0`: more is coming, and applying it now would take the point out of the field.
		if (!done && kind === 'decimal' && show(typed) !== el.value.trim().replace(',', '.')) return;
		const next = Number.isNaN(kept) ? value : kept;
		if (next !== value) onvalue(next);
		if (!done) return;
		el.value = show(next);
		if (kept === typed || empty) return;
		note = {
			value: next,
			text: Number.isNaN(typed)
				? hint
				: typed > max
					? limit('Highest', max)
					: typed < min
						? limit('Lowest', min)
						: 'Only whole numbers.'
		};
	}

	/** The arrow keys of a number field, for the decimals that are typed as text. */
	function step(event: KeyboardEvent) {
		if (kind !== 'decimal' || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
		event.preventDefault();
		onvalue(keep(value + (event.key === 'ArrowUp' ? 1 : -1)));
	}
</script>

<!-- In the planner the note lies over what is below: a click elsewhere, which ends the typing, still hits its target. -->
<span class="contents in-[.dense]:relative in-[.dense]:block in-[.dense]:min-w-0">
	<input
		{...rest}
		{type}
		min={type === 'number' ? min : undefined}
		max={type === 'number' ? max : undefined}
		step={type === 'number' ? 1 : undefined}
		inputmode={kind === 'decimal' ? 'decimal' : 'numeric'}
		class={['field tabular-nums', className]}
		value={show(value)}
		oninput={(e) => check(e.currentTarget, false)}
		onchange={(e) => check(e.currentTarget, true)}
		onkeydown={step}
	/>
	{#if note && note.value === value}
		{#key note}
			<span class="field-note order-last mt-1 block basis-full text-xs text-warn" role="alert">
				{note.text}
			</span>
		{/key}
	{/if}
</span>
