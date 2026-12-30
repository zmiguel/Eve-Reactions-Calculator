<script lang="ts">
	import { page } from '$app/state';
	import AccountMenu, { type NavUser } from './AccountMenu.svelte';
	import { currentTab } from './TabNav.svelte';
	import ThemeToggle from './ThemeToggle.svelte';

	let { user = null }: { user?: NavUser | null } = $props();

	const links = [
		{ href: '/', label: 'Home' },
		{ href: '/composite', label: 'Composite' },
		{ href: '/biochemical', label: 'Biochemical' },
		{ href: '/hybrid', label: 'Hybrid' },
		{ href: '/planner', label: 'Planner' },
		{ href: '/profits', label: 'Profits' },
		{ href: '/settings', label: 'Settings' }
	];
	/** Links that start a new group: a divider separates listings from tools. */
	const GROUP_START = ['/composite', '/planner'];

	const current = $derived(currentTab(links, page.url.pathname));
</script>

<!-- Full-bleed bar whose content lines up with the page's. Below `lg` the sections are in `TabBarNav`. -->
<header
	class="gutters fixed inset-x-0 top-0 z-30 border-b border-line bg-surface [@media(max-height:20rem)]:absolute"
>
	<div class="page flex h-12 items-center gap-3 sm:gap-6 xl:gap-10">
		<a
			href="/"
			class="inline-flex h-11 items-center gap-1.5 text-lg font-bold whitespace-nowrap text-ink sm:text-[1.375rem]"
		>
			EVE Reactions <span class="max-[24rem]:sr-only">Calculator</span>
		</a>
		<nav aria-label="Main" class="hidden lg:block">
			<ul class="flex gap-4 xl:gap-6">
				{#each links as { href, label } (href)}
					<li
						class={[
							'flex items-center',
							GROUP_START.includes(href) && 'before:me-4 before:h-4 before:w-px before:bg-line xl:before:me-6'
						]}
					>
						<a
							{href}
							aria-current={href === current ? 'page' : undefined}
							class={[
								// As high as the bar, so the underline of the current page lies on its border.
								'-mb-px flex h-12 items-center border-b-2 pt-0.5 text-sm font-medium',
								href === current
									? 'border-accent text-accent'
									: 'border-transparent text-muted hover:text-ink'
							]}
						>
							{label}
						</a>
					</li>
				{/each}
			</ul>
		</nav>
		<div class="ms-auto flex shrink-0 items-center gap-1">
			<AccountMenu {user} />
			<ThemeToggle />
		</div>
	</div>
</header>
