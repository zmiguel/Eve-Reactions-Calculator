<script lang="ts">
	import Pill, { type PillTone } from '#lib/components/profits/Pill.svelte';
	import { formatRelative, formatUtc } from '#lib/format.js';
	import type { JobStatus } from '#lib/jobs/types.js';
	import JobProgress from './JobProgress.svelte';

	/**
	 * A job's status: Running (accent) with a progress bar and "ends in 1d 4h"; Finished (green) with
	 * "ended 2 d ago"; Cancelled (red). Dates in the tooltips.
	 */
	let {
		status,
		startDate,
		endDate,
		now
	}: { status: JobStatus; startDate: number; endDate: number; now: number } = $props();

	const PILL: Record<JobStatus, [PillTone, string]> = {
		running: ['blue', 'Running'],
		finished: ['green', 'Finished'],
		cancelled: ['red', 'Cancelled']
	};
	const dates = $derived(`Started ${formatUtc(startDate)}, ends ${formatUtc(endDate)}`);
</script>

<!-- Pill and time side by side where there is room; the progress bar under both, or after them in a wide table. -->
<span
	class={[
		'inline-flex flex-wrap items-center gap-x-2 gap-y-1.5 [&>[role=progressbar]]:order-last',
		status === 'running' && 'w-full max-w-44 @min-[100rem]:max-w-72 @min-[100rem]:flex-nowrap'
	]}
	data-status={status}
>
	<Pill tone={PILL[status][0]} title={dates}>{PILL[status][1]}</Pill>
	{#if status === 'running'}
		<JobProgress {startDate} {endDate} {now} />
	{:else if status === 'finished'}
		<span class="text-xs whitespace-nowrap text-muted" title={formatUtc(endDate)}>
			ended {formatRelative(endDate, now)}
		</span>
	{:else}
		<span class="text-xs whitespace-nowrap text-muted" title={formatUtc(startDate)}>
			started {formatRelative(startDate, now)}
		</span>
	{/if}
</span>
