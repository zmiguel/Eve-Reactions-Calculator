<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes } from 'svelte/elements';
	import CopyName from '#lib/components/CopyName.svelte';

	/**
	 * First cell of a profits table: icon and name linking to the row's page, `children` as a second line,
	 * or behind the name in a table with room for it.
	 */
	interface Props extends HTMLAnchorAttributes {
		icon: string;
		name: string;
		/** The item's exact name in game: offers to copy it. */
		copy?: string | null;
		children?: Snippet;
	}

	let { icon, name, copy = null, children, ...link }: Props = $props();
</script>

<span class="flex items-center gap-1">
	<a class="group flex min-h-6 w-fit items-center gap-2 pointer-coarse:min-h-11" {...link}>
		<img src={icon} alt="" width="24" height="24" loading="lazy" class="size-6 rounded max-sm:hidden" />
		<span class="min-w-0 @3xl:flex @3xl:items-baseline @3xl:gap-x-2">
			<span class="block font-medium text-accent group-hover:underline" translate="no">{name}</span>
			{#if children}<span class="block text-xs text-muted">{@render children()}</span>{/if}
		</span>
	</a>
	{#if copy}<CopyName name={copy} />{/if}
</span>
