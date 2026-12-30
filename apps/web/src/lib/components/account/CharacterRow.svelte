<script lang="ts" module>
	import type { GrantableFeature } from '@reactions/eve';

	export interface AccountCharacter {
		characterId: number;
		name: string;
		/** The character this session logged in with. */
		isLogin: boolean;
		features: GrantableFeature[];
		tokenStatus: 'none' | 'ok' | 'invalid';
		lastRefreshedAt: number | null;
		lastError: string | null;
	}
</script>

<script lang="ts">
	import { enhance } from '#lib/forms.js';
	import { FEATURE_LABELS, permissionsSaveAction } from '#lib/account/features.js';
	import Ago from '#lib/components/Ago.svelte';
	import { TOKEN_ERROR_REVOKED, userFacingError } from '@reactions/eve/errors';
	import { portraitUrl } from '../AccountMenu.svelte';
	import Confirm from './Confirm.svelte';
	import PermissionsDialog from './PermissionsDialog.svelte';

	interface Props {
		character: AccountCharacter;
		/** Features the site lets users enable (`OFFERED_FEATURES`). */
		offeredFeatures: readonly GrantableFeature[];
		/** Removing the only character deletes the account. */
		onlyCharacter: boolean;
	}

	let { character, offeredFeatures, onlyCharacter }: Props = $props();

	const token = $derived(
		character.tokenStatus === 'invalid'
			? 'invalid'
			: character.tokenStatus === 'ok' && character.lastError
				? 'failing'
				: character.tokenStatus
	);
	// What went wrong, when EVE refused the token or its last refresh failed.
	const attention = $derived(
		token === 'invalid'
			? userFacingError(character.lastError ?? TOKEN_ERROR_REVOKED)
			: token === 'failing'
				? userFacingError(character.lastError!)
				: null
	);
	/** Login token per status: green only while the last refresh worked. */
	const TOKEN = {
		ok: { label: 'Token OK', tone: 'tone-gain' },
		failing: { label: 'Refresh failed', tone: 'tone-warn' },
		invalid: { label: 'Token invalid', tone: 'tone-loss' }
	} as const;
</script>

<li class="gap-y-3! py-4!" data-character={character.characterId}>
	<div class="flex min-w-0 flex-1 basis-72 items-start gap-3.5">
		<img
			src={portraitUrl(character.characterId, 64)}
			alt=""
			width="64"
			height="64"
			loading="lazy"
			class="h-12 w-12 shrink-0 rounded-lg"
		/>
		<div class="min-w-0">
			<h3 class="title-3 flex flex-wrap items-center gap-x-2 gap-y-1">
				<span translate="no">{character.name}</span>
				{#if character.isLogin}<span class="badge tone-accent">Logged in</span>{/if}
			</h3>
			<div class="mt-1 text-sm text-muted" data-permissions>
				{#if character.features.length}
					<ul class="flex flex-wrap gap-1.5" aria-label="Permissions">
						{#each character.features as feature (feature)}
							<li class="badge tone-accent">{FEATURE_LABELS[feature]}</li>
						{/each}
					</ul>
				{:else}
					No permissions, only used to log in
				{/if}
			</div>
			<!-- Without a permission there is no token: nothing to report. -->
			<div class="mt-3.5 text-sm text-muted" data-token={token}>
				{#if token !== 'none'}
					<p class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
						<span class="badge {TOKEN[token].tone}">{TOKEN[token].label}</span>
						{#if character.lastRefreshedAt}
							<span data-last-refresh>Last refreshed <Ago ms={character.lastRefreshedAt} /></span>
						{/if}
					</p>
				{/if}
				{#if token === 'failing'}
					<!-- Every such error is retried by the site: nothing to do for the player. -->
					<p class="mt-1.5 text-warn" data-token-attention>{attention}</p>
				{:else if attention}
					<!-- Logs in again with the current features (a POST: the login can change permissions). -->
					<form
						method="POST"
						action={permissionsSaveAction(character.characterId)}
						class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-ink-2"
						data-token-attention
					>
						<span class="text-loss">{attention}</span>
						{#each character.features as feature (feature)}
							<input type="hidden" name="features" value={feature} />
						{/each}
						<button type="submit" class="btn btn-sm">Log in again</button>
					</form>
				{/if}
			</div>
		</div>
	</div>
	<div class="-me-2.5 ms-auto flex items-start gap-1.5">
		<PermissionsDialog {character} {offeredFeatures} />
		<Confirm
			label="Remove…"
			name="Remove {character.name}"
			warning={onlyCharacter
				? 'This is your only character: removing it deletes your account.'
				: 'This also removes what was synced with it: its connection, structure markets, jobs and trades.'}
		>
			<form method="POST" action="?/remove" {@attach enhance()}>
				<input type="hidden" name="characterId" value={character.characterId} />
				<button type="submit" class="btn btn-danger-fill">
					{onlyCharacter ? 'Remove and delete account' : 'Yes, remove'}
				</button>
			</form>
		</Confirm>
	</div>
</li>
