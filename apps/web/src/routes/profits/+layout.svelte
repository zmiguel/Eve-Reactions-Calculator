<script lang="ts" module>
	/** The profits pages, in tab order. */
	export const PROFITS_TABS = [
		{ href: '/profits', label: 'Overview' },
		{ href: '/profits/jobs', label: 'Jobs' },
		{ href: '/profits/ledger', label: 'Ledger' }
	] as const;
</script>

<script lang="ts">
	import PageHeader from '#lib/components/PageHeader.svelte';
	import TabNav from '#lib/components/TabNav.svelte';
	import ProfitsGate from '#lib/components/profits/ProfitsGate.svelte';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, children } = $props();
</script>

{#if data.access === 'ok'}
	<TabNav label="Profits pages" tabs={PROFITS_TABS} />
	{@render children()}
{:else}
	<Seo
		title="Profits"
		description="Profit of your EVE Online reaction jobs, trades and contracts."
		path="/profits"
		noindex
	/>
	<PageHeader title="Profits" />
	<ProfitsGate access={data.access} loginHref={data.loginHref} />
{/if}
