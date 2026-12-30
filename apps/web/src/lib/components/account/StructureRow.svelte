<script lang="ts" module>
	export interface StructureLink {
		structureId: number;
		name: string;
		systemName: string | null;
		regionName: string | null;
		visibility: 'public' | 'private';
		shareStatus: 'none' | 'pending' | 'approved' | 'rejected';
		enabled: boolean;
		lastSuccessAt: number | null;
		lastError: string | null;
		accessStatus: 'ok' | 'denied';
		shareRequested: boolean;
		characterId: number;
		characterName: string;
	}

	const BADGES = {
		public: { label: 'Public', tone: 'tone-gain' },
		pending: { label: 'Shared, pending review', tone: 'tone-warn' },
		rejected: { label: 'Rejected', tone: 'tone-loss' },
		private: { label: 'Private', tone: '' }
	} as const;

	/** Visibility badge of a structure hub: public wins, then the review state, else private. */
	export function visibilityBadge(
		link: Pick<StructureLink, 'visibility' | 'shareStatus'>
	): keyof typeof BADGES {
		if (link.visibility === 'public') return 'public';
		if (link.shareStatus === 'pending' || link.shareStatus === 'rejected') return link.shareStatus;
		return 'private';
	}
</script>

<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { enhance } from '#lib/forms.js';
	import { formatRelative, formatUtc } from '#lib/format.js';
	import { userFacingError } from '@reactions/eve/errors';
	import Confirm from './Confirm.svelte';

	interface Props {
		link: StructureLink;
		now: number;
	}

	let { link, now }: Props = $props();

	/** A share/remove request is in flight: its buttons stay disabled until the page data is back. */
	let pending = $state(false);
	const badge = $derived(BADGES[visibilityBadge(link)]);
	const settle: SubmitFunction = () => {
		pending = true;
		return async ({ update }) => {
			await update();
			pending = false;
		};
	};
</script>

<article class="card text-sm" data-structure={link.structureId} aria-label={link.name}>
	<div class="flex items-start justify-between gap-4 px-5 py-4">
		<div class="min-w-0">
			<h3 class="title-3 flex flex-wrap items-center gap-x-2 gap-y-1">
				<span translate="no">{link.name}</span>
				<span class={['badge', badge.tone]} data-badge>{badge.label}</span>
			</h3>
			<p class="text-muted">
				<span translate="no">
					{link.systemName ?? 'Unknown system'}{link.regionName ? ` · ${link.regionName}` : ''}
				</span>, read with <span translate="no">{link.characterName}</span>
			</p>
			<div class="mt-2 text-ink-2" data-status>
				{#if !link.enabled}
					<p class="text-loss">Disabled</p>
				{:else if link.lastSuccessAt}
					<p title={formatUtc(link.lastSuccessAt)}>Prices {formatRelative(link.lastSuccessAt, now)}</p>
				{:else}
					<p class="text-muted">Prices pending</p>
				{/if}
				{#if link.accessStatus === 'denied'}
					<p class="text-loss">{link.characterName} lost access</p>
				{/if}
				{#if link.lastError}
					<p class="text-loss">{userFacingError(link.lastError)}</p>
				{/if}
			</div>
		</div>
		<div class="-my-1 -me-2.5 shrink-0">
			<Confirm
				label="Remove…"
				name="Remove {link.name}"
				warning="Remove this market? If your settings buy or sell here, Jita 4-4 prices are used instead."
			>
				<form method="POST" action="?/remove" {@attach enhance(settle)} onsubmit={() => (pending = true)}>
					<input type="hidden" name="structureId" value={link.structureId} />
					<button type="submit" disabled={pending} class="btn btn-danger-fill">Yes, remove</button>
				</form>
			</Confirm>
		</div>
	</div>
	<form
		method="POST"
		action="?/share"
		class="flex items-center justify-between gap-4 border-t border-line px-5 py-4"
		{@attach enhance(settle)}
		onsubmit={() => (pending = true)}
	>
		<input type="hidden" name="structureId" value={link.structureId} />
		<input type="hidden" name="share" value={link.shareRequested ? '0' : '1'} />
		<label for="share-{link.structureId}">
			<span class="block font-medium text-ink">Allow everyone to use this market</span>
			<span class="block text-muted">
				Its prices become a hub everyone can pick; an admin approves it first.
			</span>
		</label>
		<div class="flex items-center gap-2">
			<!-- Hidden: the switch itself tells its state. -->
			<span class="text-muted" aria-hidden="true">{link.shareRequested ? 'On' : 'Off'}</span>
			<button
				id="share-{link.structureId}"
				type="submit"
				role="switch"
				aria-label="Allow everyone to use this market"
				aria-checked={link.shareRequested}
				disabled={pending}
				class="switch"
			></button>
		</div>
	</form>
</article>
