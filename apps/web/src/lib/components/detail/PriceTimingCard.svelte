<script lang="ts">
	import { formatIsk, formatIskFull, toneClass } from '#lib/format.js';
	import type { PriceTiming } from '#lib/server/detail.js';

	interface Props {
		timing: PriceTiming;
		/** Form target (detail page path). */
		action: string;
		/** Other query parameters to keep when the form is submitted. */
		hidden?: Record<string, string>;
	}

	let { timing, action, hidden = {} }: Props = $props();

	const delta = $derived(
		timing.then.profit !== null && timing.now.profit !== null ? timing.then.profit - timing.now.profit : null
	);
	const deltaText = $derived(
		delta === null ? 'n/a' : delta > 0 ? `+${formatIsk(delta)}` : delta < 0 ? formatIsk(delta) : '±0'
	);
	const asOfLabel = $derived(
		timing.asOf.length > 10 ? timing.asOf.slice(0, 16).replace('T', ' ') + ' UTC' : timing.asOf
	);
</script>

<section class="card @container" aria-labelledby="price-timing-title">
	<div class="flex h-full flex-col justify-between gap-x-12 gap-y-4 p-5 text-sm @2xl:flex-row">
		<div>
			<h2 id="price-timing-title" class="title-3">Price timing</h2>
			<p class="mt-0.5 text-muted">What if you had bought the inputs earlier and sell today?</p>
			<!-- The answer changes in place: no jump to the top, and the field keeps the focus. -->
			<form method="GET" {action} class="mt-3" data-sveltekit-reset="false">
				{#each Object.entries(hidden) as [name, value] (name)}
					<input type="hidden" {name} {value} />
				{/each}
				<div class="flex flex-wrap items-center gap-2">
					<label for="bought-days">Inputs bought</label>
					<input
						id="bought-days"
						type="number"
						name="bought"
						min="0"
						max="60"
						step="1"
						value={timing.days}
						class="field w-18! tabular-nums"
					/>
					<span>days ago</span>
					<button type="submit" class="btn btn-primary">Apply</button>
				</div>
			</form>
			<!-- Built anew with the answer: on a translated page the old days would stay. -->
			{#key timing}
				<p class="mt-2 text-xs text-muted">
					Default {timing.defaultDays} days (chain depth × cycle length). Input prices as of {asOfLabel}.
					{#if timing.approximate}
						<span class="badge tone-warn" data-approximate>Approximate (daily averages)</span>
					{/if}
				</p>
			{/key}
		</div>
		<dl class="shrink-0 space-y-1.5 @2xl:mt-6 @2xl:w-64">
			<div class="flex justify-between gap-4">
				<dt class="text-muted">Profit, bought <span translate="no">{timing.days}</span> days ago</dt>
				<dd
					class={['font-medium tabular-nums', toneClass(timing.then.profit) || 'text-ink']}
					title={formatIskFull(timing.then.profit)}
					translate="no"
					data-then
				>
					{formatIsk(timing.then.profit)}
				</dd>
			</div>
			<div class="flex justify-between gap-4">
				<dt class="text-muted">Profit, bought today</dt>
				<dd
					class={['font-medium tabular-nums', toneClass(timing.now.profit) || 'text-ink']}
					title={formatIskFull(timing.now.profit)}
					translate="no"
					data-now
				>
					{formatIsk(timing.now.profit)}
				</dd>
			</div>
			<div class="flex items-baseline justify-between gap-4 border-t border-line pt-2">
				<dt class="font-medium text-ink">Difference</dt>
				<dd
					class={['text-lg font-semibold tabular-nums', toneClass(delta) || 'text-muted']}
					title={formatIskFull(delta)}
					translate="no"
					data-delta
				>
					{deltaText}
				</dd>
			</div>
		</dl>
	</div>
</section>
