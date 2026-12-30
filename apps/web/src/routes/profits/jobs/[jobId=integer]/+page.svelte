<script lang="ts">
	import { ArrowLeftOutline, ArrowRightOutline, ChevronRightOutline } from 'flowbite-svelte-icons';
	import CostShares, { type Share } from '#lib/components/CostShares.svelte';
	import CopyName from '#lib/components/CopyName.svelte';
	import JobMarks from '#lib/components/jobs/JobMarks.svelte';
	import JobOutputBar from '#lib/components/jobs/JobOutputBar.svelte';
	import JobStatusPill from '#lib/components/jobs/JobStatusPill.svelte';
	import { ESTIMATE } from '#lib/components/jobs/JobTable.svelte';
	import { lastList } from '#lib/components/jobs/last-list.js';
	import { reactionName } from '#lib/components/jobs/name.js';
	import CorrectionForm from '#lib/components/ledger/CorrectionForm.svelte';
	import { BACK } from '#lib/components/ledger/rows.js';
	import Estimated from '#lib/components/profits/Estimated.svelte';
	import Isk from '#lib/components/profits/Isk.svelte';
	import SplitBar, { SPLIT_TONE, type SplitSegment } from '#lib/components/profits/SplitBar.svelte';
	import { BAND_NAMES } from '#lib/account/facilities.js';
	import {
		formatIsk,
		formatIskFull,
		formatNumber,
		formatPct,
		formatRelative,
		formatUtc
	} from '#lib/format.js';
	import type { LotOrigin } from '@reactions/engine';
	import type { JobActionResult, JobDetailData, JobInputView, JobLink } from '#lib/jobs/types.js';
	import { ORIGIN_TEXT } from '#lib/ledger/source.js';
	import Seo from '#lib/seo/Seo.svelte';
	import { blueprintIconUrl, typeIconUrl } from '#lib/site.js';

	let { data, form } = $props();

	const result = $derived(form as JobActionResult | null);
	/** Correction forms on the page: their errors show next to them, other errors above the result. */
	const correctionRefs = $derived(
		new Set(data.detail?.inputs.flatMap((i) => i.lots.map((l) => l.correctionRef)) ?? [])
	);
	const pageError = $derived(result?.error && !correctionRefs.has(result.ref) ? result.error : null);

	/** Short form of a batch origin in the source mix (sentences: the ledger's `ORIGIN_TEXT`). */
	const MIX_WORD: Record<LotOrigin, string> = {
		transaction: 'bought',
		contract: 'bought by contract',
		job: 'made by job',
		market: 'market estimate',
		correction: 'your correction',
		manual: 'entered by you'
	};

	/** How a manufacturing use was valued (the manufacturing setting on Profit tracking settings). */
	const BASIS_TEXT = { buy_value: 'buy value', cost: 'at cost' } as const;

	/** The account reactor settings' ME rig, as the material bonus names it. */
	const PROFILE_RIG = { none: 'No ME rig', t1: 'T1 ME rig', t2: 'T2 ME rig' } as const;

	/** "2 batches: bought, made by job". */
	function sourceMix(input: JobInputView): string {
		const kinds = [...new Set(input.lots.map((l) => MIX_WORD[l.origin]))];
		const n = input.lots.length;
		return `${formatNumber(n)} ${n === 1 ? 'batch' : 'batches'}: ${kinds.join(', ')}`;
	}

	/** The parts of the receipt; values in ISK, null when unknown. */
	function breakdown(d: JobDetailData) {
		const { job, output } = d;
		const totalCost = job.inputCost === null ? null : job.inputCost + (job.jobCost ?? 0);
		const sold = output ? (job.salesNet ?? 0) : null;
		const used = output && job.unitCost !== null ? output.usedQty * job.unitCost : null;
		const manufactured = output
			? output.manufacturing.reduce((s, m) => s + m.quantity * m.unitValue, 0)
			: null;
		const unsold = output ? (output.unsoldQty > 0 ? output.unsoldValueNow : 0) : null;
		const outputValue =
			output && sold !== null && used !== null && manufactured !== null && unsold !== null
				? sold + used + manufactured + unsold
				: null;
		return { totalCost, sold, used, manufactured, unsold, outputValue };
	}

	/** What each part of the output is worth, in the colours of the bar of its units. */
	function valueSplit({ sold, used, manufactured, unsold }: ReturnType<typeof breakdown>): SplitSegment[] {
		return [
			{ label: 'sold', value: sold ?? 0, tone: 'gain' },
			{ label: 'used by later jobs', value: used ?? 0, tone: 'accent' },
			{ label: 'used in manufacturing', value: manufactured ?? 0, tone: 'share-fee' },
			{ label: 'unsold', value: unsold ?? 0, tone: 'share-unsold' }
		];
	}

	/** What the output is worth, split into what it pays for. A running job: the output it will make. */
	function balance(d: JobDetailData, { totalCost, outputValue }: ReturnType<typeof breakdown>) {
		const { job } = d;
		if (d.kind === 'fuel_block' || job.inputCost === null || totalCost === null) return null;
		const output =
			outputValue ??
			(job.runningOutputQty !== null && job.expectedProfit !== null ? totalCost + job.expectedProfit : null);
		if (!output) return null;
		const rest = output - totalCost;
		// Output at cost against the same cost: a rounding rest is no loss.
		const left = Math.abs(rest) < 0.01 ? 0 : rest;
		const shares: Share[] = [
			{ part: 'inputs', label: 'Inputs', value: job.inputCost },
			{ part: 'job', label: 'Job cost', value: job.jobCost ?? 0 },
			{ part: 'rest', label: left < 0 ? 'Loss' : 'Profit', value: left }
		];
		return { output: totalCost + left, loss: left < 0, shares };
	}

	/** What the realized profit counts, under the number. */
	function realizedFrom({ job, output }: JobDetailData) {
		if (job.status === 'cancelled') return 'what the inputs and the job cost you';
		if (output && !output.unsoldQty && !output.soldQty && !output.manufacturedQty)
			return 'its output went into later jobs, at cost';
		const used = output?.manufacturedQty ? ' or used in manufacturing' : '';
		return `from the output sold${used}${output?.unsoldQty ? ' so far' : ''}`;
	}

	const units = (n: number) => `${formatNumber(n)} ${n === 1 ? 'unit' : 'units'}`;

	const note = 'mt-1 text-xs text-muted';
	/** Columns of an input row and of the header above them (desktop). */
	const inputGrid =
		'grid grid-cols-[1rem_minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-4 text-sm sm:grid-cols-[1rem_minmax(0,1fr)_6rem_7rem_8rem]';
</script>

{#snippet jobChip(l: JobLink, current = false)}
	<a
		href="/profits/jobs/{l.jobId}"
		class={[
			'inline-flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-1.5',
			current ? 'bg-accent-soft text-ink ring-1 ring-accent/60 ring-inset' : 'bg-raised hover:text-accent'
		]}
		aria-current={current ? 'page' : undefined}
		data-job-link={l.jobId}
	>
		<img
			src={blueprintIconUrl(l.formula.blueprintTypeId)}
			alt=""
			width="24"
			height="24"
			loading="lazy"
			class="size-6 rounded"
		/>
		<span class="flex flex-col">
			<span class="text-sm font-medium" translate="no">{reactionName(l.formula.name)}</span>
			<span class="text-xs text-muted tabular-nums" data-job-link-start={l.startDate}>
				{`Started ${formatUtc(l.startDate)}${current ? '' : ` · ${units(l.quantity)}`}`}
			</span>
		</span>
	</a>
{/snippet}

{#snippet arrow()}
	<ArrowRightOutline class="h-4 w-4 shrink-0 rotate-90 text-muted @3xl:rotate-0" aria-hidden="true" />
{/snippet}

{#snippet receiptRow(
	key: string,
	text: string,
	value: number | null,
	options: { dot?: string; note?: string; estimated?: string | null; strong?: boolean } = {}
)}
	<div class="flex justify-between gap-4" data-part={key}>
		<dt class={['flex gap-2', options.strong ? 'font-medium text-ink' : 'text-muted']}>
			{#if options.dot}
				<span class={['mt-1.5 size-2 shrink-0 rounded-full', options.dot]} aria-hidden="true"></span>
			{/if}
			<span>
				{text}
				{#if options.note}<span class="block text-xs font-normal text-muted">{options.note}</span>{/if}
			</span>
		</dt>
		<dd class={['whitespace-nowrap text-ink', options.strong && 'font-semibold']}>
			<Isk {value} estimated={options.estimated ?? null} />
		</dd>
	</div>
{/snippet}

{#if data.detail}
	{const d = $derived(data.detail)}
	{const job = $derived(d.job)}
	{const parts = $derived(breakdown(d))}
	{const bar = $derived(balance(d, parts))}
	{const fuel = $derived(d.kind === 'fuel_block')}
	{const title = $derived(job.formula.name ?? (fuel ? 'Fuel block job' : 'Reaction job'))}
	{const nothingLeft = $derived(job.status === 'cancelled' || d.output?.unsoldQty === 0)}
	{const inputsEstimate = $derived(job.marks.includes('market_fallback') ? ESTIMATE.inputs : null)}
	{const unsoldEstimate = $derived((d.output?.unsoldQty ?? 0) > 0 ? ESTIMATE.unsold : null)}
	{const runningEstimate = $derived(job.runningOutputQty !== null ? ESTIMATE.running : null)}
	<Seo
		{title}
		description={fuel
			? 'Inputs, costs and output of one of your tracked EVE Online fuel block jobs.'
			: 'Inputs, costs and output of one of your tracked EVE Online reaction jobs.'}
		path="/profits/jobs/{job.jobId}"
		noindex
	/>

	{#snippet expected(size: string)}
		<div>
			<dt class="label">Expected profit</dt>
			<dd class="mt-0.5 {size}" data-profit="expected">
				<Isk
					value={job.expectedProfit}
					profit
					missing={job.expectedNote}
					estimated={job.expectedProfit !== null ? (runningEstimate ?? unsoldEstimate) : null}
				/>
			</dd>
			<dd class="{note} max-w-60">
				{job.expectedNote ??
					(job.runningOutputQty !== null
						? `if the ${formatNumber(job.runningOutputQty)} units it will make sell at today's price`
						: nothingLeft
							? 'the same: nothing is left to sell'
							: "if the unsold output sells at today's price")}
			</dd>
		</div>
	{/snippet}
	{#snippet realized(size: string)}
		<div>
			<dt class="label">Realized profit</dt>
			<dd class="mt-0.5 {size}" data-profit="realized">
				<Isk value={job.realizedProfit} profit missing={job.realizedNote} />
			</dd>
			<dd class="{note} max-w-60">
				{(job.realizedProfit === null && job.realizedNote) || realizedFrom(d)}
			</dd>
		</div>
	{/snippet}

	<!-- A new page for each job of a chain: a translated page would keep the texts of the one before. -->
	{#key job.jobId}
		<div class="space-y-5">
			<div class="space-y-3">
				<a href={lastList.href} class={BACK} data-back>
					<ArrowLeftOutline class="h-4 w-4" aria-hidden="true" /> All jobs
				</a>
				<header class="flex flex-wrap items-center gap-x-4 gap-y-3">
					<img
						src={blueprintIconUrl(job.formula.blueprintTypeId, 64)}
						alt=""
						width="64"
						height="64"
						class="size-14 rounded-lg"
					/>
					<div class="min-w-0 flex-1 basis-56">
						<h1 class="title-1" translate="no">{title}</h1>
						<p class="mt-1 text-sm text-muted" data-job-facts>
							{#if fuel}<span data-fuel-block>Fuel block job ·</span>{/if}
							{formatNumber(job.runs)}
							{job.runs === 1 ? 'run' : 'runs'} · <span translate="no">{job.owner}</span> ·
							<span translate="no">{job.facility}</span>
						</p>
					</div>
					<div class="space-y-1.5 sm:text-end">
						<div class="flex items-center gap-3 sm:justify-end">
							<JobStatusPill
								status={job.status}
								startDate={job.startDate}
								endDate={job.endDate}
								now={d.now}
							/>
							<JobMarks marks={job.marks} />
						</div>
						{#key d.dirty}
							<p
								class="text-xs text-muted"
								title={d.rebuiltAt ? formatUtc(d.rebuiltAt) : undefined}
								data-rebuilt
							>
								{d.dirty
									? 'Waiting to be recalculated'
									: d.rebuiltAt
										? `Results recalculated ${formatRelative(d.rebuiltAt, d.now)}`
										: 'Not calculated yet'}
							</p>
						{/key}
					</div>
				</header>
			</div>

			{#if result?.notice || pageError}
				<div
					role={pageError ? 'alert' : 'status'}
					data-notice={pageError ? 'error' : 'ok'}
					class={['note', pageError ? 'tone-loss' : 'tone-gain']}
				>
					{pageError ?? result?.notice}
				</div>
			{/if}

			<!-- What it cost and earned with its inputs, beside where the output went. -->
			<div
				class="grid items-start gap-x-4 gap-y-10 min-[90rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] min-[210rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
			>
				<div
					class="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-x-4 gap-y-10 min-[210rem]:grid-cols-2"
				>
					<div class="@container">
						<section
							class="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_19rem]"
							aria-labelledby="result-title"
							data-result
						>
							<!-- Named on screen once the output stands beside it with its own title. -->
							<h2
								id="result-title"
								class="sr-only title-2 min-[90rem]:not-sr-only min-[90rem]:col-span-full min-[90rem]:-mb-1"
							>
								Result
							</h2>
							<div class="card flex flex-col">
								<dl class="flex flex-wrap gap-x-10 gap-y-4 p-5">
									{#if fuel}
										<div>
											<dt class="label">Cost per unit of output</dt>
											<dd class="figure mt-0.5 text-3xl sm:text-4xl" data-unit-cost>
												<Isk value={job.unitCost} estimated={job.unitCost !== null ? inputsEstimate : null} />
											</dd>
											<dd class={note} data-fuel-note>
												what each fuel block cost you: your reactions take them at this cost
											</dd>
										</div>
									{:else}
										<!-- The number that says most leads: what the job earned once nothing is left to sell. -->
										{#if nothingLeft}
											{@render realized('figure text-3xl sm:text-4xl')}
											{@render expected('text-xl font-semibold')}
										{:else}
											{@render expected('figure text-3xl sm:text-4xl')}
											{@render realized('text-xl font-semibold')}
										{/if}
									{/if}
								</dl>
								{#if bar}
									<div class="my-auto px-5 pb-6">
										<p class="mb-2.5 text-sm text-muted">
											{bar.loss ? 'What it cost, against the' : 'Where the'}
											<span class="font-medium text-ink" title={formatIskFull(bar.output)} translate="no">
												{formatIsk(bar.output)}
											</span>
											{#if bar.loss}
												{job.status === 'running' ? "it will make at today's prices" : 'its output is worth'}
											{:else}
												{job.status === 'running' ? "it will make at today's prices goes" : 'of output goes'}
											{/if}
										</p>
										<CostShares output={bar.output} shares={bar.shares} />
									</div>
								{/if}
								{#if !d.output && !bar}
									<p class="max-w-prose px-5 pb-5 text-sm text-muted" data-no-output>
										{#if job.status === 'running'}
											{#if fuel}
												{job.runningOutputQty !== null
													? `Still running: it will make ${units(job.runningOutputQty)} for your reactions.`
													: 'Still running: the output is known once it ends.'}
											{:else}
												{job.runningOutputQty !== null
													? `Still running: it will make ${units(job.runningOutputQty)}. The realized profit is known once they are sold; the expected profit is an estimate at today's prices.`
													: 'Still running: output and profit are known once it ends.'}
											{/if}
										{:else if job.status === 'cancelled'}
											Cancelled: the inputs and the job cost are lost and there is no output.
										{:else}
											The output is not calculated yet: it shows up once the results are recalculated.
										{/if}
									</p>
								{/if}
								<dl
									class="mt-auto flex flex-wrap gap-x-8 gap-y-3 border-t border-line px-5 py-3.5 text-sm"
									data-dates
								>
									<div>
										<dt class="label">Started</dt>
										<dd class="text-ink">
											{formatUtc(job.startDate)}
											<span class="text-muted">({formatRelative(job.startDate, d.now)})</span>
										</dd>
									</div>
									{#if job.status !== 'cancelled'}
										<div>
											<dt class="label">{job.status === 'running' ? 'Ends' : 'Ended'}</dt>
											<dd class="text-ink">
												{formatUtc(job.endDate)}
												<span class="text-muted">({formatRelative(job.endDate, d.now)})</span>
											</dd>
										</div>
									{/if}
								</dl>
							</div>

							<div class="card divide-y divide-line px-5 py-1.5 text-sm">
								<dl class="space-y-1.5 py-3">
									{@render receiptRow('inputs', 'Inputs', job.inputCost, {
										dot: 'bg-share-input',
										estimated: inputsEstimate
									})}
									{@render receiptRow('job-cost', 'Job cost', job.jobCost, { dot: 'bg-share-job' })}
									{@render receiptRow('total-cost', 'Total cost', parts.totalCost, {
										strong: true,
										estimated: inputsEstimate
									})}
								</dl>
								{#if d.output}
									<!-- What became of the output; nothing went to a part that is not listed. -->
									<div class="space-y-1.5 py-3">
										<dl class="space-y-1.5">
											{#if d.output.soldQty > 0}
												{@render receiptRow('sold', 'Sold', parts.sold, {
													dot: SPLIT_TONE.gain,
													note: `${units(d.output.soldQty)}, after tax and fees`
												})}
											{/if}
											{#if d.output.usedQty > 0}
												{@render receiptRow('used', 'Used by later jobs', parts.used, {
													dot: SPLIT_TONE.accent,
													note: `${units(d.output.usedQty)}, at cost`
												})}
											{/if}
											{#if d.output.manufacturedQty > 0}
												{@render receiptRow('manufactured', 'Used in manufacturing', parts.manufactured, {
													dot: SPLIT_TONE['share-fee'],
													note: `${units(d.output.manufacturedQty)}, ${
														d.output.manufacturing.some((m) => m.basis === 'buy_value')
															? 'at buy value on the day each job started'
															: 'at cost'
													}`
												})}
											{/if}
											{#if d.output.unsoldQty > 0}
												{@render receiptRow('unsold', 'Unsold', parts.unsold, {
													dot: SPLIT_TONE['share-unsold'],
													note: `${units(d.output.unsoldQty)}, today's value`,
													estimated: unsoldEstimate
												})}
											{/if}
										</dl>
										{#if !fuel}
											{#if parts.outputValue}
												<div class="py-1"><SplitBar segments={valueSplit(parts)} format={formatIsk} /></div>
											{/if}
											<dl>
												{@render receiptRow('output-value', 'Output value', parts.outputValue, {
													strong: true,
													estimated: unsoldEstimate
												})}
											</dl>
										{/if}
									</div>
								{/if}
								{#if !fuel}
									<dl class="flex justify-between gap-4 py-3" data-unit-cost>
										<dt class="text-muted">Cost per unit of output</dt>
										<dd class="whitespace-nowrap text-ink">
											<Isk value={job.unitCost} estimated={job.unitCost !== null ? inputsEstimate : null} />
										</dd>
									</dl>
								{/if}
							</div>
						</section>
					</div>

					<section class="space-y-3" aria-labelledby="inputs-title" data-inputs>
						<div>
							<h2 id="inputs-title" class="title-2">Inputs</h2>
							{#if d.inputs.length}
								<p class="mt-0.5 max-w-prose text-sm text-muted">
									Quantities come from the {fuel ? 'blueprint' : 'formula'} and your facility settings. Each input
									is taken from your oldest batches first. Open an input to see its batches.
								</p>
							{/if}
						</div>
						<div class="card overflow-hidden">
							{#if d.inputs.length}
								<div
									class="hidden border-b border-line py-2 text-xs! font-medium text-muted sm:grid {inputGrid}"
									data-inputs-head
								>
									<span></span>
									<span>Input</span>
									<span class="text-end">Quantity</span>
									<span class="text-end">Unit cost</span>
									<span class="text-end">Cost</span>
								</div>
								<div class="divide-y divide-line">
									{#each d.inputs as input (input.typeId)}
										{const open = $derived(
											input.lots.some((l) => l.correctionRef !== null && l.correctionRef === result?.ref)
										)}
										{const estimate = $derived(input.lots.some((l) => l.origin === 'market'))}
										<div class="group/input relative">
											<!-- The link and the button cannot be inside the summary: they lie over it, placed by the same grid. -->
											<div
												class="{inputGrid} pointer-events-none absolute inset-x-0 top-0 py-2 pointer-coarse:hidden"
											>
												<span></span>
												<span class="ps-9.5">
													<!-- As wide as the name under it, which is the text to see. -->
													<a
														href="/profits/ledger/{input.typeId}"
														class="pointer-events-auto -my-0.5 inline-block py-0.5 font-medium text-transparent decoration-accent before:content-[attr(data-name)] hover:underline"
														aria-label="{input.name} in the ledger"
														data-name={input.name}
														data-name-link
													></a>
													<CopyName
														name={input.name}
														class="pointer-events-auto -my-1 align-middle opacity-0 group-hover/input:opacity-100 focus-visible:opacity-100"
													/>
												</span>
											</div>
											<details class="group" {open} data-input={input.typeId}>
												<summary
													class="{inputGrid} cursor-pointer list-none items-center py-2 tabular-nums hover:bg-raised/45 focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden"
												>
													<ChevronRightOutline
														class="row-span-2 h-4 w-4 text-muted transition-transform group-open:rotate-90 sm:row-span-1"
														aria-hidden="true"
													/>
													<span class="row-span-2 flex min-w-0 items-center gap-2.5 sm:row-span-1">
														<img
															src={typeIconUrl(input.typeId)}
															alt=""
															width="28"
															height="28"
															loading="lazy"
															class="size-7 shrink-0 rounded"
														/>
														<span class="min-w-0">
															<span class="font-medium text-accent pointer-coarse:text-ink" translate="no">
																{input.name}
															</span>
															<span class={['block text-xs', estimate ? 'text-warn' : 'text-muted']} data-mix>
																{sourceMix(input)}
															</span>
														</span>
													</span>
													<span class="text-end" title="Quantity used" translate="no" data-quantity>
														{formatNumber(input.quantity)}
														<span class="text-xs text-muted sm:hidden">
															at <Isk value={input.quantity ? input.cost / input.quantity : null} />
														</span>
													</span>
													<span
														class="text-end text-muted max-sm:hidden"
														title="Average unit cost"
														data-average
													>
														<Isk value={input.quantity ? input.cost / input.quantity : null} />
													</span>
													<span class="text-end font-medium text-ink" title="Cost" data-cost>
														<Isk value={input.cost} estimated={estimate ? ESTIMATE.inputs : null} />
													</span>
												</summary>
												<div class="overflow-x-auto border-t border-line bg-page sm:ps-7">
													<!-- The columns of `inputGrid`, with the 1rem end padding of a cell. -->
													<table class="data-table sm:table-fixed" aria-label="Batches of {input.name}">
														<thead>
															<tr>
																<th>Where from</th>
																<th class="num sm:w-27">Quantity</th>
																<th class="num sm:w-31">Unit cost</th>
																<th class="num sm:w-35">Cost</th>
															</tr>
														</thead>
														<tbody>
															{#each input.lots as lot (lot.lotId)}
																<tr class="align-top" data-lot={lot.lotId}>
																	<td>
																		<span class="text-ink" data-origin={lot.origin}>
																			{ORIGIN_TEXT[lot.origin]}
																		</span>{#if lot.origin === 'market'}<Estimated
																				reason={ESTIMATE.inputs}
																			/>{/if}
																		{#if lot.madeBy}
																			<a
																				href="/profits/jobs/{lot.madeBy.jobId}"
																				class="link"
																				translate="no"
																				data-made-by={lot.madeBy.jobId}
																			>
																				{reactionName(lot.madeBy.formula.name)}
																			</a>
																		{/if}
																		<span class="block text-xs text-muted">
																			<span title={formatUtc(lot.acquiredAt)}>
																				{formatRelative(lot.acquiredAt, d.now)}
																			</span>
																			{#if lot.priceSource !== ORIGIN_TEXT[lot.origin]}
																				· <span data-price-from>{lot.priceSource}</span>
																			{/if}
																		</span>
																		{#if lot.correctionRef && (lot.origin === 'market' || lot.origin === 'correction')}
																			<div class="mt-1.5">
																				<CorrectionForm
																					kind="job_input"
																					ref={lot.correctionRef}
																					correction={lot.corrected
																						? { unitPrice: lot.unitCost, note: lot.correctionNote }
																						: null}
																					form={result}
																				/>
																			</div>
																		{/if}
																	</td>
																	<td class="num" translate="no">{formatNumber(lot.quantity)}</td>
																	<td class="num"><Isk value={lot.unitCost} /></td>
																	<td class="num"><Isk value={lot.cost} /></td>
																</tr>
															{/each}
														</tbody>
													</table>
												</div>
												<p class="bg-page px-4 pb-3 text-xs sm:ps-11">
													<a
														href="/profits/ledger/{input.typeId}"
														class="link pointer-coarse:-my-2.5 pointer-coarse:inline-block pointer-coarse:py-2.5"
														data-item-link
													>
														All batches of {input.name} in the ledger
													</a>
												</p>
											</details>
										</div>
									{/each}
								</div>
							{:else}
								<p class="p-5 text-sm text-muted" data-no-inputs>
									No inputs recorded for this job yet. They show up once the results are recalculated.
								</p>
							{/if}
							{#if d.materialBonus}
								{const mb = $derived(d.materialBonus)}
								{const bandText = $derived(mb.band ? BAND_NAMES[mb.band] : 'highsec values, system unknown')}
								<div
									class="space-y-1.5 border-t border-line bg-page px-4 py-3 text-sm"
									data-material-bonus={mb.source}
								>
									<p>
										<span class="font-medium text-ink">Material bonus:</span>
										{mb.reduction > 0 ? `${formatPct(mb.reduction * 100, 2)} fewer materials` : 'none'} at {mb.facility}
										({mb.band ? BAND_NAMES[mb.band] : 'system unknown'}).
									</p>
									{#if mb.parts.length || mb.profileRig}
										<ul class="text-xs text-muted">
											{#each mb.parts as part, i (i)}
												<li data-bonus-part={part.kind}>
													{part.kind === 'structure' ? 'Structure' : 'Rig'}
													{part.name}: {formatPct(part.reduction * 100, 2)}{part.kind === 'rig'
														? ` (${bandText})`
														: ''}
												</li>
											{/each}
											{#if mb.profileRig}
												<li data-profile-rig>
													{PROFILE_RIG[mb.profileRig.meRig]} of your reactor settings: {formatPct(
														mb.profileRig.reduction * 100,
														2
													)} ({BAND_NAMES[mb.profileRig.band]})
												</li>
											{/if}
										</ul>
									{/if}
									{#if mb.source !== 'facility'}
										<p
											class="max-w-prose text-xs text-muted"
											data-bonus-note={mb.reactorSettingsSystem ? 'reactor-system' : 'unknown'}
										>
											{#if mb.reactorSettingsSystem}
												This structure is in the system of your reactor settings, so {mb.source === 'profile'
													? 'their structure and ME rig are'
													: 'their ME rig is'} used for it. To use others, set its {mb.source === 'profile'
													? 'structure and rigs'
													: 'rigs'} on
												<a href="/account/tracking#facilities" class="link">Profit tracking settings</a>.
											{:else}
												{mb.source === 'profile'
													? 'The structure of this facility is not known, so your account reactor settings were used.'
													: 'The rigs of this structure are not known, so the ME rig of your reactor settings was used.'}
												Set it on
												<a href="/account/tracking#facilities" class="link">Profit tracking settings</a>.
											{/if}
										</p>
									{/if}
								</div>
							{/if}
						</div>
					</section>
				</div>
				<div class="@container min-w-0 space-y-10">
					<section aria-labelledby="output-title" data-output>
						<h2 id="output-title" class="title-2">Output</h2>
						{#if d.output}
							{const output = $derived(d.output)}
							<div class="card mt-3 overflow-hidden text-sm">
								<div class="space-y-3 px-4 py-5">
									<div class="flex flex-wrap items-center justify-between gap-3">
										<span class="flex items-center gap-1">
											<a
												href="/profits/ledger/{output.typeId}"
												class="inline-flex items-center gap-2.5 text-[0.9375rem] font-medium text-accent hover:underline"
											>
												<img
													src={typeIconUrl(output.typeId)}
													alt=""
													width="32"
													height="32"
													class="size-8 rounded"
												/>
												<span translate="no">{output.name}</span>
											</a>
											<CopyName name={output.name} class="" />
										</span>
										<span class="text-xl font-semibold text-ink tabular-nums">
											<span translate="no">{formatNumber(output.quantity)}</span>
											<span class="text-sm font-normal text-muted">made</span>
										</span>
									</div>
									<JobOutputBar
										soldQty={output.soldQty}
										usedQty={output.usedQty}
										manufacturedQty={output.manufacturedQty}
										unsoldQty={output.unsoldQty}
										size="md"
										legend
									/>
									{#if output.unsoldQty > 0}
										<p data-unsold>
											<span class="font-medium text-ink">{formatNumber(output.unsoldQty)} unsold</span>
											{#if output.unsoldValueNow === null}
												<span class="text-muted">: no market price today with your settings.</span>
											{:else}
												worth <Isk value={output.unsoldValueNow} estimated={ESTIMATE.unsold} /> today
												<span class="text-muted">(<Isk value={output.unitValueNow} /> each).</span>
											{/if}
										</p>
									{/if}
								</div>
								<div
									class="grid divide-line border-t border-line @max-3xl:divide-y @3xl:grid-cols-2 @3xl:divide-x"
								>
									<div class="space-y-1 py-4" data-sales>
										<div class="flex flex-wrap items-baseline justify-between gap-x-4 px-4">
											<h3 class="title-3">Sales</h3>
											{#if output.sales.length}
												<a
													href="/profits/ledger?type={output.typeId}"
													class="link text-xs pointer-coarse:-my-2 pointer-coarse:py-2"
													data-sale-link
												>
													See them in the ledger
												</a>
											{/if}
										</div>
										{#if output.sales.length}
											<table class="data-table" aria-label="Sales of {output.name}">
												<thead>
													<tr>
														<th>Sold</th>
														<th class="num">Quantity</th>
														<th class="num">Net per unit</th>
													</tr>
												</thead>
												<tbody>
													{#each output.sales as sale (sale.ref)}
														<tr data-sale={sale.ref}>
															<th scope="row" title={formatUtc(sale.at)}>
																{formatRelative(sale.at, d.now)}
																<span class="block text-xs text-muted">
																	{sale.kind === 'contract' ? 'Contract' : 'Market'}
																</span>
															</th>
															<td class="num" translate="no">{formatNumber(sale.quantity)}</td>
															<td class="num"><Isk value={sale.netUnitValue} /></td>
														</tr>
													{/each}
												</tbody>
											</table>
										{:else}
											<p class="px-4 text-muted">{nothingLeft ? 'None of it was sold.' : 'None sold yet.'}</p>
										{/if}
									</div>
									<div class="space-y-5 py-4">
										<div class="space-y-1 px-4" data-used-by>
											<h3 class="title-3">Used by later jobs</h3>
											{#if output.usedBy.length}
												<div class="flex flex-wrap gap-2 pt-1">
													{#each output.usedBy as next (next.jobId)}{@render jobChip(next)}{/each}
												</div>
											{:else}
												<p class="text-muted">None of it went into a later job.</p>
											{/if}
										</div>
										{#if output.manufacturing.length}
											<div class="space-y-1" data-manufacturing>
												<h3 class="title-3 px-4">Used in manufacturing</h3>
												<table class="data-table" aria-label="Manufacturing jobs that used {output.name}">
													<thead>
														<tr>
															<th>Manufacturing job</th>
															<th class="num">Quantity</th>
															<th class="num">Per unit</th>
														</tr>
													</thead>
													<tbody>
														{#each output.manufacturing as m (m.jobId)}
															<tr data-manufacturing-job={m.jobId}>
																<th scope="row">
																	<span class="flex items-center gap-2.5">
																		{#if m.product}
																			<img
																				src={typeIconUrl(m.product.typeId)}
																				alt=""
																				width="28"
																				height="28"
																				loading="lazy"
																				class="size-7 rounded"
																			/>
																		{/if}
																		<span>
																			<span class="text-ink" translate="no">
																				{m.product?.name ?? 'Unknown blueprint'}
																			</span>
																			<span class="block text-xs text-muted" title={formatUtc(m.at)}>
																				started {formatRelative(m.at, d.now)}
																			</span>
																		</span>
																	</span>
																</th>
																<td class="num" translate="no">{formatNumber(m.quantity)}</td>
																<td class="num">
																	<Isk value={m.unitValue} />
																	<span class="block text-xs text-muted" data-basis={m.basis}>
																		{BASIS_TEXT[m.basis]}
																	</span>
																</td>
															</tr>
														{/each}
													</tbody>
												</table>
											</div>
										{/if}
									</div>
								</div>
							</div>
						{:else if job.status === 'running'}
							<p class="mt-0.5 text-sm text-muted" data-no-output>
								{job.product ? `Still running. It makes ${job.product.name}.` : 'Still running.'}
							</p>
						{:else if job.status === 'cancelled'}
							<p class="mt-0.5 text-sm text-muted">Cancelled: no output.</p>
						{:else}
							<p class="mt-0.5 text-sm text-muted">
								The output is not calculated yet. It shows up once the results are recalculated.
							</p>
						{/if}
					</section>

					<section class="space-y-3" aria-labelledby="chain-title" data-chain>
						<div>
							<h2 id="chain-title" class="title-2">Chain</h2>
							<p class="mt-0.5 max-w-prose text-sm text-muted">
								{#if d.chain.from.length || d.chain.to.length}
									Jobs that made this job's inputs, and jobs that used its output. The units are what moved
									between them.
								{:else}
									No other tracked job made this job's inputs or used its output.
								{/if}
							</p>
						</div>
						{#if d.chain.from.length || d.chain.to.length}
							<div class="card flex flex-col gap-3 p-4 @3xl:flex-row @3xl:items-center">
								<div class="flex flex-wrap gap-2" data-chain-from>
									{#each d.chain.from as prev (prev.jobId)}
										{@render jobChip(prev)}
									{:else}
										<span class="text-sm text-muted">No earlier job</span>
									{/each}
								</div>
								{@render arrow()}
								<div class="shrink-0" data-chain-this>
									{@render jobChip(
										{ jobId: job.jobId, formula: job.formula, startDate: job.startDate, quantity: 0 },
										true
									)}
								</div>
								{@render arrow()}
								<div class="flex flex-wrap gap-2" data-chain-to>
									{#each d.chain.to as next (next.jobId)}
										{@render jobChip(next)}
									{:else}
										<span class="text-sm text-muted">No later job</span>
									{/each}
								</div>
							</div>
						{/if}
					</section>
				</div>
			</div>
		</div>
	{/key}
{/if}
