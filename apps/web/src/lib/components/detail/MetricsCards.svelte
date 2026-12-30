<script lang="ts">
	import type { ReactionResult } from '@reactions/engine';
	import CostShares, { type Share } from '#lib/components/CostShares.svelte';
	import {
		formatDuration,
		formatIsk,
		formatIskFull,
		formatNumber,
		formatPct,
		toneClass
	} from '#lib/format.js';

	interface Props {
		result: Pick<ReactionResult, 'totals' | 'runs' | 'runTimeSeconds' | 'allocation'> &
			Partial<Pick<ReactionResult, 'warnings' | 'inputs'>>;
		/** Profit / slot / day of each of the last days: their average is what the home page ranks by. */
		recentDays?: number[];
	}

	let { result, recentDays = [] }: Props = $props();

	type Tone = 'profit' | 'plain';
	const cards = $derived.by(() => {
		const t = result.totals;
		const isk = (n: number | null) => ({ text: formatIsk(n), title: formatIskFull(n) });
		const a = result.allocation;
		// Optimal slots: the top reaction's runs are split across `lines` slots; its job is one slot's share.
		const topRuns = a?.reactions.find((r) => r.depth === 0)?.runsPerSlot[0] ?? result.runs;
		const jobSeconds = topRuns * result.runTimeSeconds;
		const duration = (seconds: number, title: string) => ({
			text: formatDuration(seconds),
			title,
			value: seconds,
			tone: 'plain' as const
		});
		return [
			{ label: 'Profit / slot / day', ...isk(t.profitPerSlotDay), value: t.profitPerSlotDay, tone: 'profit' },
			{ label: 'Profit', ...isk(t.profit), value: t.profit, tone: 'profit' },
			{ label: 'Margin', text: formatPct(t.marginPct), title: '', value: t.marginPct, tone: 'profit' },
			{ label: 'ROI', text: formatPct(t.roiPct), title: '', value: t.roiPct, tone: 'profit' },
			{
				label: 'Runs',
				// Formulas with a per-job run limit (e.g. Molecular-Forged, 100) can't fill a long cycle.
				text: result.warnings?.includes('MAX_RUNS_PER_JOB')
					? `${formatNumber(topRuns)} max${a ? ` × ${a.lines}` : ''}`
					: formatNumber(result.runs),
				title: [
					a ? `${a.lines} lines × ${formatNumber(topRuns)} runs` : '',
					result.warnings?.includes('MAX_RUNS_PER_JOB')
						? `${formatNumber(topRuns)} runs is this formula's maximum per job`
						: ''
				]
					.filter(Boolean)
					.join('; '),
				value: result.runs,
				tone: 'plain'
			},
			{
				label: 'Time per run',
				...duration(result.runTimeSeconds, `${formatNumber(result.runTimeSeconds, 1)} s per run`)
			},
			{
				label: 'Job duration',
				...duration(
					jobSeconds,
					`${formatNumber(topRuns)} runs × ${formatDuration(result.runTimeSeconds)}${a ? ' per slot' : ''}`
				)
			},
			// Optimal slots: the slots the chain keeps busy. Single slot: a chain also occupies the slot with
			// its intermediate jobs; a single reaction's slot time is its job duration.
			...(a
				? [
						{
							label: 'Slots',
							text: formatNumber(a.slotsUsed),
							title: `${a.slotsUsed} slots × ${a.cycleDays} days, ${formatPct(a.utilisation * 100)} busy`,
							value: a.slotsUsed,
							tone: 'plain' as const
						}
					]
				: Math.abs(t.slotSeconds - jobSeconds) >= 1
					? [
							{
								label: 'Slot time',
								...duration(
									t.slotSeconds,
									`${formatNumber(t.slotSeconds / 86400, 2)} slot-days across all jobs of the chain`
								)
							}
						]
					: [])
		] satisfies { label: string; text: string; title: string; value: number | null; tone: Tone }[];
	});

	/** Only the output has no market price: what it costs takes the place of the profit. */
	const costOnly = $derived(
		result.totals.profit === null && !!result.inputs?.every((i) => i.unitPrice !== null)
	);
	const lead = $derived.by((): (typeof cards)[number] => {
		const cost = result.totals.totalCost;
		return costOnly
			? { label: 'Total cost', text: formatIsk(cost), title: formatIskFull(cost), value: cost, tone: 'plain' }
			: cards[0];
	});
	const average = $derived.by((): typeof cards => {
		const days = recentDays.length;
		if (days === 0) return [];
		const value = recentDays.reduce((a, b) => a + b, 0) / days;
		return [
			{
				label: `${costOnly ? 'Profit / slot / day, ' : ''}${days}-day average`,
				text: formatIsk(value),
				title: `Average profit / slot / day of the last days before today: ${formatIskFull(value)}`,
				value,
				tone: 'profit'
			}
		];
	});
	const results = $derived(costOnly ? average : [...average, ...cards.slice(1, 4)]);
	const facts = $derived(cards.slice(4));

	/** The output value split into what it pays for; the shares add up to it (or, at a loss, exceed it). */
	const shares = $derived.by<Share[] | null>(() => {
		const t = result.totals;
		const costs = (fees: number): Share[] => [
			{ part: 'inputs', label: 'Inputs', value: t.inputCost },
			{ part: 'job', label: 'Job cost', value: t.jobCost },
			{ part: 'fees', label: 'Fees and shipping', value: fees }
		];
		if (costOnly) return costs(t.inputFees + t.inputShipping);
		if (t.profit === null || t.outputValue <= 0) return null;
		return [
			...costs(t.inputFees + t.outputFees + t.inputShipping + t.outputShipping),
			{ part: 'rest', label: t.profit < 0 ? 'Loss' : 'Profit', value: t.profit }
		];
	});
	/** The whole bar: what the output sells for, or exactly the costs in it, so that nothing is left over. */
	const whole = $derived(costOnly ? shares!.reduce((acc, s) => acc + s.value, 0) : result.totals.outputValue);
</script>

{#snippet metric(card: (typeof cards)[number], size: string)}
	<!-- The lead figure takes the first row on phones. -->
	<div data-metric={card.label} class={card === lead ? 'max-sm:w-full sm:me-4' : ''}>
		<dt class="label">{card.label}</dt>
		<dd
			class={[
				'whitespace-nowrap tabular-nums',
				size,
				card.tone === 'profit' ? toneClass(card.value) || 'text-ink' : 'text-ink'
			]}
			title={card.title || undefined}
			translate="no"
		>
			{card.text}
		</dd>
	</div>
{/snippet}

<!-- Widest screens: the facts beside the results instead of below the bar, as low as the cards next to it. -->
<div class="card flex flex-col min-[210rem]:grid min-[210rem]:grid-cols-[1fr_auto]">
	<dl class="flex flex-wrap items-end gap-x-6 gap-y-4 p-5 sm:gap-x-8">
		{@render metric(lead, 'figure mt-1 text-3xl sm:text-4xl')}
		{#each results as card (card.label)}
			{@render metric(card, 'mt-0.5 text-xl font-semibold')}
		{/each}
	</dl>
	{#if shares}
		{const value = $derived(formatIsk(result.totals.outputValue))}
		<div class="my-auto px-5 pb-6 min-[210rem]:order-1 min-[210rem]:col-span-2" data-shares>
			<!-- One paragraph per sentence: on a translated page the old words would stay beside the new ones. -->
			{#if costOnly}
				<p class="mb-2.5 text-sm text-muted">What the cost is made of</p>
			{:else if result.totals.profit! < 0}
				<p class="mb-2.5 text-sm text-muted">
					What it costs, against the <span class="font-medium text-ink" translate="no">{value}</span> it sells for
				</p>
			{:else}
				<p class="mb-2.5 text-sm text-muted">
					Where the <span class="font-medium text-ink" translate="no">{value}</span> of output goes
				</p>
			{/if}
			<CostShares output={whole} {shares} />
		</div>
	{/if}
	<dl
		class="mt-auto flex flex-wrap gap-x-8 gap-y-3 border-t border-line px-5 py-3.5 min-[210rem]:border-0 min-[210rem]:py-5"
	>
		{#each facts as card (card.label)}
			{@render metric(card, 'text-[0.9375rem] font-medium')}
		{/each}
	</dl>
</div>
