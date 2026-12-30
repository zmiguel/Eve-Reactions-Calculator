<script lang="ts">
	import { enhance } from '#lib/forms.js';
	import type { AdminHub } from './HubsAdminTable.svelte';

	interface Props {
		/** Structure hubs with `share_status='pending'`. */
		hubs: AdminHub[];
	}

	let { hubs }: Props = $props();
</script>

{#if hubs.length}
	<ul class="card rows max-w-4xl text-sm">
		{#each hubs as hub (hub.hubId)}
			<li data-pending={hub.hubId}>
				<div class="min-w-0 flex-1 basis-60">
					<p class="font-medium text-ink" translate="no">{hub.name}</p>
					<p class="text-xs text-muted" translate="no">
						{hub.hubId}{hub.systemName ? ` · ${hub.systemName}` : ''}
					</p>
					<p class="mt-0.5 text-muted">
						Shared by {hub.contributors.length ? hub.contributors.join(', ') : 'nobody'}
					</p>
				</div>
				<div class="-me-2.5 flex gap-1.5">
					<form method="POST" action="?/approve" {@attach enhance()}>
						<input type="hidden" name="hubId" value={hub.hubId} />
						<button type="submit" class="btn btn-primary btn-sm">Approve</button>
					</form>
					<form method="POST" action="?/reject" {@attach enhance()}>
						<input type="hidden" name="hubId" value={hub.hubId} />
						<button type="submit" class="btn btn-plain btn-danger btn-sm">Reject</button>
					</form>
				</div>
			</li>
		{/each}
	</ul>
{:else}
	<p class="text-sm text-muted">Nothing waiting for review.</p>
{/if}
