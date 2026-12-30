<script lang="ts" generics="T extends string">
	interface Props {
		/** `count` adds a small number after the label (not part of the button's accessible name). */
		tabs: { id: T; label: string; count?: number }[];
		active: T;
		/** Accessible name of the switch. */
		label: string;
		onselect: (id: T) => void;
	}

	let { tabs, active, label, onselect }: Props = $props();
</script>

<div role="group" aria-label={label} class="seg">
	{#each tabs as tab (tab.id)}
		<button type="button" aria-pressed={active === tab.id} onclick={() => onselect(tab.id)}>
			{tab.label}
			{#if tab.count !== undefined}
				<span aria-hidden="true" class={['text-xs tabular-nums', active !== tab.id && 'text-accent']}>
					{tab.count}
				</span>
			{/if}
		</button>
	{/each}
</div>
