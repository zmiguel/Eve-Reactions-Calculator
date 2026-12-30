<script lang="ts" module>
	export interface AdminHub {
		hubId: string;
		name: string;
		kind: string;
		visibility: 'public' | 'private';
		shareStatus: 'none' | 'pending' | 'approved' | 'rejected';
		enabled: boolean;
		sortOrder: number;
		systemName: string | null;
		lastSuccessAt: number | null;
		lastError: string | null;
		/** Character names of the structure links (structure hubs only). */
		contributors: string[];
	}
</script>

<script lang="ts">
	import { enhance } from '#lib/forms.js';
	import Confirm from '#lib/components/account/Confirm.svelte';
	import { formatRelative, formatUtc } from '#lib/format.js';

	interface Props {
		hubs: AdminHub[];
		now: number;
	}

	let { hubs, now }: Props = $props();

	const publicIds = $derived(hubs.filter((h) => h.visibility === 'public').map((h) => h.hubId));
</script>

{#snippet move(hub: AdminHub, direction: 'up' | 'down', disabled: boolean)}
	<form method="POST" action="?/{direction}" {@attach enhance()}>
		<input type="hidden" name="hubId" value={hub.hubId} />
		<button
			type="submit"
			class="btn btn-plain btn-sm px-2 pointer-coarse:min-w-11"
			{disabled}
			aria-label="Move {hub.name} {direction}"
		>
			{direction === 'up' ? '↑' : '↓'}
		</button>
	</form>
{/snippet}

<!-- Below `lg` each row is a wrapping flex box: name and switch, then the facts, then the actions. -->
<table class="data-table">
	<thead class="max-lg:hidden">
		<tr>
			<th scope="col">Hub</th>
			<th scope="col">Enabled</th>
			<th scope="col">Order</th>
			<th scope="col">Visibility</th>
			<th scope="col">Contributors</th>
			<th scope="col">Prices</th>
			<th scope="col"><span class="sr-only">Actions</span></th>
		</tr>
	</thead>
	<tbody>
		{#each hubs as hub (hub.hubId)}
			{const isPublic = $derived(hub.visibility === 'public')}
			{const isStructure = $derived(hub.kind === 'structure')}
			{const position = $derived(publicIds.indexOf(hub.hubId))}
			<tr
				class="max-lg:flex max-lg:flex-wrap max-lg:items-center max-lg:gap-x-4 max-lg:gap-y-1.5 max-lg:px-4 max-lg:py-3"
				data-hub={hub.hubId}
			>
				<td class="max-lg:basis-3/5 max-lg:grow max-lg:p-0">
					<span class="block font-medium text-ink" translate="no">{hub.name}</span>
					<span class="block text-xs text-muted">
						{hub.kind}{hub.systemName ? ` · ${hub.systemName}` : ''} · {hub.hubId}
					</span>
				</td>
				<td class="max-lg:p-0">
					{#if isPublic}
						<form
							method="POST"
							action="?/{hub.enabled ? 'disable' : 'enable'}"
							class="flex"
							{@attach enhance()}
						>
							<input type="hidden" name="hubId" value={hub.hubId} />
							<button
								type="submit"
								role="switch"
								aria-checked={hub.enabled}
								aria-label="Enable {hub.name}"
								class="switch"
							></button>
						</form>
					{:else}
						<!-- Only public hubs can be switched here. -->
						<span class={hub.enabled ? 'text-gain' : 'text-loss'}>
							{hub.enabled ? 'Enabled' : 'Disabled'}
						</span>
					{/if}
				</td>
				<td class={['max-lg:p-0', !isPublic && 'max-lg:hidden']}>
					<span class="flex items-center gap-1">
						<span class="text-muted lg:hidden">Order</span>
						<span class="min-w-7 tabular-nums">{hub.sortOrder}</span>
						{#if isPublic}
							{@render move(hub, 'up', position === 0)}
							{@render move(hub, 'down', position === publicIds.length - 1)}
						{/if}
					</span>
				</td>
				<td class="max-lg:p-0">
					<span class={['badge', isPublic && 'tone-gain']}>{hub.visibility}</span>
					{#if hub.shareStatus !== 'none'}
						<span class="block text-xs text-muted max-lg:inline">
							share <span data-share={hub.shareStatus}>{hub.shareStatus}</span>
						</span>
					{/if}
				</td>
				<td class={['max-lg:p-0', !isStructure && 'max-lg:hidden']}>
					<span class="text-muted lg:hidden">Contributors</span>
					<span data-contributors>
						{#if isStructure}
							{hub.contributors.length}
							{#if hub.contributors.length}
								<span class="text-muted" translate="no">· {hub.contributors.join(', ')}</span>
							{/if}
						{:else}
							<span class="text-muted">n/a</span>
						{/if}
					</span>
				</td>
				<td class={['max-lg:basis-full max-lg:p-0', !isStructure && 'max-lg:hidden']}>
					<span class="text-muted lg:hidden">Last prices</span>
					{#if hub.lastSuccessAt}
						<span title={formatUtc(hub.lastSuccessAt)}>{formatRelative(hub.lastSuccessAt, now)}</span>
					{:else}
						<span class="text-muted">n/a</span>
					{/if}
					{#if hub.lastError}
						<span class="block max-w-md text-xs wrap-anywhere text-loss">{hub.lastError}</span>
					{/if}
				</td>
				<td class={['max-lg:ms-auto max-lg:p-0', !isStructure && 'max-lg:hidden']}>
					{#if isStructure}
						<div class="-me-2.5 flex items-center justify-end gap-1">
							{#if isPublic}
								<form method="POST" action="?/revoke" {@attach enhance()}>
									<input type="hidden" name="hubId" value={hub.hubId} />
									<button type="submit" class="btn btn-plain btn-danger btn-sm">Revoke public</button>
								</form>
							{/if}
							<Confirm
								label="Delete…"
								name="Delete {hub.name}…"
								warning="Delete this hub? Also removes its links and prices."
							>
								<form method="POST" action="?/delete" {@attach enhance()}>
									<input type="hidden" name="hubId" value={hub.hubId} />
									<button type="submit" class="btn btn-danger-fill" aria-label="Delete hub {hub.name}">
										Delete hub
									</button>
								</form>
							</Confirm>
						</div>
					{/if}
				</td>
			</tr>
		{/each}
	</tbody>
</table>
