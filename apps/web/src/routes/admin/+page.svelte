<script lang="ts">
	import { refreshAll } from '$app/navigation';
	import JobsTable from '#lib/components/admin/JobsTable.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { formatNumber, formatRelative, formatUtc } from '#lib/format.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	const totalPrices = $derived(data.prices.reduce((sum, p) => sum + p.rows, 0));

	/** Seconds between data refreshes while a loaded run (latest or history) is still running. */
	const REFRESH_SECONDS = 10;
	const anyRunning = $derived(data.jobs.some((job) => job.runs.some((r) => r.status === 'running')));
	$effect(() => {
		if (!anyRunning) return;
		const timer = setInterval(() => void refreshAll(), REFRESH_SECONDS * 1000);
		return () => clearInterval(timer);
	});
</script>

<Seo title="Admin" description="Site administration." path="/admin" noindex />

<PageHeader title="Admin" intro="Updater jobs, data freshness and manual triggers.">
	{#snippet aside()}<a href="/admin/hubs" class="btn">Market hubs</a>{/snippet}
</PageHeader>

{#if form?.notice}
	<p
		role="status"
		data-notice={form.notice.ok ? 'ok' : 'error'}
		class={['note mb-6', form.notice.ok ? 'tone-gain' : 'tone-loss']}
	>
		{form.notice.text}
	</p>
{/if}

<dl class="mb-8 flex flex-wrap gap-x-8 gap-y-3 border-y border-line py-3 text-sm" aria-label="Data status">
	{#if data.sde}
		<div>
			<dt class="label">SDE build</dt>
			<dd class="font-medium text-ink tabular-nums">{data.sde.buildNumber}</dd>
		</div>
		<div>
			<dt class="label">Released</dt>
			<dd class="font-medium text-ink tabular-nums" title={data.sde.releaseDate}>
				{data.sde.releaseDate.slice(0, 10)}
			</dd>
		</div>
		<div>
			<dt class="label">Imported</dt>
			<dd class="font-medium text-ink" title={formatUtc(data.sde.importedAt)}>
				{formatRelative(data.sde.importedAt, data.now)}
			</dd>
		</div>
	{:else}
		<div>
			<dt class="label">SDE build</dt>
			<dd class="text-ink-2">No SDE imported yet.</dd>
		</div>
	{/if}
	<div>
		<dt class="label">Latest prices</dt>
		<dd class="text-muted tabular-nums">
			<span class="font-medium text-ink">{formatNumber(totalPrices)}</span>
			{#each data.prices as source (source.source)}
				<span class="ms-1.5" data-source={source.source}>{source.source} {formatNumber(source.rows)}</span>
			{:else}
				No prices stored.
			{/each}
		</dd>
	</div>
	<div>
		<dt class="label">Structure hubs with errors</dt>
		<dd class="font-medium tabular-nums">
			{#if data.hubErrors.length}
				<a
					href="#hub-errors"
					class="text-loss underline decoration-current/40 underline-offset-4 pointer-coarse:py-3"
				>
					{data.hubErrors.length}, see below
				</a>
			{:else}
				<span class="text-ink">None</span>
			{/if}
		</dd>
	</div>
</dl>

<section>
	<div class="flex flex-wrap items-baseline gap-x-3">
		<h2 class="title-2">Jobs</h2>
		{#if anyRunning}
			<span class="text-sm text-muted" data-refresh>Updating every {REFRESH_SECONDS} s</span>
		{/if}
	</div>
	<div class="card mt-3 overflow-hidden"><JobsTable jobs={data.jobs} now={data.now} /></div>
</section>

{#if data.hubErrors.length}
	<section class="mt-10" id="hub-errors">
		<h2 class="title-2">Structure hubs with errors</h2>
		<ul class="card rows mt-3 max-w-4xl text-sm">
			{#each data.hubErrors as hub (hub.hubId)}
				<li>
					<div class="min-w-0 flex-1 basis-60">
						<p class="font-medium text-ink" translate="no">{hub.name}</p>
						<p class="wrap-anywhere text-loss">{hub.lastError}</p>
					</div>
					<p class="text-muted" title={formatUtc(hub.lastSuccessAt)}>
						Last success {hub.lastSuccessAt ? formatRelative(hub.lastSuccessAt, data.now) : 'never'}
					</p>
				</li>
			{/each}
		</ul>
	</section>
{/if}
