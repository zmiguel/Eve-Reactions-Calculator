<script lang="ts">
	import type { ReactionConstants, Reactor, Settings } from '@reactions/engine';
	import type { SubmitFunction } from '$app/forms';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, tick, untrack } from 'svelte';
	import { enhance } from '#lib/forms.js';
	import {
		DEFAULT_OUTPUT_OPTIONS,
		DEFAULT_VIEW_OPTIONS,
		MODE_OPTIONS,
		SLOT_ALLOCATION_OPTIONS,
		UNREFINED_IN_CHAINS_OPTIONS,
		profilePath,
		type ProfileKey,
		type SystemSummary
	} from '#lib/settings/fields.js';
	import { REACTOR_LABEL } from '#lib/site.js';
	import Confirm from '../account/Confirm.svelte';
	import Section from '../account/Section.svelte';
	import ChoiceField from './ChoiceField.svelte';
	import NumberField from './NumberField.svelte';
	import ProfileFields from './ProfileFields.svelte';

	interface Props {
		/** Initial values: the saved settings, or without JS the rejected submission after a failed save. */
		settings: Settings;
		/** The saved settings, when `settings` are not. */
		saved?: Settings;
		hubs: { hubId: string; name: string; private: boolean }[];
		/** Systems referenced by `settings`, keyed by id. */
		systems: Record<number, SystemSummary>;
		/** Field errors keyed by field name (dotted settings path). */
		errors?: Record<string, string>;
		/** System text that did not resolve on the last submission, by profile path. */
		systemText?: Record<string, string>;
		constants: ReactionConstants;
	}

	let {
		settings,
		saved = settings,
		hubs,
		systems,
		errors = {},
		systemText = {},
		constants
	}: Props = $props();

	const TABS: Reactor[] = ['composite', 'biochemical', 'hybrid'];
	// Tailwind needs literal class names: each panel shows while its tab radio is checked (works without JS).
	const PANEL_CLASS: Record<Reactor, string> = {
		composite: 'hidden group-has-[input[value=composite]:checked]/tabs:block',
		biochemical: 'hidden group-has-[input[value=biochemical]:checked]/tabs:block',
		hybrid: 'hidden group-has-[input[value=hybrid]:checked]/tabs:block'
	};
	const KEYS: ProfileKey[] = ['shared', ...TABS];

	const systemName = (id: number) => systems[id]?.name ?? String(id);

	/** What the fields start from: the form edits a copy, taken when it opens and after every save. */
	function copyOf() {
		const values = structuredClone($state.snapshot(settings)) as Settings;
		const profileOf = (key: ProfileKey) => (key === 'shared' ? values.shared : values.reactors[key]);
		const selected = {} as Record<ProfileKey, SystemSummary | null>;
		const texts = {} as Record<ProfileKey, string>;
		for (const key of KEYS) {
			const id = profileOf(key).systemId;
			const typed = systemText[profilePath(key)];
			selected[key] = typed === undefined ? (systems[id] ?? null) : null;
			texts[key] = typed ?? systemName(id);
		}
		return { values, selected, texts };
	}
	const init = untrack(copyOf);
	let draft = $state(init.values);
	let selected = $state(init.selected);
	let texts = $state(init.texts);

	/** What a save would store, as text to compare. The system counts by its name: it may be typed. */
	function content(values: Settings, nameOf: (key: ProfileKey) => string) {
		const { shared, reactors, ...rest } = values;
		const [profiles, keys] = values.mode === 'shared' ? [shared, ['shared' as const]] : [reactors, TABS];
		return JSON.stringify([rest, profiles, keys.map((key) => nameOf(key).trim().toLowerCase())]);
	}
	const edited = $derived(content(draft, (key) => texts[key]));
	const unsaved = $derived(
		edited !==
			content(saved, (key) => systemName((key === 'shared' ? saved.shared : saved.reactors[key]).systemId))
	);
	export const hasChanges = () => unsaved;
	let saving = $state(false);
	/** Page picked while a save was under way: it opens after the answer, with the new settings. */
	let next: URL | null = null;
	beforeNavigate((navigation) => {
		if (saving && (navigation.type === 'link' || navigation.type === 'popstate') && !navigation.willUnload) {
			navigation.cancel();
			const url = navigation.to?.url;
			next = url && url.pathname !== '/settings' ? url : null;
		}
		if (!unsaved || saving || navigation.shallow) return;
		// Leaving the site: `cancel` makes the browser ask.
		if (navigation.type === 'leave' || !confirm('Leave without saving your changes?')) navigation.cancel();
	});

	/** Fields changed since the last answer: what it said about them no longer counts. */
	let changed = $state<string[]>([]);
	const openErrors = $derived(
		Object.fromEntries(Object.entries(errors).filter(([name]) => !changed.includes(name)))
	);
	const invalid = $derived(Object.keys(openErrors).length > 0);
	const tabErrors = (r: Reactor) =>
		Object.keys(openErrors).filter((k) => k.startsWith(`reactors.${r}.`)).length;
	const tabWithErrors = () => TABS.find((r) => tabErrors(r) > 0);
	/** The reactor whose page led here. */
	const cameFrom = TABS.find((r) => r === page.url.searchParams.get('reactor'));
	let tab = $state(untrack(tabWithErrors) ?? cameFrom ?? 'composite');

	let enhanced = $state(false);
	let formElement: HTMLFormElement;
	let resetQuestion: Confirm;
	/** After a failed save: go to the first rejected field, it may be a screen or a tab away. */
	async function showErrors() {
		tab = tabWithErrors() ?? tab;
		await tick();
		formElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
	}
	onMount(() => {
		enhanced = true;
		void showErrors();
	});

	const submit: SubmitFunction = ({ action }) => {
		const sent = edited;
		saving = true;
		next = null;
		return async ({ result, update }) => {
			if (result.type === 'redirect') {
				// What was typed on during a save stays, and so does the page.
				const leaving = edited === sent ? next : null;
				// Replaces the address: Back leads out of the settings, however often one saved.
				await goto(leaving ?? result.location, {
					refreshAll: true,
					replace: !leaving,
					reset: edited === sent
				});
				if (leaving) return;
			} else await update();
			saving = false;
			if (result.type !== 'error') changed = [];
			if (result.type === 'failure') return showErrors();
			if (result.type !== 'redirect') return;
			const reset = action.search === '?/reset';
			if (reset) resetQuestion.close();
			// What was typed on during a save stays.
			if (reset || edited === sent) {
				({ values: draft, selected, texts } = copyOf());
				copied = copyState();
			}
		};
	};

	/** The reactor profiles while they are only a copy of the shared one; null once a player set them up. */
	const copyState = () =>
		draft.mode === 'shared' ? JSON.stringify([draft.reactors, TABS.map((r) => texts[r])]) : null;
	let copied = untrack(copyState);

	function setMode(mode: Settings['mode']) {
		if (mode === 'per_reactor' && copyState() === copied) {
			for (const r of TABS) {
				draft.reactors[r] = structuredClone($state.snapshot(draft.shared));
				selected[r] = selected.shared;
				texts[r] = texts.shared;
			}
			copied = copyState();
		}
		draft.mode = mode;
	}
</script>

<!--
	The scroll margins keep a focused field and its error clear of the sticky bars. `novalidate`: the
	browser cannot point at a field on a reactor tab that is not open; the server checks every field.
-->
<form
	method="POST"
	action="?/save"
	novalidate
	bind:this={formElement}
	{@attach enhance(submit)}
	oninput={(event) => {
		// The system is typed in one field and its error belongs to the other, its id.
		changed.push((event.target as HTMLInputElement).name.replace(/\.system$/, '.systemId'));
	}}
	class="@container/form [&_:is(input,select,button,summary)]:scroll-mt-16 [&_:is(input,select,button,summary)]:scroll-mb-24 max-sm:[&_:is(input,select,button,summary)]:scroll-mb-36"
	data-settings-form
>
	<!-- Which profiles this form shows. When the mode was switched, the server copies the shared profile to the reactors. -->
	<input type="hidden" name="editing" value={draft.mode} />

	<div class="border-y border-line py-3">
		<div class="w-fit">
			<ChoiceField
				name="mode"
				legend="Reactor profiles"
				items={MODE_OPTIONS}
				bind:value={() => draft.mode, setMode}
				hint="Separate settings start as a copy of the shared ones."
			/>
		</div>
	</div>

	<!--
		The profile (which tabs switch per reactor) beside what is the same for every reactor. With room for
		three columns the profile takes two, with room for four (2560 px screens) each half takes two.
	-->
	<div
		class="mt-6 grid gap-8 @5xl/form:grid-cols-2 @7xl/form:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] @min-[120rem]/form:grid-cols-2"
	>
		{#if draft.mode === 'shared'}
			<ProfileFields
				prefix="shared"
				bind:profile={draft.shared}
				bind:system={selected.shared}
				bind:systemText={texts.shared}
				{hubs}
				errors={openErrors}
				{constants}
				{enhanced}
			/>
		{:else}
			<div class="group/tabs" data-reactor-tabs>
				<!-- Stays under the header (not on a screen too low for it): which reactor the fields belong to. -->
				<div
					class="top-(--header-h) [@media(min-height:30rem)]:sticky z-20 -mx-1 -mt-3 mb-3 bg-page px-1 py-3"
				>
					<div role="radiogroup" aria-label="Reactor profile" class="seg flex-wrap max-sm:flex">
						{#each TABS as r (r)}
							{const count = $derived(tabErrors(r))}
							<label>
								<input type="radio" name="_tab" value={r} bind:group={tab} class="sr-only" />
								{REACTOR_LABEL[r]}
								{#if count > 0}
									<span class="badge tone-loss">{count} {count === 1 ? 'error' : 'errors'}</span>
								{/if}
							</label>
						{/each}
					</div>
				</div>
				{#each TABS as r (r)}
					<div
						class={PANEL_CLASS[r]}
						role="group"
						aria-label={`${REACTOR_LABEL[r]} reactor settings`}
						data-panel={r}
					>
						<ProfileFields
							prefix={`reactors.${r}`}
							bind:profile={draft.reactors[r]}
							bind:system={selected[r]}
							bind:systemText={texts[r]}
							{hubs}
							errors={openErrors}
							{constants}
							{enhanced}
						/>
					</div>
				{/each}
			</div>
		{/if}

		<div class="grid content-start gap-8 @min-[120rem]/form:grid-cols-2">
			<Section title="General" intro="Cycle length and which tab opens first. The same for every reactor.">
				<div class="card rows">
					<NumberField
						row
						name="cycleDays"
						label="Cycle days"
						hint="One round of jobs. Every job gets as many runs as fit in it."
						bind:value={draft.cycleDays}
						error={openErrors.cycleDays}
					/>
					<ChoiceField
						name="defaultView"
						legend="Open reactions on"
						items={DEFAULT_VIEW_OPTIONS}
						bind:value={draft.defaultView}
						hint="Tab shown first on reaction lists and pages that have a full chain."
						error={openErrors.defaultView}
						data-default-view
					/>
					<ChoiceField
						name="defaultOutput"
						legend="Open reprocessable reactions on"
						items={DEFAULT_OUTPUT_OPTIONS}
						bind:value={draft.defaultOutput}
						hint="Tab shown first for unrefined products and Prismaticite formulas."
						error={openErrors.defaultOutput}
						data-default-output
					/>
				</div>
			</Section>
			<Section title="Chains and reprocessing" intro="How full chains are built. The same for every reactor.">
				<div class="card rows @container">
					<fieldset class="min-w-0" data-slot-allocation>
						<!-- Floated, a legend is an ordinary flex item instead of sitting on the row's top border. -->
						<legend class="float-start basis-full text-sm font-medium text-ink">Chain slot allocation</legend>
						<div class="grid gap-x-8 gap-y-3 @xl:grid-cols-2">
							{#each SLOT_ALLOCATION_OPTIONS as option (option.value)}
								<label class="flex cursor-pointer items-start gap-2.5">
									<input
										type="radio"
										name="slotAllocation"
										value={option.value}
										bind:group={draft.slotAllocation}
										class="check mt-px"
									/>
									<span class="text-sm text-ink">
										{option.name}
										<span class="mt-0.5 block text-xs text-muted">{option.hint}</span>
									</span>
								</label>
							{/each}
						</div>
						{#if openErrors.slotAllocation}
							<p class="text-xs text-loss">{openErrors.slotAllocation}</p>
						{/if}
					</fieldset>
					<NumberField
						row
						name="maxParallelLines"
						label="Max parallel lines"
						hint="Optimal slots tries 1 to this many parallel lines per chain and keeps the highest profit per slot-day. More lines can add a few percent but need more slots."
						bind:value={draft.maxParallelLines}
						error={openErrors.maxParallelLines}
					/>
					<ChoiceField
						name="unrefinedInChains"
						legend="Unrefined reactions in chains"
						items={UNREFINED_IN_CHAINS_OPTIONS}
						bind:value={draft.unrefinedInChains}
						error={openErrors.unrefinedInChains}
						data-unrefined-in-chains
					>
						{#snippet hint()}
							<p>
								Never means full chains use the regular reactions. When better means an intermediate is built
								with its unrefined reaction and reprocessed where that raises the chain's profit/slot/day.
							</p>
							<details class="mt-1">
								<summary class="cursor-pointer hover:text-ink">Where this counts</summary>
								<p class="mt-1">
									Used where no tab is picked, on the home page, the planner and the API's best view. When
									better also opens reaction lists and pages on Using unrefined. Full chain always shows the
									regular reactions, so the two can be compared.
								</p>
							</details>
						{/snippet}
					</ChoiceField>
					<div class="grid grid-cols-2 items-start gap-4 @md:grid-cols-3">
						<NumberField
							name="reprocessing.unrefinedYieldPct"
							label="Unrefined yield %"
							hint="Your reprocessing yield for unrefined products."
							bind:value={draft.reprocessing.unrefinedYieldPct}
							error={openErrors['reprocessing.unrefinedYieldPct']}
						/>
						<NumberField
							name="reprocessing.prismaticiteYieldPct"
							label="Prismaticite yield %"
							hint="Your reprocessing yield for Prismaticite."
							bind:value={draft.reprocessing.prismaticiteYieldPct}
							error={openErrors['reprocessing.prismaticiteYieldPct']}
						/>
						<NumberField
							name="reprocessing.prismaticiteRollPct"
							label="Prismaticite roll %"
							hint="Its outputs vary: 0 counts the minimum quantity, 100 the maximum."
							bind:value={draft.reprocessing.prismaticiteRollPct}
							error={openErrors['reprocessing.prismaticiteRollPct']}
						/>
					</div>
				</div>
			</Section>
		</div>
	</div>

	<div
		class="bottom-(--tabbar-h) z-20 [&_:is(button,summary)]:-scroll-m-4! [@media(min-height:30rem)]:sticky -mx-4 mt-8 flex flex-wrap items-center gap-3 border-t border-line bg-page px-4 py-3 sm:mx-0 sm:px-0"
	>
		{#if invalid}
			<p role="alert" class="text-sm text-loss max-sm:basis-full">
				Some values are invalid, so nothing was saved. Fix the highlighted fields.
			</p>
		{/if}
		<button type="submit" class="btn btn-primary sm:-order-1" disabled={saving}>
			{saving ? 'Saving…' : 'Save settings'}
		</button>
		<!-- Takes the room that is left, so the reset stands apart from Save. -->
		<p role="status" class="min-w-0 flex-1 text-sm text-warn max-sm:text-xs" data-unsaved>
			{#if unsaved && !saving && !invalid}<span>Unsaved changes</span>{/if}
		</p>
		<div class="-me-2.5">
			<Confirm
				bind:this={resetQuestion}
				up
				label="Reset to defaults…"
				warning="Set everything back to the defaults? Your own values are lost."
			>
				<button type="submit" formaction="?/reset" disabled={saving} class="btn btn-danger-fill">
					Yes, reset
				</button>
			</Confirm>
		</div>
	</div>
</form>
