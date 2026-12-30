<script lang="ts">
	import {
		CashOutline,
		CashSolid,
		ClipboardListOutline,
		ClipboardListSolid,
		CogOutline,
		CogSolid,
		FlaskOutline,
		FlaskSolid,
		HomeOutline,
		HomeSolid
	} from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import { currentTab } from './TabNav.svelte';

	const tabs = [
		{ href: '/', label: 'Home', icon: HomeOutline, on: HomeSolid },
		{
			href: '/composite',
			label: 'Reactions',
			icon: FlaskOutline,
			on: FlaskSolid,
			also: ['/biochemical', '/hybrid']
		},
		{ href: '/planner', label: 'Planner', icon: ClipboardListOutline, on: ClipboardListSolid },
		{ href: '/profits', label: 'Profits', icon: CashOutline, on: CashSolid },
		{ href: '/settings', label: 'Settings', icon: CogOutline, on: CogSolid }
	];

	const current = $derived(currentTab(tabs, page.url.pathname));
</script>

<!-- Phones and small tablets: the main sections within thumb reach (the header shows them from `lg`). -->
<nav
	aria-label="Main"
	class="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden [@media(max-height:20rem)]:static"
>
	<ul class="mx-auto flex h-14 max-w-xl">
		{#each tabs as tab (tab.href)}
			{const active = $derived(tab.href === current)}
			{const Icon = $derived(active ? tab.on : tab.icon)}
			<li class="flex-1">
				<a
					href={tab.href}
					aria-current={active ? 'page' : undefined}
					class={[
						'flex h-full flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium',
						active ? 'text-accent' : 'text-muted'
					]}
				>
					<Icon class="h-6 w-6" aria-hidden="true" />
					{tab.label}
				</a>
			</li>
		{/each}
	</ul>
</nav>
