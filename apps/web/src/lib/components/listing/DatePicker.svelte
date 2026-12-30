<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';

	interface Props {
		/** Selected `YYYY-MM-DD`, or `null` for live prices. */
		value: string | null;
		min: string;
		max: string;
		/** Page path; navigates to `path?date=…`, or to `path` when cleared. */
		path: string;
	}

	let { value, min, max, path }: Props = $props();

	const inputId = $props.id();
	let text = $derived(value ?? '');
	/** The last date out of bounds; the message stays as long as the field holds it. */
	let refused = $state('');
	const invalid = $derived(refused !== '' && text === refused);

	let input = $state<HTMLInputElement>();
	let typing = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	// A link followed right after typing wins over the typed date.
	beforeNavigate(() => clearTimeout(timer));

	/** Typing passes through other dates (the 1st on the way to the 15th), so it waits for a pause. */
	function changed(date: string) {
		clearTimeout(timer);
		if (typing) timer = setTimeout(apply, 700, date);
		else apply(date);
		typing = false;
	}

	/** The focus stays in the field, so the arrow keys can go on. */
	function apply(date: string) {
		clearTimeout(timer);
		// The first digits of a year: `0002`, `0020`, `0202`.
		if (date.startsWith('0')) return;
		refused = '';
		if (date === '') {
			if (value !== null) goto(path, { reset: false });
		} else if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < min || date > max) refused = date;
		else if (date !== value) goto(`${path}?date=${date}`, { reset: false });
	}
</script>

<div class="flex flex-col gap-2 xl:items-end">
	<div class="flex flex-wrap items-center gap-2 xl:justify-end">
		<label for={inputId} class="text-sm whitespace-nowrap text-muted">Prices as of</label>
		<input
			bind:this={input}
			id={inputId}
			type="date"
			{min}
			{max}
			bind:value={text}
			onkeydown={() => (typing = true)}
			onchange={(e) => changed(e.currentTarget.value)}
			aria-invalid={invalid}
			class="field w-40!"
		/>
		{#if value !== null}
			<!-- Goes away with its press: the keyboard goes on in the field (on a tap that would open its calendar). -->
			<button
				type="button"
				class="btn"
				onclick={(e) => {
					if (e.detail === 0) input?.focus();
					apply('');
				}}
			>
				Live prices
			</button>
		{/if}
	</div>
	{#if invalid}
		<p class="text-sm text-loss" role="alert">Pick a date between {min} and {max}.</p>
	{/if}
</div>
