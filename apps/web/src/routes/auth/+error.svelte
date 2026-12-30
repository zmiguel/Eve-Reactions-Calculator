<script lang="ts">
	import { page } from '$app/state';
	import Seo from '#lib/seo/Seo.svelte';

	const notFound = $derived(page.status === 404);
	const loggedIn = $derived(Boolean(page.data.user));
	// The login checks it: only a path on this site is followed.
	const returnTo = $derived(page.url.searchParams.get('returnTo'));
	const login = $derived(
		'/auth/login?purpose=login' + (returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : '')
	);
</script>

<Seo
	title="Login problem"
	description="The EVE Online login could not be completed."
	path={page.url.pathname}
	noindex
/>

<div class="mx-auto max-w-xl py-8 sm:py-16">
	<p class="label tabular-nums">Error {page.status}</p>
	<h1 class="title-1 mt-1">{notFound ? 'Not found' : 'Login problem'}</h1>
	<p class="mt-3 text-ink-2" data-auth-error>{page.error?.message ?? 'Something went wrong.'}</p>
	<div class="mt-6 flex flex-wrap gap-3">
		{#if !notFound}
			<a href={loggedIn ? '/account' : login} data-sveltekit-reload class="btn btn-primary">
				{loggedIn ? 'Back to your account' : 'Log in again'}
			</a>
		{/if}
		<a href="/" class={['btn', notFound && 'btn-primary']}>Go to the home page</a>
	</div>
</div>
