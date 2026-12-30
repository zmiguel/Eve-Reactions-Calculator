<script lang="ts">
	import type { Reactor } from '@reactions/engine';
	import {
		formatIsk,
		formatIskFull,
		formatNumber,
		formatPct,
		formatSlotRuns,
		toneClass
	} from '#lib/format.js';
	import BalanceBar from '#lib/components/BalanceBar.svelte';
	import CopyName from '#lib/components/CopyName.svelte';
	import { typeIconUrl } from '#lib/site.js';
	import { DEFAULT_TABS, reactionHref, tabsFor, type DefaultTabs } from './links';
	import type { RowSummary, Variant, VariantSummary } from './types';
	import { DEFAULT_SORT, remember, type Sort, type SortKey } from './views';

	interface Props {
		rows: RowSummary[];
		/**
		 * Variant to show; rows without it fall back to their full chain (Using unrefined) or buy-inputs
		 * numbers (e.g. not chainable).
		 */
		variant?: Variant;
		reactor: Reactor;
		caption?: string;
		/** The visitor's preferred tabs (links to them need no query). */
		defaults?: DefaultTabs;
		/** Show only reactions whose name contains this text. */
		filter?: string;
		/** Column and direction the visitor sorts by, on every list of the page. */
		sort?: Sort;
	}

	let {
		rows,
		variant = 'single',
		reactor,
		caption,
		defaults = DEFAULT_TABS,
		filter = '',
		sort = $bindable(DEFAULT_SORT)
	}: Props = $props();

	/**
	 * `wide`: from which width of the table the column has room; the reaction's page has every number. The
	 * margin column has no width: its bar takes what the others leave. Half of a 2560 px page is 75rem.
	 */
	const COLUMNS: { key: SortKey; label: string; hint?: string; width: string; wide?: string }[] = [
		{ key: 'name', label: 'Reaction', width: '@2xl:w-[clamp(20.5rem,20cqi,21rem)]' },
		{
			key: 'profitPerSlotDay',
			label: 'Profit / slot / day',
			hint: 'Profit per reaction slot per day',
			width: 'w-30 ps-0 @2xl:w-[max(8.5rem,10cqi)]'
		},
		{
			key: 'marginPct',
			label: 'Margin',
			hint: 'Profit as % of the output value before fees. The bar splits that value into inputs, job cost, fees with shipping, and profit. At a loss the whole bar is the cost, and the striped part is not covered by the sale.',
			width: '',
			wide: '@max-2xl:hidden'
		},
		{
			key: 'profit',
			label: 'Profit / cycle',
			hint: 'Profit of one full cycle of runs',
			width: 'w-[max(7rem,8cqi)]',
			wide: '@max-3xl:hidden'
		},
		{
			key: 'inputCost',
			label: 'Inputs + fees',
			hint: 'Inputs incl. broker fees and shipping',
			width: 'w-[max(6rem,8cqi)]',
			wide: '@max-[58rem]:hidden'
		},
		{
			key: 'jobCost',
			label: 'Job cost',
			hint: 'Installation cost incl. facility tax and SCC',
			width: 'w-[max(5.5rem,7.5cqi)]',
			wide: '@max-[58rem]:hidden'
		},
		{
			key: 'outputValue',
			label: 'Output after fees',
			hint: 'Output value after broker fee, sales tax and shipping',
			width: 'w-[max(8.5rem,8.5cqi)]',
			wide: '@max-[68rem]:hidden'
		},
		{
			key: 'runs',
			label: 'Runs',
			hint: 'Runs per cycle',
			width: 'w-[max(4.25rem,5cqi)]',
			wide: '@max-[74rem]:hidden'
		},
		{
			key: 'slots',
			label: 'Slots',
			hint: 'Optimal slots per cycle: final product + intermediates',
			width: 'w-[max(4.25rem,5cqi)]',
			wide: '@max-5xl:hidden'
		}
	];
	const wide = Object.fromEntries(COLUMNS.map((c) => [c.key, c.wide ?? ''])) as Record<SortKey, string>;

	/** The Slots column appears only for full chains computed with the optimal slot allocation. */
	const showSlots = $derived(
		(variant === 'chain' || variant === 'unrefined') && rows.some((r) => (r.unrefined ?? r.chain)?.slots)
	);
	const columns = $derived(COLUMNS.filter((c) => c.key !== 'slots' || showSlots));
	/** A row without a slot plan (single reaction) occupies one slot. */
	const numeric = (v: VariantSummary, key: Exclude<SortKey, 'name'>) =>
		key === 'slots' ? (v.slots?.total ?? 1) : v[key];

	/** A column this view does not have (Slots) does not order the rows; one the table has no room for does. */
	const [sortKey, sortDir] = $derived(
		(columns.some((c) => sort.startsWith(`${c.key}-`)) ? sort : DEFAULT_SORT).split('-') as [
			SortKey,
			'asc' | 'desc'
		]
	);

	const items = $derived(
		rows.map((row) => {
			const shown: Variant | null =
				row[variant] !== null ? variant : variant === 'unrefined' && row.chain !== null ? 'chain' : null;
			return {
				row,
				shown: shown ?? 'single',
				values: shown ? row[shown]! : row.single,
				href: reactionHref(
					reactor,
					row.slug,
					shown ?? 'single',
					tabsFor(defaults, {
						chain: row.chain !== null,
						unrefined: row.unrefined !== null,
						reprocessed: row.reprocessed !== null
					})
				)
			};
		})
	);

	/** Rank 1–3 by profit/slot/day, shown while the rows are in another order. */
	const ranks = $derived(
		new Map(
			items
				.filter((i) => i.values.profitPerSlotDay !== null)
				.sort((a, b) => b.values.profitPerSlotDay! - a.values.profitPerSlotDay!)
				.slice(0, 3)
				.map((i, index) => [i.row.blueprintTypeId, index + 1])
		)
	);

	const sorted = $derived.by(() => {
		const dir = sortDir === 'asc' ? 1 : -1;
		const key = sortKey;
		const compare = (a: (typeof items)[number], b: (typeof items)[number]) => {
			if (key === 'name') return dir * a.row.name.localeCompare(b.row.name);
			const av = numeric(a.values, key);
			const bv = numeric(b.values, key);
			if (av === null && bv === null) return 0;
			if (av === null) return 1;
			if (bv === null) return -1;
			return dir * (av - bv);
		};
		// Rows without a profit always stay at the bottom, whatever the sort.
		const priced = items.filter((i) => i.values.profit !== null).sort(compare);
		const unpriced = items.filter((i) => i.values.profit === null).sort(compare);
		return [...priced, ...unpriced];
	});

	function sortBy(key: SortKey) {
		const first = key === 'name' ? 'asc' : 'desc';
		const dir = key !== sortKey ? first : sortDir === 'asc' ? 'desc' : 'asc';
		sort = `${key}-${dir}`;
		remember('sort', sort);
	}

	const matches = (name: string) => name.toLowerCase().includes(filter.trim().toLowerCase());
	/** Reactions that cannot be priced say nothing about profit: folded away until asked for or searched. */
	const unpriced = $derived(items.filter((i) => i.values.profit === null).length);
	let showUnpriced = $state(false);

	const missingText = (name: string, { missing }: VariantSummary) =>
		missing.length === 0
			? 'Missing prices'
			: missing.length === 1 && missing[0] === name
				? 'No market price'
				: `Missing prices: ${missing.join(', ')}`;
	/** A row without the chosen view shows the numbers of another one, and says which. */
	const FALLBACK: Partial<Record<Variant, string>> = { chain: 'Full chain', single: 'Buy inputs' };
	/** Folded away by a button, so without JavaScript they show. */
	const folded = (display: 'noscript:table' | 'noscript:table-row') => ['hidden', display];
</script>

{#snippet money(value: number | null, signed: boolean)}
	<span title={formatIskFull(value)} class={value === null ? 'text-muted' : signed ? toneClass(value) : ''}>
		{formatIsk(value)}
	</span>
{/snippet}

<div class="card @container overflow-clip">
	<!-- Going back with the keyboard, a focused row stops below the sticky search bar and header. -->
	<table
		class={[
			'data-table table-fixed [&_tbody_:is(a,button)]:scroll-mt-[calc(var(--bar-h)+3.5rem)] [&_tbody_:is(th,td)]:py-0',
			unpriced === items.length && !showUnpriced && !filter && folded('noscript:table')
		]}
	>
		{#if caption}
			<caption class="sr-only">{caption}</caption>
		{/if}
		<thead>
			<tr>
				{#each columns as col (col.key)}
					<th
						scope="col"
						class={[
							'top-(--listing-top) z-10 border-b-0 bg-surface py-1 whitespace-normal shadow-[inset_0_-1px_0_var(--color-line)] [@media(min-height:30rem)]:sticky',
							col.key !== 'name' && 'num',
							col.width,
							col.wide
						]}
						aria-sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
					>
						<div class={['@container flex items-center', col.key !== 'name' && 'justify-end']}>
							{#if col.key === 'marginPct'}
								<!-- What the full length of the bars is, where they leave room beside the heading. -->
								<span class="me-auto hidden font-normal @[13rem]:inline" aria-hidden="true">
									Where the output goes
								</span>
							{/if}
							<button
								type="button"
								class={[
									'inline-flex cursor-pointer items-center gap-1 py-1 font-medium hover:text-ink pointer-coarse:min-h-11',
									col.key !== 'name' && 'flex-row-reverse text-end',
									sortKey === col.key && 'text-ink'
								]}
								title={col.hint}
								onclick={() => sortBy(col.key)}
							>
								{col.label}
								<span aria-hidden="true" class="w-2.5 text-[0.625rem] text-accent">
									{sortKey === col.key ? (sortDir === 'asc' ? '▲' : '▼') : ''}
								</span>
							</button>
						</div>
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each sorted.filter((i) => matches(i.row.name)) as item (item.row.blueprintTypeId)}
				{const v = $derived(item.values)}
				{const rank = $derived(
					sortKey === 'profitPerSlotDay' && sortDir === 'desc'
						? undefined
						: ranks.get(item.row.blueprintTypeId)
				)}
				{const priced = $derived(v.profit !== null)}
				<tr
					data-testid="reaction-row"
					class={[!filter && !priced && !showUnpriced && folded('noscript:table-row')]}
				>
					<th scope="row" class="relative pe-2">
						<div class="flex items-center">
							<!-- The whole cell opens the reaction; the copy button lies above that. -->
							<a
								href={item.href}
								class="flex min-h-9 min-w-0 items-center gap-2.5 leading-tight font-medium text-ink after:absolute after:inset-0 hover:text-accent pointer-coarse:min-h-11"
							>
								<img
									src={typeIconUrl(item.row.productTypeId)}
									width="32"
									height="32"
									loading="lazy"
									alt=""
									class="h-7 w-7 shrink-0 rounded"
								/>
								<span class="min-w-0">
									<span class="flex flex-wrap items-center gap-x-1.5 leading-5">
										<span translate="no" data-field="name">{item.row.name}</span>
										{#if rank}
											<span class="badge tone-gain py-0 select-none" aria-label={`Rank ${rank}`}>
												#{rank}
											</span>
										{/if}
									</span>
									{#if !priced}
										<span class="-mt-0.5 block text-xs font-normal text-muted">
											{missingText(item.row.name, v)}
										</span>
									{:else if v.unrefined}
										<span
											class="-mt-0.5 block text-xs leading-tight font-normal text-gain select-none"
											title="Unrefined reactions, reprocessed, build {v.unrefined.join(', ')}"
											data-unrefined
										>
											uses unrefined
										</span>
									{:else if item.shown !== variant}
										<span class="-mt-0.5 block text-xs leading-tight font-normal text-muted select-none">
											{FALLBACK[item.shown]}
										</span>
									{/if}
								</span>
							</a>
							<!-- Takes no width, so a long name keeps the whole cell. -->
							<span class="relative ms-1 flex w-0">
								<CopyName name={item.row.name} />
							</span>
						</div>
					</th>
					<td class="num" translate="no">
						{#if v.profitPerSlotDay === null}
							{@render money(null, true)}
						{:else}
							<span class="text-[0.9375rem] font-semibold">{@render money(v.profitPerSlotDay, true)}</span>
							<span class="block text-xs text-muted @2xl:hidden">{formatPct(v.marginPct)} margin</span>
						{/if}
					</td>
					<td class={['num', wide.marginPct]} translate="no">
						<span class="flex items-center justify-end">
							{#if priced}
								<BalanceBar
									output={v.outputValue + v.outputFees}
									inputs={v.inputCost - v.inputFees}
									job={v.jobCost}
									fees={v.inputFees + v.outputFees}
									class="h-2 flex-1"
								/>
							{/if}
							<span class={['min-w-17 ps-2', v.marginPct === null ? 'text-muted' : toneClass(v.marginPct)]}>
								{formatPct(v.marginPct)}
							</span>
						</span>
					</td>
					<td class={['num', wide.profit]} translate="no">{@render money(v.profit, true)}</td>
					<td class={['num', wide.inputCost]} translate="no">{@render money(v.inputCost, false)}</td>
					<td class={['num', wide.jobCost]} translate="no">{@render money(v.jobCost, false)}</td>
					<td class={['num', wide.outputValue]} translate="no">
						{@render money(priced ? v.outputValue : null, false)}
					</td>
					<td class={['num', wide.runs]} translate="no">{formatNumber(v.runs)}</td>
					{#if showSlots}
						<td
							class={['num', wide.slots]}
							title={v.slots
								? `${v.slots.lines} ${v.slots.lines === 1 ? 'line' : 'lines'}: ${v.slots.reactions
										.map((r) => `${r.name} ${formatSlotRuns(r.runsPerSlot)} runs`)
										.join(', ')}`
								: 'One reaction in one slot'}
							data-field="slots"
						>
							{v.slots ? v.slots.levels.join('+') : '1'}
						</td>
					{/if}
				</tr>
			{/each}
		</tbody>
	</table>
	{#if unpriced > 0 && !filter}
		<div
			class={[
				'border-line px-4 py-1.5 text-sm text-muted noscript:hidden',
				(unpriced < items.length || showUnpriced) && 'border-t'
			]}
		>
			<button
				type="button"
				class="link min-h-8 cursor-pointer pointer-coarse:min-h-11"
				aria-expanded={showUnpriced}
				onclick={() => (showUnpriced = !showUnpriced)}
			>
				{showUnpriced ? 'Hide' : 'Show'}
				{unpriced}
				{unpriced === 1 ? 'reaction' : 'reactions'} without a market price
			</button>
		</div>
	{/if}
</div>
