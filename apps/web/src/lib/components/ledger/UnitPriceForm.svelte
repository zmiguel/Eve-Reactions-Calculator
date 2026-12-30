<script lang="ts">
	import { page } from '$app/state';
	import { actionHref } from '#lib/ledger/forms.js';
	import type { ReconcileActionResult } from '#lib/ledger/types.js';
	import { savePrice } from './save-price.js';

	interface Props {
		/** `correct` form fields: a job input or a contract item price. */
		kind: 'job_input' | 'contract_item';
		ref: string;
		/** Name of the item the price is of, for screen readers: the page has one such form per row. */
		item: string;
		/** Last action result of the page: a rejected price of this `ref` shows its error. */
		form?: ReconcileActionResult | null;
	}

	let { kind, ref, item, form = null }: Props = $props();

	/** Until the price is changed. */
	let failed = $derived(form?.action === 'correct' && form.ref === ref && form.error ? form.error : null);
	let saving = $state(false);
</script>

<form
	method="POST"
	action={actionHref(page.url, 'correct')}
	class="grid justify-start grid-cols-[auto_auto] gap-x-2 gap-y-1"
	data-price-form={ref}
	{@attach savePrice((busy) => (saving = busy))}
>
	<input type="hidden" name="kind" value={kind} />
	<input type="hidden" name="ref" value={ref} />
	<label class="label col-span-2 sm:sr-only" for="price-{ref}">
		Unit price <span class="sr-only">of {item}</span> (ISK)
	</label>
	<input
		id="price-{ref}"
		name="unitPrice"
		inputmode="decimal"
		required
		autocomplete="off"
		placeholder="Unit price"
		class="field field-sm w-28! max-sm:placeholder:text-transparent"
		aria-invalid={failed ? true : undefined}
		oninput={() => (failed = null)}
	/>
	<button type="submit" class="btn btn-accent btn-sm" disabled={saving}>
		Save <span class="sr-only">the price of {item}</span>
	</button>
	{#if failed}
		<p class="col-span-2 w-0 min-w-full text-xs text-loss" role="alert" data-form-error>{failed}</p>
	{/if}
</form>
