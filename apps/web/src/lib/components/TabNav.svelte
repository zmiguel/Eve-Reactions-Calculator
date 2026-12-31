<script lang="ts" module>
	export interface Tab {
		href: string;
		label: string;
		/** Other sections whose pages belong to this tab (`/account/permissions` belongs to Characters). */
		also?: readonly string[];
	}

	/**
	 * The current tab of `pathname`: the first tab (the section root) only on itself, the others also on
	 * their sub-pages (`/profits/jobs/123` marks Jobs). Any tab also on the pages under its `also` paths.
	 */
	export function currentTab(tabs: readonly Tab[], pathname: string): string | undefined {
		return tabs.find(
			({ href, also = [] }, i) =>
				pathname === href ||
				[...(i > 0 ? [href] : []), ...also].some((p) => pathname === p || pathname.startsWith(`${p}/`))
		)?.href;
	}
</script>

<script lang="ts">
	import { page } from '$app/state';

	let { label, tabs }: { label: string; tabs: readonly Tab[] } = $props();

	const current = $derived(currentTab(tabs, page.url.pathname));
	let nav: HTMLElement | undefined = $state();

	// Narrow screens scroll the tabs sideways: bring the current one into view.
	$effect(() => {
		const link = current && nav?.querySelector<HTMLElement>('[aria-current]');
		if (nav && link) nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
	});
</script>

<nav bind:this={nav} aria-label={label} class="tabs relative mb-6">
	{#each tabs as tab (tab.href)}
		<a href={tab.href} aria-current={tab.href === current ? 'page' : undefined}>{tab.label}</a>
	{/each}
</nav>
