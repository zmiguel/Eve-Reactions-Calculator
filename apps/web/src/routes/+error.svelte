<script lang="ts">
	import { page } from '$app/state';
	import Seo from '#lib/seo/Seo.svelte';
	import { REACTOR_LABEL } from '#lib/site.js';

	const notFound = $derived(page.status === 404);
	const heading = $derived(
		notFound ? 'Page not found' : page.status < 500 ? 'Bad request' : 'Something went wrong'
	);
	// SvelteKit's default messages only repeat the heading; a message of our own explains what failed.
	const message = $derived(
		page.error && !['Not Found', 'Bad Request', 'Internal Error'].includes(page.error.message)
			? page.error.message
			: null
	);

	const advice = $derived(
		notFound
			? 'The address may be mistyped, or the page was moved or removed.'
			: page.status >= 500
				? 'This is a problem on our side. Try again in a minute.'
				: message
					? null
					: 'The address or the form sent something this page cannot use.'
	);
	const LINKS = [
		...Object.entries(REACTOR_LABEL).map(([reactor, label]) => ({
			href: `/${reactor}`,
			label: `${label} reactions`
		})),
		{ href: '/planner', label: 'Planner' },
		{ href: '/profits', label: 'Profits' }
	];
</script>

<Seo
	title={heading}
	description="This page of the EVE Online Reactions Calculator could not be shown."
	path={page.url.pathname}
	noindex
/>

<div class="mx-auto max-w-xl py-8 sm:py-16">
	<p class="label tabular-nums">Error {page.status}</p>
	<h1 class="title-1 mt-1">{heading}</h1>
	{#if message}
		<p class="mt-3 text-ink-2" data-error-message>{message}</p>
	{/if}
	{#if advice}
		<p class="mt-2 text-[0.9375rem] text-muted">{advice}</p>
	{/if}
	<div class="mt-6">
		{#if page.status < 500}
			<a href="/" class="btn btn-primary">Go to the home page</a>
		{:else}
			<a href={page.url.pathname + page.url.search} data-sveltekit-reload class="btn btn-primary">
				Try again
			</a>
		{/if}
	</div>
	<nav aria-labelledby="error-links" class="mt-10 border-t border-line pt-4">
		<p id="error-links" class="label">Or open</p>
		<ul class="mt-1 flex flex-wrap gap-x-5 text-sm">
			{#if page.status >= 500}
				<li><a href="/" class="link inline-flex items-center py-1 pointer-coarse:min-h-11">Home</a></li>
			{/if}
			{#each LINKS as { href, label } (href)}
				<li><a {href} class="link inline-flex items-center py-1 pointer-coarse:min-h-11">{label}</a></li>
			{/each}
		</ul>
	</nav>
</div>
