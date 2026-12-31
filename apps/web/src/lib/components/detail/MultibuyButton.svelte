<script lang="ts">
	import { ChevronRightOutline } from 'flowbite-svelte-icons';

	interface Props {
		/** Multibuy text (`Name<TAB>Quantity` lines) from `lineItemsMultibuy()`. */
		text: string;
	}

	let { text }: Props = $props();
	let status = $state<'idle' | 'copied' | 'failed'>('idle');
	let open = $state(false);
	const uid = $props.id();
	const count = $derived(text === '' ? 0 : text.split('\n').length);
	const items = $derived(`${count} ${count === 1 ? 'item' : 'items'}`);

	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			status = 'copied';
		} catch {
			// No clipboard permission (or no secure context): fall back to the selectable list.
			status = 'failed';
			open = true;
		}
	}

	$effect(() => {
		if (status !== 'copied') return;
		const timer = setTimeout(() => (status = 'idle'), 2000);
		return () => clearTimeout(timer);
	});
</script>

<!-- Stands in a wrapping row: the opened list takes a line of its own, and the buttons stay under the pointer. -->
{#if count > 0}
	<div class="relative flex items-center justify-end text-sm" data-multibuy>
		<button
			type="button"
			class="btn min-w-30"
			onclick={copy}
			data-rybbit-event="multibuy_copy"
			data-rybbit-prop-items={count}
		>
			<!-- Elements, not bare text: a browser's translation replaces text nodes, which then stay. -->
			{#if status === 'copied'}<span>Copied</span>{:else}<span>Copy multibuy</span>{/if}
		</button>
		<span role="status" class="text-xs text-muted">
			{#if status === 'copied'}
				<!-- Lies over what is below, so the button stays under the pointer. -->
				<span
					class="pointer-events-none absolute end-0 top-10 z-10 max-sm:start-0 max-sm:end-auto rounded-md border border-line-strong bg-raised px-2 py-1 whitespace-nowrap text-ink pointer-coarse:top-12"
				>
					{items} copied for the in-game multibuy window
				</span>
			{:else if status === 'failed'}
				<span class="sr-only">Clipboard unavailable. Copy the list below.</span>
			{/if}
		</span>
		<button
			type="button"
			class="ms-3 inline-flex cursor-pointer items-center gap-0.5 text-xs text-muted hover:text-ink pointer-coarse:min-h-11"
			aria-expanded={open}
			aria-controls={uid}
			onclick={() => (open = !open)}
		>
			<ChevronRightOutline class={['h-3.5 w-3.5', open && 'rotate-90']} aria-hidden="true" />
			<span>Multibuy list</span>
		</button>
	</div>
	<div id={uid} class="basis-full" hidden={!open}>
		{#if status === 'failed'}
			<p class="mb-1 text-xs text-warn" aria-hidden="true">Clipboard unavailable. Copy the list below.</p>
		{/if}
		<textarea
			readonly
			rows={Math.min(count, 12)}
			class="field block font-mono text-xs!"
			aria-label="Multibuy list"
			value={text}
			onfocus={(event) => event.currentTarget.select()}></textarea>
	</div>
{/if}
