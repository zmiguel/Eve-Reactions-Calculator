<script lang="ts">
	import { CheckOutline, FileCopyOutline } from 'flowbite-svelte-icons';

	interface Props {
		/** The item's name as the game writes it, for its market search. */
		name: string;
		/** Takes no room of its own, so a dense row keeps its height and column width. */
		overlay?: boolean;
		class?: string;
	}

	let {
		name,
		overlay = false,
		class: className = 'opacity-0 in-[tr:hover]:opacity-100 focus-visible:opacity-100'
	}: Props = $props();
	let status = $state<'idle' | 'copied' | 'failed'>('idle');

	async function copy() {
		try {
			await navigator.clipboard.writeText(name);
			status = 'copied';
		} catch {
			// No clipboard permission (or no secure context): the name next to the button can be selected.
			status = 'failed';
		}
	}

	$effect(() => {
		if (status === 'idle') return;
		const timer = setTimeout(() => (status = 'idle'), 2000);
		return () => clearTimeout(timer);
	});

	const Icon = $derived(status === 'copied' ? CheckOutline : FileCopyOutline);
	const message = $derived(
		status === 'copied' ? 'Copied' : status === 'failed' ? 'Clipboard unavailable: select the name' : ''
	);
</script>

<!-- In a table it shows with the row's hover or the keyboard focus. Touch screens select text by holding it. -->
<span class={overlay ? 'flex h-0 w-0 items-center' : 'contents'}>
	<button
		type="button"
		onclick={copy}
		aria-label="Copy {name}"
		title={message || 'Copy name'}
		class={[
			'inline-grid size-6 shrink-0 cursor-pointer place-items-center rounded-md hover:bg-raised pointer-coarse:hidden',
			status === 'copied' ? 'text-gain' : 'text-accent',
			className
		]}
		data-rybbit-event="name_copy"
	>
		<Icon class="size-4" aria-hidden="true" />
	</button>
	<span role="status" class="sr-only">{message}</span>
</span>
