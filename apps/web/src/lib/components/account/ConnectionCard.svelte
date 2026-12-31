<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { userFacingError } from '@reactions/eve/errors';
	import { tick, type Snippet } from 'svelte';
	import { enhance } from '#lib/forms.js';
	import type { ConnectionView, InventorySourceStatus, TrackingStreamView } from '#lib/inventory/types.js';
	import Confirm from './Confirm.svelte';
	import SyncStatus from './SyncStatus.svelte';

	let { source }: { source: ConnectionView } = $props();

	/** A request is in flight: the card's buttons stay disabled until the page data is back. */
	let pending = $state(false);
	const settle: SubmitFunction = ({ action }) => {
		pending = true;
		return async ({ result, update }) => {
			// A reset would untick the wallet divisions that were just saved.
			await update({ reset: false });
			pending = false;
			// The card itself does not show these outcomes: go to the message above the list.
			if (result.type === 'failure' || action.search === '?/walletDivisions') {
				await tick();
				document.querySelector('[data-notice]')?.scrollIntoView({ block: 'nearest' });
			}
		};
	};
	const syncing = (status: InventorySourceStatus | null) => status === 'pending' || status === 'running';
	/** An `ok` sync may carry a note (muted, e.g. industry jobs not readable), not an error. */
	const noteClass = (status: InventorySourceStatus | null) => [
		// Some stored errors start in lower case.
		'mt-1 text-sm first-letter:uppercase',
		status === 'error' || status === 'denied' ? 'text-loss' : 'text-muted'
	];

	/** "OK", "Waiting", "Failed" or why ESI denied the stream ("<Character> needs the Accountant role"). */
	function streamText(stream: TrackingStreamView): string {
		switch (stream.status) {
			case 'ok':
				return 'OK';
			case 'pending':
				return 'Waiting';
			case 'error':
				return 'Failed';
			case 'denied':
				return stream.lastError ? userFacingError(stream.lastError) : 'ESI denied access';
		}
	}
	const STREAM_TONE = { ok: 'text-gain', pending: 'text-muted', error: 'text-loss', denied: 'text-loss' };

	const tracking = $derived(source.tracking);
	const streamsOk = $derived(tracking.streams.filter((s) => s.status === 'ok').length);
	const streamProblem = $derived(tracking.streams.some((s) => s.status === 'error' || s.status === 'denied'));

	const disclosure = 'w-fit cursor-pointer text-sm text-muted hover:text-ink';
</script>

{#snippet feature(
	key: 'inventory' | 'tracking',
	label: string,
	on: boolean,
	status: InventorySourceStatus | null,
	details: Snippet
)}
	<section
		class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 border-t border-line px-5 py-4"
		data-part={key}
		aria-label="{label} of {source.ownerName}"
	>
		<h4 class="self-center text-sm font-medium text-ink sm:self-end">{label}</h4>
		<div class="flex items-center gap-3 self-start sm:row-span-2">
			{#if on}
				<form
					method="POST"
					action={key === 'inventory' ? '?/sync' : '?/syncTracking'}
					{@attach enhance(settle)}
				>
					<input type="hidden" name="sourceId" value={source.sourceId} />
					<button type="submit" class="btn btn-plain btn-sm" disabled={pending || syncing(status)}>
						Sync now
					</button>
				</form>
			{/if}
			<form method="POST" action="?/switch" class="flex items-center gap-2" {@attach enhance(settle)}>
				<input type="hidden" name="sourceId" value={source.sourceId} />
				<input type="hidden" name="feature" value={key} />
				<input type="hidden" name="on" value={on ? '0' : '1'} />
				<!-- Hidden: the switch itself tells its state. -->
				<span class="w-6 text-end text-sm text-muted" aria-hidden="true">{on ? 'On' : 'Off'}</span>
				<button
					type="submit"
					role="switch"
					aria-checked={on}
					aria-label={label}
					disabled={pending}
					data-switch={key}
					class="switch"
				></button>
			</form>
		</div>
		<div class="max-sm:col-span-2">{@render details()}</div>
	</section>
{/snippet}

<article class="card" data-source={source.sourceId} aria-label={source.ownerName}>
	<div class="flex items-start justify-between gap-4 px-5 py-4">
		<div class="min-w-0">
			<h3 class="title-3 flex flex-wrap items-center gap-x-2 gap-y-1">
				<span translate="no">{source.ownerName}</span>
				{#if source.kind === 'corporation'}
					<span class="badge tone-violet">Corporation</span>
				{:else}
					<span class="badge tone-accent">Character</span>
				{/if}
			</h3>
			{#if source.kind === 'corporation'}
				<div class="mt-1 text-sm text-muted" data-readers>
					<p>Read with <span translate="no">{source.characterName}</span></p>
					{#if source.otherReaders.length}
						<p>Also: <span translate="no">{source.otherReaders.map((r) => r.name).join(', ')}</span></p>
						<details>
							<summary class={disclosure}>Change readers…</summary>
							<ul class="mt-1 flex flex-wrap gap-2">
								{#each [{ characterId: source.characterId, name: source.characterName }, ...source.otherReaders] as reader (reader.characterId)}
									<li>
										<form method="POST" action="?/removeReader" {@attach enhance(settle)}>
											<input type="hidden" name="sourceId" value={source.sourceId} />
											<input type="hidden" name="characterId" value={reader.characterId} />
											<button type="submit" class="btn btn-sm" disabled={pending}>
												Stop using {reader.name}
											</button>
										</form>
									</li>
								{/each}
							</ul>
						</details>
					{/if}
				</div>
			{/if}
			{#if !source.inventoryEnabled && !tracking.enabled}
				<p class="mt-1 text-sm text-warn" data-nothing-read>
					Nothing is read from ESI for this connection. Switch on Inventory or Profit tracking.
				</p>
			{/if}
		</div>
		<div class="-my-1 -me-2.5 shrink-0">
			<Confirm
				label="Remove…"
				name="Remove {source.ownerName}"
				warning="Remove this connection and everything synced from it?"
			>
				<form method="POST" action="?/remove" {@attach enhance(settle)}>
					<input type="hidden" name="sourceId" value={source.sourceId} />
					<button type="submit" disabled={pending} class="btn btn-danger-fill">Yes, remove</button>
				</form>
			</Confirm>
		</div>
	</div>

	{#snippet inventoryDetails()}
		{#if source.inventoryEnabled}
			<p data-status>
				<SyncStatus
					{source}
					status={source.status}
					syncedAt={source.lastSyncedAt}
					dataAsOf={source.dataAsOf}
				/>
			</p>
			{#if source.lastError}
				<p class={noteClass(source.status)} data-error>{userFacingError(source.lastError)}</p>
			{/if}
		{:else}
			<p class="text-sm text-muted">Off. Assets are not read and the planner does not use them.</p>
		{/if}
	{/snippet}
	{@render feature('inventory', 'Inventory', source.inventoryEnabled, source.status, inventoryDetails)}

	{#snippet trackingDetails()}
		{#if tracking.enabled}
			<p data-tracking-status>
				<SyncStatus {source} status={tracking.status} syncedAt={tracking.syncedAt} />
			</p>
			{#if tracking.lastError}
				<p class={noteClass(tracking.status)} data-tracking-error>{userFacingError(tracking.lastError)}</p>
			{/if}
			{#if tracking.streams.length}
				<details class="mt-1" open={streamProblem} data-streams>
					<summary class={disclosure}>
						What is read:
						<span class={streamsOk === tracking.streams.length ? 'text-gain' : ''}>
							{streamsOk} of {tracking.streams.length} OK
						</span>
					</summary>
					<ul class="mt-1 space-y-1 text-sm">
						{#each tracking.streams as stream (stream.key)}
							<li class="flex gap-3" data-stream={stream.key}>
								<span class="w-28 shrink-0 text-ink-2 sm:w-36">{stream.label}</span>
								<span class={STREAM_TONE[stream.status]} data-stream-status>{streamText(stream)}</span>
							</li>
						{/each}
					</ul>
				</details>
			{/if}
			{#if tracking.walletDivisions.length}
				<details class="mt-1" data-divisions>
					<summary class={disclosure}>Wallet divisions…</summary>
					<form method="POST" action="?/walletDivisions" {@attach enhance(settle)} class="mt-1 space-y-3">
						<input type="hidden" name="sourceId" value={source.sourceId} />
						<fieldset>
							<legend class="text-sm text-muted">Count the trades of these wallet divisions:</legend>
							<div class="mt-1 flex flex-wrap gap-x-5">
								{#each tracking.walletDivisions as division (division.division)}
									<label
										class="inline-flex cursor-pointer items-center gap-2 py-1 text-sm text-ink-2 pointer-coarse:min-h-11"
									>
										<input
											type="checkbox"
											name="division"
											value={division.division}
											checked={division.counted}
											class="check"
										/>
										{division.name}
									</label>
								{/each}
							</div>
						</fieldset>
						<button type="submit" class="btn btn-accent btn-sm" disabled={pending}>Save divisions</button>
					</form>
				</details>
			{/if}
		{:else}
			<p class="text-sm text-muted">Off. Jobs, blueprints, wallet, orders and contracts are not read.</p>
		{/if}
	{/snippet}
	{@render feature('tracking', 'Profit tracking', tracking.enabled, tracking.status, trackingDetails)}
</article>
