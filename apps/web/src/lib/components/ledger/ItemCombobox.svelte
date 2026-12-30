<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { ManualItemChoice } from '#lib/ledger/types.js';

	interface Props {
		choices: ManualItemChoice[];
		/** Visible text (`item` field): what the visitor typed or the picked item's name. */
		text?: string;
		/** Picked type (`typeId` field, hidden); empty while the text does not name a picked item. */
		typeId?: string;
		label?: string;
		/** Why the item was rejected: marks the field and stands under it. */
		error?: string;
		/** Suggestions shown at most. */
		limit?: number;
	}

	let { choices, text = '', typeId = '', label = 'Item', error, limit = 12 }: Props = $props();

	const id = $props.id();
	const listId = `${id}-list`;
	// The page re-creates the field (`{#key}`) when it sends new values.
	let value = $state(untrack(() => text));
	let picked = $state(untrack(() => typeId));
	let open = $state(false);
	let active = $state(-1);

	const GROUP_LABEL: Record<ManualItemChoice['group'], string> = {
		material: 'Reaction material',
		product: 'Reaction product',
		other: 'Other item'
	};

	/** Names containing the typed text, those starting with it first (choices keep their group order). */
	const results = $derived.by(() => {
		const q = value.trim().toLowerCase();
		if (q.length < 2) return [];
		const starts: ManualItemChoice[] = [];
		const contains: ManualItemChoice[] = [];
		for (const c of choices) {
			const name = c.name.toLowerCase();
			if (name.startsWith(q)) starts.push(c);
			else if (name.includes(q)) contains.push(c);
			if (starts.length >= limit) break;
		}
		return [...starts, ...contains].slice(0, limit);
	});

	function oninput() {
		const choice = choices.find((c) => String(c.typeId) === picked);
		if (picked && choice?.name.toLowerCase() !== value.trim().toLowerCase()) picked = '';
		open = value.trim().length >= 2;
		active = 0;
	}

	function choose(choice: ManualItemChoice) {
		value = choice.name;
		picked = String(choice.typeId);
		open = false;
		active = -1;
	}

	/** The list is lower than its options: it scrolls along with the arrow keys. */
	async function mark(option: number) {
		active = option;
		await tick();
		document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
	}

	function onkeydown(event: KeyboardEvent) {
		if (!open || results.length === 0) return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			void mark((active + 1) % results.length);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			void mark((active - 1 + results.length) % results.length);
		} else if (event.key === 'Enter' && active >= 0) {
			// Picking a suggestion must not submit the form.
			event.preventDefault();
			choose(results[active]);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			open = false;
		}
	}
</script>

<div class="relative" data-item-combobox>
	<label for={id} class="label mb-1 block">{label}</label>
	<input type="hidden" name="typeId" value={picked} />
	<input
		{id}
		name="item"
		type="text"
		role="combobox"
		required
		autocomplete="off"
		spellcheck="false"
		placeholder="Item name"
		aria-autocomplete="list"
		aria-expanded={open && results.length > 0}
		aria-controls={listId}
		aria-activedescendant={open && active >= 0 && results.length > 0 ? `${listId}-${active}` : undefined}
		aria-invalid={error ? true : undefined}
		aria-describedby={`${id}-hint`}
		class="field"
		bind:value
		{oninput}
		{onkeydown}
		onblur={() => (open = false)}
	/>
	{#if open && results.length > 0}
		<ul
			id={listId}
			role="listbox"
			aria-label="Matching items"
			class="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-line-strong bg-surface p-1 text-sm"
		>
			{#each results as choice, i (choice.typeId)}
				<li
					id={`${listId}-${i}`}
					role="option"
					aria-selected={i === active}
					class={[
						'flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-ink pointer-coarse:min-h-11',
						i === active && 'bg-accent-soft outline-2 -outline-offset-2 outline-accent'
					]}
					onmousedown={(event) => {
						event.preventDefault();
						choose(choice);
					}}
					onmousemove={() => (active = i)}
					data-choice={choice.typeId}
				>
					<span class="font-medium" translate="no">{choice.name}</span>
					<span class="text-xs text-muted">{GROUP_LABEL[choice.group]}</span>
				</li>
			{/each}
		</ul>
	{/if}
	<p
		id={`${id}-hint`}
		class={['mt-1 text-xs', error ? 'text-loss' : 'text-muted']}
		data-field-error={error && 'item'}
	>
		{error ?? 'Type the name and pick it from the list.'}
	</p>
</div>
