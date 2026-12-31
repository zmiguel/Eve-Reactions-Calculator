<script lang="ts">
	import type { ChainAllocation } from '@reactions/engine';
	import StartupNote from '#lib/components/StartupNote.svelte';
	import { formatIsk, formatIskFull, formatSlotRuns } from '#lib/format.js';
	import { lineItemsMultibuy } from '#lib/multibuy.js';
	import { phaseTitle } from '#lib/startup.js';
	import LineItemsTable from './LineItemsTable.svelte';
	import MultibuyButton from './MultibuyButton.svelte';

	interface Props {
		allocation: ChainAllocation;
	}

	let { allocation: a }: Props = $props();

	const reactions = $derived(new Map(a.reactions.map((r) => [r.blueprintTypeId, r])));
	const names = $derived(new Map(a.reactions.map((r) => [r.blueprintTypeId, r.name])));
	const oneTime = $derived(a.phases.filter((p) => p.label !== 'steady'));
	const steady = $derived(a.phases.at(-1)!);
	const cost = (items: { total: number; fees: number; shipping: number; unitPrice: number | null }[]) =>
		items.some((i) => i.unitPrice === null)
			? null
			: items.reduce((acc, i) => acc + i.total + i.fees + i.shipping, 0);
</script>

{#if oneTime.length > 0}
	<section class="@container space-y-3" aria-labelledby="startup-title" data-startup>
		<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
			<h2 id="startup-title" class="title-2">Start-up</h2>
			<p class="text-sm text-muted">
				One-time {oneTime.length === 1 ? 'cycle' : 'cycles'} before cycle {steady.cycle}, from which every
				cycle runs the production steps below.
			</p>
		</div>
		<StartupNote startup={a.startup} {names} />
		<div class={['grid gap-4', oneTime.length > 1 && '@min-[40rem]:grid-cols-2']}>
			{#each oneTime as phase (phase.cycle)}
				{const buy = $derived(cost(phase.purchases))}
				<article
					class="card flex flex-col overflow-hidden text-sm"
					aria-labelledby="startup-{phase.cycle}-title"
					data-startup-phase={phase.cycle}
				>
					<h3 id="startup-{phase.cycle}-title" class="title-3 px-4 pt-3.5">
						{phaseTitle(phase)}
					</h3>
					<p class="px-4 pt-1 pb-3.5 text-muted" data-startup-jobs>
						Runs
						{#each phase.blueprintTypeIds as id, i (id)}
							{const r = $derived(reactions.get(id)!)}
							{i > 0 ? ', ' : ''}<span class="font-medium text-ink">{r.name}</span>
							<span class="whitespace-nowrap tabular-nums">({formatSlotRuns(r.runsPerSlot)} runs)</span>
						{/each}.
					</p>
					<div class="border-t border-line pt-3.5">
						<LineItemsTable
							title="Buy for {phase.label === 'step_0' ? 'step 0' : `cycle ${phase.cycle}`}"
							items={phase.purchases}
							feesLabel="Broker fee"
							volume={false}
							level={4}
							sources={false}
							emptyText="Nothing to buy. Earlier reprocessing covers it."
						/>
					</div>
					<div
						class="mt-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line px-4 py-2.5"
					>
						<p class="text-muted" data-startup-cost>
							Job cost <strong class="text-ink tabular-nums" title={formatIskFull(phase.jobCost)}>
								{formatIsk(phase.jobCost)}
							</strong>
							· with purchases
							<strong
								class="text-ink tabular-nums"
								title={formatIskFull(buy === null ? null : buy + phase.jobCost)}
							>
								{formatIsk(buy === null ? null : buy + phase.jobCost)}
							</strong>
						</p>
						<MultibuyButton text={lineItemsMultibuy(phase.purchases)} />
					</div>
				</article>
			{/each}
		</div>
	</section>
{/if}
