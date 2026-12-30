<script lang="ts">
	import { formatRelative, formatUtc } from '#lib/format.js';

	let { ms }: { ms: number } = $props();

	let now = $state(Date.now());
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 60_000);
		return () => clearInterval(timer);
	});
</script>

<!-- `ms` is newer than `now` right after a refresh: that is "just now", not the future. -->
<time datetime={new Date(ms).toISOString()} title={formatUtc(ms)}>
	{formatRelative(ms, Math.max(now, ms))}
</time>
