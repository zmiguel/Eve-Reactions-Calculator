<script lang="ts">
	import { enhance } from '#lib/forms.js';
	import { tick } from 'svelte';
	import { refreshAll } from '$app/navigation';
	import { FEATURE_LABELS } from '#lib/account/features.js';
	import ConnectionCard from '#lib/components/account/ConnectionCard.svelte';
	import Section from '#lib/components/account/Section.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import type { InventoryAllowLink } from '#lib/inventory/types.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	const full = $derived(data.sources.length >= data.limit);
	let adding = $state(false);

	/** Seconds between data refreshes while a connection is queued or syncing. */
	const REFRESH_SECONDS = 10;
	$effect(() => {
		if (!data.refreshing) return;
		const timer = setInterval(() => void refreshAll(), REFRESH_SECONDS * 1000);
		return () => clearInterval(timer);
	});

	const failed = $derived(Boolean(form?.error) || form?.notice?.ok === false);
	// `fail(…, { error, allow })` may be folded into `{ error }` by the inferred action types.
	const allow = $derived((form as { allow?: InventoryAllowLink } | null)?.allow);

	/** Allow links per character (the server lists each character's links together). */
	const allowByCharacter = $derived(
		data.allowLinks.reduce<{ characterId: number; name: string; links: InventoryAllowLink[] }[]>(
			(groups, link) => {
				const last = groups.at(-1);
				if (last?.characterId === link.characterId) last.links.push(link);
				else groups.push({ characterId: link.characterId, name: link.characterName, links: [link] });
				return groups;
			},
			[]
		)
	);
</script>

<Seo
	title="Connections"
	description="Characters and corporations your EVE Online Reactions Calculator account reads assets and profit tracking data from."
	path="/account/connections"
	noindex
/>

{#snippet connections()}
	<Section title="Your connections">
		{#snippet aside()}
			<span class="text-sm text-muted">
				{data.sources.length} of {data.limit}
				{#if data.refreshing}
					· <span data-refresh>Updating every {REFRESH_SECONDS} s</span>
				{/if}
			</span>
		{/snippet}
		{#snippet intro()}
			<p>
				Choose which hangars count on <a href="/account/inventory" class="link">Inventory</a>, and how jobs
				and trades are priced on <a href="/account/tracking" class="link">Profit tracking</a>.
			</p>
		{/snippet}
		{#each data.sources as source (source.sourceId)}
			<ConnectionCard {source} />
		{/each}
		<p class="max-w-4xl text-sm text-muted">
			Inventory reads their assets. Profit tracking reads their industry jobs, blueprints, wallet, market
			orders and contracts.
		</p>
	</Section>
{/snippet}

{#snippet add()}
	<Section title="Add a connection">
		{#snippet intro()}
			<p>
				{#if !data.sources.length}No connections yet.{/if}
				Add a character or corporation to read its assets, jobs and trades.
			</p>
		{/snippet}
		<div class="card divide-y divide-line text-sm">
			{#if full}
				<p class="px-5 py-4 text-muted" data-limit>
					You have {data.limit} connections, the most an account can add. Remove one to add another.
				</p>
			{/if}
			{#if data.addGroups.length}
				<form
					method="POST"
					action="?/add"
					class="flex items-end gap-3 px-5 py-4"
					{@attach enhance(() => {
						adding = true;
						return async ({ update }) => {
							await update();
							adding = false;
							// The outcome stands above the list, out of view from this form.
							await tick();
							document.querySelector('[data-notice]')?.scrollIntoView({ block: 'nearest' });
						};
					})}
				>
					<label class="min-w-0 flex-1 sm:max-w-sm">
						<span class="label mb-1 block">Connection</span>
						<select name="source" class="field">
							{#each data.addGroups as group (group.label)}
								<optgroup label={group.label}>
									{#each group.options as option (option.value)}
										<option value={option.value} disabled={option.disabled}>{option.label}</option>
									{/each}
								</optgroup>
							{/each}
						</select>
					</label>
					<button type="submit" class="btn btn-primary" disabled={adding}>Add</button>
				</form>
			{:else if !full && data.sources.length}
				<p class="px-5 py-4 text-muted" data-all-added>
					Every character and corporation your characters allow reading is already connected.
				</p>
			{:else if !full}
				<p class="px-5 py-4 text-muted">
					No character allows reading assets or profit tracking data yet. Allow it below, then add the
					connection here.
				</p>
			{/if}
			{#if allowByCharacter.length}
				<ul class="divide-y divide-line" data-allow>
					{#each allowByCharacter as character (character.characterId)}
						<li
							class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4"
							data-allow-character={character.characterId}
						>
							<div>
								<p class="font-medium text-ink" translate="no">{character.name}</p>
								<p class="text-muted">Does not allow reading everything yet.</p>
							</div>
							<div class="flex flex-wrap gap-2">
								{#each character.links as link (link.feature)}
									<a
										href={link.href}
										data-sveltekit-reload
										aria-label="Allow {FEATURE_LABELS[link.feature]} for {character.name}"
										class="btn btn-accent btn-sm"
									>
										Allow {FEATURE_LABELS[link.feature].toLowerCase()}
									</a>
								{/each}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
		{#if data.addGroups.length}
			<p class="max-w-2xl text-sm text-muted">
				A new connection has Inventory on when its character allows (corporation) assets and Profit tracking
				on when it allows (corporation) profit tracking, and starts their first syncs. A character added to a
				corporation already on your list becomes another character that can read it.
			</p>
		{/if}
	</Section>
{/snippet}

<PageHeader
	title="Connections"
	intro="The characters and corporations this account reads from EVE Online, and what is read from each."
/>

{#if form?.notice || form?.error}
	<div
		role={failed ? 'alert' : 'status'}
		data-notice={failed ? 'error' : 'ok'}
		class={['note mb-6', failed ? 'tone-loss' : 'tone-gain']}
	>
		{form?.error ?? form?.notice?.text}
		{#if allow}
			<a href={allow.href} data-sveltekit-reload class="link ms-1 font-medium">Allow</a>
		{/if}
	</div>
{/if}

<div class="grid items-start gap-x-8 gap-y-10 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
	{#if data.sources.length}{@render connections()}{/if}
	{@render add()}
</div>
