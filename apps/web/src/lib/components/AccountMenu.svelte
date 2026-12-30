<script lang="ts" module>
	export interface NavUser {
		characterId: number;
		name: string;
		isAdmin: boolean;
	}

	export const SSO_BUTTON = {
		black: 'https://web.ccpgamescdn.com/eveonlineassets/developers/eve-sso-login-black-small.png',
		white: 'https://web.ccpgamescdn.com/eveonlineassets/developers/eve-sso-login-white-small.png'
	};

	export const portraitUrl = (characterId: number, size = 32) =>
		`https://images.evetech.net/characters/${characterId}/portrait?size=${size}`;
</script>

<script lang="ts">
	import { page } from '$app/state';

	let { user = null }: { user?: NavUser | null } = $props();

	let menu: HTMLDetailsElement | undefined = $state();

	const here = $derived(page.url.pathname + page.url.search);
	const loginHref = $derived(`/auth/login?purpose=login&returnTo=${encodeURIComponent(here)}`);

	function close(focusTrigger: boolean) {
		if (!menu?.open) return;
		menu.open = false;
		if (focusTrigger) menu.querySelector('summary')?.focus();
	}

	const trigger =
		'flex h-9 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm font-medium text-ink-2 select-none hover:bg-raised hover:text-ink pointer-coarse:h-11 pointer-coarse:py-0 [&::-webkit-details-marker]:hidden';
	const panel =
		'absolute end-0 z-40 mt-2 max-h-[calc(100dvh-var(--header-h)-var(--tabbar-h)-1rem)] overflow-y-auto rounded-xl border border-line bg-surface text-sm shadow-xl shadow-black/20';
	const item =
		'block w-full cursor-pointer px-4 py-2 text-left text-ink-2 hover:bg-raised hover:text-ink pointer-coarse:py-3';
</script>

<!-- A <details> disclosure: opens and closes without JS; with JS, Escape and outside clicks close it. -->
<svelte:window
	onclick={(e) => {
		if (menu && !menu.contains(e.target as Node)) close(false);
	}}
	onkeydown={(e) => {
		if (e.key === 'Escape') close(true);
	}}
/>

<details
	bind:this={menu}
	class="relative"
	data-account-menu
	onfocusout={(e) => {
		// Tab went on to a control that the open menu may cover.
		if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close(false);
	}}
>
	{#if user}
		<summary class={trigger} aria-label="Account menu for {user.name}">
			<img
				src={portraitUrl(user.characterId)}
				alt=""
				width="24"
				height="24"
				class="h-6 w-6 shrink-0 rounded-full"
			/>
			<!-- No room beside the links of the full bar on a small laptop; the menu itself says it too. -->
			<span class="hidden max-w-32 truncate sm:inline lg:max-xl:hidden" translate="no">{user.name}</span>
			<svg class="h-3 w-3" viewBox="0 0 10 6" fill="none" stroke="currentColor" aria-hidden="true">
				<path d="m1 1 4 4 4-4" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</summary>
		<div class="{panel} w-60 divide-y divide-line">
			<p class="truncate px-4 py-2 text-xs text-muted">
				Logged in as <span class="font-semibold text-ink" translate="no">{user.name}</span>
			</p>
			<ul class="py-1">
				<li><a href="/account" class={item} onclick={() => close(false)}>Account</a></li>
				<li>
					<a href="/account/connections" class={item} onclick={() => close(false)}>Connections</a>
				</li>
				<li>
					<a href="/account/inventory" class={item} onclick={() => close(false)}>Inventory</a>
				</li>
				<li>
					<a href="/account/tracking" class={item} onclick={() => close(false)}>Profit tracking</a>
				</li>
				<li>
					<a href="/account/structures" class={item} onclick={() => close(false)}>Structure markets</a>
				</li>
				{#if user.isAdmin}
					<li><a href="/admin" class={item} onclick={() => close(false)}>Admin</a></li>
				{/if}
				<li>
					<a href="/auth/login?purpose=add_character&returnTo=%2Faccount" data-sveltekit-reload class={item}>
						Add character
					</a>
				</li>
			</ul>
			<form method="POST" action="/auth/logout" class="py-1">
				<button type="submit" class="{item} text-loss">Log out</button>
			</form>
		</div>
	{:else}
		<summary class={trigger}>
			Log in
			<svg class="h-3 w-3" viewBox="0 0 10 6" fill="none" stroke="currentColor" aria-hidden="true">
				<path d="m1 1 4 4 4-4" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</summary>
		<div class="{panel} w-max p-2">
			<a href={loginHref} data-sveltekit-reload class="block" title="Log in with EVE Online">
				<img
					src={SSO_BUTTON.black}
					alt="Log in with EVE Online"
					width="195"
					height="30"
					class="dark:hidden"
				/>
				<img
					src={SSO_BUTTON.white}
					alt="Log in with EVE Online"
					width="195"
					height="30"
					class="hidden dark:block"
				/>
			</a>
		</div>
	{/if}
</details>
