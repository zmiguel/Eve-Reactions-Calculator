<script lang="ts">
	import type { GrantableFeature } from '@reactions/eve';
	import PermissionsForm from './PermissionsForm.svelte';

	interface Props {
		character: { characterId: number; name: string; features: readonly GrantableFeature[] };
		offeredFeatures: readonly GrantableFeature[];
	}

	let { character, offeredFeatures }: Props = $props();

	let open = $state(false);
	let dialog: HTMLDialogElement | undefined = $state();
	let trigger: HTMLAnchorElement | undefined = $state();
	const titleId = $derived(`permissions-title-${character.characterId}`);

	function show(event: MouseEvent) {
		// Modifier clicks keep the link's default (open the plain page in a new tab).
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		open = true;
		dialog?.showModal();
	}

	function close() {
		if (!open) return;
		open = false;
		dialog?.close();
		trigger?.focus();
	}

	const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"])';

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			close();
			return;
		}
		if (event.key !== 'Tab' || !dialog) return;
		// Keep Tab inside the dialog.
		const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
		if (items.length === 0) return;
		const first = items[0];
		const last = items[items.length - 1];
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	}

	$effect(() => {
		// Focus the first checkbox once the dialog content is rendered.
		if (open) dialog?.querySelector<HTMLElement>('input[type="checkbox"]')?.focus();
	});
</script>

<!-- Without JS the link opens the same form as a page. -->
<a
	bind:this={trigger}
	href="/account/permissions/{character.characterId}"
	class="btn btn-sm"
	aria-haspopup="dialog"
	aria-label="Edit permissions of {character.name}"
	onclick={show}
>
	Permissions
</a>

<dialog
	bind:this={dialog}
	aria-labelledby={titleId}
	aria-modal="true"
	{onkeydown}
	oncancel={(event) => {
		event.preventDefault();
		close();
	}}
	onclick={(event) => {
		// A click on the backdrop (the dialog element itself, outside its box) closes it.
		if (event.target === dialog) close();
	}}
	class="card m-auto w-[calc(100%-2rem)] max-w-xl scroll-pb-32 p-0 text-ink shadow-xl backdrop:bg-black/60"
>
	{#if open}
		<div class="p-5">
			<h2 id={titleId} class="title-2">Permissions of {character.name}</h2>
			<PermissionsForm {character} {offeredFeatures}>
				{#snippet actions()}
					<button type="button" class="btn" onclick={close}>Cancel</button>
				{/snippet}
			</PermissionsForm>
		</div>
	{/if}
</dialog>
