<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** Button text ("Remove…"). */
		label: string;
		/** Accessible name when the text alone does not say what is removed. */
		name?: string;
		/** What is lost: the question the buttons answer. */
		warning: string;
		/** Opens upwards, for a button at the bottom of the window. */
		up?: boolean;
		/** The form or button that does it, `btn-danger-fill`. */
		children: Snippet;
	}

	let { label, name, warning, up = false, children }: Props = $props();

	let details: HTMLDetailsElement | undefined = $state();

	export function close() {
		if (!details?.open) return;
		details.open = false;
		details.querySelector('summary')?.focus();
	}
</script>

<!-- One confirmation step that works without JS; with JS, Escape and leaving it close it. -->
<svelte:window
	onclick={(e) => {
		if (details?.open && !details.contains(e.target as Node)) details.open = false;
	}}
	onkeydown={(e) => {
		if (e.key === 'Escape') close();
	}}
/>

<details
	bind:this={details}
	class="relative"
	data-confirm
	ontoggle={(e) => {
		// The question may open below the edge of the window.
		if (e.currentTarget.open) e.currentTarget.lastElementChild?.scrollIntoView({ block: 'nearest' });
	}}
	onfocusout={(e) => {
		// Tab went on to a control that the open question would cover.
		if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.open = false;
	}}
>
	<summary
		class="btn btn-plain btn-danger btn-sm list-none [&::-webkit-details-marker]:hidden"
		aria-label={name}
	>
		{label}
	</summary>
	<div
		class={[
			'absolute end-2.5 z-10 w-80 max-w-[calc(100vw-3rem)] rounded-xl border border-line-strong bg-surface p-4 text-sm shadow-xl shadow-black/20',
			up ? 'bottom-full mb-1' : 'mt-1'
		]}
	>
		<p class="mb-3 font-medium text-loss">{warning}</p>
		<div class="flex flex-wrap gap-2">
			{@render children()}
			<button type="button" class="btn" onclick={close}>Cancel</button>
		</div>
	</div>
</details>
