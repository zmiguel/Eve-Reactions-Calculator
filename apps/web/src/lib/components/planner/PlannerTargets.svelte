<script lang="ts">
	import type { PlanTarget, Reaction, Reactor } from '@reactions/engine';
	import { ChevronDownOutline, CloseOutline } from 'flowbite-svelte-icons';
	import { tick, type Snippet } from 'svelte';
	import { formatNumber } from '#lib/format.js';
	import type { TargetFootprint } from '#lib/planner/plan.js';
	import { MAX_LINES, MAX_QUANTITY } from '#lib/planner/state.js';
	import { REACTOR_LABEL, REACTOR_TIERS } from '#lib/site.js';
	import NumberField from './NumberField.svelte';
	import OrderHelper from './OrderHelper.svelte';

	type ReactionOption = Pick<Reaction, 'blueprintTypeId' | 'name' | 'reactor' | 'tier'>;

	interface Props {
		targets: PlanTarget[];
		reactions: ReactionOption[];
		/** Slots a target needs on its own. */
		footprint?: (target: PlanTarget) => TargetFootprint;
		/** The auto-fill button and what it has to say. */
		actions?: Snippet;
		/** The saved plan is not read yet: no word about missing targets. */
		loading?: boolean;
	}

	let { targets = $bindable(), reactions, footprint, actions, loading = false }: Props = $props();

	const reactorOrder: Reactor[] = ['composite', 'biochemical', 'hybrid'];
	const groups = $derived(
		reactorOrder
			.flatMap((reactor) =>
				REACTOR_TIERS[reactor].map(({ tier, title }) => ({
					title: tier === reactor ? title : `${REACTOR_LABEL[reactor]}: ${title}`,
					options: reactions
						.filter((r) => r.reactor === reactor && r.tier === tier)
						.sort((a, b) => a.name.localeCompare(b.name))
				}))
			)
			.filter((g) => g.options.length > 0)
	);
	const byId = $derived(new Map(reactions.map((r) => [r.blueprintTypeId, r])));

	/** The visitor's targets first, then auto-fill's (each group in its order). */
	const userFirst = (list: PlanTarget[]) => [...list.filter((t) => !t.auto), ...list.filter((t) => t.auto)];
	const userRows = $derived(targets.flatMap((target, i) => (target.auto ? [] : [{ target, i }])));
	const autoRows = $derived(targets.flatMap((target, i) => (target.auto ? [{ target, i }] : [])));

	/** A change to an auto-fill target makes it the visitor's own (it moves to their list). */
	function update(index: number, patch: Partial<PlanTarget>) {
		const target = targets[index];
		if (!Object.entries(patch).some(([key, value]) => target[key as keyof PlanTarget] !== value)) return;
		const { auto, ...own } = { ...target, ...patch };
		// An own target stays the same object: its row is keyed by it and keeps its open order helper.
		const next = auto ? own : Object.assign(target, patch);
		targets = userFirst(targets.map((t, i) => (i === index ? next : t)));
	}

	let root: HTMLDivElement | undefined = $state();
	let list: HTMLUListElement | undefined = $state();
	let addButton: HTMLButtonElement | undefined = $state();

	async function add() {
		const id = groups[0]?.options[0]?.blueprintTypeId;
		if (id !== undefined) targets = userFirst([...targets, { blueprintTypeId: id, lines: 1 }]);
		// The new row may be out of view below a long list.
		await tick();
		list?.querySelector<HTMLElement>('li:last-child select')?.focus();
	}

	async function clearAuto() {
		targets = targets.filter((t) => !t.auto);
		// The button goes away: the keyboard focus moves to "Auto-fill best" above it.
		await tick();
		root?.querySelector<HTMLElement>('[data-autofill] button')?.focus();
	}

	/** The button goes away with its row: the keyboard focus moves to the next row's. */
	async function removeTarget(index: number, button: HTMLButtonElement) {
		const buttons = () => [...(root?.querySelectorAll<HTMLButtonElement>('[data-remove]') ?? [])];
		const at = buttons().indexOf(button);
		targets = targets.filter((_, i) => i !== index);
		await tick();
		(buttons()[at] ?? addButton)?.focus();
	}

	const uid = $props.id();

	/** Quantity mode starts from what the current lines make per cycle. */
	function toQuantity(index: number) {
		const t = targets[index];
		const perLine = footprint?.(t).unitsPerLine ?? 0;
		update(index, { quantity: Math.max(1, perLine * t.lines) });
	}
</script>

<!-- Product, amount, slots: one line where the panel is wide enough (touch needs more), else the amount on a second one. -->
{#snippet controls(target: PlanTarget, i: number)}
	{const byQuantity = $derived(target.quantity !== undefined)}
	<div
		class="grid grid-cols-[auto_minmax(0,7rem)_1fr_auto] items-center gap-1 pointer-fine:@min-[23rem]:grid-cols-[minmax(0,1fr)_auto_5.75rem_auto_auto] pointer-coarse:gap-1.5 pointer-coarse:@min-[32rem]:grid-cols-[minmax(0,1fr)_auto_7.5rem_auto_auto] [&_.field-note]:start-auto! [&_.field-note]:end-0!"
	>
		<select
			class="field pointer-fine:@max-[23rem]:col-span-full pointer-coarse:@max-[32rem]:col-span-full"
			aria-label="Product of target {i + 1}"
			title={byId.get(target.blueprintTypeId)?.name}
			translate="no"
			value={target.blueprintTypeId}
			onchange={(e) => update(i, { blueprintTypeId: Number(e.currentTarget.value) })}
		>
			{#each groups as group (group.title)}
				<optgroup label={group.title}>
					{#each group.options as option (option.blueprintTypeId)}
						<option value={option.blueprintTypeId}>{option.name}</option>
					{/each}
				</optgroup>
			{/each}
		</select>
		<span
			class="seg @max-[17rem]:*:px-2! pointer-fine:*:px-1!"
			role="group"
			aria-label="Amount of target {i + 1}"
		>
			<button type="button" aria-pressed={!byQuantity} onclick={() => update(i, { quantity: undefined })}>
				Lines
			</button>
			<button
				type="button"
				aria-pressed={byQuantity}
				aria-label="Qty / cycle"
				title="Units per cycle"
				onclick={() => !byQuantity && toQuantity(i)}
			>
				Qty
			</button>
		</span>
		{#if byQuantity}
			<NumberField
				kind="quantity"
				class="@max-[17rem]:px-1.5!"
				title={formatNumber(target.quantity!)}
				aria-label="Quantity per cycle of target {i + 1}"
				value={target.quantity!}
				min={1}
				max={MAX_QUANTITY}
				onvalue={(quantity) => update(i, { quantity })}
			/>
		{:else}
			<NumberField
				aria-label="Lines of target {i + 1}"
				value={target.lines}
				min={1}
				max={MAX_LINES}
				unit="lines"
				lazy={target.auto}
				onvalue={(lines) => update(i, { lines })}
			/>
		{/if}
		{#if !target.auto}
			{@render slots(target)}
			{@render remove(target, i)}
		{/if}
	</div>
{/snippet}

<!-- The number under the "Slots" heading; what it is made of shows on hover. -->
{#snippet slots(target: PlanTarget)}
	{const size = $derived(footprint?.(target))}
	{#if size}
		{const parts = $derived(
			// Lines share the slots of their intermediates: a figure per line shows only when it adds up.
			target.quantity !== undefined
				? ` · ${formatNumber(size.finalSlots)} final`
				: target.lines > 1 && size.perLine * target.lines === size.total
					? ` · ${size.perLine}/line`
					: ''
		)}
		{const unit = $derived(size.total === 1 ? 'slot' : 'slots')}
		<span
			class="ms-auto min-w-5 text-end text-xs whitespace-nowrap text-muted tabular-nums"
			title="{formatNumber(
				size.total
			)} {unit}{parts}: what this target needs on its own, intermediates included"
			translate="no"
			data-field="slots"
		>
			<span class="text-[0.8125rem] font-semibold text-ink">{formatNumber(size.total)}</span>
			<span
				class="@max-[17rem]:sr-only pointer-fine:@min-[23rem]:sr-only pointer-coarse:@min-[32rem]:sr-only"
			>
				{unit}
			</span><span class="sr-only">
				{parts}
			</span>
		</span>
	{/if}
{/snippet}

{#snippet remove(target: PlanTarget, i: number)}
	<button
		type="button"
		class="btn btn-plain btn-sm -me-1.5 px-1! text-muted hover:text-loss pointer-coarse:min-h-11 pointer-coarse:px-3.5!"
		aria-label="Remove {target.auto ? 'auto-fill ' : ''}{byId.get(target.blueprintTypeId)?.name ?? 'target'}"
		title="Remove"
		onclick={(e) => removeTarget(i, e.currentTarget)}
		data-remove
	>
		<CloseOutline class="h-4 w-4" aria-hidden="true" />
	</button>
{/snippet}

<div class="@container space-y-1.5" bind:this={root} data-targets>
	<!-- Auto-fill stands above everything it changes, so its button stays under the pointer. -->
	<div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
		<h2 class="title-3">Targets</h2>
		<button
			type="button"
			class="btn me-auto px-2.5! pointer-coarse:min-h-11"
			bind:this={addButton}
			onclick={add}
			data-rybbit-event="planner_add_target"
		>
			+ Add target
		</button>
		{@render actions?.()}
	</div>
	{#if targets.length > 0}
		<p
			class="flex justify-between pe-6 text-[0.6875rem] leading-4 text-muted pointer-fine:@max-[23rem]:hidden pointer-coarse:@min-[17rem]:@max-[32rem]:hidden"
		>
			<span>Product</span>
			<span title="Slots each target needs on its own, intermediates included">Slots</span>
		</p>
	{/if}
	{#if userRows.length > 0}
		<ul class="divide-y divide-line" aria-label="Targets" bind:this={list}>
			{#each userRows as { target, i } (target)}
				<li
					class="py-1 first:pt-0 pointer-fine:@max-[23rem]:py-2 pointer-coarse:@max-[32rem]:py-2"
					data-target-row={i}
				>
					{@render controls(target, i)}
				</li>
			{/each}
		</ul>
		<OrderHelper
			targets={userRows.map(({ target }) => ({
				target,
				name: byId.get(target.blueprintTypeId)?.name ?? ''
			}))}
			onapply={(target, quantity) =>
				update(targets.indexOf(target), { quantity: Math.min(MAX_QUANTITY, quantity) })}
		/>
	{/if}
	{#if targets.length === 0 && !loading}
		<p class="text-sm text-muted">
			No targets yet. Add the products you want to sell, or let auto-fill pick the most profitable ones.
		</p>
	{/if}
	{#if autoRows.length > 0}
		<section class="pt-1" aria-labelledby="{uid}-auto" data-auto-targets>
			<div class="flex flex-wrap items-center justify-between gap-x-2">
				<h3 id="{uid}-auto" class="text-[0.8125rem] font-medium text-accent">Added by auto-fill</h3>
				<button
					type="button"
					class="btn btn-plain btn-sm -me-2.5 pointer-coarse:min-h-11"
					onclick={clearAuto}
				>
					Clear auto-fill
				</button>
			</div>
			<ul class="divide-y divide-line" aria-label="Auto-fill targets">
				<!-- By target, not by index: an opened row stays the open one when another leaves the list. -->
				{#each autoRows as { target, i } (target)}
					{const name = $derived(byId.get(target.blueprintTypeId)?.name ?? 'the product')}
					<!-- What it adds; opened, the controls that make it the visitor's own target. -->
					<li class="flex items-start gap-1.5 py-0.5" data-target-row={i} data-auto>
						<details class="group min-w-0 flex-1">
							<summary
								class="flex min-h-6 cursor-pointer list-none items-center gap-1.5 text-[0.8125rem] pointer-coarse:min-h-11 pointer-coarse:text-sm [&::-webkit-details-marker]:hidden"
							>
								<ChevronDownOutline
									class="-mx-0.5 h-3.5 w-3.5 shrink-0 -rotate-90 text-muted group-open:rotate-0"
									aria-hidden="true"
								/>
								<span
									class="min-w-0 @min-[23rem]:truncate"
									title={name}
									translate="no"
									data-field="autoAmount"
								>
									<strong class="font-semibold text-ink tabular-nums">
										{target.quantity === undefined
											? `+${formatNumber(target.lines)} ${target.lines === 1 ? 'line' : 'lines'}`
											: `+${formatNumber(target.quantity)} / cycle`}
									</strong>
									of {name}
								</span>
								{#if target.quantity === undefined}
									{@render slots(target)}
								{:else}
									<!-- A top-up runs in slots the plan already uses: its own footprint would read as extra slots. -->
									<span
										class="ms-auto text-xs whitespace-nowrap text-muted"
										title="Runs in the time left in slots the plan already uses"
										data-field="slots"
									>
										idle time
									</span>
								{/if}
							</summary>
							<div class="py-1.5">{@render controls(target, i)}</div>
						</details>
						{@render remove(target, i)}
					</li>
				{/each}
			</ul>
			<p class="text-xs text-muted">The next run replaces these. Change one to keep it.</p>
		</section>
	{/if}
</div>
