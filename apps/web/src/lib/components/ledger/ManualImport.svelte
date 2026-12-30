<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { tick } from 'svelte';
	import { enhance } from '#lib/forms.js';
	import Isk from '#lib/components/profits/Isk.svelte';
	import { formatNumber, formatUtc } from '#lib/format.js';
	import type { ManualActionResult } from '#lib/ledger/types.js';

	interface Props {
		/** Last answer to this form: `check` carries the preview, a failed `import` its errors. */
		form?: ManualActionResult | null;
	}

	let { form = null }: Props = $props();

	const preview = $derived(form?.preview ?? null);
	const count = $derived(preview?.rows.length ?? 0);

	let busy = $state(false);
	const submit =
		(adds: boolean): SubmitFunction =>
		() => {
			busy = true;
			return async ({ result, update }) => {
				await update({ reset: adds, navigate: false });
				busy = false;
				if (!adds || result.type !== 'success') return;
				await tick();
				// The preview with its button is gone.
				document.querySelector<HTMLElement>('[data-notice]')?.focus();
			};
		};

	const EXAMPLE = ['2026-10-01 Neodymium 10,000 1,250.50', '2026-10-02 14:30 Hydrogen Fuel Block 500 17500'];
</script>

<div class="@container flex-1" data-import>
	<form
		method="POST"
		action="?/check"
		class="flex h-full flex-col gap-4 p-5 pt-0"
		{@attach enhance(submit(false))}
	>
		<div class="grid items-start gap-x-6 gap-y-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
			<label class="label flex flex-col gap-1">
				<span class="block">Purchases, one per line</span>
				<!-- No value until an action answers: hydration then keeps what was typed before JS loaded.
				 maxlength: the server's `MAX_IMPORT_TEXT`. Its height ends the card level with the form beside it. -->
				<textarea
					name="text"
					rows="8"
					maxlength="60000"
					spellcheck="false"
					class="field font-mono text-xs! @4xl:min-h-66"
					aria-invalid={form?.error ? true : undefined}
					value={form?.text}></textarea>
			</label>
			<div class="space-y-2 text-xs text-muted">
				<p>Each line: date, item, quantity, unit price. Example:</p>
				<pre
					class="whitespace-pre-wrap rounded-md bg-page px-2.5 py-2 font-mono text-ink-2"
					translate="no"
					data-example>{EXAMPLE.join('\n')}</pre>
				<ul class="list-disc space-y-1 ps-4">
					<li>Dates are UTC (EVE time) as YYYY-MM-DD, optionally followed by HH:MM.</li>
					<li>The item is the exact name, as in game.</li>
					<li>Numbers may use commas between thousands and a point for decimals.</li>
					<li>Fields can be separated by spaces or tabs, so rows copied from a spreadsheet work too.</li>
					<li>At most 500 lines at a time.</li>
				</ul>
			</div>
		</div>
		{#if form?.error}
			<p class="note tone-loss" role="alert" data-import-error>{form.error}</p>
		{/if}
		<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
			<button type="submit" class="btn" disabled={busy}>Check</button>
			Shows what would be added; nothing is saved yet.
		</div>
	</form>

	{#if preview}
		<section class="space-y-3 border-t border-line pt-4 pb-5" data-preview>
			<p class="px-5 text-sm font-medium text-ink" data-preview-summary>
				{formatNumber(count)}
				{count === 1 ? 'purchase' : 'purchases'} can be added{#if preview.errors.length},
					{formatNumber(preview.errors.length)}
					{preview.errors.length === 1 ? 'line has' : 'lines have'} a problem and will be left out{/if}.
			</p>
			{#if preview.errors.length}
				<ul class="note tone-warn mx-5 max-h-40 space-y-0.5 overflow-auto" data-preview-errors>
					{#each preview.errors as e (e.line)}
						<li data-error-line={e.line}>Line {e.line}: {e.message}</li>
					{/each}
				</ul>
			{/if}
			{#if count}
				<div class="relative max-h-72 overflow-auto border-y border-line">
					<table class="data-table" aria-label="Purchases to add">
						<thead>
							<tr>
								<th scope="col" class="ps-5! max-sm:hidden">Line</th>
								<th scope="col" class="max-sm:ps-5!">Item</th>
								<th scope="col" class="num">Quantity</th>
								<th scope="col" class="num max-sm:pe-5!">Unit price</th>
								<th scope="col" class="num pe-5! max-sm:hidden">Total</th>
							</tr>
						</thead>
						<tbody>
							{#each preview.rows as row (row.line)}
								<tr data-preview-row={row.line}>
									<td class="ps-5! text-muted max-sm:hidden">{row.line}</td>
									<th scope="row" class="text-ink max-sm:ps-5!">
										<span translate="no">{row.name}</span>
										<span class="block text-xs text-muted">
											<span class="sm:hidden">Line {row.line} ·</span>
											{formatUtc(row.at)}
										</span>
									</th>
									<td class="num" translate="no">{formatNumber(row.quantity)}</td>
									<td class="num max-sm:pe-5!">
										<Isk value={row.unitPrice} />
										<span class="block text-xs text-muted sm:hidden">
											total <Isk value={row.unitPrice * row.quantity} />
										</span>
									</td>
									<td class="num pe-5! max-sm:hidden"><Isk value={row.unitPrice * row.quantity} /></td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
			<form method="POST" action="?/import" class="px-5" {@attach enhance(submit(true))}>
				<input type="hidden" name="text" value={form?.text ?? ''} />
				<button type="submit" class="btn btn-primary" disabled={busy || count === 0} data-import-submit>
					Add {formatNumber(count)}
					{count === 1 ? 'purchase' : 'purchases'}
				</button>
			</form>
		</section>
	{/if}
</div>
