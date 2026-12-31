<script lang="ts">
	import { enhance } from '#lib/forms.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import Section from '#lib/components/account/Section.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { backLink, type BackLink } from '#lib/components/settings/back-link.js';
	import SettingsForm from '#lib/components/settings/SettingsForm.svelte';
	import ShareLink from '#lib/components/settings/ShareLink.svelte';
	import { formError } from '#lib/form-error.svelte.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	const NOTICE_TEXT = {
		saved: 'Settings saved. Every page now uses them.',
		reset: 'Settings reset to the defaults.',
		imported: 'Imported settings applied.'
	} as const;

	/** Where the visitor came from; kept over saves, which navigate within this page. */
	let back = $state<BackLink | null>(null);
	afterNavigate(({ from, shallow }) => {
		if (shallow) return;
		back = backLink(from?.url) ?? back;
		// The notice is said once: not again after a reload.
		if (data.notice) void goto('/settings', { shallow: true, replace: true });
	});
	let settingsForm = $state<SettingsForm>();

	const failure = $derived(form && 'errors' in form ? form : null);
	const importError = $derived(form && 'importError' in form ? form.importError : data.importInvalid);
	const shareUrl = $derived(`${page.url.origin}/settings?import=${data.shareCode}`);
	const updatedAt = $derived(
		data.account?.updatedAt
			? new Date(data.account.updatedAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
			: null
	);
</script>

<Seo
	title="Settings"
	description="Configure structure, rigs, system, taxes, market hubs, shipping and reprocessing for every reaction profit on the EVE Online Reactions Calculator."
	path="/settings"
	noindex="noindex, follow"
/>

<PageHeader
	title="Settings"
	intro="Your facility, market and shipping settings drive every profit on the site."
>
	{#snippet aside()}
		<p class="text-sm text-muted" data-sync-status>
			{#if data.account}
				<span class="font-medium text-ink">Synced to your account</span>{updatedAt
					? ` · last saved ${updatedAt}`
					: ''}
			{:else}
				<span class="font-medium text-ink">Saved in this browser (cookie)</span>
				·
				<a href="/auth/login?purpose=login&returnTo=%2Fsettings" data-sveltekit-reload class="link">
					log in with EVE Online
				</a> to sync them across devices
			{/if}
		</p>
		<a href="#share" class="btn max-sm:hidden">Share</a>
	{/snippet}
</PageHeader>

{#if data.notice}
	<!-- Outdated, it keeps its room: the form must not jump under the pointer at the first change. -->
	<p
		role="status"
		class={['note tone-gain mb-6', (form || formError.message || settingsForm?.hasChanges()) && 'invisible']}
	>
		{NOTICE_TEXT[data.notice]}
		{#if back}<a href={back.href} class="link ms-1 font-medium">Back to {back.label}</a>{/if}
	</p>
{/if}
{#if importError}
	<p role="alert" class="note tone-loss mb-6">{importError}</p>
{/if}

{#if data.importPreview}
	{const preview = $derived(data.importPreview)}
	<!-- The one decision of this view; "Keep my settings" brings the form back. -->
	<div data-import-preview>
		<Section
			title="Import shared settings"
			intro={preview.changes.length === 0
				? 'These settings are identical to yours.'
				: `${preview.changes.length === 1 ? '1 setting differs' : `${preview.changes.length} settings differ`} from yours. Everything else is identical.`}
		>
			<form method="POST" action="?/import" {@attach enhance()} class="flex flex-wrap gap-3">
				<input type="hidden" name="code" value={preview.code} />
				{#if preview.changes.length > 0 && preview.problems.length === 0}
					<button type="submit" class="btn btn-primary">Apply these settings</button>
				{/if}
				<a href="/settings" class="btn">Keep my settings</a>
			</form>
			{#if preview.changes.length + preview.problems.length > 0}
				<div class="card max-w-4xl overflow-hidden">
					{#if preview.changes.length > 0}
						<div class="overflow-x-auto">
							<table class="data-table">
								<thead>
									<tr>
										<th scope="col">Setting</th>
										<th scope="col">Yours</th>
										<th scope="col">Imported</th>
									</tr>
								</thead>
								<tbody>
									{#each preview.changes as change (change.path)}
										<tr data-change={change.path}>
											<td class="text-ink">
												{change.label}
												<span class="block text-xs text-muted">{change.scope}</span>
											</td>
											<td class="text-muted">{change.from}</td>
											<td class="bg-accent-soft font-semibold text-accent">{change.to}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
					{#if preview.problems.length > 0}
						<div role="alert" class="border-t border-line px-4 py-3 text-sm first:border-t-0">
							<p class="font-medium text-loss">These settings cannot be applied:</p>
							<ul class="mt-1 list-inside list-disc text-ink-2">
								{#each preview.problems as problem (problem)}<li>{problem}</li>{/each}
							</ul>
						</div>
					{/if}
				</div>
			{/if}
		</Section>
	</div>
{:else}
	<SettingsForm
		bind:this={settingsForm}
		settings={failure?.values ?? data.settings}
		saved={data.settings}
		hubs={data.hubs}
		systems={data.systems}
		errors={failure?.errors}
		systemText={failure?.systemText}
		constants={data.constants}
	/>
{/if}

<div class="mt-10">
	<Section
		id="share"
		title="Share settings"
		intro="Send this link to a corp mate (or open it on another device). It shows your settings next to theirs and changes nothing until they choose to apply them."
	>
		<div class="card max-w-3xl space-y-3 p-5">
			<ShareLink url={shareUrl} />
			{#if !data.account}
				<p class="max-w-xl text-xs text-muted">
					Settings are kept in a single functional cookie, set only when you save, that stores just the values
					you changed from the defaults. Resetting to the defaults removes it.
				</p>
			{/if}
		</div>
	</Section>
</div>
