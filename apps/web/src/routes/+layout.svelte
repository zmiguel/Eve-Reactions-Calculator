<script lang="ts">
	import '../app.css';
	import { afterNavigate } from '$app/navigation';
	import { navigating } from '$app/state';
	import Navbar from '#lib/components/Navbar.svelte';
	import TabBarNav from '#lib/components/TabBarNav.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import { syncAnalyticsIdentity } from '#lib/analytics.js';
	import { formError } from '#lib/form-error.svelte.js';

	let { children, data } = $props();

	afterNavigate(() => (formError.message = ''));
	// Runs after hydration and whenever the session changes (login, logout, account switch).
	$effect(() => syncAnalyticsIdentity(data.analytics));
	// The app is running: from now on SvelteKit itself reloads a page whose build files are gone (app.html).
	$effect(() => {
		document.documentElement.setAttribute('data-app-started', '');
	});
</script>

<!-- Chrome changes a focused number field when the wheel turns over it; people want to scroll the page. -->
<svelte:window
	onwheel={(e) => {
		if (e.target instanceof HTMLInputElement && e.target.type === 'number') e.target.blur();
	}}
/>

<div class="gutters flex min-h-screen flex-col pb-(--tabbar-h)">
	<a
		href="#main"
		class="btn btn-primary sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-2 focus:z-50 focus:px-3.5!"
	>
		Skip to content
	</a>
	{#if navigating.to}
		<div class="loading-line" role="progressbar" aria-label="Loading the page"></div>
	{/if}
	<Navbar user={data.user} />
	<main
		id="main"
		tabindex="-1"
		class="page flex-1 outline-none pt-[calc(var(--header-h)+1.5rem)] sm:pt-[calc(var(--header-h)+2rem)]"
	>
		{@render children()}
	</main>
	<Footer />
	<TabBarNav />
	{#if formError.message}
		<div class="fixed inset-x-4 bottom-[calc(var(--tabbar-h)+5rem)] z-40 mx-auto w-fit" data-form-error>
			<div role="alert" class="note tone-loss flex items-center gap-4 shadow-lg">
				<p>
					<strong class="font-semibold text-ink">That did not work.</strong>
					{formError.message} Check the page, then try again.
				</p>
				<button type="button" class="btn btn-sm" onclick={() => (formError.message = '')}>Close</button>
			</div>
		</div>
	{/if}
</div>
