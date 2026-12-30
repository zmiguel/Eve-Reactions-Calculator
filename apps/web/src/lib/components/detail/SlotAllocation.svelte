<script lang="ts">
	import type { ChainAllocation } from '@reactions/engine';
	import {
		formatDuration,
		formatIsk,
		formatIskFull,
		formatNumber,
		formatPct,
		formatRunsPerSlot,
		runsPerSlotTitle
	} from '#lib/format.js';

	interface Props {
		allocation: ChainAllocation;
	}

	let { allocation: a }: Props = $props();

	const names = $derived(new Map(a.reactions.map((r) => [r.blueprintTypeId, r.name])));
</script>

<section class="space-y-3" aria-labelledby="allocation-title" data-allocation>
	<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
		<h2 id="allocation-title" class="title-2">Slot allocation</h2>
		<p class="text-sm text-muted">
			{a.lines}
			{a.lines === 1 ? 'line' : 'parallel lines'}: every job fits one {a.cycleDays}-day cycle. Figures are per
			steady cycle.
		</p>
	</div>
	<div class="card overflow-hidden text-sm">
		<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-3 text-muted">
			<p data-allocation-summary>
				<strong class="text-ink tabular-nums">{a.lines}</strong>
				{a.lines === 1 ? 'line' : 'lines'} ·
				<strong class="text-ink tabular-nums">{a.slotsUsed}</strong>
				{a.slotsUsed === 1 ? 'slot' : 'slots'} ·
				<strong
					class="text-ink tabular-nums"
					title="{formatDuration(a.slotSecondsBusy)} busy of {formatDuration(
						a.slotsUsed * a.cycleDays * 86400
					)}"
				>
					{formatPct(a.utilisation * 100)}
				</strong> utilisation
			</p>
			<p data-allocation-investment>
				Initial investment
				<strong
					class="text-ink tabular-nums"
					title="{formatIskFull(
						a.initialInvestment
					)}: purchases and job costs of the build-up cycles and the first steady cycle"
				>
					{formatIsk(a.initialInvestment)}
				</strong>
			</p>
		</div>

		<div class="@container overflow-x-auto border-t border-line">
			<table class="data-table">
				<caption class="sr-only">Slots per reaction</caption>
				<thead>
					<tr>
						<th scope="col">Reaction</th>
						<th scope="col" class="num">Slots</th>
						<th scope="col" class="num @max-lg:hidden">Runs / slot</th>
						<th scope="col" class="num @max-lg:hidden">Duration / slot</th>
						<th scope="col" class="num">First cycle</th>
					</tr>
				</thead>
				<tbody translate="no">
					{#each a.reactions as r (r.blueprintTypeId)}
						<tr data-allocation-reaction={r.blueprintTypeId}>
							<th scope="row" class="font-medium text-ink">
								<span data-field="name">{r.name}</span>
								<!-- Narrow: the hidden columns, under the name. -->
								<span class="block text-xs font-normal text-muted tabular-nums @lg:hidden">
									{formatRunsPerSlot(r.runsPerSlot)} runs, {formatDuration(Math.max(...r.slotDurations))} per slot
								</span>
							</th>
							<td class="num" data-field="slots">{formatNumber(r.slots)}</td>
							<td class="num @max-lg:hidden" title={runsPerSlotTitle(r.runsPerSlot)} data-field="runs">
								{formatRunsPerSlot(r.runsPerSlot)}
							</td>
							<td
								class="num @max-lg:hidden"
								title="{formatNumber(Math.max(...r.runsPerSlot))} runs × {formatDuration(r.runTimeSeconds)}"
								data-field="duration"
							>
								{formatDuration(Math.max(...r.slotDurations))}
							</td>
							<td class="num" data-field="firstCycle">{r.firstCycle}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<ol
			class="flex flex-wrap gap-x-6 gap-y-1 border-t border-line px-4 py-2.5 text-muted"
			aria-label="Cycles"
			data-phases
		>
			{#each a.phases as phase (phase.cycle)}
				<li title={phase.blueprintTypeIds.map((id) => names.get(id)).join(', ')} data-phase={phase.cycle}>
					{phase.label === 'step_0'
						? 'Step 0'
						: `Cycle ${phase.cycle}${phase.label === 'steady' ? '+' : ''}`}:
					<span class="font-medium text-ink tabular-nums">
						{phase.slots}
						{phase.slots === 1 ? 'slot' : 'slots'}
					</span>
					{phase.label === 'steady'
						? '(steady state)'
						: phase.label === 'step_0'
							? '(once)'
							: '(intermediates)'}
				</li>
			{/each}
		</ol>
	</div>
</section>
