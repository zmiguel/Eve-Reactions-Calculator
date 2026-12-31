<script lang="ts">
	import type { Snippet } from 'svelte';
	import Isk from '#lib/components/profits/Isk.svelte';
	import { formatIsk, formatIskFull, formatNumber, toneClass } from '#lib/format.js';
	import type { OverviewKpis, ProfitPeriod } from '#lib/profits/types.js';
	import { inPeriod, periodWords } from './PeriodSwitch.svelte';

	interface Props {
		kpis: OverviewKpis;
		period: ProfitPeriod;
		/** Shown beside the realized profit: the chart of it over time. */
		chart?: Snippet;
	}

	let { kpis, period, chart }: Props = $props();

	const plural = (n: number, word: string) => `${formatNumber(n)} ${word}${n === 1 ? '' : 's'}`;
	const signed = (n: number) => `${n > 0 ? '+' : ''}${formatIsk(n)}`;
	const tone = (n: number) => toneClass(n) || 'text-muted';

	const change = $derived(kpis.realizedPrevious === null ? null : kpis.realized - kpis.realizedPrevious);
	const TODAY = "Valued at today's market price with your calculator settings (output side).";

	const title = 'label cursor-help';
	const value = 'mt-0.5 text-xl font-semibold whitespace-nowrap text-ink';
	const sub = 'mt-0.5 text-xs text-muted';
</script>

<div class="@container card">
	<div class="grid lg:grid-cols-[19rem_minmax(0,1fr)]">
		<!-- Drawn anew with new numbers: a translated page would keep the sentences of the period before. -->
		{#key kpis}
			<div class="flex flex-col">
				<dl class="flex-1 p-5">
					<div data-kpi="realized">
						<dt
							class={title}
							title="Profit of what your jobs made and you sold in this period, counted on the day of the sale. It is the sale price after tax and fees minus what the units cost you. Output used by your manufacturing jobs counts on the day the manufacturing job started. Cancelled jobs count as a loss on the day they were cancelled."
						>
							Realized profit {inPeriod(period)}
						</dt>
						<dd class="figure mt-1 text-3xl sm:text-4xl"><Isk value={kpis.realized} profit /></dd>
						<dd class={sub}>counted on the day of the sale</dd>
						{#if change !== null}
							<dd class="mt-2 text-sm text-muted" data-change={change}>
								<span class="font-medium tabular-nums {tone(change)}" title={formatIskFull(change)}>
									{signed(change)}
								</span>
								vs the {periodWords(period).replace('the last', 'previous')}
							</dd>
						{/if}
						{#if kpis.manufacturedQty > 0}
							<dd class={sub} data-manufactured>
								Includes {plural(kpis.manufacturedQty, 'unit')} used in manufacturing
							</dd>
						{/if}
					</div>
				</dl>
				<!-- Under each other where the chart is tall enough for it. -->
				<dl class="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line px-5 py-4 @min-[100rem]:grid-cols-1">
					<div data-kpi="expected">
						<dt
							class={title}
							title="Jobs that ended in this period: their realized profit plus their unsold output at today's value, the same as the Jobs tab."
						>
							Expected profit
						</dt>
						<dd class={value}>
							<Isk
								value={kpis.expected}
								profit
								estimated={kpis.expectedHasUnsold ? `Includes unsold output. ${TODAY}` : null}
							/>
						</dd>
						<dd class={sub}>
							{plural(kpis.endedJobs, 'job')} ended
							{#if kpis.unvaluedJobs > 0}
								<span class="text-warn" data-unvalued>
									({formatNumber(kpis.unvaluedJobs)} without a value today, left out)
								</span>
							{/if}
						</dd>
					</div>

					<div data-kpi="per-slot-day">
						<dt
							class={title}
							title="Expected profit of the jobs that ended in this period divided by the slot-days they used. A job uses one slot for as long as it runs. This is the same measure as the calculator's profit per slot per day."
						>
							Profit / slot / day
						</dt>
						{#if kpis.profitPerSlotDay === null}
							<dd class="mt-1 text-sm text-muted" data-empty>
								{kpis.endedJobs === 0
									? 'No job ended in this period yet.'
									: 'None of the jobs that ended in this period has a value today.'}
							</dd>
						{:else}
							<dd class={value}>
								<Isk
									value={kpis.profitPerSlotDay}
									profit
									estimated={kpis.expectedHasUnsold ? `From expected profit. ${TODAY}` : null}
								/>
							</dd>
							<dd class={sub}>over {formatNumber(kpis.slotDays, 1)} slot-days</dd>
						{/if}
					</div>
				</dl>
			</div>
		{/key}
		{@render chart?.()}
	</div>

	{#key kpis}
		<!-- From `lg` on the first column is as wide as the one above it. -->
		<dl
			class="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line px-5 py-4 md:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] lg:grid-cols-[16.5rem_repeat(auto-fit,minmax(11rem,1fr))] lg:gap-x-10"
		>
			<div data-kpi="sales">
				<dt class={title} title="Everything you sold in this period, after sales tax and broker fees.">
					Sales income
				</dt>
				<dd class={value}><Isk value={kpis.salesIncome} /></dd>
				<dd class={sub}>{plural(kpis.sales, 'sale')}, after tax and fees</dd>
			</div>

			<div data-kpi="spent">
				<dt
					class={title}
					title="Purchases and job costs paid in this period: market, contract and entered purchases (fees included) plus the job costs of reaction and fuel block jobs started in it."
				>
					Paid out
				</dt>
				<dd class={value}><Isk value={kpis.spent} /></dd>
				<dd class={sub}>
					Purchases <span title={formatIskFull(kpis.purchases)}>{formatIsk(kpis.purchases)}</span>, job costs
					<span title={formatIskFull(kpis.jobCosts)}>{formatIsk(kpis.jobCosts)}</span>
				</dd>
			</div>

			<div class="max-md:last:col-span-2" data-kpi="unsold">
				<dt
					class={title}
					title="What your jobs made in any period and you still hold, with its value today and the gain or loss on what it cost you."
				>
					Unsold output today
				</dt>
				<dd class={value}>
					<Isk value={kpis.unsold.value} estimated={kpis.unsold.quantity > 0 ? TODAY : null} />
				</dd>
				<dd class={sub}>
					{#if kpis.unsold.quantity === 0}
						Nothing unsold
					{:else}
						{kpis.unsold.gain < 0 ? 'Loss' : 'Gain'} on what you hold
						<span
							class={tone(kpis.unsold.gain)}
							title={formatIskFull(kpis.unsold.gain)}
							data-gain={kpis.unsold.gain < 0 ? 'loss' : 'gain'}
						>
							{signed(kpis.unsold.gain)}
						</span>{#if kpis.unsold.unvaluedTypes > 0}
							<span class="text-warn">
								({plural(kpis.unsold.unvaluedTypes, 'item')} without a price today, left out)
							</span>
						{/if}
					{/if}
				</dd>
			</div>

			{#if kpis.reselling}
				<div data-kpi="reselling" data-reselling>
					<dt
						class={title}
						title="Items you bought and sold again. They are not part of the realized profit."
					>
						Reselling profit
					</dt>
					<dd class={value}><Isk value={kpis.reselling.profit} profit /></dd>
					<dd class={sub}>
						{plural(kpis.reselling.sales, 'sale')} of items you bought, not in realized profit
					</dd>
				</div>
			{/if}
		</dl>
	{/key}
</div>
