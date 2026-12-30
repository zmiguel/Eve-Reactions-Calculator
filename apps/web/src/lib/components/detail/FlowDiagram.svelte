<script lang="ts">
	import { formatIskAxis, formatNumber } from '#lib/format.js';
	import { typeIconUrl } from '#lib/site.js';
	import { flowPath, type FlowEdge, type FlowLayout, type FlowNode, type FlowNodeKind } from './flow';

	interface Props {
		/** The layout for a width in px: wide pages keep the stages further apart. */
		layout: (width: number) => FlowLayout;
		/** Accessible title, e.g. "Material flow for Titanium Carbide". */
		title: string;
		/** A reaction's chain (reaction page) or a whole plan's steady cycle (planner): sets the wording. */
		scope: 'chain' | 'plan';
	}

	let { layout: layoutFor, title, scope }: Props = $props();
	const uid = $props.id();
	let boxWidth = $state(0);
	/** 24: the padding around the drawing. The server's page has the narrowest layout. */
	const layout = $derived(layoutFor(Math.max(0, boxWidth - 24)));

	let hovered = $state<string | null>(null);
	/** Kept lit after a click (or tap), so the path can be followed while scrolling. */
	let pinned = $state<string | null>(null);
	const active = $derived([pinned, hovered].find((id) => layout.nodes.some((n) => n.id === id)) ?? null);
	/** The path of the active box: everything that goes into it, and everything it ends up in. */
	const lit = $derived(active === null ? null : flowPath(layout, active));
	const dim = (id: string) => lit !== null && !lit.has(id);
	const nodeAt = (event: Event) =>
		(event.target as Element).closest('[data-flow-node]')?.getAttribute('data-flow-node') ?? null;

	/** The edges of one source are drawn together, over a border that parts them from the lines they cross. */
	const bundles = $derived(Object.values(Object.groupBy(layout.edges, (e) => e.from)) as FlowEdge[][]);
	const toneStroke = [
		'stroke-flow-1',
		'stroke-flow-2',
		'stroke-flow-3',
		'stroke-flow-4',
		'stroke-flow-5',
		'stroke-flow-6'
	];
	const toneFill = ['fill-flow-1', 'fill-flow-2', 'fill-flow-3', 'fill-flow-4', 'fill-flow-5', 'fill-flow-6'];
	const FADE = 'transition-opacity duration-100';
	const names = $derived(Object.fromEntries(layout.nodes.map((n) => [n.id, n.name])));
	const boughtCount = $derived(layout.nodes.filter((n) => n.kind === 'bought').length);
	const jobCount = $derived(
		layout.nodes.filter((n) => n.kind === 'intermediate' || n.kind === 'final').length
	);
	const finals = $derived(
		layout.nodes
			.filter((n) => n.kind === 'final')
			.map((n) => n.name)
			.join(', ')
	);
	const hasByproducts = $derived(layout.nodes.some((n) => n.kind === 'byproduct'));
	const made = $derived(scope === 'plan' ? 'Made in the plan' : 'Produced in the chain');

	const boxClass: Record<FlowNodeKind, string> = {
		bought: 'fill-well stroke-line-strong',
		byproduct: 'fill-well stroke-gain',
		intermediate: 'fill-flow-made stroke-accent/60',
		final: 'fill-flow-final stroke-accent'
	};
	const LINE = 15;
	const QTY_LINE = 14;
	/** A box has room for amounts below a million; its tooltip has them in full. */
	const compact = (n: number) => (n < 1e6 ? formatNumber(n) : formatIskAxis(n));
	const detail = (n: FlowNode, amount: (n: number) => string) => {
		if (n.reused !== null) {
			const bought = n.quantity - n.reused;
			if (n.reused === 0) return `${amount(n.quantity)} bought`;
			if (bought === 0) return `${amount(n.reused)} reused`;
			return `${amount(bought)} bought · ${amount(n.reused)} reused`;
		}
		const runs = `${formatNumber(n.runs)} ${n.runs === 1 ? 'run' : 'runs'}`;
		const slots = n.slots && n.slots > 1 ? ` · ${n.slots} slots` : '';
		return n.reprocessedInto ? `${runs}${slots}, reprocessed` : `${amount(n.quantity)} · ${runs}${slots}`;
	};
	const role = (n: FlowNode) => {
		const where = scope === 'plan' ? 'made in the plan' : 'produced in the chain';
		if (n.kind === 'final') return scope === 'plan' ? ' (target product)' : ' (final product)';
		if (n.reused !== null && n.reused > 0)
			return " (partly or fully the previous cycle's reprocessing byproducts, used instead of buying them)";
		if (n.reprocessedInto) return ` into ${n.reprocessedInto} (${where})`;
		if (n.kind === 'intermediate') return ` (${where})`;
		return n.unpriced ? ' (no market price)' : '';
	};
	const edgeTitle = (e: FlowEdge) => `${formatNumber(e.quantity)} ${e.material} → ${names[e.to]}`;
	const backEdgeTitle = (e: FlowEdge) =>
		`${formatNumber(e.quantity)} ${e.material} from reprocessing ${names[e.from]}, used next cycle instead of buying it`;
	const textTop = (n: FlowNode) => n.y + (n.height - (n.lines.length * LINE + QTY_LINE)) / 2;
</script>

<figure class="space-y-2" data-chain-flow>
	<!--
		Scrolls sideways when the chain is wider than its column: reachable by keyboard. Right to left, so it
		opens at the product (also without JavaScript); the side that scrolls on fades out, as in `.seg`.
	-->
	<div class="card overflow-hidden">
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div
			class="overflow-x-auto rounded-xl p-3 [direction:rtl] focus-visible:-outline-offset-2 supports-[animation-timeline:scroll()]:[animation:overflow-fade_linear_both_reverse] supports-[animation-timeline:scroll()]:[animation-timeline:scroll(self_inline)]"
			role="region"
			aria-label="{title}, diagram"
			tabindex="0"
			translate="no"
			bind:clientWidth={boxWidth}
			onpointerover={(e) => (hovered = e.pointerType === 'touch' ? null : nodeAt(e))}
			onpointerleave={() => (hovered = null)}
			onclick={(e) => {
				const id = nodeAt(e);
				pinned = id === pinned ? null : id;
			}}
			onkeydown={(e) => {
				if (e.key === 'Escape') pinned = null;
			}}
		>
			<svg
				width={layout.width}
				height={layout.height}
				viewBox="0 0 {layout.width} {layout.height}"
				role="img"
				aria-labelledby="{uid}-title {uid}-desc"
				class="mx-auto block max-w-none [direction:ltr]"
				font-family="inherit"
			>
				<title id="{uid}-title">{title}</title>
				<desc id="{uid}-desc">
					{boughtCount} bought materials feed {jobCount}
					{jobCount === 1 ? 'reaction job' : 'reaction jobs'} ending in {finals}.{layout.backEdges.length > 0
						? ` ${layout.backEdges.length} reprocessing byproducts go back to replace purchases in the next cycle.`
						: ''}
				</desc>
				<defs>
					{#each toneFill as tone, i (tone)}
						<marker
							id="{uid}-arrow-{i}"
							viewBox="0 0 8 8"
							refX="7"
							refY="4"
							markerWidth="9"
							markerHeight="9"
							markerUnits="userSpaceOnUse"
							orient="auto"
						>
							<path d="M0 0 L8 4 L0 8 z" class={tone} />
						</marker>
					{/each}
					<marker
						id="{uid}-back"
						viewBox="0 0 8 8"
						refX="7"
						refY="4"
						markerWidth="5.5"
						markerHeight="5.5"
						orient="auto-start-reverse"
					>
						<path d="M0 0 L8 4 L0 8 z" class="fill-gain" />
					</marker>
				</defs>
				{#each bundles as bundle (bundle[0].from)}
					{const path = $derived(bundle.map((e) => e.path).join(' '))}
					<path d={path} fill="none" stroke-width="5" class={['stroke-surface', FADE, lit && 'opacity-0']} />
					<!-- One path for the whole bundle: its shared trunk is as strong as its branches, dimmed too. -->
					<path
						d={path}
						fill="none"
						stroke-width="1.75"
						class={[toneStroke[bundle[0].tone], FADE, lit && 'opacity-15']}
					/>
					{#each bundle as edge (edge.id)}
						{const on = $derived(lit?.has(edge.id))}
						<!-- Its own line shows when lit; until then it is the wide, unseen target of the tooltip. -->
						<g data-flow-edge={edge.id} data-from={edge.from} data-to={edge.to} data-lit={on}>
							<title>{edgeTitle(edge)}</title>
							<path
								d={edge.path}
								fill="none"
								stroke-width={on ? 2.5 : 8}
								class={on ? toneStroke[edge.tone] : ['stroke-transparent', lit && 'pointer-events-none']}
							/>
							<path
								d={edge.path}
								fill="none"
								marker-end="url(#{uid}-arrow-{edge.tone})"
								class={[FADE, dim(edge.id) && 'opacity-15']}
							/>
						</g>
					{/each}
				{/each}
				{#each layout.backEdges as edge (edge.id)}
					<g
						data-flow-back-edge={edge.id}
						data-from={edge.from}
						data-to={edge.to}
						class={[FADE, dim(edge.id) && 'opacity-15']}
					>
						<title>{backEdgeTitle(edge)}</title>
						<path
							d={edge.path}
							fill="none"
							stroke-width="1.5"
							stroke-dasharray="5 3"
							stroke-linejoin="round"
							marker-end="url(#{uid}-back)"
							class="stroke-gain"
						/>
					</g>
				{/each}
				<!-- After every line, so no line runs through a number. -->
				{#each layout.edges as edge (edge.id)}
					<g data-flow-label={edge.id} class={[FADE, dim(edge.id) && 'opacity-15']}>
						<title>{edgeTitle(edge)}</title>
						<text
							x={edge.labelX}
							y={edge.labelY}
							text-anchor="end"
							font-size="11"
							stroke-width="3"
							stroke-linejoin="round"
							paint-order="stroke"
							class="fill-ink-2 stroke-surface tabular-nums"
							data-edge-label
						>
							{formatNumber(edge.quantity)}
						</text>
					</g>
				{/each}
				{#each layout.backEdges as edge (edge.id)}
					<g data-flow-label={edge.id} class={[FADE, dim(edge.id) && 'opacity-15']}>
						<title>{backEdgeTitle(edge)}</title>
						<text
							x={edge.labelX}
							y={edge.labelY}
							text-anchor="end"
							font-size="11"
							stroke-width="5"
							stroke-linejoin="round"
							paint-order="stroke"
							class="fill-gain stroke-surface tabular-nums"
							data-edge-label
						>
							{formatNumber(edge.quantity)}
							{edge.material} reused next cycle
						</text>
					</g>
				{/each}
				{#each layout.nodes as node (node.id)}
					<g
						data-flow-node={node.id}
						data-kind={node.kind}
						data-lit={lit?.has(node.id)}
						class={['cursor-pointer', FADE, dim(node.id) && 'opacity-25']}
					>
						<title>{node.name}: {detail(node, formatNumber)}{role(node)}</title>
						<rect
							x={node.x}
							y={node.y}
							width={node.width}
							height={node.height}
							rx="6"
							stroke-width={node.kind === 'final' ? 2 : 1}
							stroke-dasharray={node.kind === 'bought' || node.kind === 'byproduct' ? '4 3' : undefined}
							class={node.unpriced ? 'fill-well stroke-warn' : boxClass[node.kind]}
						/>
						{#if node.out}
							<circle cx={node.x + node.width} cy={node.out.y} r="4" class={toneFill[node.out.tone]} />
						{/if}
						<image
							href={typeIconUrl(node.typeId, 32)}
							x={node.x + 8}
							y={node.y + (node.height - 32) / 2}
							width="32"
							height="32"
						/>
						{#each node.lines as line, i (i)}
							<text
								x={node.x + 48}
								y={textTop(node) + 12 + i * LINE}
								font-size="12"
								font-weight="600"
								class="fill-ink"
								data-node-name
							>
								{line}
							</text>
						{/each}
						<text
							x={node.x + 48}
							y={textTop(node) + node.lines.length * LINE + 11}
							font-size="11"
							class="tabular-nums {node.unpriced ? 'fill-warn' : 'fill-ink-2'}"
							data-node-detail
						>
							{detail(node, compact)}{node.unpriced ? ' · no price' : ''}
						</text>
					</g>
				{/each}
			</svg>
		</div>
	</div>
	<figcaption class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
		<span class="flex items-center gap-1.5">
			<span class="h-3 w-5 rounded-sm border border-dashed border-line-strong bg-well"></span>
			Bought
		</span>
		{#if hasByproducts}
			<span class="flex items-center gap-1.5">
				<span class="h-3 w-5 rounded-sm border border-dashed border-gain bg-well"></span>
				Covered in full by last cycle's reprocessing
			</span>
		{/if}
		{#if layout.columns > 2}
			<span class="flex items-center gap-1.5">
				<span class="h-3 w-5 rounded-sm border border-accent/60 bg-flow-made"></span>
				{made}
			</span>
		{/if}
		<span class="flex items-center gap-1.5">
			<span class="h-3 w-5 rounded-sm border-2 border-accent bg-flow-final"></span>
			{scope === 'plan' ? 'Target product' : 'Final product'}
		</span>
		{#if layout.backEdges.length > 0}
			<span class="flex items-center gap-1.5">
				<svg width="20" height="6" aria-hidden="true">
					<line x1="0" y1="3" x2="20" y2="3" stroke-width="1.5" stroke-dasharray="5 3" class="stroke-gain" />
				</svg>
				Reprocessing byproduct reused next cycle
			</span>
		{/if}
		<span class="sm:hidden">Scroll sideways for the inputs.</span>
		<span>Edge labels: quantity each job consumes{scope === 'plan' ? ' per cycle' : ''}.</span>
		<span class="pointer-coarse:hidden">Point at an item to light up its path, click to keep it lit.</span>
		<span class="pointer-fine:hidden">Tap an item to light up its path.</span>
	</figcaption>
</figure>
