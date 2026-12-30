<script lang="ts">
	import { page } from '$app/state';
	import Planner from '#lib/components/planner/Planner.svelte';
	import Seo from '#lib/seo/Seo.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<Seo
	title="Planner"
	description="Plan EVE Online reaction slots: pick products and lines, see the intermediates to run, build-up cycles, shopping lists with multibuy, initial investment, profit per cycle and market volume share."
	path="/planner"
/>

{#if data.available}
	<Planner {data} share={page.url.searchParams.get('s')} />
{:else}
	<section class="mx-auto max-w-2xl py-16 text-center">
		<h1 class="title-1">Reaction planner</h1>
		<h2 class="title-3 mt-4">Data not available yet</h2>
		<p class="mt-1 text-muted">
			Reaction and market data have not been published yet. Please check back in a few minutes.
		</p>
	</section>
{/if}
