<script lang="ts">
	import { formatDuration, formatRelative, formatUtc } from '#lib/format.js';
	import {
		ENDED_WORKFLOW,
		isPossiblyStuck,
		parseProgress,
		QUIET_WORKFLOW,
		runDetail,
		STATUS_TONE,
		triggerOf,
		type JobRunView
	} from './job-runs';

	interface Props {
		run: JobRunView;
		/** Reference time for relative times (server time, so SSR and hydration agree). */
		now: number;
	}

	let { run, now }: Props = $props();

	const running = $derived(run.status === 'running');
	const progress = $derived(running ? parseProgress(run.progressJson) : null);
	const detail = $derived(runDetail(run.detailJson));
	const trigger = $derived(triggerOf(run.runId));
</script>

<!-- Below `lg` the row is a wrapping flex box (see the tables): cells lose their padding. -->
<td class="whitespace-nowrap max-lg:p-0">
	<span class={['badge', STATUS_TONE[run.status]]} data-status={run.status}>{run.status}</span>
	{#if isPossiblyStuck(run, now)}
		<span class="badge tone-warn" data-stuck>Possibly stuck</span>
	{/if}
</td>
<td class="whitespace-nowrap max-lg:p-0">
	<span title={formatUtc(run.startedAt)}>{formatRelative(run.startedAt, now)}</span>
	<span class="block text-xs text-muted max-lg:inline" data-trigger={trigger}>{trigger}</span>
</td>
<td class="num max-lg:p-0">
	{run.finishedAt === null
		? `running ${formatDuration((now - run.startedAt) / 1000)}`
		: formatDuration((run.finishedAt - run.startedAt) / 1000)}
</td>
{#if running}
	<td class="text-[0.8125rem] text-muted max-lg:basis-full max-lg:p-0">
		{#if progress}
			<span class="block" data-progress>
				{progress.total === null
					? `Step ${progress.done + 1}: ${progress.step}`
					: `Step ${progress.done + 1} of ${progress.total}: ${progress.step}`}
			</span>
			{#if progress.total !== null && progress.total > 0}
				<div
					class="my-1.5 h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-raised"
					role="progressbar"
					aria-label="Steps done"
					aria-valuemin={0}
					aria-valuemax={progress.total}
					aria-valuenow={progress.done}
				>
					<div
						class="h-full bg-accent"
						style:width="{Math.min(100, (progress.done / progress.total) * 100)}%"
					></div>
				</div>
			{/if}
		{/if}
		{#if run.progressAt !== null}
			<span class="block" title={formatUtc(run.progressAt)}>
				last activity {formatRelative(run.progressAt, now)}
			</span>
		{/if}
		{#if run.workflow && !QUIET_WORKFLOW[run.workflow.status]}
			<span
				class={['block', ENDED_WORKFLOW[run.workflow.status] ? 'text-loss' : 'text-warn']}
				data-workflow={run.workflow.status}
			>
				{`Workflow ${run.workflow.status}${run.workflow.error ? `: ${run.workflow.error}` : ''}`}
			</span>
		{/if}
	</td>
{:else}
	<td class="text-[0.8125rem] wrap-anywhere max-lg:basis-full max-lg:p-0 max-lg:empty:hidden" data-detail>
		{#if 'error' in detail}<span class="text-loss">
				{detail.error}
			</span>{:else}{#each detail.fields as [label, value] (label)}<span class="me-3 inline-block">
					<span class="text-muted">{label}:</span> <span class="text-ink">{value}</span>
				</span>{/each}{/if}
	</td>
{/if}
