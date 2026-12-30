import type { BuildItem, ReactorBoard } from '#lib/components/home/types.js';
import type { RowSummary, TierSectionData } from '#lib/components/listing/types.js';

const build = (id: number, name: string, over: Partial<BuildItem> = {}): BuildItem => ({
	blueprintTypeId: id,
	slug: name.toLowerCase().replace(/ /g, '-'),
	name,
	productTypeId: id,
	variant: 'single',
	unrefined: false,
	unrefinable: false,
	chainable: true,
	average: 3_000_000,
	days: 7,
	profitableDays: 7,
	now: 2_500_000,
	slots: 12,
	perSlotDay: 1000,
	volume: 120_000,
	...over
});

const boards: ReactorBoard[] = [
	{
		reactor: 'composite',
		single: { items: [build(1, 'Fullerides')], thin: 0 },
		chain: {
			items: [
				build(2, 'Sylramic Fibers', { variant: 'chain' }),
				build(5, 'Ferrogel', { variant: 'chain', unrefined: true, unrefinable: true }),
				build(3, 'Odd Composite', { chainable: false })
			],
			thin: 0
		}
	},
	{
		reactor: 'biochemical',
		single: { items: [], thin: 2 },
		chain: { items: [], thin: 0 }
	},
	{
		reactor: 'hybrid',
		single: {
			items: [build(4, 'Methanofullerene', { chainable: false, slots: null, volume: null })],
			thin: 0
		},
		chain: null
	}
];

const move = (typeId: number, name: string, pct: number) => ({
	typeId,
	name,
	price5d: 100 + pct,
	price30d: 100,
	pct,
	reactors: ['composite' as const]
});

/** Load data of the home page. */
export const homeData = {
	views: '',
	home: {
		description: 'Profit for all 119 reactions. Best over the last 7 days: Fullerides.',
		status: {
			pricesUpdatedAt: Date.UTC(2026, 9, 6, 12),
			pricesAge: '5 min ago',
			systems: [{ systemName: 'Ignoitton', costIndex: 0.0412, costIndexMissing: false }],
			sdeBuild: 3421648,
			reactionCount: 119
		},
		window: { from: '2026-09-29', to: '2026-10-05', days: 7, approximate: false },
		maxSharePct: 10,
		boards,
		inputs: {
			up: [move(16633, 'Hydrocarbons', 13.8)],
			down: [move(1, 'Evaporite Deposits', -13)],
			minPct: 1,
			available: true
		}
	}
};

const section: TierSectionData = {
	tier: 'polymer',
	title: 'Polymers',
	tabs: [{ variant: 'single', label: 'Buy inputs' }],
	rows: [
		{
			blueprintTypeId: 46167,
			slug: 'c3-ftm-acid',
			name: 'C3-FTM Acid',
			productTypeId: 30303,
			single: {
				profitPerSlotDay: 1_000_000,
				profit: 7_000_000,
				marginPct: 12,
				inputCost: 1,
				inputFees: 0,
				outputValue: 2,
				outputFees: 1,
				jobCost: 3,
				runs: 100,
				missing: [],
				slots: null
			},
			chain: null,
			unrefined: null,
			reprocessed: null
		}
	]
};

/** Load data of a reaction list. */
export const reactorData = (date: string | null, approximate: boolean) => ({
	views: '',
	reactor: 'hybrid',
	date,
	bounds: { min: '2025-09-01', max: '2026-10-05' },
	noindex: date !== null,
	listing: {
		description: 'Hybrid reaction profits.',
		sections: [section],
		settings: {
			structure: 'tatara',
			meRig: 't2',
			teRig: 't2',
			systemName: 'Ignoitton',
			securityBand: 'lowsec',
			costIndex: 0.0412,
			costIndexOverridden: false,
			inputHub: 'Jita 4-4',
			outputHub: 'Jita 4-4',
			inputMethod: 'buy_order',
			outputMethod: 'sell_order'
		},
		warnings: [],
		approximate,
		pricesAsOf: date ?? Date.UTC(2026, 9, 6),
		pricesAge: '2 min ago'
	}
});

const reaction = (id: number, name: string, profitPerSlotDay: number, marginPct: number): RowSummary => ({
	...section.rows[0],
	blueprintTypeId: id,
	slug: name.toLowerCase().replace(/ /g, '-'),
	name,
	single: { ...section.rows[0].single, profitPerSlotDay, marginPct },
	chain: { ...section.rows[0].single, profitPerSlotDay, marginPct }
});

/** The composite list with two tables; by profit Ferrogel comes first, by margin Titanium Carbide. */
export const compositeData = {
	...reactorData(null, false),
	reactor: 'composite',
	listing: {
		...reactorData(null, false).listing,
		sections: [
			{
				tier: 'composite',
				title: 'Composite',
				tabs: [
					{ variant: 'single', label: 'Buy inputs' },
					{ variant: 'chain', label: 'Full chain' }
				],
				rows: [reaction(1, 'Ferrogel', 3_000_000, 5), reaction(2, 'Titanium Carbide', 1_000_000, 24)]
			},
			{ ...section, tier: 'intermediate', title: 'Intermediate', rows: [reaction(3, 'Carbon Fiber', 1, 2)] }
		]
	}
};
