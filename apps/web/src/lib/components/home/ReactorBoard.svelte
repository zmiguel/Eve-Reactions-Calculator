<script lang="ts">
	import { onMount } from 'svelte';
	import { formatIsk, formatIskFull, formatNumber, toneClass } from '#lib/format.js';
	import { DEFAULT_TABS, reactionHref, tabsFor, type DefaultTabs } from '#lib/components/listing/links.js';
	import TabBar from '#lib/components/listing/TabBar.svelte';
	import { remember, remembered } from '#lib/components/listing/views.js';
	import { REACTOR_LABEL, typeIconUrl } from '#lib/site.js';
	import type { BuildItem, BuildView, ReactorBoard } from './types';

	interface Props {
		board: ReactorBoard;
		/** Products shown when the reactor name does not say it, e.g. `Polymers`. */
		subtitle?: string;
		/** Days the averages cover; `0` without price history. */
		days: number;
		maxSharePct: number;
		/** The visitor's preferred tabs: the board opens on its view, links to it need no query. */
		defaults?: DefaultTabs;
		/** The request's cookie of picked views: a board opens on the one picked last. */
		views?: string;
	}

	let { board, subtitle, days, maxSharePct, defaults = DEFAULT_TABS, views = '' }: Props = $props();

	const VIEW_LABEL: Record<BuildView, string> = { single: 'Buy inputs', chain: 'Full chain' };

	const viewKey = $derived(`home-${board.reactor}`);
	// svelte-ignore state_referenced_locally (the page keys boards by reactor)
	let picked = $state(remembered<BuildView>(viewKey, ['single', 'chain'], views));
	onMount(() => {
		picked = remembered<BuildView>(viewKey, ['single', 'chain']);
	});
	const view = $derived<BuildView>(board.chain ? (picked ?? defaults.view) : 'single');
	const list = $derived(view === 'chain' && board.chain ? board.chain : board.single);

	const href = (item: BuildItem) =>
		reactionHref(
			board.reactor,
			item.slug,
			item.unrefined ? 'unrefined' : item.variant,
			tabsFor(defaults, { chain: item.chainable, unrefined: item.unrefinable, reprocessed: false })
		);

	const marketTitle = (item: BuildItem) =>
		item.volume === null
			? 'No trade statistics for this region yet'
			: `One slot makes ${formatNumber(item.perSlotDay)} units per day; the region trades ${formatNumber(item.volume)} per day`;
</script>

<div class="card @container overflow-hidden" data-board={board.reactor}>
	<div class="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2">
		<div>
			<h3 class="title-3">
				<a
					href="/{board.reactor}"
					class="link pointer-coarse:py-3.5"
					title="All {REACTOR_LABEL[board.reactor].toLowerCase()} reactions"
				>
					{REACTOR_LABEL[board.reactor]}
				</a>
			</h3>
			{#if subtitle}<p class="text-xs text-muted">{subtitle}</p>{/if}
		</div>
		{#if board.chain}
			<TabBar
				tabs={[
					{ id: 'single', label: VIEW_LABEL.single },
					{ id: 'chain', label: VIEW_LABEL.chain }
				]}
				active={view}
				label={`${REACTOR_LABEL[board.reactor]} view`}
				onselect={(id) => {
					picked = id;
					remember(viewKey, id);
				}}
			/>
		{/if}
	</div>
	<div class="border-t border-line text-sm">
		{#if days === 0}
			<p class="p-4 text-muted">No daily price history yet.</p>
		{:else if list.items.length === 0}
			<p class="p-4 text-muted">No product was profitable on most of the last {days} days.</p>
		{:else}
			<!-- Named for the eye only: in a row's link each figure would be read without its column. -->
			<p class="flex gap-3 border-b border-line px-4 py-2 text-xs text-muted" aria-hidden="true">
				<span class="flex-1">Product</span>
				<span class="hidden w-32 @[38rem]:block">Days, market</span>
				<span class="min-w-20 text-end">Avg / slot / day</span>
				<span class="hidden w-16 text-end @md:block">Now</span>
			</p>
			<ol class="divide-y divide-line">
				<!-- New rows for each view: a browser's translation keeps the old words of a changed one. -->
				{#each list.items as item, i (view + item.blueprintTypeId)}
					<li data-testid="board-row">
						<a
							href={href(item)}
							class={[
								'group flex items-center gap-3 px-4 hover:bg-raised/80 focus-visible:-outline-offset-2',
								i === 0 ? 'py-3.5' : 'py-2'
							]}
						>
							<img
								src={typeIconUrl(item.productTypeId, 64)}
								width="64"
								height="64"
								loading="lazy"
								alt=""
								class="h-8 w-8 shrink-0 rounded-md"
							/>
							<!-- In a wide board the days and the market stand between the name and the profit. -->
							<span class="min-w-0 flex-1 @[38rem]:flex @[38rem]:items-center @[38rem]:gap-3">
								<span
									class={[
										'block min-w-0 flex-1 font-medium text-ink group-hover:text-accent',
										i === 0 && 'text-[0.9375rem]'
									]}
									translate="no"
									data-field="name"
								>
									{item.name}
								</span>
								<span class="block text-xs text-muted tabular-nums @[38rem]:w-32">
									{#if item.variant !== view}{`${VIEW_LABEL[item.variant]} · `}{/if}<span
										title="Days with a profit out of the days with complete prices"
										data-field="days"
									>
										{item.profitableDays}/{item.days} days
									</span>
									<span class="@[38rem]:hidden">·</span>
									<span class="@[38rem]:block" title={marketTitle(item)} data-field="market">
										{item.slots === null
											? 'market n/a'
											: `room for ${formatNumber(item.slots)} slot${item.slots === 1 ? '' : 's'}`}
									</span>
								</span>
							</span>
							<span
								class="min-w-20 text-end whitespace-nowrap tabular-nums @md:flex @md:items-baseline @md:gap-3"
							>
								<span
									class={[
										'block text-gain @md:min-w-20',
										i === 0 ? 'figure text-xl text-gain!' : 'text-[0.9375rem] font-semibold'
									]}
									title={formatIskFull(item.average)}
									translate="no"
									data-field="average"
								>
									{formatIsk(item.average)}
								</span>
								<span
									class="block text-xs text-muted @md:min-w-16 @md:text-sm"
									title={`At current prices: ${formatIskFull(item.now)}`}
								>
									<span class="@md:sr-only">now</span>
									<span class={toneClass(item.now)} translate="no" data-field="now">
										{formatIsk(item.now)}
									</span>
								</span>
							</span>
						</a>
					</li>
				{/each}
			</ol>
		{/if}
		{#if days > 0 && list.thin > 0}
			<p class="border-t border-line px-4 py-2.5 text-xs text-muted" data-thin-note>
				{list.thin} more {list.thin === 1 ? 'is' : 'are'} profitable, but one slot would sell over {maxSharePct}%
				of the region's daily volume.
			</p>
		{/if}
	</div>
</div>
