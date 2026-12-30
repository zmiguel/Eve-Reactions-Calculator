<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		/** One or two sentences under the title. */
		intro?: string | Snippet;
		/** Page actions or status, at the end of the row (below the title on phones). */
		aside?: Snippet;
	}

	let { title, intro, aside }: Props = $props();
</script>

<header class="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
	<!-- At the top also beside a taller aside: the title stands at one height on every page. -->
	<div class="min-w-0 self-start">
		<h1 class="title-1">{title}</h1>
		{#if intro}
			<p class="mt-1.5 max-w-4xl text-[0.9375rem] text-pretty text-muted">
				{#if typeof intro === 'string'}{intro}{:else}{@render intro()}{/if}
			</p>
		{/if}
	</div>
	{#if aside}<div class="flex max-w-full min-w-0 flex-wrap items-center gap-3">{@render aside()}</div>{/if}
</header>
