<script lang="ts">
	import JobProgress from '#lib/components/jobs/JobProgress.svelte';
	import { reactionName } from '#lib/components/jobs/name.js';
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import { formatNumber, formatUtc } from '#lib/format.js';
	import type { Paged } from '#lib/paging.js';
	import type { RunningTableRow } from '#lib/profits/types.js';
	import { blueprintIconUrl } from '#lib/site.js';
	import NameCell from './NameCell.svelte';

	let { data, now }: { data: Paged<RunningTableRow>; now: number } = $props();

	const TODAY =
		"The output at today's market price with your calculator settings, after the fees of selling it.";
</script>

<PagedTable {data} param="running" endpoint="/profits/data/running" label="Running jobs" noun="jobs">
	{#snippet head()}
		<tr>
			<th>Reaction</th>
			<th class="num @max-3xl:hidden">Runs</th>
			<th class="num @max-3xl:hidden">Makes</th>
			<th class="@max-3xl:hidden">Owner</th>
			<th>Progress</th>
			<th class="@max-[64rem]:hidden">Ends</th>
			<th class="num" title={TODAY}>Value today</th>
		</tr>
	{/snippet}
	{#snippet row(j: RunningTableRow)}
		{const name = $derived(reactionName(j.name))}
		<tr data-running={j.jobId}>
			<th scope="row" class="py-1!">
				<NameCell href="/profits/jobs/{j.jobId}" icon={blueprintIconUrl(j.blueprintTypeId)} {name}>
					<span class="@3xl:hidden">
						{formatNumber(j.runs)}
						{j.runs === 1 ? 'run' : 'runs'}{#if j.output}<span class="@max-lg:hidden">
								, makes {formatNumber(j.output.quantity)}
								{j.output.name === name ? '' : j.output.name}
							</span>{/if}
					</span>
				</NameCell>
			</th>
			<td class="num @max-3xl:hidden">{formatNumber(j.runs)}</td>
			<td class="num @max-3xl:hidden" title={j.output?.name}>
				{j.output ? formatNumber(j.output.quantity) : '–'}
			</td>
			<td class="whitespace-nowrap @max-3xl:hidden">{j.owner}</td>
			<td>
				<span class="flex w-24 flex-col gap-1.5 @lg:w-48 @lg:flex-row @lg:items-center @lg:gap-3">
					<JobProgress startDate={j.startDate} endDate={j.endDate} {now} />
				</span>
				<!-- Between the phone and the width where the row is one line (the time is in the tooltip there). -->
				<span class="block text-xs text-muted @max-lg:hidden @3xl:hidden">{formatUtc(j.endDate)}</span>
			</td>
			<td class="whitespace-nowrap text-muted @max-[64rem]:hidden">{formatUtc(j.endDate)}</td>
			<td class="num">
				<Isk value={j.outputValue} estimated={TODAY} missing="No market price today with your settings." />
			</td>
		</tr>
	{/snippet}
	{#snippet empty()}
		<p class="card p-5 text-sm text-muted" data-empty>
			No job is running right now. Jobs show here after the next sync once you start them in game.
		</p>
	{/snippet}
</PagedTable>
