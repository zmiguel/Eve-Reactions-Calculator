<script lang="ts">
	import type { Reactor } from '@reactions/engine';
	import { onMount } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import { DEFAULT_TABS, type DefaultTabs } from './links';
	import ReactionTable from './ReactionTable.svelte';
	import TabBar from './TabBar.svelte';
	import type { TierSectionData, Variant } from './types';
	import { DEFAULT_SORT, remember, remembered, type Sort } from './views';

	interface Props {
		section: TierSectionData;
		reactor: Reactor;
		/**
		 * The visitor's preferred tabs: a section opens on Using unrefined (when the setting builds chains
		 * with unrefined routes), Full chain or Reprocess when it has that tab.
		 */
		defaults?: DefaultTabs;
		/** Text a reaction's name must contain; a section without a match is hidden. */
		filter?: string;
		/** The request's cookie of picked views: a section opens on the tab picked last. */
		views?: string;
		sort?: Sort;
		class?: ClassValue;
	}

	let {
		section,
		reactor,
		defaults = DEFAULT_TABS,
		filter = '',
		views = '',
		sort = $bindable(DEFAULT_SORT),
		class: className
	}: Props = $props();

	const titleId = $props.id();
	const picked = (sent?: string) =>
		remembered(
			section.tier,
			section.tabs.map((t) => t.variant),
			sent
		);
	// svelte-ignore state_referenced_locally (the page keys sections by tier)
	let chosen = $state(picked(views));
	onMount(() => {
		chosen = picked();
	});
	const has = (variant: Variant) => section.tabs.some((t) => t.variant === variant);
	const preferred = $derived<Variant>(
		defaults.unrefined && has('unrefined')
			? 'unrefined'
			: defaults.view === 'chain' && has('chain')
				? 'chain'
				: defaults.output === 'reprocessed'
					? 'reprocessed'
					: 'single'
	);
	const priced = (variant: Variant) => section.rows.some((r) => (r[variant]?.profit ?? null) !== null);
	/** The preferred tab, unless none of its reactions has a price while another tab's do (Unrefined). */
	const opened = $derived(
		priced(preferred) ? preferred : (section.tabs.find((t) => priced(t.variant))?.variant ?? preferred)
	);
	const active = $derived(
		section.tabs.find((t) => t.variant === (chosen ?? opened))?.variant ??
			section.tabs[0]?.variant ??
			'single'
	);
	const matches = $derived(
		section.rows.filter((r) => r.name.toLowerCase().includes(filter.trim().toLowerCase()))
	);
	const found = $derived(matches.length);

	const tabs = $derived(
		section.tabs.map((t) => ({
			id: t.variant,
			label: t.label,
			count: matches.filter((r) => r[t.variant] !== null).length
		}))
	);
</script>

<section
	id={section.tier}
	class={['scroll-mt-[calc(var(--listing-top)-var(--header-h)-0.5rem)]', className]}
	aria-labelledby={titleId}
	hidden={found === 0}
>
	<!-- As high as the tab bar also without one: tables side by side start at the same height. -->
	<div
		class="mb-2 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2 [&_button]:scroll-mt-(--bar-h)"
	>
		<h2 id={titleId} class="title-2 flex items-center gap-2">
			{section.title}
			<span class="badge tone-accent tabular-nums">
				<span translate="no">{filter ? `${found} of ${section.rows.length}` : section.rows.length}</span>
				<span class="sr-only">reactions</span>
			</span>
		</h2>
		{#if section.tabs.length > 1}
			<TabBar
				{tabs}
				{active}
				label={`${section.title} view`}
				onselect={(variant) => {
					chosen = variant;
					remember(section.tier, variant);
				}}
			/>
		{/if}
	</div>
	<ReactionTable
		rows={section.rows}
		variant={active}
		{reactor}
		{defaults}
		{filter}
		bind:sort
		caption={section.title}
	/>
</section>
