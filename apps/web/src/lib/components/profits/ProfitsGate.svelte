<script lang="ts">
	import { SSO_BUTTON } from '../AccountMenu.svelte';

	let { access, loginHref }: { access: 'login' | 'enable'; loginHref: string } = $props();
</script>

<section class="card max-w-2xl space-y-4 p-6 text-[0.9375rem]" data-profits-gate={access}>
	{#if access === 'login'}
		<h2 class="title-2">Log in to see your profits</h2>
		<p>
			Profits follows the reaction jobs, trades and contracts of your characters and corporations, works out
			what each job cost and what its output earned, and shows where every price comes from.
		</p>
		<a href={loginHref} data-sveltekit-reload class="inline-flex items-center pointer-coarse:min-h-11">
			<!-- EVE's own button images, one per theme. -->
			<img src={SSO_BUTTON.black} alt="Log in with EVE Online" width="195" height="30" class="dark:hidden" />
			<img
				src={SSO_BUTTON.white}
				alt="Log in with EVE Online"
				width="195"
				height="30"
				class="hidden dark:block"
			/>
		</a>
	{:else}
		<h2 class="title-2">Switch on profit tracking</h2>
		<p>
			None of your connections has Profit tracking on yet. Once it is on, your reaction jobs, wallet trades
			and contracts are read from EVE every hour and their profit shows up here.
		</p>
		<ol class="list-decimal space-y-2 ps-5 marker:text-muted">
			<li>
				On <a href="/account/connections" class="link">Connections</a>, allow "Profit tracking" for a
				character (or "Corporation profit tracking" for a corporation you have the roles in).
			</li>
			<li>
				Add that character or corporation under "Add a connection", which turns Profit tracking on. On a
				connection you already have, switch it on.
			</li>
			<li>
				Optionally, check the contract prices and facilities on
				<a href="/account/tracking" class="link">Profit tracking settings</a>.
			</li>
		</ol>
		<a href="/account/connections" class="btn btn-primary">Open Connections</a>
	{/if}
</section>
