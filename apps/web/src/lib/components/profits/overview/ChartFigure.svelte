<script lang="ts" module>
	import type { ChartProps } from '@flowbite-svelte-plugins/chart';
	import type { Component } from 'svelte';

	export type LoadChart = () => Promise<Component<ChartProps>>;
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { containTooltips } from '#lib/charts.js';
	import { isDark } from '#lib/theme.svelte.js';

	interface Props {
		/** `data-chart` of the figure. */
		key: string;
		title: string;
		hint: string;
		/** Says why there is nothing to draw; null draws the chart. */
		empty: string | null;
		/** ApexCharts options by theme and size of the plot in px (the axes label as many ticks as fit). */
		options: (dark: boolean, width: number, height: number) => ChartProps['options'];
		/** CSS height of the plot (`cqi`: share of the figure's width); a taller figure gives it more. */
		height: string;
		/** Test seam: resolves the chart component (defaults to the lazily loaded ApexCharts wrapper). */
		loadChart?: LoadChart;
		class?: string;
	}

	let {
		key,
		title,
		hint,
		empty,
		options,
		height,
		// Dynamic import: ApexCharts touches `window` at import time, so it must stay out of the SSR bundle.
		loadChart = () => import('@flowbite-svelte-plugins/chart').then((m) => m.Chart as Component<ChartProps>),
		class: className = ''
	}: Props = $props();

	// onMount never runs during SSR, so the charts are rendered client-side only.
	let Chart = $state<Component<ChartProps> | null>(null);
	let width = $state(0);
	let plotHeight = $state(0);
	// Follows the theme toggle: the charts recolour without a reload.
	const dark = $derived(isDark());
	/** Drawn at once instead of growing in: after a theme switch the same chart only changes its colours. */
	let still = prefersReducedMotion.current;
	$effect.pre(() => {
		void dark;
		return () => (still = true);
	});
	const chartOptions = $derived.by(() => {
		const o = options(dark, width, plotHeight);
		return still ? { ...o, chart: { ...o?.chart, animations: { enabled: false } } } : o;
	});

	onMount(() => {
		loadChart().then((c) => (Chart = c));
	});
</script>

<figure class="@container flex min-w-0 flex-col {className}" data-chart={key} {@attach containTooltips}>
	<figcaption>
		<span class="title-3 block">{title}</span>
		<span class="block text-xs text-muted">{hint}</span>
	</figcaption>
	{#if empty}
		<p
			class="flex min-h-40 flex-1 items-center justify-center p-4 text-center text-sm text-balance text-muted"
			data-empty
		>
			{empty}
		</p>
	{:else}
		<!-- Out of the flow, so the chart follows the height of the figure and never holds it open. -->
		<div class="relative mt-2 flex-1" style:min-height={height}>
			<div class="absolute inset-0" bind:clientWidth={width} bind:clientHeight={plotHeight}>
				<!--
					Not before the plot is measured: a chart being created loses the update with its real width.
					Recreated on a theme toggle: a live chart switching theme mode takes ApexCharts' own colours.
				-->
				{#if Chart && width}{#key dark}<Chart options={chartOptions} />{/key}{/if}
			</div>
		</div>
	{/if}
</figure>
