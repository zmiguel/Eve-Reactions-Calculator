<script lang="ts" module>
	/** Tooltips of the estimated markers, shared with the job page. */
	export const ESTIMATE = {
		inputs:
			'Includes a market estimate. No purchase was found for some inputs, so they are valued at their market price when the job started.',
		unsold: "Unsold output is valued at today's market price with your settings.",
		running:
			"An estimate. The output this job will make, at today's market price with your settings, minus its costs."
	} as const;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import Isk from '#lib/components/profits/Isk.svelte';
	import NameCell from '#lib/components/profits/overview/NameCell.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import { formatIsk, formatIskFull, formatNumber, formatPct, formatUtc, toneClass } from '#lib/format.js';
	import { PASSED_ON, passedOn } from '#lib/jobs/passed-on.js';
	import type { JobRow } from '#lib/jobs/types.js';
	import type { Paged } from '#lib/paging.js';
	import { blueprintIconUrl } from '#lib/site.js';
	import JobMarks from './JobMarks.svelte';
	import JobOutputBar from './JobOutputBar.svelte';
	import JobStatusPill from './JobStatusPill.svelte';
	import { reactionName } from './name.js';

	interface Props {
		data: Paged<JobRow>;
		/** Time of the load (relative dates). */
		now: number;
		/** Shown instead of the table when no job matches. */
		empty?: Snippet;
	}

	let { data, now, empty }: Props = $props();

	/** Facts with a column of their own where the table is wide, else a line under the name. */
	const FACT = '@max-[100rem]:hidden';
	/** Dates and the parts of the cost (else tooltips), on ultra-wide screens. */
	const WIDE = '@max-[160rem]:hidden';
	const NO_INPUTS = 'Inputs are not calculated yet. Waiting for the results to be recalculated.';
	const NOT_SOLD = 'Still running. The realized profit is known once its output is sold.';
	const NO_OUTPUT = {
		running: 'Still running. The output is known once the results are recalculated.',
		cancelled: 'Cancelled. The inputs and the job cost are lost and there is no output.',
		finished: 'Waiting for the results to be recalculated.'
	} as const;
</script>

<PagedTable {data} param="page" endpoint="/profits/data/jobs" label="Jobs" noun="jobs" {empty}>
	{#snippet head()}
		<tr>
			<th>Job</th>
			<th class="num {FACT}">Runs</th>
			<th class={FACT}>Owner</th>
			<th class={FACT}>Facility</th>
			<th>Status</th>
			<th class={WIDE}>Start</th>
			<th class={WIDE}>End</th>
			<th class="num {WIDE}">Inputs</th>
			<th class="num {WIDE}">Job cost</th>
			<th class="num max-md:hidden">Cost</th>
			<th class="max-lg:hidden">Output</th>
			<th class="num max-sm:hidden">Realized</th>
			<th class="num">Expected</th>
			<th class="num @max-7xl:hidden" title="Return on investment: expected profit as a share of the cost">
				ROI
			</th>
		</tr>
	{/snippet}
	{#snippet row(job: JobRow)}
		{const cost = $derived(job.inputCost === null ? null : job.inputCost + (job.jobCost ?? 0))}
		<!-- Its profits of 0 would read as a job that earned nothing. -->
		{const usedUp = $derived(passedOn(job))}
		<tr data-job={job.jobId}>
			<th scope="row">
				<span class="flex gap-x-2 gap-y-1 max-sm:flex-col sm:items-center">
					<NameCell
						href="/profits/jobs/{job.jobId}"
						icon={blueprintIconUrl(job.formula.blueprintTypeId)}
						name={reactionName(job.formula.name)}
						data-job-link
					>
						<span class="@min-[100rem]:hidden" data-job-facts>
							{formatNumber(job.runs)}
							{job.runs === 1 ? 'run' : 'runs'} · {job.owner}
							<span class="max-sm:hidden">· {job.facility}</span>
							{#if cost !== null}
								<span class="block md:hidden">cost {formatIsk(cost)}</span>
							{/if}
						</span>
					</NameCell>
					<JobMarks marks={job.marks} />
				</span>
			</th>
			<td class="num {FACT}">{formatNumber(job.runs)}</td>
			<td class={FACT} translate="no">{job.owner}</td>
			<td class={FACT} translate="no">{job.facility}</td>
			<td class="w-24 sm:w-56 @min-[100rem]:w-80">
				<JobStatusPill status={job.status} startDate={job.startDate} endDate={job.endDate} {now} />
			</td>
			<td class="whitespace-nowrap {WIDE}">{formatUtc(job.startDate)}</td>
			<td class="whitespace-nowrap {WIDE}">{formatUtc(job.endDate)}</td>
			<td class="num {WIDE}"><Isk value={job.inputCost} missing={NO_INPUTS} /></td>
			<td class="num {WIDE}"><Isk value={job.jobCost} /></td>
			<td
				class="num max-md:hidden"
				title={job.inputCost === null
					? undefined
					: `Inputs ${formatIskFull(job.inputCost)} + job cost ${formatIskFull(job.jobCost ?? 0)}`}
				data-cost
			>
				<Isk
					value={cost}
					missing={NO_INPUTS}
					estimated={job.marks.includes('market_fallback') ? ESTIMATE.inputs : null}
				/>
			</td>
			<td class="w-44 max-lg:hidden @min-[100rem]:w-64" data-output>
				{#if job.output}
					<div
						class="@min-[100rem]:flex @min-[100rem]:items-center @min-[100rem]:gap-2 @min-[100rem]:*:last:flex-1"
					>
						<span class="mb-1 block text-xs text-muted @min-[100rem]:mb-0 @min-[100rem]:min-w-24">
							{formatNumber(job.output.quantity)} units
						</span>
						<JobOutputBar
							soldQty={job.output.soldQty}
							usedQty={job.output.usedQty}
							manufacturedQty={job.output.manufacturedQty}
							unsoldQty={job.output.unsoldQty}
						/>
					</div>
				{:else if job.runningOutputQty !== null}
					<span class="text-xs text-muted">makes {formatNumber(job.runningOutputQty)} units</span>
				{:else}
					<span class="cursor-help text-muted" title={NO_OUTPUT[job.status]} data-no-output>–</span>
				{/if}
			</td>
			<td class="num max-sm:hidden" data-realized>
				<Isk
					value={usedUp ? null : job.realizedProfit}
					profit
					missing={usedUp ? PASSED_ON : job.status === 'running' ? NOT_SOLD : job.expectedNote}
				/>
			</td>
			<td class="num" data-expected>
				{#if usedUp}
					<span class="cursor-help text-xs text-muted" title={PASSED_ON} data-passed-on>
						used in your jobs
					</span>
				{:else}
					<Isk
						value={job.expectedProfit}
						profit
						missing={job.expectedNote}
						estimated={job.runningOutputQty !== null
							? ESTIMATE.running
							: (job.output?.unsoldQty ?? 0) > 0
								? ESTIMATE.unsold
								: null}
					/>
					{#if job.realizedProfit !== null}
						<span class="block text-xs text-muted sm:hidden">
							realized <Isk value={job.realizedProfit} profit />
						</span>
					{/if}
				{/if}
			</td>
			<td
				class={['num @max-7xl:hidden', toneClass(job.expectedProfit) || 'text-muted']}
				translate="no"
				data-roi
			>
				{#if cost && job.expectedProfit !== null && !usedUp}
					{formatPct((job.expectedProfit / cost) * 100)}
				{:else}
					<Isk value={null} missing={usedUp ? PASSED_ON : job.expectedNote} />
				{/if}
			</td>
		</tr>
	{/snippet}
</PagedTable>
