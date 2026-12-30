<script lang="ts" module>
	export interface Metric {
		label: string;
		text: string;
		/** Exact value, shown on hover. */
		title?: string;
		/** What the label means, shown on hover. */
		hint?: string;
		/** Text colour (`toneClass` of a profit). */
		tone?: string;
		field?: string;
		/** Small line below the value. */
		note?: string;
		noteField?: string;
		/** Used part of the whole, drawn as a bar below the value: red above 1. */
		fill?: number;
	}
</script>

<script lang="ts">
	import CostShares, { type Share } from '#lib/components/CostShares.svelte';
	import { formatIsk, formatIskFull } from '#lib/format.js';

	interface Props {
		/** The answer: one big number. */
		lead: Metric;
		results: Metric[];
		/** Value of the output and what it goes to; `null` when a price is missing. */
		balance: { output: number; caption: string; shares: Share[] } | null;
		facts?: Metric[];
	}

	let { lead, results, balance, facts = [] }: Props = $props();
</script>

{#snippet metric(m: Metric, size: string)}
	<div class={[m.fill !== undefined && '@6xl:min-w-36']} data-metric={m.label}>
		<dt class="label" title={m.hint}>{m.label}</dt>
		<dd
			class={['whitespace-nowrap tabular-nums', size, m.tone || 'text-ink']}
			title={m.title}
			translate="no"
			data-field={m.field}
		>
			{m.text}
		</dd>
		{#if m.fill !== undefined}
			<dd class="my-1 h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden="true" data-fill>
				<span
					class={['block h-full rounded-full', m.fill > 1 ? 'bg-loss' : 'bg-accent']}
					style:width="{Math.min(1, m.fill) * 100}%"
				></span>
			</dd>
		{/if}
		{#if m.note}
			<dd
				class={['text-xs tabular-nums', m.fill !== undefined && m.fill > 1 ? 'text-loss' : 'text-muted']}
				translate="no"
				data-field={m.noteField}
			>
				{m.note}
			</dd>
		{/if}
	</div>
{/snippet}

{#snippet value(isk: number)}
	<span class="font-medium text-ink" title={formatIskFull(isk)} translate="no">{formatIsk(isk)}</span>
{/snippet}

<div class="card">
	<div class="flex flex-wrap justify-between gap-x-10 gap-y-3 px-4 pt-3 pb-2.5">
		<div class="flex flex-wrap items-end gap-x-8 gap-y-3">
			<dl>{@render metric(lead, 'figure text-3xl')}</dl>
			<dl class="flex flex-wrap gap-x-8 gap-y-3">
				{#each results as m (m.label)}
					{@render metric(m, 'text-xl font-semibold')}
				{/each}
			</dl>
		</div>
		{#if facts.length > 0}
			<dl
				class="grid grow grid-cols-2 gap-x-6 gap-y-3 @max-6xl:w-full @max-6xl:border-t @max-6xl:border-line @max-6xl:pt-4 @xl:grid-cols-4 @6xl:flex @6xl:grow-0 @6xl:gap-x-10"
			>
				{#each facts as m (m.label)}
					{@render metric(m, 'text-[0.9375rem] font-medium')}
				{/each}
			</dl>
		{/if}
	</div>
	{#if balance && balance.output > 0}
		<div class="px-4 pb-3" data-shares>
			{#if balance.shares.some((s) => s.value < 0)}
				<p class="mb-1.5 text-[0.8125rem] text-muted">
					What it costs, against the {@render value(balance.output)} of {balance.caption}
				</p>
			{:else}
				<p class="mb-1.5 text-[0.8125rem] text-muted">
					Where the {@render value(balance.output)} of {balance.caption} goes
				</p>
			{/if}
			<CostShares output={balance.output} shares={balance.shares} />
		</div>
	{/if}
</div>
