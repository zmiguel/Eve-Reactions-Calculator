<script lang="ts">
	import { formatSpan, formatUtc } from '#lib/format.js';

	/** How far a running job is, and when it ends (the exact time in the tooltip). */
	let { startDate, endDate, now }: { startDate: number; endDate: number; now: number } = $props();

	const progress = $derived(
		endDate > startDate ? Math.min(100, Math.max(0, ((now - startDate) / (endDate - startDate)) * 100)) : 100
	);
</script>

<span
	class="block h-1.5 w-full overflow-hidden rounded-full bg-raised"
	role="progressbar"
	aria-label="Job progress"
	aria-valuemin={0}
	aria-valuemax={100}
	aria-valuenow={Math.round(progress)}
	data-progress={Math.round(progress)}
>
	<span class="block h-full rounded-full bg-accent" style:width="{progress}%"></span>
</span>
<span class="shrink-0 text-xs whitespace-nowrap text-muted md:min-w-20" title={formatUtc(endDate)}>
	ends in {formatSpan(endDate - now)}
</span>
