<script lang="ts">
	interface Props {
		/** What the output sells for (the full width of the bar, unless the costs are higher). */
		output: number;
		inputs: number;
		job: number;
		/** Fees, taxes and shipping, when the caller has them apart. */
		fees?: number;
		/** Fuel blocks to buy, where the other inputs are the user's own. */
		fuel?: number;
		/** Formulas bought once for the plan. */
		formulas?: number;
		/** Names the shares for screen readers; without it the bar is decoration next to its numbers. */
		label?: string;
		class?: string;
	}

	let {
		output,
		inputs,
		job,
		fees = 0,
		fuel = 0,
		formulas = 0,
		label,
		class: className = 'h-1.5'
	}: Props = $props();

	const cost = $derived(inputs + job + fees + fuel + formulas);
	/** Shares of the longer of the two: what the output sells for, or what it cost. */
	const pct = $derived.by(() => {
		const scale = Math.max(output, cost, 1);
		return (n: number) => `${((Math.max(n, 0) / scale) * 100).toFixed(2)}%`;
	});
</script>

<!--
	Where the ISK of a reaction goes: each cost in its own colour, what is left in green. When it
	costs more than it sells for, red stripes cover the part of the costs that the sale does not pay.
-->
<div
	class={['relative flex gap-px overflow-hidden rounded-full bg-raised', className]}
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
	data-balance={output >= cost ? 'gain' : 'loss'}
>
	<span class="bg-share-input" style:width={pct(inputs)}></span>
	<span class="bg-share-job" style:width={pct(job)}></span>
	{#if fees > 0}<span class="bg-share-fee" style:width={pct(fees)}></span>{/if}
	{#if fuel > 0}<span class="bg-share-contract" style:width={pct(fuel)}></span>{/if}
	{#if formulas > 0}<span class="bg-accent" style:width={pct(formulas)}></span>{/if}
	<!-- Never so thin that a small profit or loss looks like none. -->
	{#if output > cost}
		<span class="min-w-1 flex-1 bg-gain"></span>
	{:else if output < cost}
		<span class="uncovered absolute inset-y-0 end-0 min-w-2" style:width={pct(cost - output)}></span>
	{/if}
</div>
