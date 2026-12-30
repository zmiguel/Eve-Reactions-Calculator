<script lang="ts">
	import { goto } from '$app/navigation';
	import InfoNote from '#lib/components/InfoNote.svelte';
	import CopyName from '#lib/components/CopyName.svelte';
	import FlowDiagram from '#lib/components/detail/FlowDiagram.svelte';
	import { layoutChainFlow } from '#lib/components/detail/flow.js';
	import CostSummary from '#lib/components/detail/CostSummary.svelte';
	import MetricsCards from '#lib/components/detail/MetricsCards.svelte';
	import PriceTimingCard from '#lib/components/detail/PriceTimingCard.svelte';
	import LineItemsTable from '#lib/components/detail/LineItemsTable.svelte';
	import ProfitChart from '#lib/components/detail/ProfitChart.svelte';
	import MultibuyButton from '#lib/components/detail/MultibuyButton.svelte';
	import SlotAllocation from '#lib/components/detail/SlotAllocation.svelte';
	import StartupCycles from '#lib/components/detail/StartupCycles.svelte';
	import StepCard from '#lib/components/detail/StepCard.svelte';
	import { MAX_PICKED_LINES, WARNING_TEXT, detailHref } from '#lib/components/detail/links.js';
	import { productionSteps, replacedReactions } from '#lib/components/detail/steps.js';
	import SettingsSummary from '#lib/components/listing/SettingsSummary.svelte';
	import { formatIsk, formatPct } from '#lib/format.js';
	import { lineItemsMultibuy } from '#lib/multibuy.js';
	import Seo from '#lib/seo/Seo.svelte';
	import { SLOT_ALLOCATION_OPTIONS } from '#lib/settings/fields.js';
	import { REACTOR_LABEL, SITE_URL, typeIconUrl } from '#lib/site.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const RANGES = [
		{ value: '30d', label: '30 days' },
		{ value: '90d', label: '90 days' },
		{ value: '1y', label: '1 year' },
		{ value: 'all', label: 'All' }
	];
</script>

{#if !data.available}
	<Seo
		title="Reaction data not available"
		description="Reaction data is being prepared. Please check back in a few minutes."
		path="/{data.reactor}/{data.slug}"
		noindex
	/>
	<section class="mx-auto max-w-2xl py-16 text-center">
		<h1 class="title-1">Data not available yet</h1>
		<p class="mt-3 text-muted">
			Reaction and market data have not been published yet. Please check back in a few minutes.
		</p>
		<a href="/{data.reactor}" class="btn mt-6">
			Back to {REACTOR_LABEL[data.reactor]} reactions
		</a>
	</section>
{:else}
	{const r = $derived(data.reaction)}
	{const result = $derived(data.result)}
	{const path = $derived(`/${r.reactor}/${r.slug}`)}
	{const state = $derived({
		...data.query,
		defaultView: data.defaultTabs.view,
		defaultOutput: data.defaultTabs.output
	})}
	{const flow = $derived((width: number) => layoutChainFlow(data.root, new Set(data.fuelTypeIds), width))}
	{const steps = $derived(productionSteps(data.root, result.inputs))}
	{const replaced = $derived(replacedReactions(data.root))}
	<!--
		What the figures stand for. The parts of the page below that mix words and amounts are built anew when it
		changes: a browser's translation swaps their text nodes, and updates of the old ones would never show.
	-->
	{const calculation = $derived(
		[r.slug, state.view, state.outputMode, data.slotAllocation, state.lines].join(' ')
	)}
	<Seo
		title={r.name}
		description="{r.name} reaction profit: {formatIsk(
			result.totals.profitPerSlotDay
		)} ISK per slot-day, {formatPct(
			result.totals.marginPct
		)} margin, {result.runs} runs per {data.cycleDays}-day cycle at {data.settingsSummary
			.outputHub} prices. Inputs, job cost, full chain and price history."
		{path}
		jsonLd={{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
				{
					'@type': 'ListItem',
					position: 2,
					name: `${REACTOR_LABEL[r.reactor]} Reactions`,
					item: `${SITE_URL}/${r.reactor}`
				},
				{ '@type': 'ListItem', position: 3, name: r.name, item: `${SITE_URL}${path}` }
			]
		}}
	/>

	<div class="space-y-10">
		<div class="space-y-5">
			<nav aria-label="Breadcrumb" class="text-sm text-muted">
				<ol class="flex flex-wrap items-center gap-1">
					<li><a href="/" class="hover:underline">Home</a></li>
					<li aria-hidden="true">/</li>
					<li><a href="/{r.reactor}" class="hover:underline">{REACTOR_LABEL[r.reactor]}</a></li>
					<li aria-hidden="true">/</li>
					<li aria-current="page" class="text-ink">{r.name}</li>
				</ol>
			</nav>

			<div class="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
				<header class="flex gap-4 sm:items-end">
					<img
						src={typeIconUrl(r.productTypeId, 64)}
						alt=""
						width="64"
						height="64"
						class="size-14 shrink-0 rounded-lg bg-surface sm:size-16"
					/>
					<div class="min-w-0">
						<div class="flex items-center gap-1.5">
							<h1 class="title-1">{r.name} Reaction</h1>
							<CopyName name={r.name} class="" />
						</div>
						<p class="mt-1 text-sm text-muted">
							{r.formulaName} · {REACTOR_LABEL[r.reactor]} reactor · prices as of {data.pricesAsOf
								.slice(0, 16)
								.replace('T', ' ')} UTC
						</p>
					</div>
				</header>
				<SettingsSummary settings={data.settingsSummary} warnings={data.profileWarnings} />
			</div>

			{#if data.chainable || data.reprocessable}
				<!-- Switches change the figures in place: no jump to the top, and the focus stays. -->
				<div class="flex flex-wrap items-center gap-x-6 gap-y-3" data-sveltekit-reset="false">
					{#if data.chainable}
						<nav aria-label="Calculation view" class="seg">
							<a
								href={detailHref(path, state, { view: 'single' })}
								aria-current={state.view === 'single' ? 'page' : undefined}
							>
								Buy inputs
							</a>
							<a
								href={detailHref(path, state, { view: 'chain' })}
								aria-current={state.view === 'chain' ? 'page' : undefined}
							>
								Full chain
							</a>
							{#if data.unrefinable}
								<a
									href={detailHref(path, state, { view: 'unrefined' })}
									aria-current={state.view === 'unrefined' ? 'page' : undefined}
								>
									Using unrefined
								</a>
							{/if}
						</nav>
					{/if}
					{#if data.reprocessable}
						<nav aria-label="Output mode" class="seg">
							<a
								href={detailHref(path, state, { outputMode: 'product' })}
								aria-current={state.outputMode === 'product' ? 'page' : undefined}
							>
								Sell product
							</a>
							<a
								href={detailHref(path, state, { outputMode: 'reprocessed' })}
								aria-current={state.outputMode === 'reprocessed' ? 'page' : undefined}
							>
								Reprocess
							</a>
						</nav>
					{/if}
					{#if state.view !== 'single'}
						<nav aria-label="Chain slot allocation" class="seg" data-slot-toggle>
							{#each SLOT_ALLOCATION_OPTIONS as mode (mode.value)}
								<a
									href={detailHref(path, state, {
										slots: mode.value === data.defaultSlotAllocation ? null : mode.value,
										lines: mode.value === 'single' ? null : state.lines
									})}
									title={mode.hint}
									aria-current={data.slotAllocation === mode.value ? 'page' : undefined}
								>
									{mode.name}
								</a>
							{/each}
						</nav>
						{#if result.allocation}
							<form method="GET" action={path} class="flex items-center gap-2 text-sm" data-lines-form>
								{#each Object.entries( { view: state.view, slots: state.slots ?? '', output: state.outputMode === data.defaultTabs.output ? '' : state.outputMode, bought: state.bought === null ? '' : String(state.bought), range: state.range === '30d' ? '' : state.range } ).filter(([, v]) => v) as [name, value] (name)}
									<input type="hidden" {name} {value} />
								{/each}
								<label for="lines-select" class="text-muted">Lines</label>
								<select
									id="lines-select"
									name="lines"
									translate="no"
									class="field w-auto! min-w-34"
									value={state.lines === null ? '' : String(state.lines)}
									onchange={(e) =>
										goto(detailHref(path, state, { lines: Number(e.currentTarget.value) || null }), {
											reset: false
										})}
								>
									<option value="">
										{state.lines === null
											? `Auto (${result.allocation.lines} ${result.allocation.lines === 1 ? 'line' : 'lines'})`
											: 'Auto'}
									</option>
									{#each Array.from({ length: MAX_PICKED_LINES }, (_, i) => i + 1) as n (n)}
										<option value={String(n)}>{n}</option>
									{/each}
								</select>
								<button type="submit" class="btn hidden noscript:inline-flex">Set</button>
							</form>
						{/if}
					{/if}
				</div>
			{/if}

			{#key calculation}
				{#if data.warnings.length > 0 || data.missing.length > 0}
					<div class="note tone-warn" role="status" data-warnings>
						<ul class="space-y-1">
							{#if data.missing.length > 0}
								<li>
									No market price for {data.missing.map((m) => m.name).join(', ')}, so profit cannot be
									computed.
								</li>
							{/if}
							{#each data.warnings as code (code)}
								<li data-warning={code}>
									{code === 'INPUT_VOLUME_SHORT'
										? `${data.inputMarket.name} lists fewer units of some inputs than needed; the rest is priced at ${data.inputMarket.fallbackName}.`
										: (WARNING_TEXT[code] ?? code)}
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			{/key}

			<div
				class="grid gap-4 md:max-lg:grid-cols-2 md:max-lg:*:first:col-span-2 lg:grid-cols-[minmax(0,1fr)_21rem] lg:max-xl:*:last:col-span-2 xl:grid-cols-[minmax(0,1fr)_21rem_24rem] 3xl:grid-cols-[minmax(0,1fr)_26rem_28rem] min-[210rem]:grid-cols-[minmax(0,1fr)_64rem_44rem]"
			>
				<MetricsCards {result} recentDays={data.series.flatMap((p) => p.freeProfit ?? [])} />
				<CostSummary {result} {steps} />
				<PriceTimingCard
					timing={data.timing}
					action={path}
					hidden={Object.fromEntries(
						[
							['view', state.view === data.defaultTabs.view ? '' : state.view],
							['slots', state.slots ?? ''],
							['lines', state.lines === null ? '' : String(state.lines)],
							['output', state.outputMode === data.defaultTabs.output ? '' : state.outputMode],
							['range', state.range === '30d' ? '' : state.range]
						].filter(([, v]) => v)
					)}
				/>
			</div>

			{#key calculation}
				{#if replaced.length > 0}
					<InfoNote name="unrefined-note">
						Unrefined reactions replace the {replaced.join(', ')}
						{replaced.length === 1 ? 'reaction' : 'reactions'} here, because that raises the chain's profit/slot/day:
						their product is reprocessed, and the other reprocessed materials replace purchases of later jobs or
						are sold. Compare with Full chain, which uses the regular reactions.
					</InfoNote>
				{:else if state.view === 'unrefined'}
					<InfoNote name="unrefined-note">
						No unrefined reaction raises this chain's profit/slot/day at current prices, so this is the
						regular chain.
					</InfoNote>
				{/if}
			{/key}
		</div>

		{#key calculation}
			<!-- Side by side where the diagram leaves room for the tables, else one below the other. -->
			<div class="flex flex-wrap gap-x-4 gap-y-10">
				<!-- 1.625rem: the padding and border around the diagram. -->
				<section
					class="min-w-0 grow space-y-3"
					style:flex-basis="calc({flow(Infinity).width}px + 1.625rem)"
					aria-labelledby="flow-title"
				>
					<h2 id="flow-title" class="title-2">Material flow</h2>
					<FlowDiagram layout={flow} title="Material flow for {data.root.name}" scope="chain" />
				</section>

				<!-- 42.125rem: every column of the tables (`@2xl`) and the border of their card; 85.25rem: two of them. -->
				<section
					class="@container min-w-0 grow-2 basis-[42.125rem] space-y-3"
					aria-labelledby="outputs-title"
				>
					<h2 id="outputs-title" class="title-2">
						{result.outputMode === 'reprocessed' ? 'What you sell after reprocessing' : 'What you sell'}
					</h2>
					<div class={['grid gap-4', result.surplus.length > 0 && '@min-[85.25rem]:grid-cols-2']}>
						<div class={['card overflow-hidden', result.surplus.length > 0 ? 'pt-3.5' : 'pt-1']}>
							<LineItemsTable
								title={result.outputMode === 'reprocessed' ? 'Outputs (reprocessed)' : 'Outputs'}
								hideTitle={result.surplus.length === 0}
								items={result.outputs}
								feesLabel="Tax & fees"
							/>
						</div>
						{#if result.surplus.length > 0}
							<div class="card overflow-hidden pt-3.5">
								<LineItemsTable
									title="Surplus intermediates (not counted as profit)"
									items={result.surplus}
									costs={false}
								/>
							</div>
						{/if}
					</div>
				</section>
			</div>

			{#if result.allocation}
				<!-- Two start-up cycles need two thirds of a wide screen for every column of their tables. -->
				<div
					class={[
						'grid grid-cols-1 gap-x-4 gap-y-10',
						result.allocation.phases.filter((p) => p.label !== 'steady').length > 1
							? '3xl:grid-cols-[1fr_2fr]'
							: 'xl:grid-cols-2'
					]}
				>
					<SlotAllocation allocation={result.allocation} />
					<StartupCycles allocation={result.allocation} />
				</div>
			{/if}

			<section class="space-y-3" aria-labelledby="steps-title">
				<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
					<div class="flex min-h-9 flex-wrap items-center gap-x-3">
						<h2 id="steps-title" class="title-2">Production steps</h2>
						<p class="text-sm text-muted">
							{steps.length === 1
								? 'One reaction job; every input is bought.'
								: result.allocation
									? `Every cycle from cycle ${result.allocation.phases.at(-1)!.cycle}: ${steps.length} steps, every job in its own slots, side by side; a step's output feeds the next step in the following cycle.`
									: `${steps.length} steps: each step's jobs run side by side and feed the next step.`}
						</p>
					</div>
					<MultibuyButton text={lineItemsMultibuy(result.inputs)} />
				</div>
				<!-- A step without a neighbour gets the whole row. -->
				<div class="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:*:last:odd:col-span-2">
					{#each steps as step (step.number)}
						<StepCard
							{step}
							count={steps.length}
							available={data.inputMarket.showAvailable}
							markets={data.inputMarket.names}
						/>
					{/each}
				</div>
			</section>
		{/key}

		<section id="history" class="space-y-3" aria-labelledby="history-title">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 id="history-title" class="title-2">Price and volume history</h2>
				<nav aria-label="History range" class="seg" data-sveltekit-reset="false">
					{#each RANGES as range (range.value)}
						<a
							href={detailHref(path, state, { range: range.value }, 'history')}
							aria-current={state.range === range.value ? 'page' : undefined}
						>
							{range.label}
						</a>
					{/each}
				</nav>
			</div>
			<ProfitChart
				series={data.series}
				volumes={data.volumeSeries.points}
				regionName={data.volumeSeries.regionName}
			/>
		</section>
	</div>
{/if}
