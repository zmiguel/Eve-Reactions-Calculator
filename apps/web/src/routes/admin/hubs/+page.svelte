<script lang="ts">
	import HubsAdminTable from '#lib/components/admin/HubsAdminTable.svelte';
	import PendingHubsTable from '#lib/components/admin/PendingHubsTable.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	const pending = $derived(data.hubs.filter((h) => h.kind === 'structure' && h.shareStatus === 'pending'));
</script>

<Seo title="Market hubs" description="Market hub administration." path="/admin/hubs" noindex />

<PageHeader
	title="Market hubs"
	intro="Order and availability of public hubs, and review of shared structure markets."
>
	{#snippet aside()}<a href="/admin" class="btn">Back to jobs</a>{/snippet}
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

<section>
	<h2 class="title-2 mb-3">
		Waiting for review <span class="font-normal text-muted">{pending.length}</span>
	</h2>
	<PendingHubsTable hubs={pending} />
</section>

<section class="mt-10">
	<h2 class="title-2 mb-3">All hubs <span class="font-normal text-muted">{data.hubs.length}</span></h2>
	<!-- No `overflow-hidden`: the delete confirmation opens over the edge. -->
	<div class="card"><HubsAdminTable hubs={data.hubs} now={data.now} /></div>
</section>
