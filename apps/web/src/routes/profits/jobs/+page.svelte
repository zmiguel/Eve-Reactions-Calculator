<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import JobFilters, { PERIODS, jobsHref } from '#lib/components/jobs/JobFilters.svelte';
	import JobOutputBar from '#lib/components/jobs/JobOutputBar.svelte';
	import JobTable, { ESTIMATE } from '#lib/components/jobs/JobTable.svelte';
	import { lastList } from '#lib/components/jobs/last-list.js';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Isk from '#lib/components/profits/Isk.svelte';
	import { formatNumber, formatRelative, formatUtc } from '#lib/format.js';
	import type { JobStatus } from '#lib/jobs/types.js';
	import { toFilters } from '#lib/ledger/forms.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data } = $props();

	const totals = $derived(data.totals);
	/** The period after "in the last": "30 days", "year". */
	const periodText = $derived(
		data.filters.period === '365'
			? 'year'
			: (PERIODS.find(([value]) => value === data.filters.period)?.[1] ?? '')
	);

	/** Jobs of one status among those listed. */
	const listed = (status: JobStatus) =>
		data.filters.status === null || data.filters.status === status ? data.counts[status] : 0;
	const finished = $derived(listed('finished'));
	const running = $derived(listed('running'));
	/** Without a job that ended there is no profit to add up: a dash, not a 0. */
	const ended = $derived(finished + listed('cancelled') > 0);
	const NOT_ENDED = 'counted once a job has ended';
	/** The same for jobs whose output only went into later jobs. */
	const usedUp = $derived(
		finished > 0 &&
			listed('cancelled') === 0 &&
			totals.usedQty > 0 &&
			totals.soldQty + totals.manufacturedQty + totals.unsoldQty === 0
	);
	const noProfit = $derived(!ended ? NOT_ENDED : usedUp ? 'used in your jobs, whose profit counts it' : null);

	const note = 'mt-1 text-xs text-muted';

	beforeNavigate(({ to }) => {
		if (to?.route.id !== '/profits/jobs/[jobId=integer]') return;
		const { pathname, search } = page.shallow?.url ?? page.url;
		lastList.href = pathname + search;
	});
</script>

<Seo
	title="Jobs"
	description="Your tracked EVE Online reaction jobs with what they cost and what they earned."
	path="/profits/jobs"
	noindex
/>

<PageHeader
	title="Jobs"
	intro="Every reaction job of your tracked characters and corporations, with what it cost and what its output earned."
>
	{#snippet aside()}
		<p class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted" data-state>
			<span data-rebuilt>
				{#if data.dirty}
					Waiting to be recalculated
				{:else if data.rebuiltAt}
					<span title={formatUtc(data.rebuiltAt)}>
						Results recalculated {formatRelative(data.rebuiltAt, data.now)}
					</span>
				{:else}
					Not calculated yet
				{/if}
			</span>
			{#if data.reviewCount > 0}
				<a href="/profits/ledger?review=1" class="link" data-review>
					<span data-review-count>{formatNumber(data.reviewCount)}</span>
					{data.reviewCount === 1 ? 'price needs' : 'prices need'} your review
				</a>
			{/if}
		</p>
	{/snippet}
</PageHeader>

{#if !data.hasJobs}
	<section class="card max-w-2xl space-y-3 p-6 text-sm" data-empty="no_jobs">
		<h2 class="title-2">No jobs yet</h2>
		<p>
			When you switch Profit tracking on for a character or corporation, the reaction jobs of the last 90 days
			are read, and new jobs are picked up every hour. Jobs show up here after the first sync.
		</p>
		<a href="/account/connections" class="btn">Check your connections</a>
	</section>
{:else}
	<div class="space-y-4">
		<JobFilters
			filters={data.filters}
			defaultPeriod={data.defaultPeriod}
			counts={data.counts}
			formulas={data.formulas}
			connections={data.connections}
			none={data.jobs.total === 0 && data.filters.period === 'all'}
		/>

		{#if totals.jobs > 0}
			<!-- Drawn anew with new numbers: a translated page would keep the notes of the filters before. -->
			{#key totals}
				<section class="card px-5 py-4" aria-label="Summary of these jobs" data-totals>
					<dl
						class="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4 xl:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.6fr)]"
					>
						<div>
							<dt class="label">Realized profit</dt>
							<dd class="figure mt-0.5 text-2xl" data-total="realized">
								<Isk value={noProfit ? null : totals.realizedProfit} profit missing={noProfit} />
							</dd>
							<dd class={note}>
								{#if noProfit}
									{noProfit}
								{:else if !finished}
									inputs and job costs of cancelled jobs
								{:else}
									of these jobs, whenever their output was sold{totals.manufacturedQty > 0
										? ' or used in manufacturing'
										: ''}
								{/if}
							</dd>
						</div>
						<div>
							<dt class="label">Expected profit</dt>
							<dd class="figure mt-0.5 text-2xl" data-total="expected">
								<Isk
									value={noProfit ? null : totals.expectedProfit}
									profit
									missing={noProfit}
									estimated={totals.unsoldQty > 0 ? ESTIMATE.unsold : null}
								/>
							</dd>
							{#if totals.unvalued > 0}
								<dd class="mt-1 text-xs text-warn" data-unvalued>
									{formatNumber(totals.unvalued)}
									{totals.unvalued === 1 ? 'job' : 'jobs'} left out, no market price today
								</dd>
							{:else}
								<dd class={note}>
									{#if noProfit}
										{noProfit}
									{:else if totals.unsoldQty > 0}
										if unsold output sells at today's price
									{:else}
										the same, nothing is left to sell
									{/if}
								</dd>
							{/if}
						</div>
						<div>
							<dt class="label">Total cost</dt>
							<dd class="figure mt-0.5 text-2xl" data-total="spent"><Isk value={totals.spent} /></dd>
							<dd class={note}>
								inputs at their cost and job costs{running > 0 && ended
									? `, ${formatNumber(running)} running included`
									: ''}
							</dd>
						</div>
						<div>
							<dt class="label">Jobs</dt>
							<dd class="figure mt-0.5 text-2xl" translate="no" data-total="jobs">
								{formatNumber(totals.jobs)}
							</dd>
							{#if running > 0 && ended}
								<dd class={note}>{formatNumber(running)} still running, profit not counted yet</dd>
							{/if}
						</div>
						<div class="max-xl:col-span-full">
							<dt class="label">Output</dt>
							{#if ended}
								<dd class="mt-2" data-total="output">
									<JobOutputBar
										soldQty={totals.soldQty}
										usedQty={totals.usedQty}
										manufacturedQty={totals.manufacturedQty}
										unsoldQty={totals.unsoldQty}
										size="md"
										legend
									/>
								</dd>
							{:else}
								<dd class="figure mt-0.5 text-2xl"><Isk value={null} missing={NOT_ENDED} /></dd>
								<dd class={note}>{NOT_ENDED}</dd>
							{/if}
						</div>
					</dl>
				</section>
			{/key}
		{/if}

		<JobTable data={data.jobs} now={data.now}>
			{#snippet empty()}
				<div
					class="card space-y-3 p-6 text-sm"
					data-empty={data.filters.period === 'all' ? 'filtered' : 'period'}
				>
					{#if data.filters.period !== 'all'}
						<p>
							No jobs match these filters in the last {periodText}. Running jobs always show; the others show
							by the date they ended.
						</p>
						<a href={jobsHref(data.filters, { period: 'all' }, data.defaultPeriod)} class="btn" data-show-all>
							Show jobs of every period
						</a>
					{:else}
						<p>No jobs match these filters.</p>
						<a href="/profits/jobs" class="btn" data-sveltekit-reset="false" onclick={toFilters}>
							Clear filters
						</a>
					{/if}
				</div>
			{/snippet}
		</JobTable>
	</div>
{/if}
