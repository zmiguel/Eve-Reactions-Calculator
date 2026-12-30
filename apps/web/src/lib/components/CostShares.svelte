<script lang="ts" module>
	/** What an output pays for: `inputs`, `job`, `fees`, `fuel`, `formulas`, and what is left of it (`rest`, below 0 at a loss). */
	export interface Share {
		part: 'inputs' | 'job' | 'fees' | 'fuel' | 'formulas' | 'rest';
		label: string;
		value: number;
		/** What the label means, shown on hover. */
		hint?: string;
	}
</script>

<script lang="ts">
	import BalanceBar from './BalanceBar.svelte';
	import { formatIsk, formatIskFull, formatPct } from '#lib/format.js';

	interface Props {
		/** What the output sells for. */
		output: number;
		shares: Share[];
	}

	let { output, shares }: Props = $props();

	const DOT = {
		inputs: 'bg-share-input',
		job: 'bg-share-job',
		fees: 'bg-share-fee',
		fuel: 'bg-share-contract',
		formulas: 'bg-accent',
		rest: 'bg-gain'
	};

	const sum = (part: Share['part']) => shares.reduce((acc, s) => acc + (s.part === part ? s.value : 0), 0);
	/**
	 * At a loss the bar stands for the costs, which are more than 100 % of the output: a percentage of either
	 * would disagree with the bar or with the margin, so only the amounts are shown.
	 */
	const loss = $derived(sum('rest') < 0);
	const pct = (s: Share) => (s.value / output) * 100;
</script>

<!-- The balance bar with its key and amounts. -->
<div class="@container">
	<BalanceBar
		{output}
		inputs={sum('inputs')}
		job={sum('job')}
		fees={sum('fees')}
		fuel={sum('fuel')}
		formulas={sum('formulas')}
		label={shares.map((s) => `${s.label} ${loss ? formatIsk(s.value) : formatPct(pct(s))}`).join(', ')}
		class="h-4"
	/>
	<!-- Narrow: the amount under its label, so that the key still fits in one line. -->
	<ul class="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-sm tabular-nums max-sm:grid max-sm:grid-cols-2">
		{#each shares as s (s.label)}
			<li
				class="grid grid-cols-[auto_1fr] content-start items-center gap-x-2 @min-[52rem]:flex"
				title={[formatIskFull(s.value), s.hint].filter(Boolean).join(': ')}
				data-share={s.label}
			>
				{#if s.value < 0}
					<span class="uncovered h-2.5 w-5 rounded-sm shadow-none" aria-hidden="true"></span>
				{:else}
					<span class={['size-2.5 rounded-full', DOT[s.part]]} aria-hidden="true"></span>
				{/if}
				<span class="text-muted">{s.label}</span>
				<span class="col-start-2 flex gap-2" translate="no">
					<span class="font-medium text-ink">{formatIsk(s.value)}</span>
					{#if !loss}<span class="text-muted">{formatPct(pct(s))}</span>{/if}
				</span>
			</li>
		{/each}
	</ul>
</div>
