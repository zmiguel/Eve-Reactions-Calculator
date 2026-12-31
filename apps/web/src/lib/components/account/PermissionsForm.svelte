<script lang="ts">
	import type { GrantableFeature } from '@reactions/eve';
	import { untrack, type Snippet } from 'svelte';
	import {
		FEATURE_DESCRIPTIONS,
		FEATURE_LABELS,
		FEATURE_ROLES,
		permissionsSaveAction
	} from '#lib/account/features.js';

	interface Props {
		character: { characterId: number; name: string; features: readonly GrantableFeature[] };
		/** Features the site lets users enable (`OFFERED_FEATURES`). */
		offeredFeatures: readonly GrantableFeature[];
		/** Extra buttons next to the submit button (the dialog's Cancel). */
		actions?: Snippet;
	}

	let { character, offeredFeatures, actions }: Props = $props();

	// The ticks start from the current grants; later prop changes do not reset what the user ticked.
	let checked = $state<string[]>(
		untrack(() => offeredFeatures.filter((f) => character.features.includes(f)))
	);

	const idPrefix = $derived(`permission-${character.characterId}`);
</script>

<!-- A POST (origin-checked) to the permissions page's action, which starts the EVE login. -->
<form method="POST" action={permissionsSaveAction(character.characterId)} class="text-sm">
	<p class="text-muted">
		Tick what this site may read. Every permission is read-only. The site cannot trade, move or change
		anything in game.
	</p>
	<fieldset class="mt-3 divide-y divide-line border-y border-line">
		<legend class="sr-only">Permissions of {character.name}</legend>
		{#each offeredFeatures as feature (feature)}
			<!-- The whole row toggles: the label's hit area covers it. -->
			<div class="relative flex items-start gap-3 py-3">
				<input
					id="{idPrefix}-{feature}"
					type="checkbox"
					name="features"
					value={feature}
					bind:group={checked}
					aria-describedby="{idPrefix}-{feature}-description"
					class="check relative z-10 mt-px"
				/>
				<div class="min-w-0">
					<label
						for="{idPrefix}-{feature}"
						class="block cursor-pointer font-medium text-ink before:absolute before:inset-0"
					>
						{FEATURE_LABELS[feature]}
					</label>
					<div id="{idPrefix}-{feature}-description" class="text-muted">
						<p>{FEATURE_DESCRIPTIONS[feature]}</p>
						{#if FEATURE_ROLES[feature]}
							<p class="mt-0.5 text-xs">{FEATURE_ROLES[feature]}</p>
						{/if}
					</div>
				</div>
			</div>
		{/each}
	</fieldset>
	<div class="mt-4 space-y-2 text-muted" data-permissions-note>
		<p>
			Saving takes you to the EVE Online login, which lists every permission this site asks for. Unticking a
			permission removes it from this site, and what it enabled for {character.name} is switched off.
		</p>
		<p>
			To revoke the earlier grant at EVE as well, remove this site on EVE's
			<a
				href="https://developers.eveonline.com/authorized-apps"
				target="_blank"
				rel="noopener noreferrer"
				class="link"
			>
				third-party applications page
			</a>.
		</p>
	</div>
	<!-- In the dialog the buttons stay in view while the list scrolls. -->
	<div
		class="mt-5 flex flex-wrap justify-end gap-2 in-[dialog]:sticky in-[dialog]:bottom-0 in-[dialog]:z-10 in-[dialog]:-mx-5 in-[dialog]:-mb-5 in-[dialog]:border-t in-[dialog]:border-line in-[dialog]:bg-surface in-[dialog]:px-5 in-[dialog]:py-3"
	>
		{@render actions?.()}
		<button type="submit" class="btn btn-primary">Save and log in with EVE</button>
	</div>
</form>
