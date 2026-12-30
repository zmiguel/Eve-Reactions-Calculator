<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** Id of the control; its hint is `<id>-hint` (for `aria-describedby`). */
		id: string;
		label: string;
		hint?: string;
		/** The control. */
		children: Snippet;
	}

	let { id, label, hint, children }: Props = $props();
</script>

<!-- One row of a `.rows` form: label and hint at the start, the control at the end. -->
<div>
	<div class="min-w-0 flex-1 basis-40">
		<label for={id} class="text-sm font-medium text-ink">{label}</label>
		{#if hint}<p id="{id}-hint" class="text-xs text-muted">{hint}</p>{/if}
	</div>
	{@render children()}
</div>
