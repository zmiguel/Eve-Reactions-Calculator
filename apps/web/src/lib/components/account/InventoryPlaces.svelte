<script lang="ts" module>
	import type { InventoryBucketView, InventoryPlaceView } from '#lib/inventory/types.js';

	/** "2 formulas, 5 materials" for a bucket; "Nothing found" when it holds neither. */
	export function bucketCounts(bucket: Pick<InventoryBucketView, 'formulas' | 'materials'>): string {
		const parts = [];
		if (bucket.formulas) parts.push(`${bucket.formulas} formula${bucket.formulas === 1 ? '' : 's'}`);
		if (bucket.materials) parts.push(`${bucket.materials} material${bucket.materials === 1 ? '' : 's'}`);
		return parts.length ? parts.join(', ') : 'Nothing found';
	}
</script>

<script lang="ts">
	import { enhance } from '#lib/forms.js';

	interface Props {
		sourceId: number;
		/** The character whose token reads the assets (named in the "cannot dock" hint). */
		characterName: string;
		places: InventoryPlaceView[];
	}

	let { sourceId, characterName, places }: Props = $props();

	let saving = $state(false);

	const key = (place: InventoryPlaceView, bucket: InventoryBucketView) =>
		`${place.locationId}:${bucket.bucket}`;
	// One text, so the page's own refresh with the same selection keeps ticks that are not saved yet.
	const saved = $derived(
		places.flatMap((p) => p.buckets.filter((b) => b.selected).map((b) => key(p, b))).join(' ')
	);
	let ticked = $derived(saved.split(' ').filter(Boolean));
	const unsaved = $derived([...ticked].sort().join(' ') !== saved.split(' ').sort().join(' '));
</script>

{#if places.length}
	<form
		method="POST"
		action="?/select"
		class="divide-y divide-line border-t border-line text-sm"
		data-places={sourceId}
		{@attach enhance(() => {
			saving = true;
			return async ({ result, update }) => {
				await update({ reset: false });
				saving = false;
				// "Select all" replaces the ticks, also when it changed nothing on the server.
				if (result.type === 'success') ticked = saved.split(' ').filter(Boolean);
			};
		})}
	>
		<input type="hidden" name="sourceId" value={sourceId} />
		<ul class="divide-y divide-line">
			{#each places as place (place.locationId)}
				<li class="px-4 py-3" data-place={place.locationId}>
					<!-- Structures the character cannot dock at have no name. -->
					<p class="font-medium text-ink" translate="no">{place.name ?? `Structure ${place.locationId}`}</p>
					{#if place.systemName}
						<p class="text-xs text-muted" translate="no">{place.systemName}</p>
					{/if}
					{#if place.name === null}
						<p class="text-xs text-muted" data-no-dock>
							{characterName} cannot dock here, so its name is unknown.
						</p>
					{/if}
					<ul class="mt-1">
						{#each place.buckets as bucket (bucket.bucket)}
							<li>
								<label
									class="flex cursor-pointer items-center gap-2.5 py-1 pointer-coarse:min-h-11"
									data-bucket={bucket.bucket}
								>
									<input
										type="checkbox"
										name="place"
										value={key(place, bucket)}
										bind:group={ticked}
										class="check"
									/>
									<span class="text-ink-2">{bucket.label}</span>
									<span class="ms-auto text-end text-xs text-muted" data-counts>{bucketCounts(bucket)}</span>
								</label>
							</li>
						{/each}
					</ul>
				</li>
			{/each}
		</ul>
		<div class="flex flex-wrap items-center gap-2 px-4 py-3">
			<button type="submit" class={['btn btn-sm', unsaved ? 'btn-primary' : 'btn-accent']} disabled={saving}>
				Save places
			</button>
			<button type="submit" name="mode" value="all" class="btn btn-plain btn-sm" disabled={saving}>
				Select all
			</button>
			<button type="submit" name="mode" value="none" class="btn btn-plain btn-sm" disabled={saving}>
				Select none
			</button>
			<p role="status" class="ms-auto text-xs text-warn">{unsaved ? 'Not saved' : ''}</p>
		</div>
	</form>
{:else}
	<p class="border-t border-line px-4 py-3 text-sm text-muted" data-no-places>
		No places with reaction formulas or materials found.
	</p>
{/if}
