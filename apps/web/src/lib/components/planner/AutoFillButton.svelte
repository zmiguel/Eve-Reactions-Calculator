<script lang="ts">
	import { CheckOutline, ChevronDownOutline } from 'flowbite-svelte-icons';
	import { tick } from 'svelte';
	import { FILL_SCOPES, FILL_SCOPE_IDS, type FillScope } from '#lib/planner/plan.js';

	interface Props {
		scope: FillScope;
		onfill: () => void;
	}

	let { scope = $bindable(), onfill }: Props = $props();

	const menuId = $props.id();
	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();
	let toggle: HTMLButtonElement | undefined = $state();
	const items: HTMLButtonElement[] = $state([]);

	async function openMenu(focus: 'checked' | 'first' | 'last' = 'checked') {
		open = true;
		await tick();
		const index =
			focus === 'first'
				? 0
				: focus === 'last'
					? items.length - 1
					: Math.max(0, FILL_SCOPE_IDS.indexOf(scope));
		items[index]?.focus();
	}

	function close(refocus = true) {
		open = false;
		if (refocus) toggle?.focus();
	}

	function choose(id: FillScope) {
		scope = id;
		close();
	}

	function onMenuKey(event: KeyboardEvent) {
		const current = items.indexOf(document.activeElement as HTMLButtonElement);
		const move = (to: number) => {
			event.preventDefault();
			items[(to + items.length) % items.length]?.focus();
		};
		if (event.key === 'ArrowDown') move(current + 1);
		else if (event.key === 'ArrowUp') move(current - 1);
		else if (event.key === 'Home') move(0);
		else if (event.key === 'End') move(items.length - 1);
		else if (event.key === 'Escape') {
			event.preventDefault();
			close();
		} else if (event.key === 'Tab') close(false);
	}

	function onToggleKey(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			openMenu(event.key === 'ArrowDown' ? 'first' : 'last');
		}
	}
</script>

<svelte:window
	onpointerdown={(e) => {
		if (open && root && !root.contains(e.target as Node)) close(false);
	}}
/>

<div class="relative flex min-w-0 flex-1 basis-52" bind:this={root} data-autofill>
	<button
		type="button"
		class="btn btn-primary flex-auto rounded-e-none px-3!"
		title="Add lines of the most profitable reactions ({FILL_SCOPES[scope].label}) until no more fit"
		onclick={onfill}
		data-rybbit-event="planner_autofill"
		data-rybbit-prop-scope={scope}
	>
		Auto-fill best
	</button>
	<button
		type="button"
		bind:this={toggle}
		class="btn btn-primary max-w-44 min-w-0 gap-1! rounded-s-none border-s border-white/25 px-2! text-[0.8125rem]!"
		aria-haspopup="menu"
		aria-expanded={open}
		aria-controls={open ? menuId : undefined}
		aria-label="Auto-fill picks: {FILL_SCOPES[scope].label}"
		onclick={() => (open ? close(false) : openMenu())}
		onkeydown={onToggleKey}
	>
		<span class="truncate">{FILL_SCOPES[scope].label}</span>
		<ChevronDownOutline class="h-4 w-4 shrink-0" aria-hidden="true" />
	</button>
	{#if open}
		<div
			id={menuId}
			role="menu"
			tabindex="-1"
			aria-label="Auto-fill picks"
			class="absolute end-0 top-full z-20 mt-1 w-72 max-w-full min-w-64 rounded-xl border border-line bg-surface py-1 text-sm shadow-xl shadow-black/20"
			onkeydown={onMenuKey}
		>
			{#each FILL_SCOPE_IDS as id, i (id)}
				<button
					type="button"
					role="menuitemradio"
					aria-checked={id === scope}
					tabindex="-1"
					bind:this={items[i]}
					class="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-start text-ink-2 hover:bg-raised hover:text-ink focus:bg-raised focus:text-ink focus-visible:-outline-offset-2 pointer-coarse:py-3"
					onclick={() => choose(id)}
				>
					<CheckOutline
						class={['h-4 w-4 shrink-0 text-accent', id !== scope && 'invisible']}
						aria-hidden="true"
					/>
					{FILL_SCOPES[id].label}
				</button>
			{/each}
		</div>
	{/if}
</div>
