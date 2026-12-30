<script lang="ts" module>
	import type { InventorySourceStatus, InventorySourceView } from '#lib/inventory/types.js';

	/** Status of a sync (inventory or profit tracking), before its last error (if any). */
	function statusText(
		status: InventorySourceStatus,
		source: Pick<InventorySourceView, 'kind' | 'characterName'>
	): string {
		switch (status) {
			case 'pending':
				return 'Sync queued';
			case 'running':
				return 'Sync running';
			case 'ok':
				return 'Up to date';
			case 'error':
				return 'Last sync failed';
			case 'denied':
				// A corporation's error names every reader that was tried.
				return source.kind === 'corporation'
					? 'ESI denied access'
					: `ESI denied access for ${source.characterName}`;
		}
	}
</script>

<script lang="ts">
	import Ago from '#lib/components/Ago.svelte';

	interface Props {
		source: Pick<InventorySourceView, 'kind' | 'characterName'>;
		/** Null until the sync first ran. */
		status: InventorySourceStatus | null;
		syncedAt: number | null;
		/** Age of the data itself, when ESI told it. */
		dataAsOf?: number | null;
	}

	let { source, status, syncedAt, dataAsOf = null }: Props = $props();

	const TONE: Record<InventorySourceStatus, string> = {
		pending: 'tone-accent',
		running: 'tone-accent',
		ok: 'tone-gain',
		error: 'tone-loss',
		denied: 'tone-loss'
	};
</script>

<span class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted">
	{#if status}
		<span class={['badge', TONE[status]]}>{statusText(status, source)}</span>
	{/if}
	{#if syncedAt}
		<span>Synced <Ago ms={syncedAt} /></span>
	{:else}
		<span>Not synced yet</span>
	{/if}
	{#if dataAsOf}
		<span>EVE's data from <Ago ms={dataAsOf} /></span>
	{/if}
</span>
