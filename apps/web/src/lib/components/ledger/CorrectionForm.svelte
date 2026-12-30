<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { PenOutline } from 'flowbite-svelte-icons';
	import { enhance } from '#lib/forms.js';
	import { page } from '$app/state';
	import { formatIskFull } from '#lib/format.js';
	import { actionHref } from '#lib/ledger/forms.js';
	import type { LedgerActionResult, LedgerCorrectionView } from '#lib/ledger/types.js';
	import { ROW_SUMMARY } from './rows';

	interface Props {
		/** `correct` / `undo` form fields: what the price is (`transaction`, `contract_item`, `job_input`). */
		kind: 'transaction' | 'contract_item' | 'job_input';
		ref: string;
		/** Item the price is of, for the accessible name of "Correct". */
		item?: string;
		/** "Correct" stands at the top right of the nearest positioned box, beside the price source. */
		corner?: boolean;
		/** Offer "Correct" (a form with unit price and note). */
		correctable?: boolean;
		/** The user's stored correction: prefills the form and offers "Undo correction". */
		correction?: LedgerCorrectionView | null;
		/** Offer "Undo correction" without a stored value (job input batches priced by a correction). */
		undo?: boolean;
		/** Last action result of the page: a rejected correction of this price stays open with its error. */
		form?: LedgerActionResult | null;
	}

	let {
		kind,
		ref,
		item,
		corner = false,
		correctable = true,
		correction = null,
		undo = false,
		form = null
	}: Props = $props();

	/** The last answer to this price: one to another price leaves this form as it is. */
	let own: LedgerActionResult | null = null;
	const failed = $derived.by(() => {
		if (form?.ref === ref) own = form.error ? form : null;
		return own;
	});
	/** A rejected correction shows what was typed; otherwise the stored correction prefills the form. */
	const typed = $derived(failed?.action === 'correct' ? (failed.values ?? null) : null);
	// What the user opens and types stays until the server has answered.
	let open = $derived(failed?.action === 'correct');
	/** Until the price is changed. */
	let error = $derived(failed?.action === 'correct' ? failed.error : null);
	// Deriveds of their own: every save loads the rows anew, and only a changed value may replace what is typed.
	const stored = $derived(correction?.unitPrice ?? '');
	const storedNote = $derived(correction?.note ?? '');
	let unitPrice = $derived(typed?.unitPrice ?? stored);
	let note = $derived(typed?.note ?? storedNote);

	let root = $state<HTMLElement>();
	let saving = $state(false);
	const submit: SubmitFunction = () => {
		saving = true;
		return async ({ result, update }) => {
			const here = document.activeElement === document.body || root?.contains(document.activeElement);
			await update({ reset: false, navigate: false });
			saving = false;
			if (result.type !== 'success') return;
			open = false;
			// The form that was sent is gone: "Correct" gets the focus, unless the user went on to another control.
			if (here) root?.querySelector('summary')?.focus({ preventScroll: true });
		};
	};
</script>

<div
	class={['flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs', (correction || undo) && 'basis-full']}
	data-correction-for={ref}
	bind:this={root}
>
	{#if correctable}
		<!-- First, and opened on a line of its own: the link stays under the pointer that opened it. -->
		<details class={corner ? 'basis-full' : 'open:basis-full'} bind:open data-correct={ref}>
			<summary class={[ROW_SUMMARY, corner && 'absolute end-0 top-0.75']}>
				<PenOutline class="h-3.5 w-3.5" aria-hidden="true" />
				<span>
					Correct {#if item}<span class="sr-only">the price of {item}</span>{/if}
				</span>
			</summary>
			<form
				method="POST"
				action={actionHref(page.url, 'correct')}
				class={['mt-2 mb-1 flex w-full max-w-60 flex-wrap items-end gap-2', corner && 'ms-auto']}
				{@attach enhance(submit)}
			>
				<input type="hidden" name="kind" value={kind} />
				<input type="hidden" name="ref" value={ref} />
				<label class="label min-w-24 flex-1 space-y-1">
					<span class="block">Unit price (ISK)</span>
					<input
						name="unitPrice"
						inputmode="decimal"
						required
						autocomplete="off"
						class="field field-sm"
						aria-invalid={error ? true : undefined}
						oninput={() => (error = null)}
						bind:value={unitPrice}
					/>
				</label>
				<label class="label min-w-24 flex-1 space-y-1">
					<span class="block">Note (optional)</span>
					<input name="note" maxlength="200" autocomplete="off" class="field field-sm" bind:value={note} />
				</label>
				{#if error}
					<p class="w-full text-loss" role="alert" data-form-error>{error}</p>
				{/if}
				<button type="submit" class="btn btn-accent btn-sm" disabled={saving}>Save</button>
			</form>
		</details>
	{/if}
	{#if correction}
		<span class="text-muted" data-correction>
			Your price: <span class="font-medium text-ink" translate="no">
				{formatIskFull(correction.unitPrice)}
			</span>{#if correction.note}, "{correction.note}"{/if}
		</span>
	{/if}
	{#if correction || undo}
		<form method="POST" action={actionHref(page.url, 'undo')} {@attach enhance(submit)} data-undo={ref}>
			<input type="hidden" name="kind" value={kind} />
			<input type="hidden" name="ref" value={ref} />
			<button type="submit" class="btn btn-sm" disabled={saving}>Undo correction</button>
		</form>
	{/if}
	{#if failed?.action === 'undo'}
		<p class="w-full text-loss" role="alert" data-form-error>{failed.error}</p>
	{/if}
</div>
