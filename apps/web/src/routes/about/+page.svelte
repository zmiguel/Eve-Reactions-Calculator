<script lang="ts">
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Seo from '#lib/seo/Seo.svelte';

	interface Entry {
		term: string;
		formula?: string;
		text?: string;
		/** Page the text ends with. */
		link?: { href: string; label: string };
	}

	const SECTIONS = [
		{ id: 'methodology', title: 'Methodology' },
		{ id: 'market', title: 'Buying and selling' },
		{ id: 'chains', title: 'Chains' },
		{ id: 'planner', title: 'Planner' },
		{ id: 'use-what-i-have', title: 'Use what I have' },
		{ id: 'profit-tracking', title: 'Profit tracking' },
		{ id: 'faq', title: 'FAQ' },
		{ id: 'partner', title: 'EVE Online Partner' },
		{ id: 'copyright-notice', title: 'Fenris Creations Copyright Notice' }
	] as const;

	const FORMULAS: Entry[] = [
		{
			term: 'Material modifier',
			formula: '1 − rig ME bonus × security modifier',
			text: 'Rig ME bonus: T1 2 %, T2 2.4 %. Security modifier: lowsec ×1.0, nullsec and wormhole ×1.1.'
		},
		{
			term: 'Required quantity',
			formula: 'max(runs, ⌈round(runs × base quantity × material modifier, 2)⌉)'
		},
		{
			term: 'Time modifier',
			formula:
				'(1 − 4 % × Reactions skill level) × structure multiplier × (1 − rig TE bonus × security modifier)',
			text: 'Structure multiplier: Tatara 0.75, Athanor 1. Rig TE bonus: T1 20 %, T2 24 %.'
		},
		{
			term: 'Runs per cycle',
			formula: '⌊cycle length ÷ run time⌋',
			text: "At least 1 and at most the formula's maximum runs."
		},
		{
			term: 'Job cost',
			formula: 'estimated item value × (system cost index + facility tax + SCC surcharge)',
			text: 'The estimated item value is runs × Σ material quantity × ESI adjusted price.'
		},
		{
			term: 'Shipping',
			formula: '(quantity × volume × ISK per m³ + quantity × unit price × collateral %) × (1 − discount %)',
			text: 'Applies to inputs and outputs separately. The discount covers, for example, a volume discount from your hauling service.'
		},
		{
			term: 'Reprocessing',
			text: 'Unrefined products use your reprocessing yield. Prismaticite outputs use the configured roll between the minimum and maximum quantity.'
		}
	];

	const MARKET: Entry[] = [
		{
			term: 'Buying inputs',
			text: 'Buy orders pay the broker fee. Instant buys pay the sell price. Contracts use the buy, sell or split price without fees.'
		},
		{
			term: 'Market depth',
			text: 'With buy orders or instant buys, an input is bought at the input hub only up to the units its sell orders currently list. Every job of a chain or plan shares those units. The rest is bought at your "Buy missing inputs from" hub (default Jita 4-4) with the same method and fees. Contracts and past prices are not split.'
		},
		{
			term: 'Selling outputs',
			text: 'Sell orders pay the broker fee and sales tax. Instant sells get the buy price and pay sales tax. Contracts pay no fees.'
		},
		{
			term: 'Home page lists',
			text: "They only show products the market can absorb. One slot's daily output must be at most 10% of the units traded per day (30-day average) in the output hub's region."
		}
	];

	const TRACKING: Entry[] = [
		{
			term: 'Oldest first',
			text: 'Everything you buy or make becomes a batch. A job uses the oldest batches first, and so does a sale. What a unit cost you is the price of its batch, plus the job cost for what your jobs made.'
		},
		{
			term: 'Sales',
			text: 'Sales count after sales tax and broker fees, read from your wallet journal. When the journal does not show them, your calculator settings are used, and "est." marks the amount.'
		},
		{
			term: 'Contracts',
			text: 'Contracts with one kind of item give it the contract price. A contract with several kinds of items is split by the Janice appraisal linked in its title, or else by the contract price rule of your profit tracking settings, and needs your review when its total looks off. On the ledger you can give a contract a Janice appraisal link of your own to split it by that appraisal instead.'
		},
		{
			term: 'Inputs without a purchase',
			text: 'Inputs bought before tracking started, for example, count at their buy value when the job started, marked as an estimate, until you add the purchase or correct the price.'
		},
		{
			term: 'Manufacturing',
			text: 'Reaction products used by your manufacturing jobs count either at their buy value on the day the job started or at what they cost you (no profit, no loss), as you choose. Other tracked materials they use, like minerals, leave your batches without counting for any profit or cost.'
		},
		{
			term: 'Fuel blocks you build',
			text: 'A fuel block job uses its ingredients like a reaction uses its inputs, oldest first, and its fuel blocks cost what went into them plus the job cost. Your reactions then use those fuel blocks at that cost. Fuel block jobs make no profit of their own and are not counted as reaction jobs.'
		},
		{
			term: 'Material use',
			text: "It follows the structure each job ran in, its rigs and, for manufacturing, the blueprint's material efficiency. A structure fits one rig of each kind. EVE reports most of this, and you fill in the rest on the profit tracking settings page. A reaction job whose structure or rigs are not known uses the ME rig of your reactor settings."
		},
		{
			term: 'Your changes',
			text: 'You can correct any price and add purchases EVE does not know about. Both are kept through later syncs, and the results are recalculated.'
		},
		{
			term: 'Where prices come from',
			text: "A buy value on a given day is the daily average of the market hub of your contract price rule, or else the average of its region that day, or else the hub's current price. Expected profit values the output you still hold at today's prices with your calculator settings. For a running job it is an estimate. It takes the output the job will make at today's value, less its inputs and job cost."
		}
	];

	const FAQ: Entry[] = [
		{
			term: 'Where do the prices come from?',
			text: 'Market orders are read from the EVE Swagger Interface (ESI) every 30 minutes for Jita 4-4, Amarr, Perimeter, Dodixie, Rens and Hek. When ESI is unavailable the Fuzzwork market aggregates are used as a fallback. Logged-in players can add structure markets their characters can see.'
		},
		{
			term: 'How often are cost indices updated?',
			text: 'System cost indices and adjusted prices are refreshed from ESI as soon as their cache expires (about hourly).'
		},
		{
			term: 'Why is a reaction shown as "n/a"?',
			text: 'At least one input or output has no price at the selected market, so the profit cannot be computed reliably. The lists fold such reactions away at the end of their table.'
		},
		{
			term: 'What does "Profit / slot / day" mean?',
			text: 'Profit divided by the reaction slot-days it takes, so you can compare reactions of different length, and full chains, which occupy several slots. With single-slot allocation the slot-days are the summed duration of every job. With optimal slots they are every allocated slot × the cycle length.'
		},
		{
			term: 'Is chain surplus counted as profit?',
			text: 'No. Leftover intermediates from building a chain are listed separately and valued at the output market, but they are not added to the profit.'
		},
		{
			term: 'Can I use the data in my spreadsheet?',
			text: 'Yes. Profits, prices, price history and cost indices can be fetched as CSV (format=csv) for Google Sheets IMPORTDATA. See the',
			link: { href: '/api', label: 'API page' }
		},
		{
			term: 'Does the site use cookies?',
			text: 'The site sets only functional cookies. They hold your theme choice, the view and sorting you last picked on the reaction lists and the home page, and your calculator settings once you save them on the Settings page. The settings cookie holds only the values you changed from the defaults, and "Reset to defaults" removes it. When you log in, the site also sets a session cookie, plus a short-lived one during the EVE login. Settings you changed on the old version of the site are carried over once into the new settings cookie, and the old cookies are removed.'
		},
		{
			term: 'Does the site use analytics?',
			text: 'Yes. It uses self-hosted Rybbit and Cloudflare Web Analytics. They record page views, errors and page speed.'
		}
	];

	/** Wide screens: as many columns of readable text as fit, for independent blocks and for running text. */
	const BLOCKS = 'grid gap-x-12 *:max-w-prose xl:grid-cols-2 3xl:grid-cols-3';
	const ENTRIES = `${BLOCKS} *:space-y-1.5 *:border-t *:border-line *:py-4`;
	const RUNNING = 'gap-x-12 space-y-4 *:max-w-prose *:break-inside-avoid xl:columns-2 3xl:columns-3';
</script>

<Seo
	title="About"
	description="How the EVE Online Reactions Calculator computes reaction profits, with material and time efficiency, job costs, market fees, shipping and data sources."
	path="/about"
/>

{#snippet entries(list: Entry[])}
	<dl class={ENTRIES}>
		{#each list as entry (entry.term)}
			<div>
				<dt class="font-semibold text-ink">{entry.term}</dt>
				{#if entry.formula}
					<dd class="rounded-lg bg-raised px-3 py-2 text-sm text-ink">{entry.formula}</dd>
				{/if}
				{#if entry.text}
					<dd>
						{entry.text}
						{#if entry.link}<a href={entry.link.href} class="link">{entry.link.label}</a>.{/if}
					</dd>
				{/if}
			</div>
		{/each}
	</dl>
{/snippet}

<PageHeader
	title="About the EVE Reactions Calculator"
	intro="How profits are calculated, where prices come from and what the site stores."
/>

<div class="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[17rem_minmax(0,1fr)]">
	<nav aria-labelledby="toc-title" class="lg:sticky lg:top-[calc(var(--header-h)+2rem)]">
		<h2 id="toc-title" class="label">On this page</h2>
		<ul class="mt-1 flex flex-wrap gap-x-5 text-sm lg:flex-col">
			{#each SECTIONS as section (section.id)}
				<li>
					<a
						href={`#${section.id}`}
						class="inline-flex items-center py-1 text-ink-2 hover:text-accent pointer-coarse:min-h-11"
					>
						{section.title}
					</a>
				</li>
			{/each}
		</ul>
	</nav>

	<article
		class="space-y-12 text-[0.9375rem] leading-relaxed text-ink-2 [&>section]:space-y-4 [&>section>p]:max-w-prose"
	>
		<section id="methodology">
			<h2 class="title-2">Methodology</h2>
			<p>
				Every published reaction formula from the EVE Online static data export is evaluated with your
				structure, rigs, system, skills, market methods, taxes and shipping settings. All formulas are listed
				below.
			</p>
			{@render entries(FORMULAS)}
		</section>

		<section id="market">
			<h2 class="title-2">Buying and selling</h2>
			{@render entries(MARKET)}
		</section>

		<section id="chains">
			<h2 class="title-2">Chains</h2>
			<p>
				Chains build every intermediate that is itself a reaction product, each with its own reactor settings.
				The chain slot allocation in Settings decides how they occupy slots:
			</p>
			<dl class={ENTRIES}>
				<div>
					<dt class="font-semibold text-ink">Single slot</dt>
					<dd>
						Runs one line of the chain, job after job, in one slot. Profit per slot-day = profit ÷ the summed
						job time in days.
					</dd>
				</div>
				<div>
					<dt class="font-semibold text-ink">Optimal slots</dt>
					<dd>
						Tries 1 up to "Max parallel lines" (a setting, default 4) lines of the final product, or uses a
						line count you pick on the reaction page. Every reaction gets ⌈runs ÷ runs per cycle⌉ slots. The
						line count with the highest profit per slot wins, and among counts within 0.5 % of each other the
						fewest lines win. Surplus intermediates count in this choice, as they carry over. The page shows
						one steady cycle after the build-up. Profit per slot-day = profit per cycle ÷ (slots × cycle
						days).
					</dd>
				</div>
			</dl>
		</section>

		<section id="planner">
			<h2 class="title-2">Planner</h2>
			<p>
				The targets start together and every intermediate runs in the cycle before the job using it, so a
				chain is steady after one cycle per level. A target given as units per cycle runs enough runs to make
				them. The rest of the last run is sold with the outputs.
			</p>
			<div class={[BLOCKS, 'gap-y-4']}>
				<div class="space-y-1.5">
					<h3 class="title-3">Stock you hold</h3>
					<p>
						Stock you hold of an intermediate goes to the earliest cycles first. Its reaction starts later or
						runs fewer runs in its first cycle, and so do the reactions that make its inputs. The targets can
						start sooner. The build-up never takes longer than without stock. Stock of a bought material
						covers the earliest start-up purchases.
					</p>
					<p>
						Stock is valued at market price. It lowers the initial investment but not the profit per cycle.
						The initial investment is the start-up purchases and job costs up to the first steady cycle, plus
						formulas. Stock the start-up does not use is listed as not used.
					</p>
				</div>
				<div class="space-y-1.5">
					<h3 class="title-3">Shopping list</h3>
					<p>
						The shopping list for a number of cycles (1 to 52) adds up everything those cycles buy. With
						"Subtract my stock" on, your stock covers its earliest purchases over all those cycles. Stock of
						an intermediate also saves its reaction's runs, and their inputs, in later cycles.
					</p>
				</div>
				<div class="space-y-1.5">
					<h3 class="title-3">Shared slots</h3>
					<p>
						With shared slots, each reaction runs as many full slots as it can and its leftover runs become
						one shorter job. These jobs of different reactions share a slot, one after another. When a job
						ends, you start the next one in the same slot. The Shared slots setting uses them always, only
						while the plan has auto-fill targets (the default), or never.
					</p>
				</div>
			</div>
		</section>

		<section id="use-what-i-have">
			<h2 class="title-2">Use what I have</h2>
			<div class={RUNNING}>
				<p>
					This part of the planner plans 1 to 12 cycles of reactions that turn the stock you hold into more
					value. One cycle is one round of jobs of your cycle length, and later cycles can use what earlier
					ones made. The plan buys only fuel blocks. If you allow formulas you don't own, it also buys
					formulas at market price.
				</p>
				<p>
					Items count at their sale value after fees, taxes and output shipping. Items without a price count
					0. The plan aims for final products. An intermediate it makes and still holds at the end counts only
					at what went into it, so the plan makes intermediates only to use them in later jobs.
				</p>
				<p>
					It maximises what you hold at the end minus the ISK spent on fuel, job costs and formulas, then
					rebuilds every job with exact material quantities. Fuel blocks you hold are used before buying.
				</p>
				<p>
					The search runs in your browser for the search time you choose (10 to 60 seconds) and shows the best
					plan found so far while it looks for a better one.
				</p>
			</div>
		</section>

		<section id="profit-tracking">
			<h2 class="title-2">Profit tracking</h2>
			<p>
				When you switch on Profit tracking for a character or corporation, the site reads its industry jobs,
				wallet, market orders, contracts and blueprints from EVE and works out what your reactions really
				earned. This data is only visible in your account.
			</p>
			{@render entries(TRACKING)}
		</section>

		<section id="faq">
			<h2 class="title-2">FAQ</h2>
			{@render entries(FAQ)}
		</section>

		<section id="partner">
			<h2 class="title-2">EVE Online Partner</h2>
			<span class="block">
				<img
					src="/PartnerBadge-light.png"
					alt="EVE Online Partner badge"
					width="272"
					height="48"
					loading="lazy"
					class="h-12 w-auto dark:hidden"
				/>
				<img
					src="/PartnerBadge-dark.png"
					alt="EVE Online Partner badge"
					width="272"
					height="48"
					loading="lazy"
					class="hidden h-12 w-auto dark:block"
				/>
			</span>
			<p>
				Proud member of the EVE Online Partner Program. Support me by using code
				<strong class="font-bold text-loss italic">OXED</strong> on the
				<a href="https://store.eveonline.com/" target="_blank" rel="noopener" class="link">
					EVE Online Store
				</a>. Fenris Creations shares a small commission (5%) with me at no extra cost to you. This helps keep
				the site running and up to date. Thank you!
			</p>
		</section>

		<section id="copyright-notice">
			<h2 class="title-2">Fenris Creations Copyright Notice</h2>
			<div class={RUNNING}>
				<p>
					EVE Online and the EVE logo are the registered trademarks of Fenris Creations. All rights are
					reserved worldwide.
				</p>
				<p>
					All other trademarks are the property of their respective owners. EVE Online, the EVE logo, EVE and
					all associated logos and designs are the intellectual property of Fenris Creations. All artwork,
					screenshots, characters, vehicles, storylines, world facts or other recognizable features of the
					intellectual property relating to these trademarks are likewise the intellectual property of Fenris
					Creations. Fenris Creations has granted permission to EVE Reactions Calculator to use EVE Online and
					all associated logos and designs for promotional and information purposes on its website but does
					not endorse, and is not in any way affiliated with, EVE Reactions Calculator.
				</p>
				<p>
					Fenris Creations is in no way responsible for the content on or functioning of this website, nor can
					it be liable for any damage arising from the use of this website.
				</p>
				<p>
					EVE Online® and Fenris Creations™ and all related logos and other elements are trademarks of Fenris
					Creations.
				</p>
			</div>
		</section>
	</article>
</div>
