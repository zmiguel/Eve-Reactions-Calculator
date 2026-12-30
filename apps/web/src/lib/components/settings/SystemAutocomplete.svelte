<script lang="ts">
	import { tick } from 'svelte';
	import { formatPct } from '#lib/format.js';
	import type { SystemSummary } from '#lib/settings/fields.js';

	interface Props {
		/** Field-name prefix of the profile: posts `<prefix>.systemId` (hidden) and `<prefix>.system` (text). */
		prefix: string;
		/** Chosen system; `null` while the text does not name a picked system. */
		selected: SystemSummary | null;
		/** Visible text (the system name, or what the visitor typed). */
		text: string;
		error?: string;
		/** Delay before querying `/api/v2/systems` after typing. */
		debounceMs?: number;
	}

	let { prefix, selected = $bindable(), text = $bindable(), error, debounceMs = 250 }: Props = $props();

	const id = $props.id();
	const listId = `${id}-list`;
	let results = $state<SystemSummary[]>([]);
	let open = $state(false);
	let active = $state(-1);
	let status = $state<'idle' | 'loading' | 'empty' | 'error'>('idle');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let controller: AbortController | undefined;
	/** The field has the focus: only then a late answer may open the list. */
	let focused = false;

	async function search(q: string) {
		controller?.abort();
		controller = new AbortController();
		status = 'loading';
		try {
			const response = await fetch(`/api/v2/systems?q=${encodeURIComponent(q)}&limit=10`, {
				signal: controller.signal
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			results = (await response.json()) as SystemSummary[];
			status = results.length === 0 ? 'empty' : 'idle';
			active = results.length > 0 ? 0 : -1;
			// A name typed to the end needs no pick.
			selected ??= results.find((r) => r.name.toLowerCase() === q.toLowerCase()) ?? null;
			open = focused;
			await tick();
			document.getElementById(listId)?.scrollIntoView({ block: 'nearest' });
		} catch (e) {
			if ((e as Error).name === 'AbortError') return;
			results = [];
			status = 'error';
			open = focused;
		}
	}

	function oninput() {
		if (selected && text.trim().toLowerCase() !== selected.name.toLowerCase()) selected = null;
		clearTimeout(timer);
		const q = text.trim();
		if (q.length < 2) {
			controller?.abort();
			results = [];
			open = false;
			status = 'idle';
			return;
		}
		timer = setTimeout(() => search(q), debounceMs);
	}

	function choose(system: SystemSummary) {
		clearTimeout(timer);
		controller?.abort();
		selected = system;
		text = system.name;
		open = false;
		results = [];
		active = -1;
	}

	async function move(event: KeyboardEvent, by: number) {
		event.preventDefault();
		active = (active + by + results.length) % results.length;
		await tick();
		document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
	}

	function onkeydown(event: KeyboardEvent) {
		if (!open) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			open = false;
		} else if (results.length === 0) return;
		else if (event.key === 'ArrowDown') void move(event, 1);
		else if (event.key === 'ArrowUp') void move(event, -1);
		else if (event.key === 'Enter' && active >= 0) {
			// Picking a suggestion must not submit the settings form.
			event.preventDefault();
			choose(results[active]);
		}
	}

	const message = $derived(
		!open || results.length > 0
			? ''
			: status === 'error'
				? 'Search failed, type the exact name instead'
				: 'No reaction system found'
	);
	const popup =
		'absolute z-30 w-full overflow-y-auto rounded-lg border border-line-strong bg-surface py-1 text-sm';

	/** Security colours as players know them from the game. */
	const BAND: Record<string, string> = {
		highsec: 'text-gain',
		lowsec: 'text-warn',
		nullsec: 'text-loss',
		wormhole: 'text-violet'
	};
</script>

<div class="relative space-y-1">
	<label for={id} class="label block">System</label>
	<input type="hidden" name={`${prefix}.systemId`} value={selected?.id ?? ''} />
	<input
		{id}
		name={`${prefix}.system`}
		type="text"
		role="combobox"
		autocomplete="off"
		spellcheck="false"
		placeholder="Type at least 2 letters"
		aria-autocomplete="list"
		aria-expanded={open && results.length > 0}
		aria-controls={listId}
		aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
		aria-invalid={error ? true : undefined}
		aria-describedby={`${id}-hint`}
		class="field"
		bind:value={text}
		{oninput}
		{onkeydown}
		onfocus={() => (focused = true)}
		onblur={() => (focused = open = false)}
	/>
	{#if open && results.length > 0}
		<!-- The scroll margin keeps it clear of the bar with the save button. -->
		<ul
			id={listId}
			role="listbox"
			aria-label="Matching systems"
			class={[popup, 'max-h-64 scroll-mb-24 max-sm:scroll-mb-36']}
		>
			{#each results as system, i (system.id)}
				<li
					id={`${listId}-${i}`}
					role="option"
					aria-selected={i === active}
					class={[
						'flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-ink pointer-coarse:min-h-11',
						i === active && 'bg-accent-soft outline-2 -outline-offset-2 outline-accent'
					]}
					onmousedown={(event) => {
						event.preventDefault();
						choose(system);
					}}
					onmouseenter={() => (active = i)}
				>
					<span class="font-medium" translate="no">{system.name}</span>
					<span class="text-xs text-muted">
						<span translate="no">{system.regionName ?? ''}</span> ·
						<span class={BAND[system.securityBand]}>{system.securityBand}</span>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
	<!-- Texts that change are elements of their own: the browser's translation takes a bare one out of Svelte's reach. -->
	<p role="status" class={message ? [popup, 'px-3 py-2.5 text-muted'] : 'sr-only'}>
		{#key message}<span>{message}</span>{/key}
	</p>
	<p id={`${id}-hint`} class="text-xs text-muted">
		{#if error}
			<span class="text-loss">{error}</span>
		{:else if selected}
			<span translate="no">{selected.regionName ?? 'Unknown region'}</span> ·
			<span class={BAND[selected.securityBand]}>{selected.securityBand}</span> · cost index
			<span translate="no">
				{selected.reactionCostIndex === null ? 'unknown' : formatPct(selected.reactionCostIndex * 100, 2)}
			</span>
		{:else}
			<span>Lowsec, nullsec or J-space system name</span>
		{/if}
	</p>
</div>
