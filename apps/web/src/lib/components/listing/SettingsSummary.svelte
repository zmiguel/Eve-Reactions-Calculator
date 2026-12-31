<script lang="ts">
	import { page } from '$app/state';
	import { CogOutline } from 'flowbite-svelte-icons';
	import { formatPct } from '#lib/format.js';
	import type { SettingsSummaryData } from './types';

	interface Props {
		settings: SettingsSummaryData;
		/** Profile warnings, e.g. `HUB_UNAVAILABLE`, `COST_INDEX_MISSING`. */
		warnings?: string[];
	}

	let { settings, warnings = [] }: Props = $props();

	const STRUCTURE: Record<SettingsSummaryData['structure'], string> = {
		athanor: 'Athanor',
		tatara: 'Tatara'
	};
	const RIG: Record<SettingsSummaryData['meRig'], string> = { none: 'No', t1: 'T1', t2: 'T2' };
	const METHOD: Record<SettingsSummaryData['inputMethod'] | SettingsSummaryData['outputMethod'], string> = {
		buy_order: 'buy orders',
		sell_order: 'sell orders',
		instant: 'instant',
		contract: 'contract'
	};

	const warningText = $derived(
		warnings.map((w) =>
			w === 'HUB_UNAVAILABLE'
				? 'A market hub in your settings is not available to you, so Jita 4-4 prices are used instead.'
				: w === 'COST_INDEX_MISSING'
					? `No reaction cost index is known for ${settings.systemName}, so job costs assume 0%.`
					: w
		)
	);
</script>

<div class="space-y-3">
	<a
		href={page.params.reactor ? `/settings?reactor=${page.params.reactor}` : '/settings'}
		class="group flex w-fit flex-wrap items-center gap-x-4 gap-y-0.5 text-sm text-ink-2 xl:justify-end"
		title="Change your settings"
	>
		<span class="flex items-center gap-1.5 font-medium text-ink">
			<CogOutline class="h-4 w-4 text-accent" />{STRUCTURE[settings.structure]}
		</span>
		<span>{RIG[settings.meRig]} ME / {RIG[settings.teRig]} TE rigs</span>
		<span>{settings.systemName} ({settings.securityBand})</span>
		<span class="tabular-nums">
			<span class="text-muted">Cost index</span>
			{formatPct(settings.costIndex * 100, 2)}{settings.costIndexOverridden ? ' (override)' : ''}
		</span>
		<span><span class="text-muted">Inputs:</span> {settings.inputHub} {METHOD[settings.inputMethod]}</span>
		<span><span class="text-muted">Outputs:</span> {settings.outputHub} {METHOD[settings.outputMethod]}</span>
		<span class="font-medium text-accent group-hover:underline">Edit</span>
	</a>
	{#each warningText as text (text)}
		<p role="alert" class="note tone-warn">{text}</p>
	{/each}
</div>
