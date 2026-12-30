<script lang="ts">
	import { enhance } from '#lib/forms.js';
	import { page } from '$app/state';
	import { actionHref } from '#lib/ledger/forms.js';
	import type { LedgerActionResult, LedgerContractRow } from '#lib/ledger/types.js';

	interface Props {
		contract: LedgerContractRow;
		/** Last action result of the page: a rejected link stays in the form with its error. */
		form?: LedgerActionResult | null;
	}

	let { contract, form = null }: Props = $props();

	const ref = $derived(`contract:${contract.contractId}`);
	const failed = $derived(form?.ref === ref && Boolean(form.error) ? form : null);
	/** Until the link is changed. */
	let error = $derived(failed?.error);
	/** Stays as typed until the server has answered. */
	let link = $derived(failed?.action === 'contractJanice' ? (failed.link ?? '') : '');

	let saving = $state(false);
	const submit = () => {
		saving = true;
		return async ({ update }: { update: (o?: { reset?: boolean; navigate?: boolean }) => Promise<void> }) => {
			await update({ reset: false, navigate: false });
			saving = false;
		};
	};
</script>

<div
	class="space-y-2 border-t border-line pt-3 pb-2 text-xs sm:ps-2 sm:pe-4"
	data-contract-janice={contract.contractId}
>
	<form
		method="POST"
		action={actionHref(page.url, 'contractJanice')}
		class="flex max-w-xl items-end gap-2"
		{@attach enhance(submit)}
		data-janice-apply
	>
		<input type="hidden" name="ref" value={ref} />
		<label class="label min-w-0 flex-1 space-y-1">
			<span class="block">Price with a Janice appraisal</span>
			<input
				name="link"
				inputmode="url"
				required
				autocomplete="off"
				placeholder="https://janice.e-351.com/a/…"
				class="field field-sm"
				aria-invalid={(error && failed?.action === 'contractJanice') || undefined}
				oninput={() => (error = undefined)}
				bind:value={link}
			/>
		</label>
		<button type="submit" class="btn btn-accent btn-sm" disabled={saving}>Apply</button>
	</form>
	{#if error}
		<p class="text-loss" role="alert" data-form-error>{error}</p>
	{/if}
	{#if contract.janiceOwn}
		<form
			method="POST"
			action={actionHref(page.url, 'removeContractJanice')}
			class="flex flex-wrap items-center gap-2"
			{@attach enhance(submit)}
			data-janice-remove
		>
			<input type="hidden" name="ref" value={ref} />
			<span class="text-muted">
				You chose appraisal {contract.janiceCode}. Removing it prices this contract by {contract.titleJanice
					? 'the Janice link in its title'
					: 'your contract price rule'} again.
			</span>
			<button type="submit" class="btn btn-sm" disabled={saving}>Remove your appraisal</button>
		</form>
	{/if}
</div>
