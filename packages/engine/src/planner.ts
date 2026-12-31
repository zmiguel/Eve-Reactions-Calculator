import {
	LineItemBag,
	bestUnrefined,
	calculateReaction,
	chainable,
	producerIndex,
	reprocessOutputs,
	sellLine,
	type CalcContext,
	type LineItem,
	type PricingContext,
	type Warning
} from './calculate.ts';
import {
	PACK_EPSILON_SECONDS,
	SECONDS_PER_DAY,
	ZERO_JOB_COST,
	addJobCosts,
	eiv,
	jobCost,
	materialModifier,
	requiredQuantity,
	runTimeSeconds,
	runsPerCycleDetail,
	splitIntoFullJobs,
	splitIntoSlots,
	type JobCostBreakdown
} from './formulas.ts';
import { sortMaterials } from './constants.ts';
import type { ResolvedProfile } from './settings.ts';
import { InputSourcing } from './sourcing.ts';
import type { Reaction, Tier } from './types.ts';
import { unrefinedIndex, unrefinedRuns } from './unrefined.ts';

export interface PlanTarget {
	blueprintTypeId: number;
	/** Full-cycle slots of the product (each running the runs per cycle); ignored when `quantity` is set. */
	lines: number;
	/**
	 * Units of the product wanted per cycle instead of lines: the target runs exactly
	 * `⌈quantity ÷ product quantity⌉` runs, split into as few slots as fit the cycle. Every unit its runs
	 * make is sold with the outputs (`outputsPerCycle[].requested` keeps the units asked for). At most
	 * {@link PLAN_MAX_SLOTS} full slots of runs are planned.
	 */
	quantity?: number;
	/**
	 * Set on the targets auto-fill ({@link suggestFillPlan}) adds; planned like any target (the targets of
	 * one blueprint merge into one reaction). `PlanResult.autoFilled` reports what they add.
	 */
	auto?: boolean;
}

/** Most cycles {@link PlanInput.horizonCycles} may ask for. */
export const PLAN_MAX_HORIZON_CYCLES = 52;

/** Most full slots one target is planned with: a larger quantity (or more lines) is cut to this many. */
export const PLAN_MAX_SLOTS = 10_000;

export interface PlanInput {
	ctx: CalcContext;
	totalSlots: number;
	targets: PlanTarget[];
	/** Product type ids to buy instead of building them in the chain. */
	buyInsteadOfBuild: number[];
	/**
	 * Units held per type id. Stock of a type the plan builds feeds its consumers' earliest demand (its
	 * jobs start later or run fewer runs); stock of a bought type covers the earliest start-up purchases.
	 */
	stock: Record<number, number>;
	ownedFormulas: Record<number, number>;
	/**
	 * 30-day average daily volume in each hub's region, in units per day, by hub id, then by type id. The
	 * plan picks the hub each output and purchase trades at ({@link PlanMarket}).
	 */
	dailyVolumes: Record<string, Record<number, number>>;
	/**
	 * Product type ids built through their unrefined reaction, whose product is reprocessed, instead of
	 * their regular reaction (`buyInsteadOfBuild` wins). Default: with `settings.unrefinedInChains: best`,
	 * every target's own full-chain choice ({@link bestUnrefined}) combined; otherwise none.
	 */
	viaUnrefined?: readonly number[];
	/**
	 * Cycles `PlanResult.horizon` covers (1 to {@link PLAN_MAX_HORIZON_CYCLES}, rounded down). Default: the
	 * first steady cycle.
	 */
	horizonCycles?: number;
	/**
	 * Share slots between reactions: each reaction runs `⌊runs ÷ runs per cycle⌋` full jobs plus one job
	 * of the remaining runs, and every job of a cycle is packed into slots of one cycle each (longest
	 * first, into the first slot with room), so a slot can run one reaction's job, then another's. Default
	 * false: each reaction's runs split evenly over its own `⌈runs ÷ runs per cycle⌉` slots.
	 */
	shareSlots?: boolean;
}

/** A material and quantity (start-up savings and stock). */
export interface PlanItem {
	typeId: number;
	name: string;
	quantity: number;
}

/** Where one byproduct of an unrefined job goes in a steady cycle. */
export interface PlanByproduct extends PlanItem {
	/** Units replacing purchases of the jobs in `usedBy` (the previous cycle's reprocessing). */
	used: number;
	/** Units sold with the outputs. */
	sold: number;
	/** Jobs buying less of it, and the first cycle each gets it (1 = first start-up cycle, as `PlanPhase.cycle`). */
	usedBy: { blueprintTypeId: number; fromCycle: number }[];
}

/** A material one cycle of a plan reaction consumes. */
export interface PlanMaterial extends PlanItem {
	/** Blueprint of the plan reaction building it (an unrefined job: by reprocessing); null = bought. */
	producer: number | null;
}

/** The steady-cycle slots a plan reaction's jobs sit in. */
export interface PlanOccupancy {
	/** Slots its jobs sit in; jobs taking turns in one slot count once (`shareSlots`). */
	slots: number;
	/** Of `slots`, the ones another reaction's jobs also sit in. */
	sharedSlots: number;
	/**
	 * Idle seconds per cycle of the slots only it uses. The idle time of a shared slot belongs to no one
	 * reaction (`PlanSharedSlot.idleSeconds`).
	 */
	idleSeconds: number;
	/** Most runs one of its slots makes in a cycle, one job after the other. */
	longestRuns: number;
	/**
	 * Runs it can add without another slot. With `shareSlots` only its last job can grow, up to a full job,
	 * in the idle time of the slot it sits in.
	 */
	spareRuns: number;
}

/** Where a line of the plan trades, and how much of that market it takes. */
export interface PlanMarket {
	/** Hub it is sold or bought at; `null` for contract purchases. */
	hubId: string | null;
	/** 30-day average units traded per day in that hub's region; `null` without volume data. */
	dailyVolume: number | null;
	/** Units per day (per cycle ÷ cycle days) as a percentage of `dailyVolume`; `null` without it. */
	dailyVolumeSharePct: number | null;
}

export interface PlanReaction {
	blueprintTypeId: number;
	name: string;
	depth: number;
	totalRuns: number;
	/** Its jobs in one cycle, not the slots they take: those are `occupancy.slots`. */
	slots: number;
	/** Runs of each job; with `shareSlots` the full jobs first, then the remainder. */
	runsPerSlot: number[];
	/** Runs of its remainder job when that job shares a slot with another reaction's job (`shareSlots`). */
	sharedRuns?: number;
	/**
	 * With `shareSlots`: the slot each job sits in (0-based index into the packed steady-cycle slots, as
	 * `PlanSharedSlot.slot`), same order as `runsPerSlot`.
	 */
	jobSlots?: number[];
	occupancy: PlanOccupancy;
	/** First cycle its jobs run in (1 = first start-up cycle, as `PlanPhase.cycle`). */
	firstCycle: number;
	/** Seconds per run with the reaction's own profile. */
	runTimeSeconds: number;
	/** Job cost (ISK) of all its jobs in one cycle. */
	jobCost: number;
	/** What one cycle of its jobs makes (an unrefined job: its unrefined product, before reprocessing). */
	product: PlanItem;
	/**
	 * What one cycle of its jobs consumes, in blueprint order. Bought materials (`producer: null`) are
	 * partly covered by the previous cycle's reprocessing byproducts in a steady cycle
	 * (`reprocess.byproducts[].used` of the unrefined jobs).
	 */
	materials: PlanMaterial[];
	/** Unrefined job replacing regular reactions: its product is reprocessed. */
	reprocess?: {
		/** Materials it is sized for, each replacing its regular reaction (`regularName`). */
		replaces: (PlanItem & { regularName: string })[];
		byproducts: PlanByproduct[];
	};
}

export interface PlanPhase {
	/** 0 = the one-time step 0 of the `step0` start-up; 1 = first start-up cycle. */
	cycle: number;
	label: 'step_0' | 'build_up' | 'steady';
	/** Reactions with jobs in this cycle, in plan order. */
	blueprintTypeIds: number[];
	/**
	 * Slots busy in this cycle (Σ jobs of its reactions, or with `shareSlots` the slots its jobs pack
	 * into; fewer runs than in a steady cycle may need fewer).
	 */
	slots: number;
	/**
	 * Purchases of this cycle after the previous cycle's byproducts and the stock; the steady phase lists
	 * its first cycle (every later cycle buys `purchasesPerCycle`). Together: `initialPurchases`.
	 */
	purchases: LineItem[];
	/** Job cost of this cycle. */
	jobCost: number;
}

/**
 * One way to reach the steady cycle; `initialInvestment` as in `PlanResult.totals`, `null` when a
 * start-up purchase or a formula to buy has no price (the sum would understate it).
 */
export interface StartupOption {
	initialInvestment: number | null;
	/** Cycles up to and including the first steady one. */
	cycles: number;
}

/**
 * How the plan starts. `buy`: the start-up cycles buy what later cycles get from the previous cycle's
 * reprocessing. `step0`: a one-time step 0 runs the unrefined jobs whose byproducts other jobs of the
 * first cycle use, so the first cycle buys less; one cycle longer. The cheaper start-up is used (ties,
 * and any option with an unpriced purchase: `buy`); the steady cycle is the same for both.
 */
export interface PlanStartup {
	mode: 'buy' | 'step0';
	/**
	 * Materials a steady cycle gets from the previous cycle's reprocessing byproducts instead of buying
	 * them. The start-up cycles buy them until the unrefined jobs making them have run once (with
	 * `step0`, the first cycle already gets `step0.saves`).
	 */
	reused: PlanItem[];
	buy: StartupOption;
	/** Null when no unrefined job of the first cycle feeds another job of that cycle. */
	step0:
		| (StartupOption & {
				blueprintTypeIds: number[];
				/** First-cycle purchases step 0's byproducts replace. */
				saves: PlanItem[];
				/** Step 0's reprocessed materials the first cycle does not use: kept as stock. */
				stock: PlanItem[];
		  })
		| null;
}

export interface PlanResult {
	reactions: PlanReaction[];
	/** Slots of one steady cycle: Σ jobs, or with `shareSlots` the slots its jobs pack into. */
	slotsUsed: number;
	slotsRemaining: number;
	maxDepth: number;
	/** Σ runs × run time over every job of one steady cycle. */
	slotSecondsBusy: number;
	/** `slotSecondsBusy ÷ (slotsUsed × cycle seconds)`; 0 without jobs. */
	utilisation: number;
	/** Cycles of the chosen start-up, then the steady one. */
	phases: PlanPhase[];
	/**
	 * Steady-cycle slots holding jobs of two or more reactions (`shareSlots`), longest first job first.
	 * Jobs in run order, longest first, each starting when the previous ends; `idleSeconds` = cycle
	 * seconds − Σ job seconds. Empty without `shareSlots` or when no slot is shared.
	 */
	sharedSlots: PlanSharedSlot[];
	startup: PlanStartup;
	/** Steady-cycle purchases, each with the input hub's market. */
	purchasesPerCycle: (LineItem & PlanMarket)[];
	/** Purchases of every phase up to and including the first steady cycle, minus stock. */
	initialPurchases: LineItem[];
	/**
	 * Stock of the types the plan buys or makes that the start-up (up to and including the first steady
	 * cycle) does not use, fuel blocks first, then by name. Steady cycles never count on stock.
	 */
	unusedStock: PlanItem[];
	/**
	 * Everything cycles 1 to `cycles` buy (after step 0 when the chosen start-up has one), minus stock.
	 * Stock counts over all these cycles: stock of a built type feeds its consumers' earliest demand, so
	 * its producer runs less in any of them, down the chain; stock of a bought type covers the earliest
	 * purchases.
	 */
	horizon: {
		cycles: number;
		/** Priced and sourced together, like `initialPurchases`; fuel blocks first. */
		purchases: LineItem[];
		/** Job costs of these cycles (and step 0). */
		jobCost: number;
		/** Stock of the types the plan buys or makes these cycles do not use, like `unusedStock`. */
		unusedStock: PlanItem[];
	};
	formulasToBuy: { blueprintTypeId: number; count: number; unitPrice: number | null }[];
	/**
	 * Products sold per cycle: every unit the target runs make, and the sold byproducts. `requested`: the
	 * units the non-auto quantity targets of the product ask for (⌈quantity⌉ each), only when it has one.
	 */
	outputsPerCycle: (LineItem & PlanMarket & { requested?: number })[];
	surplusPerCycle: LineItem[];
	/**
	 * Per reaction with auto targets (`PlanTarget.auto`), in material order: the units per cycle of its
	 * product their runs make (quantity: ⌈quantity ÷ product quantity⌉ runs; lines: lines × runs per cycle),
	 * `value`, the share of the product's `outputsPerCycle` line (net of fees, taxes and shipping), `null`
	 * when the product has no price. Empty without auto targets.
	 */
	autoFilled: {
		blueprintTypeId: number;
		typeId: number;
		name: string;
		units: number;
		value: number | null;
	}[];
	totals: {
		recurringInvestment: number;
		/**
		 * Purchases (minus stock) and job costs of the chosen start-up up to the first steady cycle, plus
		 * formulas; null when a purchase or a formula to buy has no price.
		 */
		initialInvestment: number | null;
		/** Formulas to buy, priced (part of `initialInvestment`). */
		formulaCost: number;
		jobCostPerCycle: number;
		outputNetPerCycle: number;
		profitPerCycle: number | null;
		profitPerDay: number | null;
		/** `profitPerCycle ÷ (slotsUsed × cycleDays)`, the plan's combined profit per slot per day; null without a profit or without slots. */
		profitPerSlotDay: number | null;
		marginPct: number | null;
	};
	missingPrices: number[];
	warnings: string[];
}

/** A steady-cycle slot running jobs of several reactions one after another. */
export interface PlanSharedSlot {
	/** Its index among the packed steady-cycle slots (as `PlanReaction.jobSlots`). */
	slot: number;
	jobs: { blueprintTypeId: number; name: string; runs: number; startSeconds: number; seconds: number }[];
	idleSeconds: number;
}

interface NodeState {
	reaction: Reaction;
	profile: ResolvedProfile;
	depth: number;
	targetRuns: number;
	/** Runs making its product for the plan's other jobs. */
	productRuns: number;
	/** Runs whose reprocessed product covers the demand for the `fed` types. */
	reprocessRuns: number;
	/** Types it builds by reprocessing (an unrefined job replacing their regular reactions). */
	fed: number[];
	totalRuns: number;
	/** Runs one slot fits in a cycle. */
	capacity: number;
	materialModifier: number;
	slots: number;
	runsPerSlot: number[];
	runTimeSeconds: number;
	surplus: number;
	purchases: Map<number, number>;
	/** Consumption per cycle in blueprint order; `producer` = the plan node building it. */
	materials: { typeId: number; quantity: number; producer: number | null }[];
	/** Quantity per run of each of `materials` (same order), before the material modifier. */
	baseQuantities: number[];
	jobCost: JobCostBreakdown;
	/** Unrefined job feeding the plan: what reprocessing its build runs yields. */
	reprocessed: { typeId: number; quantity: number; demand: number; byproduct: boolean }[];
}

/** A node's runs in one cycle: all of them, and those whose product is reprocessed. */
interface CycleRuns {
	total: number;
	reprocess: number;
}

/** A node's jobs in one cycle. */
interface CycleJob {
	node: NodeState;
	/** Runs of each of its jobs. */
	runsPerSlot: number[];
	/** Bought materials. */
	purchases: Map<number, number>;
	/** Materials other jobs of the plan build. */
	consumes: Map<number, number>;
	/** Reprocessed units of the types it feeds. */
	fed: Map<number, number>;
	/** Reprocessed byproducts (positive quantities). */
	byproducts: Map<number, number>;
	jobCost: number;
}

/** Units of one material jobs of `runsPerSlot` runs each consume. */
const consumed = (runsPerSlot: number[], baseQuantity: number, mm: number) =>
	runsPerSlot.reduce((acc, jobRuns) => acc + requiredQuantity(jobRuns, baseQuantity, mm), 0);

const lineCost = (items: LineItem[]) => items.reduce((acc, i) => acc + i.total + i.fees + i.shipping, 0);

/** A job to place in a slot. */
interface SlotJob {
	node: NodeState;
	runs: number;
	/** Index of the job among its node's jobs (`runsPerSlot`). */
	index: number;
	seconds: number;
}

/**
 * Packs jobs into slots of `slotSeconds`, first-fit decreasing: longest job first (ties: lower blueprint
 * id), each into the first slot with room, else a new slot. A job longer than a slot gets its own.
 * Each slot's jobs come out longest first: the order they run in.
 */
function packJobs(jobs: SlotJob[], slotSeconds: number): { jobs: SlotJob[]; seconds: number }[] {
	const slots: { jobs: SlotJob[]; seconds: number }[] = [];
	const sorted = [...jobs].sort(
		(a, b) => b.seconds - a.seconds || a.node.reaction.blueprintTypeId - b.node.reaction.blueprintTypeId
	);
	for (const job of sorted) {
		const slot = slots.find((s) => s.seconds + job.seconds <= slotSeconds + PACK_EPSILON_SECONDS);
		if (slot) {
			slot.jobs.push(job);
			slot.seconds += job.seconds;
		} else slots.push({ jobs: [job], seconds: job.seconds });
	}
	return slots;
}

/**
 * Plans the target lines with the reactions building their inputs. Steady cycle: every job runs its
 * steady runs. Start-up: the targets start together in the first cycle the stock and the jobs before
 * them can feed; every other job runs just in time, in each cycle the runs its consumers need the next
 * cycle beyond the stock of its product (earliest demand first), so held intermediates shift starts or
 * trim first runs, down the chain. The plan is steady from the first cycle in which every job runs its
 * steady runs, at the latest when it would be without stock. Stock of bought types covers the earliest
 * start-up purchases; stock never changes the steady cycle (profit per cycle).
 */
export function planReactions(input: PlanInput): PlanResult {
	const { ctx } = input;
	const { dataset, settings } = ctx;
	const constants = dataset.constants;
	const share = input.shareSlots === true;
	/** A node's jobs for `runs` in one cycle. */
	const splitJobs = share ? splitIntoFullJobs : splitIntoSlots;
	const cycleSeconds = settings.cycleDays * SECONDS_PER_DAY;
	/** Packs the jobs of one cycle into shared slots. */
	const packCycle = (running: { node: NodeState; runsPerSlot: number[] }[]) =>
		packJobs(
			running.flatMap(({ node, runsPerSlot }) =>
				runsPerSlot.map((runs, index) => ({ node, runs, index, seconds: runs * node.runTimeSeconds }))
			),
			cycleSeconds
		);
	const producers = producerIndex(dataset);
	const alternatives = unrefinedIndex(dataset);
	const byId = new Map(dataset.reactions.map((r) => [r.blueprintTypeId, r]));
	const buyInstead = new Set(input.buyInsteadOfBuild);
	const warnings = new Set<Warning>();
	const via =
		input.viaUnrefined ??
		(settings.unrefinedInChains !== 'best'
			? []
			: [...new Set(input.targets.map((t) => t.blueprintTypeId))].flatMap((id) => {
					const reaction = byId.get(id);
					return reaction && chainable(reaction, dataset) ? bestUnrefined(reaction, ctx) : [];
				}));
	/** Unrefined reaction building a type for the plan, by type id (reprocessing yields some of it). */
	const viaAlt = new Map<number, Reaction>();
	for (const typeId of via) {
		const alt = alternatives.get(typeId);
		if (alt && unrefinedRuns(dataset, settings, alt, typeId, 1) !== null) viaAlt.set(typeId, alt);
	}
	const builtBy = (typeId: number) =>
		buyInstead.has(typeId) ? undefined : (viaAlt.get(typeId) ?? producers.get(typeId));

	const targetRuns = new Map<number, number>();
	/** Units the non-auto quantity targets ask for, per product type id. */
	const requested = new Map<number, number>();
	/** Units per cycle the auto targets add, per blueprint. */
	const autoUnits = new Map<number, number>();
	for (const t of input.targets) {
		const reaction = byId.get(t.blueprintTypeId);
		const byQuantity = t.quantity !== undefined;
		if (!reaction || (byQuantity ? !(t.quantity! > 0) : t.lines <= 0)) continue;
		const detail = runsPerCycleDetail(
			reaction,
			ctx.profiles[reaction.reactor],
			settings.cycleDays,
			constants
		);
		if (!detail.fits) warnings.add('CYCLE_SHORTER_THAN_RUN');
		const runs = Math.min(
			byQuantity ? Math.ceil(t.quantity! / reaction.product.quantity) : detail.runs * t.lines,
			PLAN_MAX_SLOTS * detail.runs
		);
		targetRuns.set(t.blueprintTypeId, (targetRuns.get(t.blueprintTypeId) ?? 0) + runs);
		if (t.auto)
			autoUnits.set(
				t.blueprintTypeId,
				(autoUnits.get(t.blueprintTypeId) ?? 0) + runs * reaction.product.quantity
			);
		else if (byQuantity) {
			const typeId = reaction.product.typeId;
			requested.set(typeId, (requested.get(typeId) ?? 0) + Math.ceil(t.quantity!));
		}
	}

	// Longest path from any target: every consumer then sits at a strictly lower depth than its producer.
	const depth = new Map<number, number>();
	const visit = (r: Reaction, d: number, ancestors: Set<number>) => {
		if ((depth.get(r.blueprintTypeId) ?? -1) >= d) return;
		depth.set(r.blueprintTypeId, d);
		for (const m of r.materials) {
			const sub = builtBy(m.typeId);
			if (sub && !ancestors.has(sub.blueprintTypeId))
				visit(sub, d + 1, new Set(ancestors).add(sub.blueprintTypeId));
		}
	};
	for (const id of targetRuns.keys()) visit(byId.get(id)!, 0, new Set([id]));

	const order = [...depth.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
	const demand = new Map<number, number>();
	const nodes: NodeState[] = [];
	for (const [id, d] of order) {
		const reaction = byId.get(id)!;
		const profile = ctx.profiles[reaction.reactor];
		const fromTarget = targetRuns.get(id) ?? 0;
		// Demand for this product is built by whichever reaction `builtBy` picks: when an unrefined route
		// replaces it, the regular reaction (still run here as a target) must not build that demand again.
		const demanded =
			builtBy(reaction.product.typeId) === reaction ? (demand.get(reaction.product.typeId) ?? 0) : 0;
		const productRuns = Math.ceil(demanded / reaction.product.quantity);
		// An unrefined job building replaced types: runs whose reprocessed product covers each type's demand.
		const fed = [...viaAlt]
			.filter(([typeId, alt]) => alt === reaction && builtBy(typeId) === alt && (demand.get(typeId) ?? 0) > 0)
			.map(([typeId]) => typeId);
		const reprocessRuns = Math.max(
			0,
			...fed.map((typeId) => unrefinedRuns(dataset, settings, reaction, typeId, demand.get(typeId)!)!)
		);
		const buildRuns = productRuns + reprocessRuns;
		const totalRuns = fromTarget + buildRuns;
		if (totalRuns === 0) continue;
		const { runs: capacity, capped } = runsPerCycleDetail(reaction, profile, settings.cycleDays, constants);
		if (capped && totalRuns >= capacity) warnings.add('MAX_RUNS_PER_JOB');
		const runsPerSlot = splitJobs(totalRuns, capacity);
		const slots = runsPerSlot.length;
		const mm = materialModifier(profile, constants);
		const purchases = new Map<number, number>();
		const materials: NodeState['materials'] = [];
		const inputs = sortMaterials(reaction.materials, dataset);
		for (const m of inputs) {
			const need = consumed(runsPerSlot, m.quantity, mm);
			const producer = builtBy(m.typeId);
			if (producer && depth.has(producer.blueprintTypeId)) {
				demand.set(m.typeId, (demand.get(m.typeId) ?? 0) + need);
				materials.push({ typeId: m.typeId, quantity: need, producer: producer.blueprintTypeId });
			} else {
				purchases.set(m.typeId, (purchases.get(m.typeId) ?? 0) + need);
				materials.push({ typeId: m.typeId, quantity: need, producer: null });
			}
		}
		const reprocessed =
			reprocessRuns === 0
				? []
				: reprocessOutputs(
						dataset,
						settings,
						reaction.tier,
						reaction.product.typeId,
						reprocessRuns * reaction.product.quantity
					)!.map((o) => ({
						...o,
						demand: fed.includes(o.typeId) ? demand.get(o.typeId)! : 0,
						byproduct: !fed.includes(o.typeId)
					}));
		if (profile.costIndexMissing) warnings.add('COST_INDEX_MISSING');
		if (profile.reactionsSkill < reaction.requiredSkillLevel) warnings.add('SKILL_TOO_LOW');
		const estimate = eiv(reaction, totalRuns, ctx.inputPrices.adjusted);
		if (estimate.missing.length > 0) warnings.add('MISSING_ADJUSTED_PRICE');
		nodes.push({
			reaction,
			profile,
			depth: d,
			targetRuns: fromTarget,
			productRuns,
			reprocessRuns,
			fed,
			totalRuns,
			capacity,
			materialModifier: mm,
			slots,
			runsPerSlot,
			runTimeSeconds: runTimeSeconds(reaction, profile, constants),
			// Rounding up intermediate runs.
			surplus: productRuns * reaction.product.quantity - demanded,
			purchases,
			materials,
			baseQuantities: inputs.map((m) => m.quantity),
			jobCost: jobCost(estimate.value, profile),
			reprocessed
		});
	}

	const maxDepth = nodes.reduce((acc, n) => Math.max(acc, n.depth), 0);
	/**
	 * The steady cycle of the plan without stock (every job starts one cycle before its first consumer, the
	 * deepest in cycle 1). Stock never makes the start-up longer: from this cycle every job runs its
	 * steady runs.
	 */
	const lastCycle = maxDepth + 1;
	const byproductsOf = (n: NodeState) => n.reprocessed.filter((o) => o.byproduct && o.quantity > 0);
	const buys = (n: NodeState, typeId: number) => (n.purchases.get(typeId) ?? 0) > 0;

	const jobCache = new Map<NodeState, Map<string, CycleJob>>();
	/** `n`'s jobs for `runs`, split like its steady runs. */
	const jobAt = (n: NodeState, runs: CycleRuns): CycleJob => {
		const cached = jobCache.get(n) ?? new Map<string, CycleJob>();
		jobCache.set(n, cached);
		const key = `${runs.total}:${runs.reprocess}`;
		const hit = cached.get(key);
		if (hit) return hit;
		const runsPerSlot = splitJobs(runs.total, n.capacity);
		const purchases = new Map<number, number>();
		const consumes = new Map<number, number>();
		n.materials.forEach((m, i) => {
			const into = m.producer === null ? purchases : consumes;
			const need = consumed(runsPerSlot, n.baseQuantities[i], n.materialModifier);
			into.set(m.typeId, (into.get(m.typeId) ?? 0) + need);
		});
		const fed = new Map<number, number>();
		const byproducts = new Map<number, number>();
		const outputs =
			runs.reprocess === 0
				? []
				: reprocessOutputs(
						dataset,
						settings,
						n.reaction.tier,
						n.reaction.product.typeId,
						runs.reprocess * n.reaction.product.quantity
					)!;
		for (const o of outputs) {
			const into = n.fed.includes(o.typeId) ? fed : byproducts;
			if (o.quantity > 0) into.set(o.typeId, (into.get(o.typeId) ?? 0) + o.quantity);
		}
		const job: CycleJob = {
			node: n,
			runsPerSlot,
			purchases,
			consumes,
			fed,
			byproducts,
			jobCost: jobCost(eiv(n.reaction, runs.total, ctx.inputPrices.adjusted).value, n.profile).total
		};
		cached.set(key, job);
		return job;
	};
	const steadyJobs = nodes.map((n) => jobAt(n, { total: n.totalRuns, reprocess: n.reprocessRuns }));

	/** The nodes consuming a built type, by its type id. */
	const consumersOf = new Map<number, NodeState[]>();
	for (const n of nodes)
		for (const m of n.materials) {
			const list = consumersOf.get(m.typeId) ?? [];
			if (m.producer !== null && !list.includes(n)) consumersOf.set(m.typeId, [...list, n]);
		}

	/**
	 * Runs per node and cycle (index = cycle, 1 to `end`; 0 unused) with every target running from cycle
	 * `start`, and the stock of each built type drawn per cycle. Stock of a built type covers its
	 * consumers' earliest demand; a job runs just in time: in cycle c the runs its consumers need in c + 1
	 * beyond that stock, capped at its steady runs; in cycle `end` its steady runs. Null when cycle 1 needs
	 * a built type beyond its stock (nothing is built before cycle 1); with `start = lastCycle` the first
	 * cycle needs none.
	 */
	const scheduleFrom = (start: number, end = lastCycle) => {
		const runs = new Map<NodeState, CycleRuns[]>();
		const drawn = new Map<number, number[]>();
		// Consumers sit at a lower depth than their producers: their runs are known first.
		for (const n of nodes) {
			const product = n.reaction.product;
			const supplies = n.productRuns > 0 ? [product.typeId, ...n.fed] : n.fed;
			const left = new Map(supplies.map((typeId) => [typeId, input.stock[typeId] ?? 0]));
			for (const typeId of supplies) drawn.set(typeId, Array<number>(end + 1).fill(0));
			/** Draws stock for the demand of `cycle`; returns what the cycle before must make. */
			const draw = (typeId: number, cycle: number) => {
				const demand = consumersOf.get(typeId)!.reduce((acc, v) => {
					const r = runs.get(v)![cycle];
					return r.total === 0 ? acc : acc + jobAt(v, r).consumes.get(typeId)!;
				}, 0);
				const take = Math.min(demand, left.get(typeId)!);
				left.set(typeId, left.get(typeId)! - take);
				drawn.get(typeId)![cycle] = take;
				return demand - take;
			};
			const short = supplies.map((typeId) => draw(typeId, 1)).some((missing) => missing > 0);
			if (short && start < lastCycle) return null;
			const perCycle: CycleRuns[] = [{ total: 0, reprocess: 0 }];
			for (let c = 1; c < end; c++) {
				const missing = new Map(supplies.map((typeId) => [typeId, draw(typeId, c + 1)]));
				const productRuns =
					n.productRuns === 0
						? 0
						: Math.min(n.productRuns, Math.ceil(missing.get(product.typeId)! / product.quantity));
				const reprocessRuns = Math.min(
					n.reprocessRuns,
					Math.max(
						0,
						...n.fed.map((typeId) => {
							const need = missing.get(typeId)!;
							return need > 0 ? unrefinedRuns(dataset, settings, n.reaction, typeId, need)! : 0;
						})
					)
				);
				perCycle.push({
					total: (c >= start ? n.targetRuns : 0) + productRuns + reprocessRuns,
					reprocess: reprocessRuns
				});
			}
			perCycle.push({ total: n.totalRuns, reprocess: n.reprocessRuns });
			runs.set(n, perCycle);
		}
		return { start, runs, drawn };
	};
	/** The schedule up to `end` whose targets start in the first cycle from `from` that can feed them. */
	const scheduleUntil = (end: number, from = 1) => {
		for (let start = from; ; start++) {
			const found = scheduleFrom(start, end);
			if (found) return found;
		}
	};
	// The targets start together, in the first cycle the stock and the jobs before them can feed them.
	const schedule = scheduleUntil(lastCycle);
	/** First cycle in which every job runs its steady runs. */
	const steadyCycle =
		Array.from({ length: lastCycle }, (_, i) => i + 1).find((c) =>
			nodes.every((n) => schedule.runs.get(n)![c].total === n.totalRuns)
		) ?? lastCycle;
	const firstCycleOf = (n: NodeState) => schedule.runs.get(n)!.findIndex((r) => r.total > 0);
	/** The jobs running in `cycle` of a schedule's `runs`, in plan order. */
	const jobsOf = (runs: Map<NodeState, CycleRuns[]>, cycle: number) =>
		nodes.flatMap((n) => {
			const r = runs.get(n)![cycle];
			return r.total > 0 ? [jobAt(n, r)] : [];
		});
	const jobsIn = (cycle: number) => jobsOf(schedule.runs, cycle);
	/** Stock left once the built types' draws of cycles 1 to `through` are taken (bought types: all of it). */
	const stockAfterDraws = (drawn: Map<number, number[]>, through: number) =>
		new Map(
			Object.entries(input.stock).map(([key, qty]): [number, number] => {
				const draws = drawn.get(Number(key))?.slice(1, through + 1) ?? [];
				return [Number(key), draws.reduce((acc, d) => acc - d, qty)];
			})
		);
	const stockAfterBuilds = stockAfterDraws(schedule.drawn, steadyCycle);

	// Purchases are priced with the market settings of the first reaction (in plan order) that buys the type.
	const pc: PricingContext = { ctx, missing: new Set() };
	const purchaseProfile = new Map<number, ResolvedProfile>();
	for (const n of nodes)
		for (const typeId of n.purchases.keys())
			if (!purchaseProfile.has(typeId)) purchaseProfile.set(typeId, n.profile);
	// Every purchase list of the plan follows the material order (`sortMaterials`).
	const typeOrder = sortMaterials(
		[...purchaseProfile.keys()].map((typeId) => ({ typeId })),
		dataset
	).map((t) => t.typeId);

	/**
	 * Quantities one cycle buys: the running jobs' purchases minus what the jobs running the cycle before
	 * made as byproducts (a cycle's excess is sold, not carried over).
	 */
	const cycleNeeds = (running: CycleJob[], before: CycleJob[]) => {
		const made = new Map<number, number>();
		for (const j of before)
			for (const [typeId, qty] of j.byproducts) made.set(typeId, (made.get(typeId) ?? 0) + qty);
		const need = new Map<number, number>();
		for (const j of running)
			for (const [typeId, qty] of j.purchases) need.set(typeId, (need.get(typeId) ?? 0) + qty);
		const bought = new Map<number, number>();
		const credited = new Map<number, number>();
		for (const [typeId, qty] of need) {
			const used = Math.min(qty, made.get(typeId) ?? 0);
			credited.set(typeId, used);
			if (qty > used) bought.set(typeId, qty - used);
		}
		return { bought, credited, made };
	};

	const byproductProfile = new Map<number, ResolvedProfile>();
	for (const n of nodes)
		for (const o of byproductsOf(n))
			if (!byproductProfile.has(o.typeId)) byproductProfile.set(o.typeId, n.profile);
	const steadySlots = share ? packCycle(steadyJobs) : [];
	const slotsUsed = share ? steadySlots.length : nodes.reduce((acc, n) => acc + n.slots, 0);
	/** Slot index of each node's jobs (same order as its `runsPerSlot`). */
	const jobSlots = new Map<NodeState, number[]>();
	steadySlots.forEach((s, slot) => {
		for (const j of s.jobs) {
			const list = jobSlots.get(j.node) ?? [];
			list[j.index] = slot;
			jobSlots.set(j.node, list);
		}
	});
	const occupancyOf = (n: NodeState): PlanOccupancy => {
		const busy = n.totalRuns * n.runTimeSeconds;
		if (!share)
			return {
				slots: n.slots,
				sharedSlots: 0,
				idleSeconds: Math.max(0, n.slots * cycleSeconds - busy),
				longestRuns: Math.max(...n.runsPerSlot),
				spareRuns: n.slots * n.capacity - n.totalRuns
			};
		const own = [...new Set(jobSlots.get(n)!)].map((slot) => {
			const { jobs, seconds } = steadySlots[slot];
			return {
				seconds,
				shared: jobs.some((j) => j.node !== n),
				runs: jobs.reduce((acc, j) => (j.node === n ? acc + j.runs : acc), 0)
			};
		});
		const lastRuns = n.runsPerSlot.at(-1)!;
		const lastIdle = cycleSeconds - steadySlots[jobSlots.get(n)!.at(-1)!].seconds;
		return {
			slots: own.length,
			sharedSlots: own.filter((s) => s.shared).length,
			idleSeconds: own.reduce((acc, s) => (s.shared ? acc : acc + Math.max(0, cycleSeconds - s.seconds)), 0),
			longestRuns: Math.max(...own.map((s) => s.runs)),
			spareRuns: Math.max(
				0,
				Math.min(n.capacity - lastRuns, Math.floor((lastIdle + PACK_EPSILON_SECONDS) / n.runTimeSeconds))
			)
		};
	};
	const occupancy = new Map(nodes.map((n) => [n, occupancyOf(n)]));
	const formulasToBuy = nodes
		.map((n) => {
			// One formula serves every job that runs one after another in the same slot.
			const { slots } = occupancy.get(n)!;
			const count = Math.max(0, slots - (input.ownedFormulas[n.reaction.blueprintTypeId] ?? 0));
			const hub = ctx.outputPrices.hubs[n.profile.market.outputHub];
			return {
				blueprintTypeId: n.reaction.blueprintTypeId,
				count,
				unitPrice: hub?.[n.reaction.blueprintTypeId]?.sell ?? null
			};
		})
		.filter((f) => f.count > 0);
	const formulaCost = formulasToBuy.reduce((acc, f) => acc + f.count * (f.unitPrice ?? 0), 0);
	const formulasPriced = formulasToBuy.every((f) => f.unitPrice !== null);

	// Steady cycle: every job runs in it and in the cycle before.
	const steadyNeeds = cycleNeeds(steadyJobs, steadyJobs);
	const byproductSold = new Map<number, number>();
	for (const [typeId, made] of steadyNeeds.made) {
		const used = steadyNeeds.credited.get(typeId) ?? 0;
		if (made > used) byproductSold.set(typeId, made - used);
	}

	// Step 0 candidates: unrefined jobs of the first cycle that use no built material and whose byproducts
	// another first-cycle job buys. Step 0 runs their first-cycle runs.
	const firstJobs = jobsIn(1);
	const feeders = firstJobs.filter(
		(u) =>
			u.consumes.size === 0 &&
			[...u.byproducts.keys()].some((typeId) => firstJobs.some((v) => v !== u && v.purchases.has(typeId)))
	);

	interface StartupCycle {
		cycle: number;
		running: CycleJob[];
		bought: Map<number, number>;
		credited: Map<number, number>;
		made: Map<number, number>;
	}
	interface PricedStartup {
		/** Jobs of step 0 (none: buy for the first cycle). */
		jobs: CycleJob[];
		cycles: StartupCycle[];
		/** Priced purchases per cycle (same order as `cycles`). */
		purchases: LineItem[][];
		jobCosts: number[];
		initialPurchases: LineItem[];
		/** Purchases and job costs; formulas are the same for every start-up and added later. */
		investment: number;
		/** Every start-up purchase has a price (otherwise `investment` understates the cost). */
		priced: boolean;
		short: boolean;
		missing: Set<number>;
		/** Stock left after the start-up. */
		stockLeft: Map<number, number>;
	}
	/**
	 * Step 0 (when it has jobs), then cycles 1 to `until` with the jobs `jobsAt` gives, each buying its
	 * needs minus `stock`.
	 */
	const startupCycles = (
		step0: CycleJob[],
		until: number,
		jobsAt: (cycle: number) => CycleJob[],
		stock: Map<number, number>
	) => {
		const cycles: StartupCycle[] = [];
		let before: CycleJob[] = [];
		for (let cycle = step0.length > 0 ? 0 : 1; cycle <= until; cycle++) {
			const running = cycle === 0 ? step0 : jobsAt(cycle);
			cycles.push({ cycle, running, ...cycleNeeds(running, before) });
			before = running;
		}
		// Stock of bought types covers the earliest purchases first.
		const stockLeft = new Map(stock);
		for (const c of cycles)
			for (const [typeId, qty] of c.bought) {
				const take = Math.min(qty, stockLeft.get(typeId) ?? 0);
				if (take === 0) continue;
				stockLeft.set(typeId, stockLeft.get(typeId)! - take);
				if (qty > take) c.bought.set(typeId, qty - take);
				else c.bought.delete(typeId);
			}
		return { cycles, stockLeft };
	};

	/** Prices cycles' purchases together (input market depth shared, like one plan's purchases). */
	const priceCycles = (
		jobs: CycleJob[],
		{ cycles, stockLeft }: { cycles: StartupCycle[]; stockLeft: Map<number, number> }
	): PricedStartup => {
		const local: PricingContext = { ctx, missing: new Set() };
		const entries = typeOrder.flatMap((typeId) =>
			cycles.flatMap((c) =>
				c.bought.has(typeId)
					? [
							{
								cycle: c.cycle,
								profile: purchaseProfile.get(typeId)!,
								typeId,
								quantity: c.bought.get(typeId)!
							}
						]
					: []
			)
		);
		const sourcing = new InputSourcing(ctx, entries);
		const perCycle = new Map(cycles.map((c) => [c.cycle, new LineItemBag()]));
		const total = new LineItemBag();
		for (const e of entries) {
			const item = sourcing.buy(local, e.profile, e.typeId, e.quantity);
			perCycle.get(e.cycle)!.addItem(item);
			total.addItem(item);
		}
		const initialPurchases = sourcing.annotate(total.list());
		const jobCosts = cycles.map((c) => c.running.reduce((acc, j) => acc + j.jobCost, 0));
		return {
			jobs,
			cycles,
			purchases: cycles.map((c) => perCycle.get(c.cycle)!.list()),
			jobCosts,
			initialPurchases,
			investment: lineCost(initialPurchases) + jobCosts.reduce((a, b) => a + b, 0),
			priced: initialPurchases.every((i) => i.unitPrice !== null),
			short: sourcing.short,
			missing: local.missing,
			stockLeft
		};
	};
	const priceStartup = (jobs: CycleJob[]) =>
		priceCycles(jobs, startupCycles(jobs, steadyCycle, jobsIn, stockAfterBuilds));
	const buyFirst = priceStartup([]);
	// Every non-empty subset of the feeders (few: the unrefined jobs of one plan), fewest jobs first;
	// the cheapest is the step 0 option.
	let step0: PricedStartup | null = null;
	const subsets = Array.from({ length: 2 ** feeders.length - 1 }, (_, i) =>
		feeders.filter((_, bit) => ((i + 1) >> bit) & 1)
	).sort((a, b) => a.length - b.length);
	for (const jobs of subsets) {
		const option = priceStartup(jobs);
		if (!step0 || option.investment < step0.investment) step0 = option;
	}
	// Unpriced purchases would make an option look cheaper than it is: compare only fully priced options.
	const chosen =
		step0 && step0.priced && buyFirst.priced && step0.investment < buyFirst.investment ? step0 : buyFirst;
	const investmentOf = (o: PricedStartup) => (o.priced && formulasPriced ? o.investment + formulaCost : null);
	for (const typeId of chosen.missing) pc.missing.add(typeId);
	const prerun = new Set(chosen === step0 ? step0.jobs.map((j) => j.node) : []);

	const phases: PlanPhase[] = chosen.cycles.map((c, i) => ({
		cycle: c.cycle,
		label: c.cycle === 0 ? 'step_0' : c.cycle === steadyCycle ? 'steady' : 'build_up',
		blueprintTypeIds: c.running.map((j) => j.node.reaction.blueprintTypeId),
		slots: share ? packCycle(c.running).length : c.running.reduce((acc, j) => acc + j.runsPerSlot.length, 0),
		purchases: chosen.purchases[i],
		jobCost: chosen.jobCosts[i]
	}));
	const typeName = (typeId: number) => dataset.types[typeId]?.name ?? String(typeId);
	const items = (entries: Iterable<[number, number]>): PlanItem[] =>
		[...entries]
			.filter(([, q]) => q > 0)
			.map(([typeId, quantity]) => ({ typeId, name: typeName(typeId), quantity }));
	/** Types the plan buys or makes. */
	const planTypes = new Set(
		nodes.flatMap((n) => [
			n.reaction.product.typeId,
			...n.materials.map((m) => m.typeId),
			...n.reprocessed.map((o) => o.typeId)
		])
	);
	/** Stock left of the plan's types, in the material order. */
	const leftover = (stockLeft: Map<number, number>) =>
		sortMaterials(items([...stockLeft].filter(([typeId]) => planTypes.has(typeId))), dataset);
	const unusedStock = leftover(chosen.stockLeft);

	// The horizon: the just-in-time schedule run on far enough that its cycles 1 to N see the demand of
	// every later cycle they make for (a job at depth d in cycle c serves demand up to cycle c + d), so
	// stock of built types keeps cutting runs past the start-up. Draws of cycle N + 1 count: they spare
	// cycle N's runs.
	const horizonCycles =
		input.horizonCycles === undefined || !Number.isFinite(input.horizonCycles)
			? steadyCycle
			: Math.min(PLAN_MAX_HORIZON_CYCLES, Math.max(1, Math.floor(input.horizonCycles)));
	const horizonSchedule = scheduleUntil(horizonCycles + maxDepth + 1, schedule.start);
	const horizonRun = priceCycles(
		chosen.jobs,
		startupCycles(
			chosen.jobs,
			horizonCycles,
			(cycle) => jobsOf(horizonSchedule.runs, cycle),
			stockAfterDraws(horizonSchedule.drawn, horizonCycles + 1)
		)
	);
	const horizon: PlanResult['horizon'] = {
		cycles: horizonCycles,
		purchases: horizonRun.initialPurchases,
		jobCost: horizonRun.jobCosts.reduce((a, b) => a + b, 0),
		unusedStock: leftover(horizonRun.stockLeft)
	};
	const startup: PlanStartup = {
		mode: chosen === step0 ? 'step0' : 'buy',
		reused: items(
			typeOrder.map((typeId): [number, number] => [typeId, steadyNeeds.credited.get(typeId) ?? 0])
		),
		buy: { initialInvestment: investmentOf(buyFirst), cycles: buyFirst.cycles.length },
		step0: step0 && {
			initialInvestment: investmentOf(step0),
			cycles: step0.cycles.length,
			blueprintTypeIds: step0.jobs.map((j) => j.node.reaction.blueprintTypeId),
			saves: items(step0.cycles[1].credited),
			stock: items(
				[
					...step0.jobs.flatMap((j) => [...j.fed]),
					// `made` of cycle 1 = the byproducts of the cycle before it, step 0.
					...[...step0.cycles[1].made].map(([typeId, made]): [number, number] => [
						typeId,
						made - (step0.cycles[1].credited.get(typeId) ?? 0)
					])
				].reduce((acc, [typeId, q]) => acc.set(typeId, (acc.get(typeId) ?? 0) + q), new Map<number, number>())
			)
		}
	};

	const steady = typeOrder
		.filter((typeId) => steadyNeeds.bought.has(typeId))
		.map((typeId) => ({
			profile: purchaseProfile.get(typeId)!,
			typeId,
			quantity: steadyNeeds.bought.get(typeId)!
		}));
	const steadySourcing = new InputSourcing(ctx, steady);
	const purchases = new LineItemBag();
	for (const p of steady) purchases.addItem(steadySourcing.buy(pc, p.profile, p.typeId, p.quantity));
	if (steadySourcing.short || chosen.short) warnings.add('INPUT_VOLUME_SHORT');

	/** Steady byproduct use per producer: earlier producers' units are used first. */
	const usedLeft = new Map(steadyNeeds.credited);
	const firstRun = (n: NodeState) => (prerun.has(n) ? 0 : firstCycleOf(n));
	const reprocessInfo = (n: NodeState): PlanReaction['reprocess'] => ({
		replaces: n.reprocessed
			.filter((o) => !o.byproduct)
			.map((o) => ({
				typeId: o.typeId,
				name: typeName(o.typeId),
				quantity: o.quantity,
				regularName: producers.get(o.typeId)?.name ?? typeName(o.typeId)
			})),
		byproducts: byproductsOf(n).map((o) => {
			const used = Math.min(o.quantity, usedLeft.get(o.typeId) ?? 0);
			usedLeft.set(o.typeId, (usedLeft.get(o.typeId) ?? 0) - used);
			return {
				typeId: o.typeId,
				name: typeName(o.typeId),
				quantity: o.quantity,
				used,
				sold: o.quantity - used,
				usedBy:
					used === 0
						? []
						: nodes
								.filter((v) => buys(v, o.typeId))
								.map((v) => ({
									blueprintTypeId: v.reaction.blueprintTypeId,
									fromCycle: Math.max(firstCycleOf(v), firstRun(n) + 1)
								}))
			};
		})
	});

	/** The market of `item` at `hubId` (`null`: not bought on a market). */
	const marketOf = (item: LineItem, hubId: string | null): PlanMarket => {
		const dailyVolume = (hubId !== null && input.dailyVolumes[hubId]?.[item.typeId]) || null;
		return {
			hubId,
			dailyVolume,
			dailyVolumeSharePct:
				dailyVolume === null ? null : (item.quantity / settings.cycleDays / dailyVolume) * 100
		};
	};
	const outputs = new LineItemBag();
	/** The profile selling each output (a target's own before an unrefined job's byproduct). */
	const outputProfile = new Map(byproductProfile);
	const surplus = new LineItemBag();
	let jobCostTotal = ZERO_JOB_COST;
	for (const n of nodes) {
		jobCostTotal = addJobCosts(jobCostTotal, n.jobCost);
		const product = n.reaction.product;
		if (n.targetRuns > 0) {
			outputProfile.set(product.typeId, n.profile);
			sellLine(outputs, pc, n.profile, product.typeId, n.targetRuns * product.quantity, {
				countMissing: true,
				withCosts: true
			});
		}
		if (n.surplus > 0)
			sellLine(surplus, pc, n.profile, product.typeId, n.surplus, { countMissing: false, withCosts: false });
		for (const o of n.reprocessed) {
			if (!o.byproduct && o.quantity > o.demand)
				sellLine(surplus, pc, n.profile, o.typeId, o.quantity - o.demand, {
					countMissing: false,
					withCosts: false
				});
		}
	}
	for (const [typeId, quantity] of byproductSold)
		sellLine(outputs, pc, byproductProfile.get(typeId)!, typeId, quantity, {
			countMissing: true,
			withCosts: true
		});
	const outputsPerCycle = sortMaterials(outputs.list(), dataset).map((o) => ({
		...o,
		...marketOf(o, outputProfile.get(o.typeId)!.market.outputHub),
		...(requested.has(o.typeId) ? { requested: requested.get(o.typeId)! } : {})
	}));
	const autoFilled: PlanResult['autoFilled'] = sortMaterials(
		[...autoUnits].map(([blueprintTypeId, units]) => {
			const typeId = byId.get(blueprintTypeId)!.product.typeId;
			const line = outputsPerCycle.find((o) => o.typeId === typeId);
			return {
				blueprintTypeId,
				typeId,
				name: typeName(typeId),
				units,
				value:
					line && line.unitPrice !== null && line.quantity > 0
						? (units / line.quantity) * (line.total - line.fees - line.shipping)
						: null
			};
		}),
		dataset
	);
	const purchasesPerCycle = steadySourcing.annotate(purchases.list()).map((item) => {
		const m = purchaseProfile.get(item.typeId)!.market;
		return { ...item, ...marketOf(item, m.inputMethod === 'contract' ? null : m.inputHub) };
	});

	/** Steady slots holding jobs of two or more reactions, with their index. */
	const shared = steadySlots
		.map((s, slot) => ({ ...s, slot }))
		.filter((s) => s.jobs.some((j) => j.node !== s.jobs[0].node));
	/** Remainder runs (fewer than a full job) of the nodes whose remainder job sits in a shared slot. */
	const sharedRuns = new Map<NodeState, number>();
	for (const s of shared)
		for (const j of s.jobs) if (j.runs < j.node.capacity) sharedRuns.set(j.node, j.runs);
	const sharedSlots: PlanSharedSlot[] = shared
		.map((s) => {
			let start = 0;
			const jobs = s.jobs.map((j) => {
				const job = {
					blueprintTypeId: j.node.reaction.blueprintTypeId,
					name: j.node.reaction.name,
					runs: j.runs,
					startSeconds: start,
					seconds: j.seconds
				};
				start += j.seconds;
				return job;
			});
			return { slot: s.slot, jobs, idleSeconds: Math.max(0, cycleSeconds - s.seconds) };
		})
		.sort(
			(a, b) =>
				b.jobs[0].seconds - a.jobs[0].seconds ||
				a.jobs[0].blueprintTypeId - b.jobs[0].blueprintTypeId ||
				a.slot - b.slot
		);
	if (slotsUsed > input.totalSlots) warnings.add('SLOTS_EXCEEDED');

	const recurringInvestment = lineCost(purchasesPerCycle) + jobCostTotal.total;
	const outputValue = outputsPerCycle.reduce((acc, o) => acc + o.total, 0);
	const outputNetPerCycle = outputsPerCycle.reduce((acc, o) => acc + o.total - o.fees - o.shipping, 0);
	const missingPrices = [...pc.missing].sort((a, b) => a - b);
	const profitPerCycle = missingPrices.length === 0 ? outputNetPerCycle - recurringInvestment : null;
	const slotSecondsBusy = nodes.reduce((acc, n) => acc + n.totalRuns * n.runTimeSeconds, 0);
	const slotSecondsAvailable = slotsUsed * cycleSeconds;

	return {
		reactions: nodes.map((n) => ({
			blueprintTypeId: n.reaction.blueprintTypeId,
			name: n.reaction.name,
			depth: n.depth,
			totalRuns: n.totalRuns,
			slots: n.slots,
			runsPerSlot: n.runsPerSlot,
			...(share ? { jobSlots: jobSlots.get(n)! } : {}),
			...(sharedRuns.has(n) ? { sharedRuns: sharedRuns.get(n)! } : {}),
			occupancy: occupancy.get(n)!,
			firstCycle: firstCycleOf(n),
			runTimeSeconds: n.runTimeSeconds,
			jobCost: n.jobCost.total,
			product: {
				typeId: n.reaction.product.typeId,
				name: typeName(n.reaction.product.typeId),
				quantity: n.totalRuns * n.reaction.product.quantity
			},
			materials: n.materials.map((m) => ({ ...m, name: typeName(m.typeId) })),
			...(n.reprocessed.length > 0 ? { reprocess: reprocessInfo(n) } : {})
		})),
		slotsUsed,
		slotsRemaining: Math.max(0, input.totalSlots - slotsUsed),
		maxDepth,
		slotSecondsBusy,
		utilisation: slotSecondsAvailable > 0 ? slotSecondsBusy / slotSecondsAvailable : 0,
		phases,
		sharedSlots,
		startup,
		purchasesPerCycle,
		initialPurchases: chosen.initialPurchases,
		unusedStock,
		horizon,
		formulasToBuy,
		outputsPerCycle,
		autoFilled,
		surplusPerCycle: sortMaterials(surplus.list(), dataset),
		totals: {
			recurringInvestment,
			initialInvestment: investmentOf(chosen),
			formulaCost,
			jobCostPerCycle: jobCostTotal.total,
			outputNetPerCycle,
			profitPerCycle,
			profitPerDay: profitPerCycle === null ? null : profitPerCycle / settings.cycleDays,
			profitPerSlotDay:
				profitPerCycle === null || slotsUsed === 0 ? null : profitPerCycle / (slotsUsed * settings.cycleDays),
			marginPct: profitPerCycle !== null && outputValue !== 0 ? (profitPerCycle / outputValue) * 100 : null
		},
		missingPrices,
		warnings: [...warnings]
	};
}

export const FILL_TIERS: readonly Tier[] = [
	'composite',
	'booster_strong',
	'booster_improved',
	'molecular_forged',
	'polymer',
	'intermediate'
];

export interface FillOptions {
	/** Reactions auto-fill may add lines of or top up; default: tiers in {@link FILL_TIERS}. */
	allowed?: (reaction: Reaction) => boolean;
	/**
	 * Cap on a product's units sold per day (output per cycle ÷ cycle days) as a percentage of its average
	 * daily volume (`dailyVolumes`). Products without volume data get at most one line (none when the
	 * product already is a target). Default: no cap.
	 */
	maxVolumeSharePct?: number;
	/**
	 * Buy the reaction-made inputs of every added reaction instead of building them: candidates are ranked
	 * by their buy-inputs (single view) profit and their intermediates join `buyInsteadOfBuild`.
	 */
	buyIntermediates?: boolean;
}

export interface FillResult {
	targets: PlanTarget[];
	/** `input.buyInsteadOfBuild` plus the intermediates bought for added reactions (`buyIntermediates`). */
	buyInsteadOfBuild: number[];
}

/** Most rounds of {@link suggestFillPlan}: each lines pass empties its pool, so a second round only tops up. */
const FILL_ROUNDS = 5;
/** Steps of the search for the largest top-up that fits the slots (exact up to 256 idle runs). */
const TOP_UP_SEARCH_STEPS = 8;

/**
 * Auto-fill: recomputes the auto targets (`PlanTarget.auto`) of `input.targets` and returns the user's
 * targets unchanged and in order, then the auto targets (at most one lines and one quantity entry per
 * blueprint). Nothing is added when the user's targets alone exceed `totalSlots`. Rounds of:
 * - Top-ups: the idle runs of each allowed plan reaction (unrefined jobs excepted), final products
 *   first, then most idle time first, go to its auto quantity entry when the plan still fits
 *   `totalSlots` (else the most runs that fit), its profit per cycle rises and the product stays within
 *   `maxVolumeSharePct`. Idle runs: `PlanOccupancy.spareRuns`.
 * - Lines: greedily adds whole lines to the auto lines entries, best profit per slot-day first (full
 *   chain, or buy inputs with `buyIntermediates`), while the plan fits `totalSlots` and each product
 *   stays within `maxVolumeSharePct`. A candidate that no longer fits never fits again (slots and sold
 *   volume only grow), so it is dropped from the pool.
 * The rounds repeat while lines were added (their chains leave partial slots), at most `FILL_ROUNDS`.
 * Cost: one plan per added line and per rejected candidate, plus per top-up pass one plan per reaction
 * with idle runs, or up to 1 + `TOP_UP_SEARCH_STEPS` when the full top-up needs a slot too many. With
 * the test fixture, 10 quantity targets (15 reactions, 33 slots): 32 plans, ~11 ms in Node; with 10
 * more slots free: 48 plans, ~11 ms. With `shareSlots`, 10 quantity targets (15 reactions, 25 slots
 * alone, 19 shared) in 25 slots: 30 plans, ~8 ms (Bun); in 35 slots: 40 plans, ~13 ms.
 */
export function suggestFillPlan(input: PlanInput, opts: FillOptions = {}): FillResult {
	const { ctx } = input;
	const { dataset, settings } = ctx;
	const producers = producerIndex(dataset);
	const byId = new Map(dataset.reactions.map((r) => [r.blueprintTypeId, r]));
	const allowed = opts.allowed ?? ((r: Reaction) => FILL_TIERS.includes(r.tier));
	let pool = dataset.reactions
		.filter(allowed)
		.map((reaction) => {
			// The chain the planner would build: with its unrefined routes when the setting asks for them.
			const chainView = settings.unrefinedInChains === 'best' ? 'unrefined' : 'chain';
			const view = !opts.buyIntermediates && chainable(reaction, dataset) ? chainView : 'single';
			const result = calculateReaction(reaction, ctx, { view, outputMode: 'product' });
			return { reaction, score: result.totals.profitPerSlotDay };
		})
		.filter((c): c is { reaction: Reaction; score: number } => c.score !== null && c.score > 0)
		.sort((a, b) => b.score - a.score || a.reaction.blueprintTypeId - b.reaction.blueprintTypeId);

	let targets: PlanTarget[] = input.targets.filter((t) => !t.auto).map((t) => ({ ...t }));
	let buy = [...input.buyInsteadOfBuild];
	const plan = (t: PlanTarget[], b: number[]) =>
		planReactions({ ...input, targets: t, buyInsteadOfBuild: b });
	let current = plan(targets, buy);
	if (current.slotsUsed > input.totalSlots) return { targets, buyInsteadOfBuild: buy };

	const fitsSlots = (result: PlanResult) => result.slotsUsed <= input.totalSlots;
	/** Sold share of `typeId` within the cap; products without volume data pass when `unknownOk`. */
	const withinCap = (result: PlanResult, typeId: number, unknownOk: boolean) => {
		if (opts.maxVolumeSharePct === undefined) return true;
		const share = result.outputsPerCycle.find((o) => o.typeId === typeId)?.dailyVolumeSharePct;
		return share === null || share === undefined ? unknownOk : share <= opts.maxVolumeSharePct;
	};
	/** `targets` with `runs` more runs on the auto quantity entry of `id`. */
	const toppedUp = (id: number, runs: number): PlanTarget[] => {
		const units = runs * byId.get(id)!.product.quantity;
		const entry = targets.find((t) => t.auto && t.blueprintTypeId === id && t.quantity !== undefined);
		return entry
			? targets.map((t) => (t === entry ? { ...t, quantity: t.quantity! + units } : t))
			: [...targets, { blueprintTypeId: id, lines: 1, quantity: units, auto: true }];
	};

	const topUp = () => {
		const order = current.reactions
			.filter((r) => !r.reprocess && allowed(byId.get(r.blueprintTypeId)!))
			.map((r) => ({ id: r.blueprintTypeId, depth: r.depth, idle: r.occupancy.spareRuns * r.runTimeSeconds }))
			.filter((c) => c.idle > 0)
			.sort((a, b) => a.depth - b.depth || b.idle - a.idle || a.id - b.id);
		for (const { id } of order) {
			const profit = current.totals.profitPerCycle;
			// Earlier top-ups change the demand on this reaction: its idle runs are read again.
			const r = current.reactions.find((x) => x.blueprintTypeId === id);
			if (profit === null || !r || r.reprocess) continue;
			const free = r.occupancy.spareRuns;
			if (free <= 0) continue;
			const attempt = (runs: number): { targets: PlanTarget[]; result: PlanResult } => {
				const t = toppedUp(id, runs);
				return { targets: t, result: plan(t, buy) };
			};
			let next: { targets: PlanTarget[]; result: PlanResult } | null = attempt(free);
			if (!fitsSlots(next.result)) {
				// The extra demand on its inputs needs a slot too many: the most runs that fit.
				next = null;
				let fits = 0;
				let fails = free;
				for (let step = 0; step < TOP_UP_SEARCH_STEPS && fails - fits > 1; step++) {
					const mid = Math.floor((fits + fails) / 2);
					const a = attempt(mid);
					if (fitsSlots(a.result)) {
						next = a;
						fits = mid;
					} else fails = mid;
				}
			}
			const nextProfit = next?.result.totals.profitPerCycle ?? null;
			if (!next || nextProfit === null || nextProfit <= profit) continue;
			if (!withinCap(next.result, r.product.typeId, true)) continue;
			targets = next.targets;
			current = next.result;
		}
	};

	const addLines = () => {
		let added = false;
		while (pool.length > 0) {
			const { reaction } = pool[0];
			const id = reaction.blueprintTypeId;
			const wasTarget = targets.some((t) => t.blueprintTypeId === id);
			const entry = targets.find((t) => t.auto && t.blueprintTypeId === id && t.quantity === undefined);
			const nextTargets = entry
				? targets.map((t) => (t === entry ? { ...t, lines: t.lines + 1 } : t))
				: [...targets, { blueprintTypeId: id, lines: 1, auto: true }];
			const nextBuy = opts.buyIntermediates
				? [...new Set([...buy, ...reaction.materials.map((m) => m.typeId).filter((t) => producers.has(t))])]
				: buy;
			const result = plan(nextTargets, nextBuy);
			if (fitsSlots(result) && withinCap(result, reaction.product.typeId, !wasTarget)) {
				targets = nextTargets;
				buy = nextBuy;
				current = result;
				added = true;
			} else pool = pool.slice(1);
		}
		return added;
	};

	for (let round = 0; round < FILL_ROUNDS; round++) {
		topUp();
		if (!addLines()) break;
	}
	return { targets, buyInsteadOfBuild: buy };
}
