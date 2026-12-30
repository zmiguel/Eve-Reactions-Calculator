<script lang="ts">
	/** Marks a number that is an estimate; `reason` (the tooltip) says what was estimated and how. */
	let { reason }: { reason: string } = $props();
</script>

<!-- A real space before it: copied or read aloud, the number stays apart from the word. No line break in it. -->
&nbsp;<span
	class="cursor-help text-[0.6875rem] font-medium text-warn"
	title={reason}
	aria-label="estimated: {reason}"
	data-estimated
>
	est.
</span>
