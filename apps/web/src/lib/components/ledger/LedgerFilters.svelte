<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { toFilters, withoutEmptyParams } from '#lib/ledger/forms.js';
	import type { LedgerConnectionOption, LedgerFilters, LedgerItemType } from '#lib/ledger/types.js';

	interface Props {
		filters: LedgerFilters;
		types: LedgerItemType[];
		connections: LedgerConnectionOption[];
		/** Nothing matches: "Clear filters" then stands in the empty table instead. */
		none?: boolean;
	}

	let { filters, types, connections, none = false }: Props = $props();

	/** With JS every change applies at once; without it the Filter button submits the form. */
	let enhanced = $state(false);
	onMount(() => (enhanced = true));

	/** Applies the form with JS, leaving its empty fields out of the address. */
	function apply(form: HTMLFormElement) {
		void goto(withoutEmptyParams('/profits/ledger', new FormData(form)), { reset: false });
	}

	const PERIODS = [
		{ value: '', label: 'All time' },
		{ value: '7', label: '7 days' },
		{ value: '30', label: '30 days' },
		{ value: '90', label: '90 days' },
		{ value: '365', label: '1 year' }
	];
	const DIRECTIONS = [
		{ value: '', label: 'All' },
		{ value: 'in', label: 'Bought' },
		{ value: 'out', label: 'Sold' },
		{ value: 'transfer', label: 'Transfers' }
	];

	const filtered = $derived(
		filters.period !== null ||
			filters.typeId !== null ||
			filters.direction !== null ||
			filters.kind !== null ||
			filters.connection !== null ||
			filters.review
	);

	const label = 'label min-w-0 space-y-1';
	/** As high as the segmented control beside them. */
	const HEIGHT = 'min-h-9 pointer-coarse:min-h-12';
	const field = `field field-sm ${HEIGHT}`;
</script>

<form
	method="GET"
	action="/profits/ledger"
	class="flex flex-wrap items-end gap-x-4 gap-y-3"
	onchange={(e) => apply(e.currentTarget)}
	onsubmit={(e) => {
		e.preventDefault();
		apply(e.currentTarget);
	}}
	data-filters
>
	<fieldset class="max-sm:w-full">
		<legend class="label mb-1">Direction</legend>
		<div class="seg max-sm:flex">
			{#each DIRECTIONS as d (d.value)}
				<label>
					<input
						type="radio"
						name="direction"
						value={d.value}
						checked={(filters.direction ?? '') === d.value}
						class="sr-only"
					/>
					{d.label}
				</label>
			{/each}
		</div>
	</fieldset>
	<div class="grid grid-cols-2 gap-x-4 gap-y-3 max-sm:w-full sm:flex sm:flex-wrap">
		<label class={label}>
			<span class="block">Period</span>
			<!-- The value on the select, not `selected` on an option: it follows "Clear filters" and Back. -->
			<select name="period" class={field} value={String(filters.period ?? '')}>
				{#each PERIODS as p (p.value)}
					<option value={p.value}>{p.label}</option>
				{/each}
			</select>
		</label>
		<label class={label}>
			<span class="block">Kind</span>
			<select name="kind" class={field} value={filters.kind ?? ''}>
				<option value="">All kinds</option>
				<option value="market">Market</option>
				<option value="contract">Contracts</option>
				<option value="manual">Entered by you</option>
			</select>
		</label>
		<label class={[label, 'sm:max-w-56', connections.length < 2 && 'max-sm:col-span-2']}>
			<span class="block">Item</span>
			<select name="type" class={field} value={String(filters.typeId ?? '')}>
				<option value="">All items</option>
				{#if filters.typeId !== null && !types.some((t) => t.typeId === filters.typeId)}
					<!-- An item without a trade (its page links here): the menu would be blank. -->
					<option value={String(filters.typeId)}>Item {filters.typeId}</option>
				{/if}
				{#each types as t (t.typeId)}
					<option value={String(t.typeId)} translate="no">{t.name}</option>
				{/each}
			</select>
		</label>
		{#if connections.length > 1}
			<label class={label}>
				<span class="block">Connection</span>
				<select name="connection" class={field} value={String(filters.connection ?? '')}>
					<option value="">All connections</option>
					{#each connections as c (c.sourceId)}
						<option value={String(c.sourceId)} translate="no">{c.name}</option>
					{/each}
				</select>
			</label>
		{/if}
	</div>
	<label class="flex {HEIGHT} cursor-pointer items-center gap-2.5 text-sm">
		<input type="checkbox" role="switch" name="review" value="1" checked={filters.review} class="switch" />
		Needs review only
	</label>
	{#if !enhanced}
		<button type="submit" class="btn">Filter</button>
	{/if}
	{#if filtered && !none}
		<a
			href="/profits/ledger"
			class="btn btn-sm {HEIGHT}"
			data-sveltekit-reset="false"
			onclick={toFilters}
			data-clear
		>
			Clear filters
		</a>
	{/if}
</form>
