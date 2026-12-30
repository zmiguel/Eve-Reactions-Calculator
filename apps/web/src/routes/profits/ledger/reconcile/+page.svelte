<script lang="ts">
	import { ArrowLeftOutline } from 'flowbite-svelte-icons';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import ReconcileContracts from '#lib/components/ledger/ReconcileContracts.svelte';
	import ReconcileInputs from '#lib/components/ledger/ReconcileInputs.svelte';
	import { BACK } from '#lib/components/ledger/rows.js';
	import { lastLedger } from '#lib/components/ledger/last-ledger.js';
	import { formatNumber } from '#lib/format.js';
	import type { ReconcileActionResult } from '#lib/ledger/types.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	const result = $derived(form as ReconcileActionResult | null);
	const counts = $derived(data.counts);
	const nothing = $derived(data.inputs.total === 0 && data.contracts.total === 0);
</script>

<Seo
	title="Missing prices"
	description="Prices your EVE Online Reactions Calculator ledger had to estimate or could not set, to confirm or correct."
	path="/profits/ledger/reconcile"
	noindex
/>

<div class="space-y-4">
	<a href={lastLedger.href} class={BACK} data-back>
		<ArrowLeftOutline class="h-4 w-4" aria-hidden="true" />
		Back to the ledger
	</a>
	<PageHeader title="Missing prices">
		{#snippet intro()}
			The ledger had to estimate these prices or could not set them. Enter what you paid, or keep the estimate
			with "Use buy value". If you know where the items came from,
			<a href="/profits/ledger/add" class="link">add the purchase</a> instead: jobs started after it use it.
		{/snippet}
		{#snippet aside()}
			{#if data.dirty}<p class="text-sm text-muted" data-dirty>Waiting to be recalculated</p>{/if}
		{/snippet}
	</PageHeader>
</div>

<!-- An ultrawide screen shows both lists side by side. -->
<div
	class="space-y-8 min-[210rem]:grid min-[210rem]:grid-cols-2 min-[210rem]:items-start min-[210rem]:gap-8 min-[210rem]:space-y-0"
>
	{#if result?.notice}
		<div tabindex="-1" role="status" data-notice="ok" class="note tone-gain col-span-full">
			{result.notice}
		</div>
	{/if}

	{#if nothing}
		<section class="card space-y-4 p-5 text-sm" data-empty="reconcile">
			<div class="space-y-1">
				<h2 class="title-3">Nothing to reconcile</h2>
				<p class="text-muted">
					Every job input has a purchase or your price, and no contract item needs a check.
				</p>
			</div>
			<a href="/profits/ledger" class="btn">See the ledger</a>
		</section>
	{:else}
		<section class="space-y-3" aria-labelledby="inputs">
			<div>
				<h2 id="inputs" class="title-2">Job inputs without a purchase</h2>
				{#if data.inputs.total}
					<p class="mt-1 max-w-4xl text-sm text-pretty text-muted">
						<span class="font-medium text-ink" data-count="estimated">{formatNumber(counts.estimated)}</span>
						estimated at the buy value when the job started, across {formatNumber(counts.items)}
						{counts.items === 1 ? 'item' : 'items'}.
						{#if counts.unpriced > 0}
							<span class="text-warn">
								<span class="font-medium" data-count="unpriced">{formatNumber(counts.unpriced)}</span>
								counted at 0 ISK: no buy value was known.
							</span>
						{/if}
						A saved price leaves this list once your results are recalculated.
					</p>
				{/if}
			</div>
			{#if data.inputs.total}
				<ReconcileInputs data={data.inputs} form={result} />
			{:else}
				<p class="text-sm text-muted" data-empty="inputs">Every job input has a purchase or your price.</p>
			{/if}
		</section>

		<section class="space-y-3" aria-labelledby="contracts">
			<div>
				<h2 id="contracts" class="title-2">Contract items to check</h2>
				{#if data.contracts.total}
					<p class="mt-1 max-w-4xl text-sm text-pretty text-muted">
						<span class="font-medium text-ink" data-count="contracts">{formatNumber(counts.contracts)}</span>
						{counts.contracts === 1 ? 'price needs' : 'prices need'} a check. Your price for one item of a contract
						splits the rest of the contract total over its other items.
					</p>
				{/if}
			</div>
			{#if data.contracts.total}
				<ReconcileContracts data={data.contracts} form={result} />
			{:else}
				<p class="text-sm text-muted" data-empty="contracts">No contract item needs a check.</p>
			{/if}
		</section>
	{/if}
</div>
