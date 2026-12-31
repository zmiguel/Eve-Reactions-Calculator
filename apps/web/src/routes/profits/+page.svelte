<script lang="ts">
	import PageHeader from '#lib/components/PageHeader.svelte';
	import AttentionBar from '#lib/components/profits/overview/AttentionBar.svelte';
	import KpiCards from '#lib/components/profits/overview/KpiCards.svelte';
	import OverviewCharts from '#lib/components/profits/overview/OverviewCharts.svelte';
	import PeriodSwitch, { inPeriod, periodWords } from '#lib/components/profits/overview/PeriodSwitch.svelte';
	import ProfitTimeline from '#lib/components/profits/overview/ProfitTimeline.svelte';
	import ReactionsChart from '#lib/components/profits/overview/ReactionsChart.svelte';
	import ReactionsTable from '#lib/components/profits/overview/ReactionsTable.svelte';
	import RunningTable from '#lib/components/profits/overview/RunningTable.svelte';
	import SalesTable from '#lib/components/profits/overview/SalesTable.svelte';
	import UnsoldTable from '#lib/components/profits/overview/UnsoldTable.svelte';
	import { formatNumber, formatRelative, formatUtc } from '#lib/format.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data } = $props();
</script>

{#snippet heading(key: string, title: string, text: string)}
	<div>
		<h2 id="{key}-heading" class="title-2">{title}</h2>
		<!-- A new element with a new text: a translated page would keep the old one. -->
		{#key text}<p class="mt-0.5 text-sm text-muted">{text}</p>{/key}
	</div>
{/snippet}

<Seo
	title="Profits"
	description="Profit of your EVE Online reaction jobs, trades and contracts."
	path="/profits"
	noindex
/>

{#if data.overview}
	{const o = $derived(data.overview)}
	<PageHeader title="Profits">
		{#snippet intro()}
			<span data-recalculated>
				{#if o.dirty}
					Waiting to be recalculated
				{:else if o.rebuiltAt}
					Results recalculated <span title={formatUtc(o.rebuiltAt)}>
						{formatRelative(o.rebuiltAt, o.now)}
					</span>
				{:else}
					Not calculated yet
				{/if}
			</span>
		{/snippet}
		{#snippet aside()}
			<PeriodSwitch period={o.period} defaultPeriod={o.defaultPeriod} />
		{/snippet}
	</PageHeader>

	<!-- What is true now, then what happened in the period. -->
	<div class="space-y-10">
		<div class="space-y-4">
			<AttentionBar items={o.attention} />
			<section aria-labelledby="kpis-heading">
				{#key o.period}
					<h2 id="kpis-heading" class="sr-only">Summary of {periodWords(o.period)}</h2>
				{/key}
				<KpiCards kpis={o.kpis} period={o.period}>
					{#snippet chart()}
						<ProfitTimeline charts={o.charts} class="border-line p-5 max-lg:border-t lg:border-s" />
					{/snippet}
				</KpiCards>
			</section>
		</div>

		<!-- Two sections side by side where each keeps the width of a table; three on ultra-wide screens. -->
		<div class="grid items-start gap-x-4 gap-y-10 xl:grid-cols-2 min-[210rem]:grid-cols-3">
			<section class="min-w-0 space-y-3" aria-labelledby="running-heading">
				{@render heading(
					'running',
					'Running jobs',
					o.running.total > 0
						? `${formatNumber(o.running.total)} now, the first to end on top.`
						: 'What your reactors are working on.'
				)}
				<RunningTable data={o.running} now={o.now} />
			</section>
			<section class="min-w-0 space-y-3" aria-labelledby="unsold-heading">
				{@render heading(
					'unsold',
					'Unsold output',
					'What your jobs made that you still hold, whenever it was made.'
				)}
				<UnsoldTable data={o.unsold} />
			</section>
			<section
				class="min-w-0 space-y-3 xl:col-span-2 min-[210rem]:order-2"
				aria-labelledby="reactions-heading"
			>
				{@render heading(
					'reactions',
					'Reactions',
					`Jobs that ended ${inPeriod(o.period)}, by formula, the most expected profit first.`
				)}
				{#if o.reactions.total > 0}
					<div class="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
						<div class="min-w-0">
							<ReactionsTable data={o.reactions} period={o.period} defaultPeriod={o.defaultPeriod} />
						</div>
						<ReactionsChart charts={o.charts} />
					</div>
				{:else}
					<ReactionsTable data={o.reactions} period={o.period} defaultPeriod={o.defaultPeriod} />
				{/if}
			</section>
			<section class="min-w-0 space-y-3 min-[210rem]:order-3" aria-labelledby="charts-heading">
				{@render heading(
					'charts',
					'Income and costs',
					`What came in and what you paid ${inPeriod(o.period)}.`
				)}
				<OverviewCharts charts={o.charts} />
			</section>
			<section class="min-w-0 space-y-3 min-[210rem]:order-1" aria-labelledby="sales-heading">
				{@render heading('sales', 'Recent sales', `Everything you sold ${inPeriod(o.period)}, newest first.`)}
				<SalesTable data={o.sales} now={o.now} />
			</section>
		</div>

		<details class="text-sm text-muted">
			<summary class="w-fit cursor-pointer py-1 hover:text-ink pointer-coarse:py-3">
				How these numbers work
			</summary>
			<ul class="mt-1 max-w-prose list-disc space-y-2 ps-5">
				<li>
					<strong class="font-medium text-ink">Realized profit</strong> counts what your jobs made and you
					sold: the sale price after tax and broker fees minus what those units cost you, on the day of the
					sale. Output your manufacturing jobs used counts on the day the manufacturing job started, at its
					buy value or at what it cost you (your choice in
					<a href="/account/tracking" class="link"> Profit tracking settings </a>). A cancelled job counts as
					a loss of its inputs and job cost on the day it ended.
				</li>
				<li>
					<strong class="font-medium text-ink">Expected profit</strong> adds the output you still hold, valued at
					today's market price with your calculator settings. Output used by your later jobs is counted by those
					jobs.
				</li>
				<li>
					What a unit cost you comes from your batches, oldest first. It is the price of the purchase,
					contract or job the unit came from, plus the job cost for what your jobs made.
				</li>
				<li>
					When no purchase was recorded for a job's inputs (for example items bought before tracking started),
					they are valued at their buy price when the job started. These are estimates and are marked as such.
				</li>
				<li>
					You can correct any price on the <a href="/profits/ledger" class="link"> Ledger tab </a>; the
					results are recalculated afterwards.
				</li>
			</ul>
		</details>
	</div>
{/if}
