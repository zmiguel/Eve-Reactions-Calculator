<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	interface Props extends HTMLAttributes<HTMLElement> {
		title: string;
		/** What the section is for, under the title. */
		intro?: string | Snippet;
		/** A count or the section's action, beside the title. */
		aside?: Snippet;
		children: Snippet;
	}

	let { title, intro, aside, children, ...rest }: Props = $props();
	const id = $props.id();
</script>

<!-- A section of settings: title and explanation above its cards. Pages set sections side by side. -->
<section aria-labelledby="{id}-title" {...rest}>
	<div class="flex flex-wrap items-center gap-x-2.5">
		<h2 id="{id}-title" class="title-2">{title}</h2>
		{@render aside?.()}
	</div>
	{#if intro}
		<div class="mt-1 max-w-2xl space-y-2 text-sm text-muted">
			{#if typeof intro === 'string'}<p>{intro}</p>{:else}{@render intro()}{/if}
		</div>
	{/if}
	<div class="mt-3 space-y-4">{@render children()}</div>
</section>
