<script lang="ts">
	import { InfoCircleSolid } from 'flowbite-svelte-icons';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
		/** Marker attribute for tests and styling hooks (`data-<name>`). */
		name?: string;
	}

	let { children, name }: Props = $props();
</script>

<div role="note" class="note tone-accent flex items-start gap-2.5" {...name ? { [`data-${name}`]: '' } : {}}>
	<InfoCircleSolid class="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
	<div class="min-w-0 flex-1">{@render children()}</div>
</div>
