<script lang="ts">
	interface Props {
		/** Absolute `/settings?import=…` URL. */
		url: string;
	}

	let { url }: Props = $props();
	let status = $state<'idle' | 'copied' | 'failed'>('idle');
	let input: HTMLInputElement | undefined = $state();

	async function copy() {
		try {
			await navigator.clipboard.writeText(url);
			status = 'copied';
		} catch {
			// No clipboard permission (or no secure context): select the link for manual copying.
			status = 'failed';
			input?.select();
		}
	}

	$effect(() => {
		if (status !== 'copied') return;
		const timer = setTimeout(() => (status = 'idle'), 2000);
		return () => clearTimeout(timer);
	});
</script>

<div class="flex flex-wrap items-center gap-2">
	<input
		bind:this={input}
		readonly
		value={url}
		aria-label="Share link"
		class="field min-w-0 flex-1 basis-60 font-mono text-xs!"
		onfocus={(event) => event.currentTarget.select()}
	/>
	<button
		type="button"
		class="btn"
		onclick={copy}
		data-rybbit-event="share_link_copy"
		data-rybbit-prop-kind="settings"
	>
		{status === 'copied' ? 'Copied' : 'Copy share link'}
	</button>
	<span role="status" class={status === 'idle' ? 'sr-only' : 'basis-full text-xs text-muted'}>
		{#if status === 'copied'}
			Link copied to the clipboard.
		{:else if status === 'failed'}
			Clipboard unavailable: copy the selected link.
		{/if}
	</span>
</div>
