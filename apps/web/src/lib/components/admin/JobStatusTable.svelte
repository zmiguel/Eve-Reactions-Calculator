<script lang="ts">
	import JobRunCells from './JobRunCells.svelte';
	import type { JobRunView } from './job-runs';

	interface Props {
		/** Runs in display order (the page loads them newest `started_at` first). */
		runs: JobRunView[];
		/** Reference time for relative times (server time, so SSR and hydration agree). */
		now: number;
	}

	let { runs, now }: Props = $props();
</script>

<table class="data-table">
	<thead class="max-lg:hidden">
		<tr>
			<th scope="col">Run</th>
			<th scope="col">Status</th>
			<th scope="col">Started</th>
			<th scope="col" class="num">Duration</th>
			<th scope="col">Result</th>
		</tr>
	</thead>
	<tbody>
		{#each runs as run (run.runId)}
			<tr
				class="align-top max-lg:flex max-lg:flex-wrap max-lg:items-center max-lg:gap-x-3 max-lg:gap-y-1 max-lg:px-4 max-lg:py-3"
				data-run={run.runId}
			>
				<td class="font-mono text-xs/5 text-muted wrap-anywhere max-lg:basis-full max-lg:p-0">{run.runId}</td>
				<JobRunCells {run} {now} />
			</tr>
		{:else}
			<tr><td colspan="5" class="text-muted">No runs yet.</td></tr>
		{/each}
	</tbody>
</table>
