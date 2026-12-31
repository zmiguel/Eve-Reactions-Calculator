<script lang="ts">
	import { formatNumber, formatUtc } from '#lib/format.js';
	import type { UserInventory } from '#lib/server/inventory.js';

	interface Props {
		inventory: UserInventory;
		/** Clock for the stale note; test seam. */
		now?: number;
	}

	let { inventory, now = Date.now() }: Props = $props();

	/** Sources sync once a day; older than this the stock may have moved. */
	const STALE_MS = 2 * 86_400_000;

	const materials = $derived(Object.keys(inventory.stock).length);
	const formulas = $derived(Object.values(inventory.formulas).reduce((a, n) => a + n, 0));
	const owners = $derived(inventory.sources.map((s) => s.ownerName).join(', '));
	const failed = $derived(inventory.sources.filter((s) => s.status === 'error'));
	const stale = $derived(inventory.oldestSyncAt !== null && now - inventory.oldestSyncAt > STALE_MS);
</script>

<div class="space-y-0.5 text-[0.8125rem] text-ink-2 pointer-coarse:text-sm" data-inventory-summary>
	<p>
		{formatNumber(materials)}
		{materials === 1 ? 'material' : 'materials'} and {formatNumber(formulas)}
		{formulas === 1 ? 'formula' : 'formulas'} from {owners}{inventory.oldestSyncAt === null
			? ', not synced yet'
			: `, synced ${formatUtc(inventory.oldestSyncAt)}`}.
		<a
			href="/account/inventory"
			class="link whitespace-nowrap pointer-coarse:inline-block pointer-coarse:py-2.5"
		>
			Choose places
		</a>
	</p>
	{#if failed.length > 0}
		<p class="text-warn" data-inventory-error>
			Last sync of {failed.map((s) => s.ownerName).join(', ')} failed, so the sync before is used.
		</p>
	{/if}
	{#if stale}
		<p class="text-warn" data-inventory-stale>
			Synced more than 2 days ago. Your stock may have changed since.
		</p>
	{/if}
</div>
