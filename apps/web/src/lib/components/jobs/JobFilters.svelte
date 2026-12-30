<script lang="ts" module>
	import type { JobFilters, JobPeriod, JobSort } from '#lib/jobs/types.js';

	export const PERIODS: readonly [JobPeriod, string][] = [
		['7', '7 days'],
		['30', '30 days'],
		['90', '90 days'],
		['365', '1 year'],
		['all', 'All time']
	];

	export const SORTS: readonly [JobSort, string][] = [
		['newest', 'Newest'],
		['profit_desc', 'Most profitable'],
		['profit_asc', 'Least profitable'],
		['spent', 'Highest total cost'],
		['ending', 'Ending soonest']
	];

	/**
	 * `/profits/jobs` with `filters` as the query string (defaults left out, `defaultPeriod` being the
	 * user's default period; the table goes back to page 1). `overrides` change single filters, e.g. the
	 * "show all periods" link of the empty state.
	 */
	export function jobsHref(
		filters: JobFilters,
		overrides: Partial<JobFilters> = {},
		defaultPeriod: JobPeriod = '30'
	): string {
		const f = { ...filters, ...overrides };
		const params: [string, string][] = [];
		if (f.status) params.push(['status', f.status]);
		if (f.period !== defaultPeriod) params.push(['period', f.period]);
		if (f.formula !== null) params.push(['reaction', String(f.formula)]);
		if (f.connection !== null) params.push(['connection', String(f.connection)]);
		if (f.sort !== 'newest') params.push(['sort', f.sort]);
		const query = params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
		return query ? `/profits/jobs?${query}` : '/profits/jobs';
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import type { JobConnectionOption, JobFormula, JobStatus, JobStatusCounts } from '#lib/jobs/types.js';
	import { formatNumber } from '#lib/format.js';
	import { toFilters } from '#lib/ledger/forms.js';
	import { reactionName } from './name.js';

	interface Props {
		filters: JobFilters;
		/** The user's default period (left out of the URL). */
		defaultPeriod?: JobPeriod;
		counts: JobStatusCounts;
		formulas: JobFormula[];
		connections: JobConnectionOption[];
		/** The empty table has a "Clear filters" of its own. */
		none?: boolean;
	}

	let { filters, defaultPeriod = '30', counts, formulas, connections, none = false }: Props = $props();

	/** With JS the form applies itself on every change and the Filter button is hidden. */
	let live = $state(false);
	onMount(() => {
		live = true;
	});

	const STATUSES: readonly [JobStatus | '', string][] = [
		['', 'All'],
		['running', 'Running'],
		['finished', 'Finished'],
		['cancelled', 'Cancelled']
	];

	function apply(event: Event) {
		const form = event.currentTarget as HTMLFormElement;
		const data = new FormData(form);
		const value = (name: string) => {
			const v = data.get(name);
			return typeof v === 'string' && v !== '' ? v : null;
		};
		void goto(
			jobsHref(
				{
					status: value('status') as JobStatus | null,
					period: (value('period') ?? defaultPeriod) as JobPeriod,
					formula: value('reaction') === null ? null : Number(value('reaction')),
					connection: value('connection') === null ? null : Number(value('connection')),
					sort: (value('sort') ?? 'newest') as JobSort
				},
				{},
				defaultPeriod
			),
			{ reset: false }
		);
	}

	const filtered = $derived(jobsHref(filters, {}, defaultPeriod) !== '/profits/jobs');
	const connectionChoice = $derived(connections.length > 1 || filters.connection !== null);
	const label = 'label min-w-0 space-y-1';
	/** As high as the segmented control beside them, and as the filters of the ledger. */
	const HEIGHT = 'min-h-9 pointer-coarse:min-h-12';
	const field = `field field-sm ${HEIGHT}`;
</script>

<form
	method="GET"
	action="/profits/jobs"
	class="flex flex-wrap items-end gap-x-4 gap-y-3"
	onchange={apply}
	onsubmit={(e) => {
		e.preventDefault();
		apply(e);
	}}
	data-filters
>
	<fieldset class="min-w-0 max-sm:w-full">
		<legend class="label mb-1">Status</legend>
		<div class="seg max-sm:flex" data-status-filter>
			{#each STATUSES as [value, text] (value)}
				<label class="max-sm:px-2!" data-status-option={value || 'all'}>
					<input
						type="radio"
						name="status"
						{value}
						checked={(filters.status ?? '') === value}
						class="sr-only"
					/>
					{text}
					<span class="text-xs tabular-nums" translate="no" data-count>
						{formatNumber(counts[(value || 'all') as keyof JobStatusCounts])}
					</span>
				</label>
			{/each}
		</div>
	</fieldset>
	<!-- The value on the select, not `selected` on an option: it follows "Clear filters" and Back. -->
	<div class="grid grid-cols-2 gap-x-4 gap-y-3 max-sm:w-full sm:flex sm:flex-wrap">
		<label class={label}>
			<span class="block">Period</span>
			<select name="period" class={field} value={filters.period}>
				{#each PERIODS as [value, text] (value)}
					<option {value}>{text}</option>
				{/each}
			</select>
		</label>
		<label class={label}>
			<span class="block">Sort</span>
			<select name="sort" class={field} value={filters.sort}>
				{#each SORTS as [value, text] (value)}
					<option {value}>{text}</option>
				{/each}
			</select>
		</label>
		<label class={[label, 'sm:max-w-56', !connectionChoice && 'max-sm:col-span-2']}>
			<span class="block">Reaction</span>
			<select name="reaction" class={field} value={String(filters.formula ?? '')}>
				<option value="">All reactions</option>
				{#each formulas as f (f.blueprintTypeId)}
					<option value={String(f.blueprintTypeId)} translate="no">{reactionName(f.name)}</option>
				{/each}
			</select>
		</label>
		{#if connectionChoice}
			<label class={[label, 'sm:max-w-56']}>
				<span class="block">Connection</span>
				<select name="connection" class={field} value={String(filters.connection ?? '')}>
					<option value="">All connections</option>
					{#each connections as c (c.sourceId)}
						<option value={String(c.sourceId)} translate="no">{c.name}</option>
					{/each}
				</select>
			</label>
		{/if}
	</div>
	{#if !live}<button type="submit" class="btn" data-filter-submit>Filter</button>{/if}
	{#if filtered && !none}
		<!-- The link goes away with the filters: the focus stays among them, not at the top of the page. -->
		<a
			href="/profits/jobs"
			class="btn btn-sm {HEIGHT}"
			data-sveltekit-reset="false"
			onclick={toFilters}
			data-clear
		>
			Clear filters
		</a>
	{/if}
</form>
