<script lang="ts">
	import SplitBar from '#lib/components/profits/SplitBar.svelte';

	/** Where a job's output went: sold, used by later jobs or in manufacturing, or still unsold (paler, as in the charts). */
	let {
		soldQty,
		usedQty,
		manufacturedQty,
		unsoldQty,
		size = 'sm',
		legend = false
	}: {
		soldQty: number;
		usedQty: number;
		manufacturedQty: number;
		unsoldQty: number;
		size?: 'sm' | 'md';
		legend?: boolean;
	} = $props();
</script>

<SplitBar
	{size}
	{legend}
	segments={[
		{ label: 'sold', value: soldQty, tone: 'gain' },
		{ label: 'used by later jobs', value: usedQty, tone: 'accent' },
		{ label: 'used in manufacturing', value: manufacturedQty, tone: 'share-fee' },
		{ label: 'unsold', value: unsoldQty, tone: 'share-unsold' }
	]}
/>
