<script lang="ts">
	import { enhance } from '#lib/forms.js';
	import type { UpdaterAction } from '#lib/admin/jobs.js';
	import JobRunCells from './JobRunCells.svelte';
	import JobStatusTable from './JobStatusTable.svelte';
	import type { JobView } from './job-runs';

	interface Props {
		/** Every job of the registry, in its order, with its recent runs (newest first). */
		jobs: JobView[];
		/** Reference time for relative times (server time, so SSR and hydration agree). */
		now: number;
	}

	let { jobs, now }: Props = $props();

	/** Actions whose form submission is in flight (the button is disabled meanwhile). */
	let pending: Partial<Record<UpdaterAction, true>> = $state({});

	let dialog: HTMLDialogElement | undefined = $state();
	let historyKind: string | null = $state(null);
	// Derived from the props so the open history follows the page's periodic refresh.
	const historyJob = $derived(jobs.find((job) => job.kind === historyKind) ?? null);

	/** A run of a job that is still running asks before starting another one. */
	function confirmIfRunning(event: MouseEvent, job: JobView) {
		if (job.runs[0]?.status !== 'running') return;
		if (!confirm(`${job.label} is still running. Start another run anyway?`)) event.preventDefault();
	}
</script>

<!-- Below `lg` each row is a wrapping flex box: name, last run, result, actions. -->
<table class="data-table">
	<thead class="max-lg:hidden">
		<tr>
			<th scope="col">Job</th>
			<th scope="col">Last run</th>
			<th scope="col">Started</th>
			<th scope="col" class="num">Duration</th>
			<th scope="col">Result</th>
			<th scope="col"><span class="sr-only">Actions</span></th>
		</tr>
	</thead>
	<tbody>
		{#each jobs as job (job.kind)}
			{const latest = $derived(job.runs[0])}
			<tr
				class="align-top max-lg:flex max-lg:flex-wrap max-lg:items-center max-lg:gap-x-3 max-lg:gap-y-1.5 max-lg:px-4 max-lg:py-3"
				data-kind={job.kind}
			>
				<td class="max-lg:basis-full max-lg:p-0 lg:w-80 xl:w-[28rem] min-[110rem]:w-[36rem] 3xl:w-[44rem]">
					<span class="font-medium text-ink">{job.label}</span>
					<span class="block text-xs text-muted">{job.description}</span>
				</td>
				{#if latest}
					<JobRunCells run={latest} {now} />
				{:else}
					<td colspan="4" class="text-muted max-lg:p-0" data-never>Never run</td>
				{/if}
				<td class="max-lg:basis-full max-lg:p-0">
					<div class="flex flex-wrap gap-1.5 lg:justify-end xl:flex-nowrap">
						{#each job.actions as { action, label } (action)}
							<form
								method="POST"
								action="?/{action}"
								{@attach enhance(() => {
									pending[action] = true;
									return async ({ update }) => {
										await update();
										delete pending[action];
									};
								})}
							>
								<button
									type="submit"
									class="btn btn-sm"
									disabled={pending[action]}
									onclick={(event) => confirmIfRunning(event, job)}
								>
									{label}
								</button>
							</form>
						{/each}
						<button
							type="button"
							class="btn btn-plain btn-sm"
							disabled={job.runs.length === 0}
							onclick={() => {
								historyKind = job.kind;
								dialog?.showModal();
							}}
						>
							History
						</button>
					</div>
				</td>
			</tr>
		{/each}
	</tbody>
</table>

<dialog
	bind:this={dialog}
	aria-labelledby="job-history-title"
	onclick={(event) => {
		// A click on the backdrop (the dialog element itself, outside its box) closes it.
		if (event.target === dialog) dialog.close();
	}}
	class="card m-auto w-[calc(100%-2rem)] max-w-5xl p-0 text-ink shadow-xl backdrop:bg-black/60"
>
	{#if historyJob}
		<div
			class="sticky top-0 flex items-center justify-between gap-4 border-b border-line bg-surface px-4 py-3"
		>
			<h2 id="job-history-title" class="title-2">{historyJob.label}: recent runs</h2>
			<button type="button" class="btn btn-sm" onclick={() => dialog?.close()}>Close</button>
		</div>
		<JobStatusTable runs={historyJob.runs} {now} />
	{/if}
</dialog>
