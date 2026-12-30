<script lang="ts" generics="T">
	import { tick, untrack, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { formatNumber } from '#lib/format.js';
	import { pageParam, withPage, type Paged } from '#lib/paging.js';

	interface Props {
		/** The page the server rendered. */
		data: Paged<T>;
		/** Query parameter of this table's page (several tables on one page each have their own). */
		param: string;
		/**
		 * JSON endpoint answering `Paged<T>` for the current query string with `param` set: Next and
		 * Previous fetch it and swap the rows in place. Without JS they are plain links to the page.
		 */
		endpoint: string;
		/** Accessible name of the table. */
		label: string;
		/** `<tr>` with the header cells. */
		head: Snippet;
		/** One `<tr>` per row. */
		row: Snippet<[T]>;
		/** What a row is about. Needed where rows hold forms: without it, when a row leaves the list, the next one inherits its typed text and its open question. */
		rowKey?: (item: T) => string | number;
		/** Shown instead of the table when there are no rows at all. */
		empty?: Snippet;
		/** Unit for "N jobs" in the pager (plural). */
		noun?: string;
	}

	let { data, param, endpoint, label, head, row, rowKey, empty, noun = 'rows' }: Props = $props();

	/** The address bar: a page change in place leaves `page.url` at the address the page loaded with. */
	const address = $derived(page.shallow?.url ?? page.url);
	/** Rows loaded by Next / Previous; Back finds them in the history entry. */
	let loaded = $state.raw(untrack(() => (page.state.tables?.[param] as Paged<T> | undefined) ?? null));
	let loading = $state(false);
	const view = $derived(loaded ?? data);
	/** The newest request: answers to earlier ones are dropped. */
	let request = 0;

	const href = (p: number) => withPage(address, param, p);

	/** Swaps in the rows of a page; null when something newer came first. */
	async function load(target: number): Promise<Paged<T> | null> {
		const mine = ++request;
		const response = await fetch(`${endpoint}${new URL(href(target), address.href).search}`, {
			headers: { accept: 'application/json' }
		});
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const rows = (await response.json()) as Paged<T>;
		return mine === request ? (loaded = rows) : null;
	}

	// New data from the server (filters, Back, a saved correction) is of the address the page loaded with:
	// another page in the address bar is loaded again.
	let search = page.url.search;
	$effect(() => {
		void data;
		untrack(() => {
			const wanted = Math.min(pageParam(address, param), data.pageCount);
			if (wanted === data.page) {
				request += 1;
				loaded = null;
				height = 0;
			} else load(wanted).catch(() => {});
			// Other filters or another order. The profits overview has several tables: none of them speaks.
			if (param === 'page' && page.url.search !== search) said = { range };
			search = page.url.search;
		});
	});

	let table = $state<HTMLElement>();
	let pager = $state<HTMLElement>();
	/** A table seen as a whole never gets shorter while paging, so the buttons stay under the pointer. */
	let height = $state(0);

	async function go(event: MouseEvent, target: number) {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey)
			return;
		event.preventDefault();
		const next = href(target);
		const link = event.currentTarget as HTMLElement;
		const focused = document.activeElement === link;
		// One that starts above the screen is read from its first row again, and a short last page needs no room.
		const above = (table?.getBoundingClientRect().top ?? 0) < 0;
		height = above ? 0 : Math.max(height, table?.offsetHeight ?? 0);
		loading = true;
		try {
			const rows = await load(target);
			if (!rows) return;
			const tables = { ...page.state.tables, [param]: rows };
			await goto(next, { shallow: true, replace: true, state: { ...page.state, tables } });
			said = { range };
			await tick();
			// On the last page Next turns into plain text: the other button takes the focus.
			if (focused && !link.isConnected) pager?.querySelector('a')?.focus({ preventScroll: true });
			if (above) table?.scrollIntoView();
		} catch {
			// Fall back to loading the whole page.
			window.location.href = next;
		} finally {
			loading = false;
		}
	}

	/** Only the last page can be shorter than the others, so it counts from the end. */
	const last = $derived(view.page === view.pageCount ? view.total : view.page * view.rows.length);
	const first = $derived(last - view.rows.length + 1);
	const range = $derived(
		view.total === 0
			? `No ${noun} match these filters.`
			: `${formatNumber(first)} to ${formatNumber(last)} of ${formatNumber(view.total)} ${noun}`
	);
	/** What a screen reader says after a change of the rows; a new object says the same text again. */
	let said = $state.raw({ range: '' });
</script>

<p class="sr-only" role="status">
	{#key said}{said.range}{/key}
</p>
{#if view.total === 0 && empty}
	{@render empty()}
{:else}
	<!-- The table is its own card; the pager is the card's last row. Rows hide columns by the card's width. -->
	<!-- An open question about a row (`Confirm`) may hang out of the card. -->
	<div
		class="@container card overflow-hidden has-[[data-confirm][open]]:overflow-visible"
		aria-busy={loading}
	>
		<div
			class="relative overflow-x-auto has-[[data-confirm][open]]:overflow-visible"
			bind:this={table}
			style:min-height={height ? `${height}px` : null}
		>
			<table
				class={['data-table transition-opacity', loading && 'opacity-50']}
				aria-label={label}
				data-paged={param}
			>
				<thead>
					{@render head()}
				</thead>
				<tbody>
					<!-- By address and page: a translated row would keep the texts of the filter or page before. -->
					{#each view.rows as item, i (`${page.url.search} ${view.page} ${rowKey?.(item) ?? i}`)}
						{@render row(item)}
					{/each}
				</tbody>
			</table>
		</div>
		{#if view.pageCount > 1}
			<nav
				class="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-xs text-muted tabular-nums"
				aria-label="{label} pages"
				data-pager={param}
				bind:this={pager}
			>
				{#key view}<span data-range>{range}</span>{/key}
				<span class="flex gap-2">
					{#if view.page > 1}
						<a href={href(view.page - 1)} rel="prev" class="btn btn-sm" onclick={(e) => go(e, view.page - 1)}>
							Previous
						</a>
					{:else}
						<span class="btn btn-sm pointer-events-none opacity-50" aria-disabled="true">Previous</span>
					{/if}
					{#if view.page < view.pageCount}
						<a href={href(view.page + 1)} rel="next" class="btn btn-sm" onclick={(e) => go(e, view.page + 1)}>
							Next
						</a>
					{:else}
						<span class="btn btn-sm pointer-events-none opacity-50" aria-disabled="true">Next</span>
					{/if}
				</span>
			</nav>
		{/if}
	</div>
{/if}
