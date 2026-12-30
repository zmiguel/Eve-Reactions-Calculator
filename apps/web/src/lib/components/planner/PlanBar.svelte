<script lang="ts">
	import { CloudArrowUpOutline } from 'flowbite-svelte-icons';
	import { tick, type Snippet } from 'svelte';
	import type { OpenPlan, PlanBook } from '#lib/planner/planBook.svelte.js';
	import { MAX_PLAN_NAME } from '#lib/planner/plans.js';

	interface Props {
		book: PlanBook;
		/** Logged in: plans can be saved to the account. */
		loggedIn: boolean;
		loginHref: string;
		/** Keeps the opened shared plan in this browser. */
		onkeep: () => void;
		/** More actions on the open plan. */
		actions: Snippet;
	}

	let { book, loggedIn, loginHref, onkeep, actions }: Props = $props();

	const plan = $derived(book.active);

	let bar: HTMLElement | undefined = $state();
	/** Phones: name and actions show on demand, so the inputs stay near the top. */
	let editing = $state(false);

	/** Runs an action whose button may go away with it; the keyboard focus then moves to the open plan (or, the only one, to "New plan"). */
	async function act(action: () => unknown) {
		await action();
		await tick();
		if (document.activeElement === document.body)
			(bar?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? bar?.querySelector('button'))?.focus();
	}

	function rename(input: HTMLInputElement) {
		const name = input.value.trim();
		if (name) plan.name = name;
		input.value = plan.name;
	}

	async function remove() {
		const target = plan;
		const where = target.place === 'account' ? 'your account' : 'this browser';
		if (!confirm(`Delete “${target.name}” from ${where}? This cannot be undone.`)) return;
		await book.remove(target);
	}

	const status = $derived.by(() => {
		if (plan.place === 'shared') return 'Shared plan, not saved. Your first edit keeps it in this browser.';
		if (plan.conflict) return 'Not saved to your account.';
		if (plan.error) return plan.error;
		if (plan.busy === 'deleting') return 'Deleting…';
		if (plan.busy || plan.unsaved) return 'Saving…';
		return plan.place === 'account' ? 'Saved to your account' : 'Saved in this browser';
	});

	const button = 'btn btn-plain btn-sm';
</script>

{#snippet planName(p: OpenPlan)}
	<span class="max-w-52 truncate 3xl:max-w-80" title={p.name} translate="no">{p.name}</span>
	{#if p.place === 'account'}
		<CloudArrowUpOutline class="h-4 w-4 shrink-0" aria-hidden="true" />
		<span class="sr-only">(on your account)</span>
	{/if}
{/snippet}

<section
	bind:this={bar}
	class="space-y-2 border-y border-line py-1.5 text-sm max-sm:py-3"
	aria-label="Plans"
	data-plan-bar
>
	<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
		<div class="flex max-w-full items-center gap-1 max-sm:w-full" role="group" aria-label="Open plan">
			{#if book.plans.length > 1}
				<div class="seg min-w-0 flex-wrap *:grow-0">
					{#each book.plans as p (p.id)}
						<button type="button" aria-pressed={p.id === plan.id} onclick={() => book.select(p.id)}>
							{@render planName(p)}
						</button>
					{/each}
				</div>
			{:else}
				<span class="title-3 flex min-w-0 items-center gap-1.5" data-plan-name>{@render planName(plan)}</span>
			{/if}
			<button type="button" class="btn btn-plain px-2.5!" onclick={() => book.add()}>+ New plan</button>
		</div>
		<div class="me-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] max-sm:w-full">
			<span class={plan.error || plan.conflict ? 'text-loss' : 'text-muted'} role="status" data-plan-status>
				<!-- A new node per text: a translated page keeps showing the old text of a changed node. -->
				{#key status}<span>{status}</span>{/key}
			</span>
			{#if plan.error && (plan.unsaved || plan.failed === 'deleting')}
				<button
					type="button"
					class="btn btn-sm"
					disabled={plan.busy !== null}
					onclick={() => act(plan.failed === 'deleting' ? remove : () => book.send(plan))}
				>
					Try again
				</button>
			{/if}
			{#if plan.place === 'shared'}
				<button type="button" class="btn btn-sm" onclick={() => act(onkeep)}>Keep this plan</button>
			{/if}
			{#if !loggedIn}
				<a href={loginHref} data-sveltekit-reload class="link max-sm:order-last">
					Log in to save plans to your account
				</a>
			{/if}
			<button
				type="button"
				class="{button} ms-auto -me-2.5 sm:hidden"
				aria-expanded={editing}
				onclick={() => (editing = !editing)}
			>
				{editing ? 'Done' : 'Edit plan'}
			</button>
		</div>
		<!-- Phones: the name and "Save to account" on rows of their own, the other actions side by side below. -->
		<div
			class={[
				'flex flex-wrap items-center gap-x-1 gap-y-2 max-sm:w-full sm:-me-2.5 max-sm:grid-cols-[repeat(4,auto)] max-sm:[&_button]:min-h-11 max-sm:[&_button]:bg-raised',
				editing ? 'max-sm:grid' : 'max-sm:hidden'
			]}
		>
			<label class="flex items-center gap-2 max-sm:col-span-full sm:me-1">
				<span class="whitespace-nowrap text-muted">Plan name</span>
				<input
					type="text"
					class="field field-sm sm:w-44! min-[95rem]:w-64!"
					maxlength={MAX_PLAN_NAME}
					value={plan.name}
					title={plan.name}
					onchange={(e) => rename(e.currentTarget)}
				/>
			</label>
			{#if plan.place === 'browser' && loggedIn}
				<button
					type="button"
					class="{button} max-sm:col-span-full"
					disabled={plan.busy !== null}
					onclick={() => act(() => book.send(plan))}
				>
					Save to account
				</button>
			{/if}
			{#if plan.place !== 'shared'}
				<button type="button" class={button} onclick={() => book.add(plan)}>Duplicate</button>
			{/if}
			{@render actions()}
			{#if plan.place !== 'shared'}
				<button
					type="button"
					class="{button} btn-danger"
					disabled={plan.busy !== null}
					onclick={() => act(remove)}
				>
					Delete
				</button>
			{/if}
		</div>
	</div>
	{#if plan.conflict}
		<div class="note tone-loss flex flex-wrap items-center gap-2" role="alert" data-plan-conflict>
			<p class="basis-full">
				{plan.conflict.saved
					? 'This plan was changed in another tab or on another device since you opened it.'
					: 'This plan was deleted from your account in another tab or on another device.'}
			</p>
			<button type="button" class="btn btn-sm" onclick={() => act(() => book.keepMine(plan))}>
				Keep my version
			</button>
			<button type="button" class="btn btn-sm" onclick={() => act(() => book.takeSaved(plan))}>
				{plan.conflict.saved ? 'Use the saved version' : 'Close this plan'}
			</button>
		</div>
	{/if}
</section>
