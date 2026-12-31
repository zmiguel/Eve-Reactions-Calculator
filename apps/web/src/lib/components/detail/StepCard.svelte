<script lang="ts">
	import type { ChainReprocess, ReprocessedOutput } from '@reactions/engine';
	import {
		formatDuration,
		formatIsk,
		formatIskFull,
		formatNumber,
		formatPct,
		formatRunsPerSlot,
		runsPerSlotTitle
	} from '#lib/format.js';
	import CopyName from '#lib/components/CopyName.svelte';
	import { typeIconUrl } from '#lib/site.js';
	import LineItemsTable from './LineItemsTable.svelte';
	import type { ProductionStep } from './steps';

	interface Props {
		step: ProductionStep;
		/** Number of steps on the page. */
		count: number;
		/** Show the units listed at the input hub in the purchase table. */
		available?: boolean;
		/** Hub name by hub id, for split purchases. */
		markets?: Record<string, string>;
	}

	let { step, count, available = false, markets = {} }: Props = $props();
	const anchor = $derived(`step-${step.number}`);
	const kind = $derived(
		count === 1
			? 'single reaction'
			: step.number === count
				? 'final product'
				: step.jobs.length === 1
					? 'intermediate'
					: `${step.jobs.length} intermediates in parallel`
	);
	const showSurplus = $derived(step.jobs.some(({ node }) => node.surplus > 0));
	/** Optimal slots: jobs are split across slots, so runs and duration are per slot. */
	const slotted = $derived(step.jobs.some(({ node }) => node.runsPerSlot !== undefined));
	/** Job cost components; rates only when every job of the step shares them. */
	const jobParts = $derived.by(() => {
		const r = step.jobRates;
		return [
			{
				key: 'systemCost',
				label: 'system',
				value: step.jobCost.systemCost,
				pct: r ? r.costIndex * 100 : null
			},
			{
				key: 'facilityTax',
				label: 'facility tax',
				value: step.jobCost.facilityTax,
				pct: r ? r.facilityTaxPct : null
			},
			{ key: 'scc', label: 'SCC', value: step.jobCost.scc, pct: r ? r.sccPct : null }
		];
	});
	/** Where a reprocessed material goes: the replaced one to its consumer, byproducts to purchases or sale. */
	const outputNote = (rp: ChainReprocess, o: ReprocessedOutput) =>
		o.typeId === rp.typeId
			? `${formatNumber(o.used)} used${rp.surplus > 0 ? `, ${formatNumber(rp.surplus)} surplus` : ''}`
			: [
					o.used > 0 ? `${formatNumber(o.used)} replace purchases` : '',
					o.sold > 0 ? `${formatNumber(o.sold)} sold` : ''
				]
					.filter(Boolean)
					.join(', ');
</script>

<!-- Wide enough (a step with the row to itself): the jobs beside what they buy. -->
<article
	id={anchor}
	class="card @container flex flex-col overflow-hidden text-sm"
	aria-labelledby="{anchor}-title"
	data-step={step.number}
>
	<div class={['grow', step.purchases.length > 0 && '@7xl:grid @7xl:grid-cols-2']}>
		<div class="@container">
			<h3 id="{anchor}-title" class="title-3 px-4 pt-3.5 pb-1">
				Step {step.number}{count > 1 ? ` of ${count}` : ''}
				<span class="font-normal text-muted">· {kind}</span>
			</h3>

			<div class="overflow-x-auto">
				<table class="data-table">
					<caption class="sr-only">Reaction jobs of step {step.number}</caption>
					<thead>
						<tr>
							<th scope="col">Job</th>
							{#if slotted}
								<th scope="col" class="num @max-2xl:hidden">Slots</th>
							{/if}
							<th scope="col" class="num @max-2xl:hidden">{slotted ? 'Runs / slot' : 'Runs'}</th>
							<th scope="col" class="num @max-[52rem]:hidden">Per run</th>
							<th scope="col" class="num @max-2xl:hidden">{slotted ? 'Duration / slot' : 'Duration'}</th>
							<th scope="col" class="num">Produced</th>
							<th scope="col" class="num @max-[52rem]:hidden">Used</th>
							{#if showSurplus}
								<th scope="col" class="num @max-2xl:hidden">Surplus</th>
							{/if}
							<th scope="col" class="num">Job cost</th>
						</tr>
					</thead>
					<tbody translate="no">
						{#each step.jobs as { id, node } (id)}
							{const slotRuns = $derived(node.runsPerSlot ?? [node.runs])}
							{const runs = $derived(slotted ? formatRunsPerSlot(slotRuns) : formatNumber(node.runs))}
							{const duration = $derived(formatDuration(Math.max(...slotRuns) * node.runTimeSeconds))}
							<tr data-job={id}>
								<th scope="row" class="py-1.5!">
									<span class="flex items-center gap-2.5 font-medium text-ink">
										<img
											src={typeIconUrl(node.productTypeId)}
											alt=""
											width="24"
											height="24"
											loading="lazy"
											class="h-6 w-6 rounded"
										/>
										<span>
											<span class="flex items-center">
												<span data-field="name">{node.name}</span>
												<CopyName name={node.name} overlay />
											</span>
											<!-- Narrow: the hidden columns that matter, under the name. -->
											<span class="block text-xs font-normal text-muted tabular-nums @2xl:hidden">
												{slotted && slotRuns.length > 1 ? `${slotRuns.length} slots × ` : ''}{runs} runs, {duration}
												({formatDuration(node.runTimeSeconds)} each){#if node.surplus > 0},
													<span class="text-warn">{formatNumber(node.surplus)} surplus</span>
												{/if}
											</span>
											<!-- In between: only "Per run" and "Used" are hidden. -->
											<span
												class="block text-xs font-normal text-muted tabular-nums @max-2xl:hidden @min-[52rem]:hidden"
											>
												{formatDuration(node.runTimeSeconds)} per run, {formatNumber(node.quantityUsed)} used
											</span>
										</span>
									</span>
								</th>
								{#if slotted}
									<td class="num @max-2xl:hidden" data-field="slots">{formatNumber(slotRuns.length)}</td>
								{/if}
								<td
									class="num @max-2xl:hidden"
									title={slotted ? runsPerSlotTitle(slotRuns) : undefined}
									data-field="runs"
								>
									{runs}
								</td>
								<td
									class="num @max-[52rem]:hidden"
									title="{formatNumber(node.runTimeSeconds, 1)} s per run"
									data-field="runTime"
								>
									{formatDuration(node.runTimeSeconds)}
								</td>
								<td
									class="num @max-2xl:hidden"
									title="{formatNumber(Math.max(...slotRuns))} runs × {formatDuration(node.runTimeSeconds)}"
									data-field="duration"
								>
									{duration}
								</td>
								<td class="num" data-field="produced">{formatNumber(node.quantityProduced)}</td>
								<td class="num @max-[52rem]:hidden" data-field="used">{formatNumber(node.quantityUsed)}</td>
								{#if showSurplus}
									<td class={['num @max-2xl:hidden', node.surplus > 0 && 'text-warn']} data-field="surplus">
										{node.surplus > 0 ? formatNumber(node.surplus) : ''}
									</td>
								{/if}
								<td class="num" title={formatIskFull(node.jobCost.total)} data-field="jobCost">
									{formatIsk(node.jobCost.total)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#each step.jobs as { id, node } (id)}
				{#if node.reprocess}
					{const rp = $derived(node.reprocess)}
					<p class="border-t border-line px-4 py-2.5 text-muted" data-reprocess={id}>
						<span class="font-medium text-ink">{node.name}</span>
						replaces the {rp.replacesName} reaction: {formatNumber(node.quantityProduced)} units reprocessed at
						{rp.yieldPct}% yield give
						{#each rp.outputs.filter((o) => o.quantity > 0) as o, i (o.typeId)}
							{i > 0 ? ', ' : ''}<span data-reprocess-output={o.typeId}>
								<span class="font-medium text-ink tabular-nums">
									{formatNumber(o.quantity)}
									{o.name}
								</span>
								({outputNote(rp, o)})
							</span>
						{/each}.
					</p>
				{/if}
			{/each}

			{#if step.intermediates.length > 0}
				<p class="border-t border-line px-4 py-2.5 text-muted" data-intermediates>
					Uses
					{#each step.intermediates as m, i (`${m.byproduct}:${m.typeId}`)}
						{i > 0 ? ' ' : ''}<span
							data-intermediate={m.typeId}
							data-byproduct={m.byproduct ? '' : undefined}
						>
							<span class="font-medium text-ink tabular-nums">
								{formatNumber(m.quantity)}
								{m.name}
							</span>
							{m.byproduct
								? m.step >= step.number
									? "from the previous cycle's reprocessing in"
									: 'reprocessed in'
								: 'from'}
							<a href="#step-{m.step}" class="link whitespace-nowrap">
								step {m.step}
							</a>{i < step.intermediates.length - 1 ? ',' : '.'}
						</span>
					{/each}
				</p>
			{/if}
		</div>
		{#if step.purchases.length > 0}
			<div class="border-t border-line pt-3.5 @7xl:border-s @7xl:border-t-0">
				<LineItemsTable
					title="Buy for step {step.number}"
					items={step.purchases}
					feesLabel="Broker fee"
					volume={false}
					level={4}
					{available}
					{markets}
				/>
			</div>
		{/if}
	</div>

	<div
		class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-line px-4 py-2.5 text-muted"
	>
		<p data-step-job-cost>
			Job cost
			<strong class="text-ink tabular-nums" title={formatIskFull(step.jobCost.total)}>
				{formatIsk(step.jobCost.total)}
			</strong>
			=
			{#each jobParts as part, i (part.key)}
				<span class="tabular-nums" title={formatIskFull(part.value)} data-cost={part.key}>
					{i > 0 ? ' + ' : ''}{part.label}
					{formatIsk(part.value)}{part.pct === null ? '' : ` (${formatPct(part.pct, 2)})`}
				</span>
			{/each}
		</p>
		<p>
			Step subtotal
			<strong
				class="text-ink tabular-nums"
				title="{formatIskFull(
					step.unpriced ? null : step.subtotal.total
				)}: purchases, broker fees, shipping and job cost"
				data-step-subtotal
			>
				{formatIsk(step.unpriced ? null : step.subtotal.total)}
			</strong>
		</p>
	</div>
</article>
