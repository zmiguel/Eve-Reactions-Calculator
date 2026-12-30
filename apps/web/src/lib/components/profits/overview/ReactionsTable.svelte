<script lang="ts">
	import { productName, reactionName } from '#lib/components/jobs/name.js';
	import Isk from '#lib/components/profits/Isk.svelte';
	import PagedTable from '#lib/components/profits/PagedTable.svelte';
	import { formatIsk, formatNumber, formatPct, toneClass } from '#lib/format.js';
	import { PASSED_ON } from '#lib/jobs/passed-on.js';
	import type { Paged } from '#lib/paging.js';
	import type { ProfitPeriod, ReactionTableRow } from '#lib/profits/types.js';
	import { blueprintIconUrl } from '#lib/site.js';
	import NameCell from './NameCell.svelte';

	let {
		data,
		period,
		defaultPeriod = '30'
	}: { data: Paged<ReactionTableRow>; period: ProfitPeriod; defaultPeriod?: ProfitPeriod } = $props();

	const UNSOLD = "Includes unsold output valued at today's market price with your settings.";
</script>

<PagedTable {data} param="reactions" endpoint="/profits/data/reactions" label="Reactions" noun="reactions">
	{#snippet head()}
		<tr>
			<th>Reaction</th>
			<th class="num @max-[50rem]:hidden">Jobs</th>
			<th class="num @max-[50rem]:hidden">Runs</th>
			<th class="num @max-2xl:hidden" title="Input cost plus job cost of the jobs">Total cost</th>
			<th class="num @max-lg:hidden">Realized</th>
			<th class="num">Expected</th>
			<th
				class="num @max-2xl:hidden"
				title="Return on investment: expected profit as a share of the total cost"
			>
				ROI
			</th>
			<th class="num @max-lg:hidden" title="Expected profit divided by the slot-days the jobs used">
				Profit / slot / day
			</th>
		</tr>
	{/snippet}
	{#snippet row(r: ReactionTableRow)}
		<tr data-reaction={r.blueprintTypeId}>
			<th scope="row" class="py-1!">
				<NameCell
					href="/profits/jobs?reaction={r.blueprintTypeId}{period === defaultPeriod
						? ''
						: `&period=${period}`}"
					icon={blueprintIconUrl(r.blueprintTypeId)}
					name={reactionName(r.name)}
					copy={productName(r.name)}
				>
					<span class="@[50rem]:hidden">
						{formatNumber(r.jobs)}
						{r.jobs === 1 ? 'job' : 'jobs'}, {formatNumber(r.runs)}
						{r.runs === 1 ? 'run' : 'runs'}{#if r.roiPct !== null && !r.passedOn}<span class="@2xl:hidden">
								, {formatPct(r.roiPct)} ROI
							</span>{/if}
					</span>
					{#if r.profitPerSlotDay !== null && !r.passedOn}
						<span class="block @lg:hidden">{formatIsk(r.profitPerSlotDay)} per slot and day</span>
					{/if}
				</NameCell>
			</th>
			<td class="num @max-[50rem]:hidden">{formatNumber(r.jobs)}</td>
			<td class="num @max-[50rem]:hidden">{formatNumber(r.runs)}</td>
			<td class="num @max-2xl:hidden" data-total-cost><Isk value={r.spent} /></td>
			<td class="num @max-lg:hidden">
				<Isk value={r.passedOn ? null : r.realized} profit missing={PASSED_ON} />
			</td>
			<td class="num">
				{#if r.passedOn}
					<span class="cursor-help text-xs text-muted" title={PASSED_ON} data-passed-on>
						used in your jobs
					</span>
				{:else}
					<Isk value={r.expected} profit estimated={r.expected !== r.realized ? UNSOLD : null} />
					<span class="block text-xs text-muted @lg:hidden">realized <Isk value={r.realized} profit /></span>
				{/if}
				{#if r.unvalued > 0}
					<span class="block text-xs text-warn">{formatNumber(r.unvalued)} not valued</span>
				{/if}
			</td>
			<td class={['num @max-2xl:hidden', toneClass(r.roiPct) || 'text-muted']} translate="no">
				{#if r.passedOn}<Isk value={null} missing={PASSED_ON} />{:else}{formatPct(r.roiPct)}{/if}
			</td>
			<td class="num @max-lg:hidden">
				<Isk
					value={r.passedOn ? null : r.profitPerSlotDay}
					profit
					missing={r.passedOn ? PASSED_ON : 'No finished job of this reaction.'}
				/>
			</td>
		</tr>
	{/snippet}
	{#snippet empty()}
		<p class="card p-5 text-sm text-muted" data-empty>
			No job ended in this period. Pick a longer period at the top, or see what is running above.
		</p>
	{/snippet}
</PagedTable>
