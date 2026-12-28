<script lang="ts">
	import { CloudArrowUpOutline } from 'flowbite-svelte-icons';
	import { tick } from 'svelte';
	import type { PlanBook } from '#lib/planner/planBook.svelte.js';
	import { MAX_PLAN_NAME } from '#lib/planner/plans.js';

	interface Props {
		book: PlanBook;
		/** Logged in: plans can be saved to the account. */
		loggedIn: boolean;
		loginHref: string;
		/** Keeps the opened shared plan in this browser. */
		onkeep: () => void;
	}

	let { book, loggedIn, loginHref, onkeep }: Props = $props();

	const plan = $derived(book.active);

	let bar: HTMLElement | undefined = $state();

	/** Runs an action whose button may go away with it; the keyboard focus then moves to the open plan. */
	async function act(action: () => unknown) {
		await action();
		await tick();
		if (document.activeElement === document.body)
			bar?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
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

	const button =
		'inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2.5 py-1 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-600';
	const tab = (active: boolean) =>
		active
			? 'border-primary-600 bg-primary-600 text-white'
			: 'border-gray-200 bg-white text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-600';
</script>

<section
	bind:this={bar}
	class="space-y-2 rounded-lg bg-white p-3 text-sm dark:bg-gray-700"
	aria-label="Plans"
	data-plan-bar
>
	<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Open plan">
		{#each book.plans as p (p.id)}
			<button
				type="button"
				class="inline-flex max-w-56 items-center gap-1 rounded-md border px-2.5 py-1 text-sm font-medium {tab(
					p.id === plan.id
				)}"
				aria-pressed={p.id === plan.id}
				onclick={() => book.select(p.id)}
			>
				<span class="truncate">{p.name}</span>
				{#if p.place === 'account'}
					<CloudArrowUpOutline class="h-4 w-4 shrink-0" aria-hidden="true" />
					<span class="sr-only">(on your account)</span>
				{/if}
			</button>
		{/each}
		<button type="button" class={button} onclick={() => book.add()}>+ New plan</button>
	</div>
	<div class="flex flex-wrap items-center gap-2">
		<input
			type="text"
			class="focus:border-primary-500 focus:ring-primary-500 h-8 w-48 rounded-md border border-gray-300 bg-gray-50 px-2 py-1 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
			aria-label="Plan name"
			maxlength={MAX_PLAN_NAME}
			value={plan.name}
			onchange={(e) => rename(e.currentTarget)}
		/>
		{#if plan.place === 'shared'}
			<button type="button" class={button} onclick={() => act(onkeep)}>Keep this plan</button>
		{:else}
			{#if plan.place === 'browser' && loggedIn}
				<button
					type="button"
					class={button}
					disabled={plan.busy !== null}
					onclick={() => act(() => book.send(plan))}
				>
					Save to account
				</button>
			{/if}
			<button type="button" class={button} onclick={() => book.add(plan)}>Duplicate</button>
			<button type="button" class={button} disabled={plan.busy !== null} onclick={() => act(remove)}>
				Delete
			</button>
		{/if}
		<span
			class="text-xs {plan.error || plan.conflict
				? 'text-red-700 dark:text-red-400'
				: 'text-gray-500 dark:text-gray-400'}"
			role="status"
			data-plan-status
		>
			{status}
		</span>
		{#if plan.error && plan.unsaved}
			<button
				type="button"
				class={button}
				disabled={plan.busy !== null}
				onclick={() => act(() => book.send(plan))}
			>
				Try again
			</button>
		{/if}
		{#if !loggedIn}
			<a
				href={loginHref}
				data-sveltekit-reload
				class="text-primary-700 dark:text-primary-400 text-xs hover:underline"
			>
				Log in to save plans to your account
			</a>
		{/if}
	</div>
	{#if plan.conflict}
		<div
			class="flex flex-wrap items-center gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-800 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300"
			role="alert"
			data-plan-conflict
		>
			<p class="basis-full">
				{plan.conflict.saved
					? 'This plan was changed in another tab or on another device since you opened it.'
					: 'This plan was deleted from your account in another tab or on another device.'}
			</p>
			<button type="button" class={button} onclick={() => act(() => book.keepMine(plan))}>
				Keep my version
			</button>
			<button type="button" class={button} onclick={() => act(() => book.takeSaved(plan))}>
				{plan.conflict.saved ? 'Use the saved version' : 'Close this plan'}
			</button>
		</div>
	{/if}
</section>
