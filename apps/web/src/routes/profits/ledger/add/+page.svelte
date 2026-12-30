<script lang="ts">
	import { ArrowLeftOutline } from 'flowbite-svelte-icons';
	import { tick } from 'svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { enhance } from '#lib/forms.js';
	import ItemCombobox from '#lib/components/ledger/ItemCombobox.svelte';
	import ManualEntriesTable from '#lib/components/ledger/ManualEntriesTable.svelte';
	import ManualImport from '#lib/components/ledger/ManualImport.svelte';
	import { lastLedger } from '#lib/components/ledger/last-ledger.js';
	import { BACK } from '#lib/components/ledger/rows.js';
	import type { ManualActionResult, ManualFormValues } from '#lib/ledger/types.js';
	import Seo from '#lib/seo/Seo.svelte';

	let { data, form } = $props();

	const result = $derived(form as ManualActionResult | null);
	/** Errors show next to their form; notices (added, imported, deleted) at the top. */
	const notice = $derived(result?.notice ?? null);
	/** The last answer to each form: sending one leaves what was typed in the other alone. */
	let answers: { add: ManualActionResult | null; list: ManualActionResult | null } = {
		add: null,
		list: null
	};
	const answer = $derived.by(() => {
		if (result?.action === 'add') answers = { ...answers, add: result };
		else if (result?.action === 'check' || result?.action === 'import')
			answers = { ...answers, list: result };
		return answers;
	});
	const values = $derived(answer.add?.values);
	/** Per field, until the user changes it. */
	let errors = $derived(answer.add?.errors ?? {});

	let adding = $state(false);
	/** The notice at the top: focused after a purchase is added (the form is rebuilt). */
	let noticeEl = $state<HTMLElement | null>(null);

	const label = 'label block space-y-1';
	/** What a rejected field needs: marked, and described by the message under it. */
	const invalid = (name: keyof ManualFormValues) =>
		errors[name] ? { 'aria-invalid': true, 'aria-describedby': `add-${name}-error` } : {};
</script>

{#snippet problem(name: keyof ManualFormValues)}
	{#if errors[name]}
		<p id="add-{name}-error" class="mt-1 text-xs text-loss" data-field-error={name}>{errors[name]}</p>
	{/if}
{/snippet}

<Seo
	title="Add purchases"
	description="Enter purchases your tracked characters and corporations did not record, for your EVE Online Reactions Calculator ledger."
	path="/profits/ledger/add"
	noindex
/>

<div class="space-y-4">
	<a href={lastLedger.href} class={BACK} data-back>
		<ArrowLeftOutline class="h-4 w-4" aria-hidden="true" />
		Back to the ledger
	</a>
	<PageHeader
		title="Add purchases"
		intro="Enter what you bought outside your tracked characters and corporations, or before tracking started."
	/>
</div>

<!-- An ultrawide screen shows the forms and the purchases side by side. -->
<div
	class="space-y-8 min-[210rem]:grid min-[210rem]:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] min-[210rem]:items-start min-[210rem]:gap-8 min-[210rem]:space-y-0"
>
	{#if notice}
		<div
			bind:this={noticeEl}
			tabindex="-1"
			role="status"
			data-notice="ok"
			class="note tone-gain col-span-full"
		>
			{notice}
		</div>
	{/if}

	<!-- Few fields need no wide card; the import does. A checked import makes its card much longer. -->
	<div
		class={[
			'grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-[42rem_minmax(0,1fr)]',
			answer.list?.preview && 'items-start'
		]}
	>
		<section class="card" aria-labelledby="add-one">
			<h2 id="add-one" class="title-3 px-5 pt-4 pb-3">One purchase</h2>
			{#key answer.add}
				<form
					method="POST"
					action="?/add"
					class="space-y-4 p-5 pt-0"
					data-add-form
					oninput={(e) => {
						const { name } = e.target as HTMLInputElement;
						if (name in errors) errors = { ...errors, [name]: undefined };
					}}
					{@attach enhance(({ formElement }) => {
						adding = true;
						const section = formElement.closest('section');
						return async ({ update, result: outcome }) => {
							await update({ navigate: false });
							adding = false;
							// The form is rebuilt: keep the focus on the outcome, not the page.
							await tick();
							if (outcome.type === 'success') noticeEl?.focus();
							else section?.querySelector<HTMLElement>('[aria-invalid], [data-add-error]')?.focus();
						};
					})}
				>
					<ItemCombobox
						choices={data.choices}
						text={values?.item ?? ''}
						typeId={values?.typeId ?? ''}
						error={errors.item}
					/>
					<div class="grid grid-cols-2 gap-4 sm:grid-cols-3">
						<div class="max-sm:col-span-2">
							<label class={label}>
								<span class="block">Date (UTC)</span>
								<input
									name="date"
									type="date"
									required
									min="2003-01-01"
									max={data.today}
									class="field"
									value={values?.date ?? data.today}
									{...invalid('date')}
								/>
							</label>
							{@render problem('date')}
						</div>
						<div>
							<label class={label}>
								<span class="block">Quantity</span>
								<input
									name="quantity"
									inputmode="numeric"
									required
									autocomplete="off"
									class="field"
									value={values?.quantity ?? ''}
									{...invalid('quantity')}
								/>
							</label>
							{@render problem('quantity')}
						</div>
						<div>
							<label class={label}>
								<span class="block">Unit price (ISK)</span>
								<input
									name="unitPrice"
									inputmode="decimal"
									required
									autocomplete="off"
									class="field"
									value={values?.unitPrice ?? ''}
									{...invalid('unitPrice')}
								/>
							</label>
							{@render problem('unitPrice')}
						</div>
					</div>
					<div>
						<label class={label}>
							<span class="block">Note (optional)</span>
							<input
								name="note"
								maxlength="200"
								autocomplete="off"
								class="field"
								value={values?.note ?? ''}
								{...invalid('note')}
							/>
						</label>
						{@render problem('note')}
					</div>
					{#if answer.add?.error}
						<p class="note tone-loss" role="alert" tabindex="-1" data-add-error>
							{answer.add.error}
						</p>
					{/if}
					<!-- A checked import has the page's main action: one primary button at a time. -->
					<button type="submit" class={['btn', !answer.list?.preview && 'btn-primary']} disabled={adding}>
						+ Add
					</button>
					<p class="text-xs text-pretty text-muted">
						Each purchase becomes a batch like a market purchase: jobs started after its date use it, oldest
						batches first, instead of a market estimate. Dates are UTC (EVE time).
					</p>
				</form>
			{/key}
		</section>

		<section class="card flex flex-col" aria-labelledby="add-many">
			<h2 id="add-many" class="title-3 px-5 pt-4 pb-3">Import a list</h2>
			<ManualImport form={answer.list} />
		</section>
	</div>

	<section class="space-y-3" aria-labelledby="entered">
		<div>
			<h2 id="entered" class="title-2">Your purchases</h2>
			<p class="mt-1 max-w-4xl text-sm text-pretty text-muted">
				"Left" is what jobs and sales have not used yet, as of the last recalculation. Deleting a purchase
				recalculates your results without it.
			</p>
		</div>
		<ManualEntriesTable data={data.entries} form={result} />
	</section>
</div>
