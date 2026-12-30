<script lang="ts">
	import { enhance } from '#lib/forms.js';
	import CharacterRow from '#lib/components/account/CharacterRow.svelte';
	import Confirm from '#lib/components/account/Confirm.svelte';
	import Section from '#lib/components/account/Section.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { formatUtc } from '#lib/format.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();
</script>

<Seo
	title="Account"
	description="Characters and settings sync of your EVE Online Reactions Calculator account."
	path="/account"
	noindex
/>

<PageHeader title="Your account" intro="You can log in with any of these characters." />

{#if data.notice || form?.error}
	<p role={form?.error ? 'alert' : 'status'} class={['note mb-6', form?.error ? 'tone-loss' : 'tone-gain']}>
		{form?.error ?? data.notice}
	</p>
{/if}

<div class="grid items-start gap-x-8 gap-y-10 xl:grid-cols-2">
	<Section title="Characters">
		{#snippet intro()}
			<p>
				Permissions say what this site may read for each character. Without any, a character only logs in.
			</p>
		{/snippet}
		{#snippet aside()}
			<a
				href="/auth/login?purpose=add_character&returnTo=%2Faccount"
				data-sveltekit-reload
				class="btn btn-primary btn-sm -my-1 ms-auto"
			>
				Add character
			</a>
		{/snippet}
		<ul class="card rows">
			{#each data.characters as character (character.characterId)}
				<CharacterRow
					{character}
					offeredFeatures={data.offeredFeatures}
					onlyCharacter={data.characters.length === 1}
				/>
			{/each}
		</ul>
	</Section>

	<Section title="Account">
		{#snippet intro()}
			{#if data.createdAt}<p>Created {formatUtc(data.createdAt)}</p>{/if}
		{/snippet}
		<div class="card rows text-sm">
			<div>
				<div class="min-w-0 flex-1 basis-72">
					<h3 class="font-medium text-ink">Settings sync</h3>
					<p class="max-w-prose text-muted">
						Your calculator settings are stored on this account and follow you to every device you log in on.
						<span data-settings-sync>
							{data.settingsUpdatedAt ? `Last saved ${formatUtc(data.settingsUpdatedAt)}.` : 'Not saved yet.'}
						</span>
					</p>
				</div>
				<a href="/settings" class="btn btn-sm ms-auto">Edit settings</a>
			</div>
			<div>
				<div class="min-w-0 flex-1 basis-72">
					<h3 class="font-medium text-ink">Delete account</h3>
					<p class="max-w-prose text-muted">
						Deletes your account, its characters, its synced settings and its saved plans. Settings and plans
						saved in this browser stay.
					</p>
				</div>
				<div class="-me-2.5 ms-auto">
					<Confirm label="Delete account…" warning="This cannot be undone.">
						<form method="POST" action="?/deleteAccount" {@attach enhance()}>
							<button type="submit" class="btn btn-danger-fill">Yes, delete my account</button>
						</form>
					</Confirm>
				</div>
			</div>
		</div>
	</Section>
</div>
