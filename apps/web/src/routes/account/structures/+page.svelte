<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { enhance } from '#lib/forms.js';
	import Section from '#lib/components/account/Section.svelte';
	import StructureRow from '#lib/components/account/StructureRow.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	const ready = $derived(data.characters.filter((c) => c.ready));
	const full = $derived(data.links.length >= data.limit);
	// Kept through a failed search, and through adding a market, which clears the results.
	let query = $state(untrack(() => form?.search?.query ?? ''));
	let searching = $state(false);
	/** The search result that is being added. */
	let adding = $state<number | null>(null);
</script>

<Seo
	title="Structure markets"
	description="Player structure markets linked to your EVE Online Reactions Calculator account."
	path="/account/structures"
	noindex
/>

<PageHeader
	title="Structure markets"
	intro="Price reactions with the markets of structures your characters can dock at."
/>

{#if form?.notice || form?.error}
	<p
		role={form?.error ? 'alert' : 'status'}
		data-notice={form?.error ? 'error' : 'ok'}
		class={['note mb-6', form?.error ? 'tone-loss' : 'tone-gain']}
	>
		{form?.error ?? form?.notice}
	</p>
{/if}

<div class="grid items-start gap-x-8 gap-y-10 xl:grid-cols-2">
	{#if data.links.length}
		<Section title="Your markets">
			{#snippet aside()}
				<span class="text-sm text-muted">{data.links.length} of {data.limit}</span>
			{/snippet}
			{#snippet intro()}
				<p>
					Pick them as input or output hub in <a href="/settings" class="link">Settings</a>.
				</p>
			{/snippet}
			{#each data.links as link (link.structureId)}
				<StructureRow {link} now={data.now} />
			{/each}
		</Section>
	{/if}

	<Section title="Add a market">
		{#snippet intro()}
			<p>
				{#if !data.links.length}No markets yet.{/if}
				Search for a structure one of your characters can dock at.
			</p>
		{/snippet}
		<div class="card text-sm">
			{#if ready.length === 0}
				<p class="border-b border-line px-5 py-4 text-ink-2">
					Searching needs a character with structure markets.
				</p>
				<ul class="rows">
					{#each data.characters as character (character.characterId)}
						<li>
							<span class="font-medium text-ink" translate="no">{character.name}</span>
							<a
								href="/auth/login?purpose=feature&feature=structures&characterId={character.characterId}&returnTo=%2Faccount%2Fstructures"
								data-sveltekit-reload
								class="btn btn-sm"
							>
								Enable structure markets
							</a>
						</li>
					{/each}
				</ul>
			{:else if full}
				<p class="px-5 py-4 text-muted">
					You have {data.limit} markets, the most an account can link. Remove one to add another.
				</p>
			{:else}
				<form
					method="POST"
					action="?/search"
					class="grid items-end gap-3 px-5 py-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]"
					{@attach enhance(() => {
						searching = true;
						return async ({ action, update }) => {
							// A search saves nothing: who has gone to another page is left alone, also when it failed.
							if (location.pathname === action.pathname) await update({ reset: false });
							searching = false;
						};
					})}
				>
					<label>
						<span class="label mb-1 block">Character</span>
						<select name="characterId" translate="no" class="field">
							{#each ready as character (character.characterId)}
								<option
									value={character.characterId}
									selected={form?.search?.characterId === character.characterId}
								>
									{character.name}
								</option>
							{/each}
						</select>
					</label>
					<label>
						<span class="label mb-1 block">Structure name</span>
						<input
							type="search"
							name="q"
							required
							minlength="3"
							bind:value={query}
							placeholder="At least 3 characters"
							class="field"
						/>
					</label>
					<button type="submit" class="btn btn-primary min-w-27" disabled={searching}>
						{searching ? 'Searching…' : 'Search'}
					</button>
				</form>

				{#if form?.search}
					<div class="border-t border-line" data-search-results>
						{#if form.search.error}
							<p class="px-5 py-4 text-loss">{form.search.error}</p>
						{:else if !form.search.results?.length}
							<p class="px-5 py-4 text-muted">
								No structures found. The search only finds structures this character can dock at; check the
								spelling or pick another character.
							</p>
						{:else}
							<ul class="rows">
								{#each form.search.results as result (result.structureId)}
									<li>
										<div class="min-w-0 flex-1">
											<p class="font-medium text-ink" translate="no">{result.name}</p>
											<p class="text-muted" translate="no">
												{result.systemName ?? 'Unknown system'}{result.regionName
													? ` · ${result.regionName}`
													: ''}
											</p>
										</div>
										{#if result.linked}
											<span class="badge">Added</span>
										{:else}
											<form
												method="POST"
												action="?/add"
												{@attach enhance(() => {
													adding = result.structureId;
													return async ({ update }) => {
														await update();
														adding = null;
														// The outcome stands above the list, on a phone out of view from here.
														await tick();
														document.querySelector('[data-notice]')?.scrollIntoView({ block: 'nearest' });
													};
												})}
											>
												<input type="hidden" name="structureId" value={result.structureId} />
												<input type="hidden" name="characterId" value={form.search.characterId} />
												<button
													type="submit"
													class="btn btn-accent btn-sm"
													disabled={adding !== null}
													aria-label="Add {result.name}"
												>
													{adding === result.structureId ? 'Adding…' : 'Add'}
												</button>
											</form>
										{/if}
									</li>
								{/each}
							</ul>
						{/if}
					</div>
				{/if}
			{/if}
		</div>
	</Section>
</div>
