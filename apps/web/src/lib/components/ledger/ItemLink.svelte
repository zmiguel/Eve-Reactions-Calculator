<script lang="ts">
	import CopyName from '#lib/components/CopyName.svelte';
	import { blueprintIconUrl, typeIconUrl } from '#lib/site.js';

	interface Props {
		item: { typeId: number; name: string; formula?: boolean };
		/** An untracked item has no ledger page: its name is plain text. */
		untracked?: boolean;
	}

	let { item, untracked = false }: Props = $props();
</script>

{#snippet label()}
	<img
		src={item.formula ? blueprintIconUrl(item.typeId) : typeIconUrl(item.typeId)}
		alt=""
		width="24"
		height="24"
		loading="lazy"
		class="-my-0.5 h-6 w-6 rounded"
	/>
	<span translate="no">{item.name}</span>
{/snippet}

<!-- An item in a ledger table: icon and name, linked to its page with room for a finger, and a way to copy it. -->
<span class="flex items-center gap-1">
	{#if untracked}
		<span class="inline-flex items-center gap-2 text-ink-2" data-item-name={item.typeId}>
			{@render label()}
		</span>
	{:else}
		<a
			href="/profits/ledger/{item.typeId}"
			class="inline-flex items-center gap-2 font-medium text-accent hover:underline pointer-coarse:-my-2.5 pointer-coarse:py-2.5"
			data-item={item.typeId}
		>
			{@render label()}
		</a>
	{/if}
	<span class="-my-0.5 inline-flex"><CopyName name={item.name} /></span>
</span>
