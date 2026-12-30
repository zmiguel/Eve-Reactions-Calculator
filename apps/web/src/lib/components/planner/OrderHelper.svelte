<script lang="ts">
	import type { PlanTarget } from '@reactions/engine';
	import { formatNumber } from '#lib/format.js';
	import { parseQuantity } from '#lib/planner/parsePaste.js';

	interface Props {
		/** The targets the result can be used for. */
		targets: { target: PlanTarget; name: string }[];
		/** Receives the quantity per cycle. */
		onapply: (target: PlanTarget, quantity: number) => void;
	}

	let { targets, onapply }: Props = $props();

	const uid = $props.id();
	let total = $state('');
	let cycles = $state(1);
	/** By object, so the choice stays when a target before it is removed. */
	let picked = $state.raw<PlanTarget | null>(null);
	const at = $derived(
		Math.max(
			0,
			targets.findIndex((t) => t.target === picked)
		)
	);
	const perCycle = $derived.by(() => {
		const units = parseQuantity(total);
		const n = Math.floor(cycles);
		return units && n >= 1 ? Math.ceil(units / n) : null;
	});
</script>

<details class="text-xs text-muted" data-order-helper>
	<summary class="cursor-pointer hover:text-ink pointer-coarse:py-3.5">Quantity from an order total</summary>
	<div class="mt-1 flex flex-wrap items-center gap-1.5">
		<input
			type="text"
			inputmode="numeric"
			class="field field-sm w-24!"
			placeholder="Total units"
			aria-label="Total needed"
			bind:value={total}
		/>
		<label for="{uid}-cycles">over</label>
		<input
			id="{uid}-cycles"
			type="number"
			min="1"
			step="1"
			class="field field-sm w-14!"
			aria-label="Cycles of the order"
			bind:value={cycles}
		/>
		<span>{cycles === 1 ? 'cycle' : 'cycles'} =</span>
		<span>
			<span class="text-[0.8125rem] font-medium text-ink tabular-nums" data-field="perCycle">
				{perCycle === null ? '–' : formatNumber(perCycle)}
			</span>
			/ cycle
		</span>
		<span class={['flex min-w-0 items-center gap-1.5', targets.length > 1 && 'flex-1 basis-48']}>
			{#if targets.length > 1}
				<label for="{uid}-target">for</label>
				<select
					id="{uid}-target"
					class="field field-sm min-w-0 flex-1"
					aria-label="Target of the order"
					translate="no"
					value={at}
					onchange={(e) => (picked = targets[Number(e.currentTarget.value)].target)}
				>
					{#each targets as { name }, i (i)}<option value={i}>{name}</option>{/each}
				</select>
			{/if}
			<button
				type="button"
				class="btn btn-sm"
				disabled={perCycle === null}
				onclick={() => perCycle !== null && onapply(targets[at].target, perCycle)}
			>
				Use
			</button>
		</span>
	</div>
</details>
