<script lang="ts">
	import { DEFAULT_BLUEPRINT_ME } from '@reactions/engine';
	import type { SubmitFunction } from '$app/forms';
	import { tick, untrack } from 'svelte';
	import { enhance } from '#lib/forms.js';
	import Ago from '#lib/components/Ago.svelte';
	import FacilityEditor from '#lib/components/account/FacilityEditor.svelte';
	import Section from '#lib/components/account/Section.svelte';
	import SettingRow from '#lib/components/account/SettingRow.svelte';
	import SyncStatus from '#lib/components/account/SyncStatus.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import NumberField from '#lib/components/settings/NumberField.svelte';
	import { formatNumber } from '#lib/format.js';
	import { blueprintIconUrl } from '#lib/site.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	// The values of all forms: saving one loads the page data anew, and the others keep what was typed.
	const edited = $state(untrack(() => structuredClone(data.settings)));

	type FormName = 'contracts' | 'facilities' | 'manufacturing' | 'period';
	let saving = $state<FormName | null>(null);
	let facilitiesChanged = $state(false);
	const submit =
		(name: FormName): SubmitFunction =>
		({ formElement }) => {
			saving = name;
			if (name === 'facilities') facilitiesChanged = false;
			return async ({ result, update }) => {
				await update({ reset: false });
				saving = null;
				if (result.type === 'success') return;
				if (name === 'facilities') facilitiesChanged = true;
				await tick();
				formElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			};
		};
	const meOf = (settings: typeof edited, blueprint: string) =>
		settings.blueprintMe[blueprint] ?? DEFAULT_BLUEPRINT_ME;
	/** Forms that hold something else than what is saved. */
	const unsaved: Record<FormName, boolean> = $derived({
		contracts: JSON.stringify(edited.contractRule) !== JSON.stringify(data.settings.contractRule),
		facilities: facilitiesChanged,
		manufacturing:
			edited.manufacturingUse !== data.settings.manufacturingUse ||
			data.blueprints.some(({ blueprintTypeId: id }) => meOf(edited, id) !== meOf(data.settings, id)),
		period: edited.defaultPeriod !== data.settings.defaultPeriod
	});
	/** Rejected numbers of the contract form, each until it is changed. */
	// The inferred action types fold `fail(…, { error, errors })` into `{ error }`.
	let contractErrors = $derived((form as { errors?: Record<string, string> } | null)?.errors ?? null);
	const hasManufacturing = $derived(data.facilities.list.some((f) => f.jobs.manufacturing > 0));

	/** Facilities that need input first, else in the given order. */
	const facilities = $derived(
		[...data.facilities.list].sort(
			(a, b) => Number(b.needs.structure || b.needs.rigs) - Number(a.needs.structure || a.needs.rigs)
		)
	);

	const USES = [
		[
			'buy_value',
			'At its buy value',
			'Count it at its buy value on the day the manufacturing job started (profit = buy value − what it cost you).'
		],
		['zero', 'At what it cost you', 'Count it at what it cost you (no profit, no loss).']
	] as const;
	const PERIODS = [
		['7', '7 days'],
		['30', '30 days'],
		['90', '90 days'],
		['365', '1 year'],
		['all', 'All time']
	] as const;
</script>

<Seo
	title="Profit tracking"
	description="Settings for profit tracking of your EVE Online Reactions Calculator account."
	path="/account/tracking"
	noindex
/>

<!-- The Save button of a form, with "Not saved" or the outcome of the save next to it. -->
{#snippet save(name: FormName, label: string)}
	<!-- Every rejected number changed: the message about them goes too. -->
	{const fixed = $derived(
		name === 'contracts' && contractErrors && !Object.values(contractErrors).some(Boolean)
	)}
	{const outcome = $derived(form?.form === name && (form.error ? !fixed : !unsaved[name]) ? form : null)}
	<div class="flex flex-wrap items-center justify-start gap-3">
		<button
			type="submit"
			class={['btn', unsaved[name] ? 'btn-primary' : 'btn-accent']}
			disabled={saving === name}
		>
			{label}
		</button>
		{#if outcome}
			<p
				role={outcome.error ? 'alert' : 'status'}
				data-notice={outcome.error ? 'error' : 'ok'}
				class={['note py-1.5', outcome.error ? 'tone-loss' : 'tone-gain']}
			>
				{outcome.error ?? outcome.notice}
			</p>
		{/if}
		<p role="status" class="text-sm text-warn" data-unsaved>
			{unsaved[name] && !outcome && saving !== name ? 'Not saved' : ''}
		</p>
	</div>
{/snippet}

<PageHeader
	title="Profit tracking"
	intro="How the jobs, trades and contracts of your tracked connections are priced."
/>

<div class="grid items-start gap-x-8 gap-y-10 xl:grid-cols-2 3xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
	<div class="space-y-10">
		<Section title="Tracked connections" data-summary>
			{#snippet intro()}
				{#if data.connections.length}
					<p>
						Switch Profit tracking on or off per connection on
						<a href="/account/connections" class="link">Connections</a>.
					</p>
				{/if}
			{/snippet}
			<div class="card divide-y divide-line text-sm">
				{#if data.connections.length}
					<ul class="rows" data-connections>
						{#each data.connections as c (c.sourceId)}
							<li>
								<span class="flex flex-wrap items-center gap-x-2 gap-y-1">
									<span class="font-medium text-ink" translate="no">{c.ownerName}</span>
									{#if c.kind === 'corporation'}
										<span class="badge tone-violet">Corporation</span>
									{:else}
										<span class="badge tone-accent">Character</span>
									{/if}
								</span>
								<SyncStatus
									source={{ kind: c.kind, characterName: c.ownerName }}
									status={c.trackingStatus}
									syncedAt={c.trackingSyncedAt}
								/>
							</li>
						{/each}
					</ul>
				{:else}
					<div class="px-5 py-4" data-empty>
						<p class="max-w-prose text-muted">
							No connection has Profit tracking on. A character needs the "Profit tracking" permission, a
							corporation the "Corporation profit tracking" permission.
						</p>
						<a href="/account/connections" class="btn btn-primary mt-3">Open Connections</a>
					</div>
				{/if}
				<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 text-muted">
					<p data-rebuilt>
						{#if data.dirty}
							Waiting to be recalculated.
						{:else if data.rebuiltAt}
							Results recalculated <Ago ms={data.rebuiltAt} />
						{:else}
							Not calculated yet.
						{/if}
					</p>
					{#if data.reviewCount > 0}
						<a href="/profits/ledger?review=1" class="font-medium text-warn hover:underline">
							Prices needing review: <span data-review>{formatNumber(data.reviewCount)}</span>
						</a>
					{/if}
				</div>
			</div>
		</Section>

		<Section title="Facilities" id="facilities" data-facilities>
			{#snippet intro()}
				{#if data.facilities.needsInput > 0}
					<p class="font-medium text-warn" data-needs-count>
						{data.facilities.needsInput === 1
							? '1 facility needs your input.'
							: `${formatNumber(data.facilities.needsInput)} facilities need your input.`}
					</p>
				{/if}
				<p>
					The structure and rigs a job ran in decide how many materials it used. Pick what EVE could not tell.
				</p>
			{/snippet}
			{#if data.facilities.list.length}
				{#if !data.facilities.industryAvailable}
					<p class="note" data-no-industry>
						Rig data is not available yet, so rigs cannot be picked and no structure or rig bonus is applied
						for now. The structures you pick are kept for when it is.
					</p>
				{/if}
				<!-- autocomplete: Firefox would restore a picked structure on reload, without its rig fields. -->
				<form
					method="POST"
					action="?/facilities"
					autocomplete="off"
					class="card"
					data-form="facilities"
					onchange={() => (facilitiesChanged = true)}
					{@attach enhance(submit('facilities'))}
				>
					<ul class="divide-y divide-line">
						{#each facilities as f (f.facilityId)}
							<FacilityEditor
								facility={f}
								rigs={data.facilities.rigs}
								industryAvailable={data.facilities.industryAvailable}
							/>
						{/each}
					</ul>
					<!-- In reach while a long list scrolls. -->
					<div
						class={[
							'rounded-b-xl border-t border-line bg-surface px-5 py-3',
							facilities.length > 5 && 'sticky bottom-(--tabbar-h)'
						]}
					>
						{@render save('facilities', 'Save facilities')}
					</div>
				</form>
			{:else}
				<p class="card px-5 py-4 text-sm text-muted" data-no-facilities>
					No tracked jobs yet. Facilities appear here after the first jobs sync.
				</p>
			{/if}
			<details class="max-w-2xl text-sm text-muted">
				<summary class="w-fit cursor-pointer hover:text-ink">Where these come from</summary>
				<p class="mt-1">
					The materials of each reaction and manufacturing job depend on the structure it ran in and on the
					installed rigs that affect its product. The structure is looked up in EVE when one of your
					characters can dock there, and the rigs are read from the corporation assets of structures owned by
					a corporation you connected. A reaction facility in the system of your reactor settings takes its
					unknown structure and rigs from those settings; elsewhere, reaction jobs whose structure or rigs are
					not known use the ME rig of your reactor settings.
				</p>
			</details>
		</Section>
	</div>

	<div class="grid items-start gap-x-8 gap-y-10 3xl:grid-cols-2">
		<Section title="Contract prices">
			{#snippet intro()}
				<p>What each item of a contract with several item types is worth.</p>
			{/snippet}
			<form
				method="POST"
				action="?/contracts"
				class="card rows"
				data-form="contracts"
				oninput={({ target }) => {
					if (!contractErrors) return;
					const { [(target as HTMLInputElement).name]: _, ...others } = contractErrors;
					contractErrors = others;
				}}
				{@attach enhance(submit('contracts'))}
			>
				<SettingRow id="contract-hub" label="Market hub" hint="Whose prices the split uses.">
					<select
						id="contract-hub"
						name="hubId"
						bind:value={edited.contractRule.hubId}
						translate="no"
						class="field sm:w-60"
						aria-describedby="contract-hub-hint"
					>
						{#each data.hubs as hub (hub.hubId)}
							<option value={hub.hubId}>{hub.name}{hub.private ? ' (private)' : ''}</option>
						{/each}
						{#if !data.hubs.some((hub) => hub.hubId === data.settings.contractRule.hubId)}
							<option value={data.settings.contractRule.hubId}>
								{data.settings.contractRule.hubId} (unavailable)
							</option>
						{/if}
					</select>
				</SettingRow>
				<SettingRow id="contract-basis" label="Basis" hint="Buy orders, sell orders or halfway between.">
					<select
						id="contract-basis"
						name="basis"
						bind:value={edited.contractRule.basis}
						class="field sm:w-60"
						aria-describedby="contract-basis-hint"
					>
						{#each [['buy', 'Buy'], ['sell', 'Sell'], ['split', 'Split']] as [value, text] (value)}
							<option {value}>{text}</option>
						{/each}
					</select>
				</SettingRow>
				<NumberField
					row
					name="expectedPct"
					label="Expected %"
					hint="What your contracts usually pay, as a share of those prices."
					bind:value={edited.contractRule.expectedPct}
					error={contractErrors?.expectedPct}
				/>
				<NumberField
					row
					name="tolerancePct"
					label="Tolerance (percentage points)"
					hint="Contracts further off than this are flagged for review."
					bind:value={edited.contractRule.tolerancePct}
					error={contractErrors?.tolerancePct}
				/>
				{@render save('contracts', 'Save contract prices')}
			</form>
			<div class="max-w-2xl space-y-2 text-sm text-muted">
				<p data-janice>
					Contracts with a Janice link in the title: {formatNumber(data.janice.linked)}, appraisal read for {formatNumber(
						data.janice.appraised
					)}.
				</p>
				<details>
					<summary class="w-fit cursor-pointer hover:text-ink">How contracts are split</summary>
					<p class="mt-1">
						A contract with one item type gives that item its exact price. A contract with several item types
						is split by the Janice appraisal linked in its title, when there is one. Otherwise it is split by
						these reference prices, and flagged for review when the contract total is outside the expected %
						plus or minus the tolerance.
					</p>
				</details>
			</div>
		</Section>

		<div class="space-y-10">
			<Section title="Manufacturing">
				{#snippet intro()}
					<p>What your manufacturing jobs use of your output counts as used on the day the job started.</p>
				{/snippet}
				<form
					method="POST"
					action="?/manufacturing"
					class="card divide-y divide-line text-sm"
					data-form="manufacturing"
					{@attach enhance(submit('manufacturing'))}
				>
					<fieldset class="space-y-3 px-5 py-4" data-manufacturing-use>
						<legend class="title-3 float-start mb-2 w-full">How used output counts</legend>
						{#each USES as [value, title, text] (value)}
							<label class="clear-both flex cursor-pointer items-start gap-3">
								<input
									type="radio"
									name="manufacturingUse"
									{value}
									bind:group={edited.manufacturingUse}
									class="check mt-px"
								/>
								<span>
									<span class="font-medium text-ink">{title}</span>
									<span class="block text-muted">{text}</span>
								</span>
							</label>
						{/each}
					</fieldset>

					<div>
						<div class="px-5 py-4">
							<h3 class="title-3">Blueprint ME</h3>
							<p class="mt-1 max-w-2xl text-muted">
								{#if data.blueprints.length}
									Enter the material efficiency (ME) of the blueprints EVE could not read.
								{:else if hasManufacturing}
									<span data-no-blueprints>Every blueprint of your manufacturing jobs was read.</span>
								{:else}
									<span data-no-manufacturing>No manufacturing jobs are tracked yet.</span>
								{/if}
								ME is read from EVE when the blueprint can be seen, which needs the blueprint permissions included
								in Profit tracking.
							</p>
						</div>
						{#if data.blueprints.length}
							<ul class="rows border-t border-line">
								{#each data.blueprints as b (b.blueprintTypeId)}
									<li data-blueprint={b.blueprintTypeId}>
										<div class="flex min-w-0 flex-1 items-center gap-3">
											<img
												src={blueprintIconUrl(Number(b.blueprintTypeId))}
												alt=""
												width="32"
												height="32"
												loading="lazy"
												class="h-8 w-8 shrink-0 rounded"
											/>
											<div>
												<p class="font-medium text-ink" translate="no">{b.name}</p>
												<p class="text-xs text-muted">
													{b.jobs === 1 ? '1 job' : `${formatNumber(b.jobs)} jobs`} without a readable ME
												</p>
											</div>
										</div>
										<label class="flex items-center gap-2 text-muted">
											ME
											<input
												type="number"
												name="me-{b.blueprintTypeId}"
												min="0"
												max="10"
												step="1"
												required
												bind:value={
													() =>
														b.blueprintTypeId in edited.blueprintMe
															? edited.blueprintMe[b.blueprintTypeId]
															: DEFAULT_BLUEPRINT_ME,
													(me) => (edited.blueprintMe[b.blueprintTypeId] = me)
												}
												class="field w-20"
											/>
										</label>
									</li>
								{/each}
							</ul>
						{/if}
					</div>

					<div class="px-5 py-3">{@render save('manufacturing', 'Save manufacturing')}</div>
				</form>
			</Section>

			<Section title="Profits pages">
				<form
					method="POST"
					action="?/period"
					class="card rows"
					data-form="period"
					{@attach enhance(submit('period'))}
				>
					<SettingRow
						id="default-period"
						label="Default period"
						hint="The period the Overview and Jobs tabs open on."
					>
						<select
							id="default-period"
							name="defaultPeriod"
							bind:value={edited.defaultPeriod}
							class="field sm:w-40"
							aria-describedby="default-period-hint"
						>
							{#each PERIODS as [value, text] (value)}
								<option {value}>{text}</option>
							{/each}
						</select>
					</SettingRow>
					{@render save('period', 'Save period')}
				</form>
			</Section>
		</div>
	</div>
</div>
