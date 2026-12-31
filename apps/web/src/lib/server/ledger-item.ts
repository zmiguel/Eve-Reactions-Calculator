import { isMaterialBlueprint, manufacturingNames, stockUnitValue, type Dataset } from '@reactions/engine';
import {
	getCoreDb,
	ledgerLots,
	ledgerPrices,
	ledgerUses,
	manufacturingBlueprints,
	trackedJobs
} from '@reactions/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type {
	LedgerItemLot,
	LedgerItemLotUse,
	LedgerItemPageData,
	LedgerItemTrade,
	LedgerItemType
} from '#lib/ledger/types.js';
import { paginate, SHORT_PAGE_SIZE, type Paged } from '#lib/paging.js';
import { loadCalc } from './context.ts';
import { getDataset } from './data.ts';
import { correctionRef } from './price-corrections.ts';
import { refId, refIdSql, trackedRef } from './tracked-rows.ts';

/** Whether `id` is a positive integer id (a type or job route param). */
export const isPositiveId = (id: number) => Number.isSafeInteger(id) && id > 0;

/** A reaction formula's name, else a fuel block blueprint's name; null when the dataset has neither. */
export function ledgerJobName(dataset: Dataset | null, blueprintTypeId: number): string | null {
	const reaction = dataset?.reactions.find((r) => r.blueprintTypeId === blueprintTypeId);
	if (reaction) return reaction.formulaName;
	return dataset && isMaterialBlueprint(dataset, blueprintTypeId)
		? manufacturingNames(dataset, blueprintTypeId).blueprint
		: null;
}

/** The dataset and the item `typeId` names, or null when the type is not in the dataset. */
async function itemOf(
	env: Pick<Env, 'CACHE'>,
	typeId: number
): Promise<{ dataset: Dataset; item: LedgerItemType } | null> {
	const dataset = await getDataset(env);
	const type = isPositiveId(typeId) ? dataset?.types[typeId] : undefined;
	if (!dataset || !type) return null;
	const formula = dataset.reactions.some((r) => r.blueprintTypeId === typeId);
	return { dataset, item: { typeId, name: type.name, formula } };
}

/**
 * The user's batches (FIFO lots) of `typeId` from tracking-on connections and purchases the user
 * entered, oldest first, each with what took from it (jobs, manufacturing jobs and sales).
 */
async function itemLots(
	env: Pick<Env, 'DB'>,
	dataset: Dataset,
	userId: string,
	typeId: number
): Promise<LedgerItemLot[]> {
	const db = getCoreDb(env.DB);
	const [lotRows, useRows] = await Promise.all([
		db
			.select({
				lotId: ledgerLots.lotId,
				acquiredAt: ledgerLots.acquiredAt,
				quantity: ledgerLots.quantity,
				remaining: ledgerLots.remaining,
				unitCost: ledgerLots.unitCost,
				origin: ledgerLots.origin,
				originRef: ledgerLots.originRef,
				priceSource: ledgerLots.priceSource,
				blueprintTypeId: trackedJobs.blueprintTypeId,
				activityId: trackedJobs.activityId
			})
			.from(ledgerLots)
			// The job that made the batch, or whose input it priced.
			.leftJoin(
				trackedJobs,
				and(
					eq(trackedJobs.userId, ledgerLots.userId),
					sql`${ledgerLots.originRef} GLOB 'job:*'`,
					sql`${trackedJobs.jobId} = ${sql.raw(refIdSql('ledger_lots.origin_ref', 'job'))}`
				)
			)
			.where(
				and(
					eq(ledgerLots.userId, userId),
					eq(ledgerLots.typeId, typeId),
					sql.raw(trackedRef('ledger_lots', 'origin_ref'))
				)
			)
			.orderBy(asc(ledgerLots.acquiredAt), asc(ledgerLots.lotId)),
		db
			.select({
				lotId: ledgerUses.lotId,
				kind: ledgerUses.useKind,
				ref: ledgerUses.useRef,
				quantity: ledgerUses.quantity,
				unitCost: ledgerUses.unitCost,
				unitValue: ledgerUses.unitValue,
				blueprintTypeId: trackedJobs.blueprintTypeId,
				productTypeId: trackedJobs.productTypeId,
				startDate: trackedJobs.startDate,
				consumedProductTypeId: manufacturingBlueprints.productTypeId,
				consumedProductName: manufacturingBlueprints.productName,
				saleAt: ledgerPrices.at,
				saleUnitPrice: ledgerPrices.unitPrice
			})
			.from(ledgerUses)
			.innerJoin(
				ledgerLots,
				and(eq(ledgerLots.userId, ledgerUses.userId), eq(ledgerLots.lotId, ledgerUses.lotId))
			)
			.leftJoin(
				trackedJobs,
				and(
					inArray(ledgerUses.useKind, ['job', 'manufacturing', 'consumed']),
					eq(trackedJobs.userId, ledgerUses.userId),
					sql`${trackedJobs.jobId} = ${sql.raw(refIdSql('ledger_uses.use_ref', 'job'))}`
				)
			)
			// The product of a manufacturing job consuming a tracked material.
			.leftJoin(
				manufacturingBlueprints,
				and(
					eq(ledgerUses.useKind, 'consumed'),
					eq(manufacturingBlueprints.blueprintTypeId, trackedJobs.blueprintTypeId)
				)
			)
			.leftJoin(
				ledgerPrices,
				and(
					eq(ledgerUses.useKind, 'sale'),
					eq(ledgerPrices.userId, ledgerUses.userId),
					eq(ledgerPrices.ref, ledgerUses.useRef),
					eq(ledgerPrices.typeId, ledgerLots.typeId),
					eq(ledgerPrices.incoming, false)
				)
			)
			.where(
				and(
					eq(ledgerUses.userId, userId),
					eq(ledgerLots.typeId, typeId),
					inArray(ledgerUses.useKind, ['job', 'sale', 'manufacturing', 'consumed']),
					sql.raw(trackedRef('ledger_lots', 'origin_ref')),
					sql.raw(trackedRef('ledger_uses', 'use_ref'))
				)
			)
			.orderBy(asc(ledgerUses.lotId), asc(ledgerUses.useRef))
	]);

	const names = new Map<number, string | null>();
	/** {@link ledgerJobName}, once per blueprint. */
	const jobName = (blueprintTypeId: number) => {
		if (!names.has(blueprintTypeId)) names.set(blueprintTypeId, ledgerJobName(dataset, blueprintTypeId));
		return names.get(blueprintTypeId) ?? null;
	};
	const usesByLot = new Map<number, LedgerItemLotUse[]>();
	for (const u of useRows) {
		const kind = u.kind === 'job' || u.kind === 'manufacturing' || u.kind === 'consumed' ? u.kind : 'sale';
		const job = kind !== 'sale';
		const name = kind === 'job' && u.blueprintTypeId !== null ? jobName(u.blueprintTypeId) : null;
		let product: LedgerItemLotUse['product'] = null;
		if (kind === 'consumed') {
			const typeId = u.consumedProductTypeId ?? u.productTypeId;
			if (typeId !== null && u.consumedProductName !== null)
				product = { typeId, name: u.consumedProductName };
		} else if (kind === 'manufacturing') {
			const productName =
				u.blueprintTypeId !== null
					? (manufacturingNames(dataset, u.blueprintTypeId).product ??
						(u.productTypeId !== null ? dataset.types[u.productTypeId]?.name : undefined))
					: u.productTypeId !== null
						? dataset.types[u.productTypeId]?.name
						: undefined;
			if (u.productTypeId !== null && productName) product = { typeId: u.productTypeId, name: productName };
		}
		const use: LedgerItemLotUse = {
			kind,
			ref: u.ref,
			jobId: job ? refId(u.ref, 'job') : null,
			formula: u.blueprintTypeId !== null && name ? { blueprintTypeId: u.blueprintTypeId, name } : null,
			product,
			at: job ? u.startDate : u.saleAt,
			saleUnitPrice: job ? null : u.saleUnitPrice,
			unitValue: kind === 'manufacturing' ? (u.unitValue ?? u.unitCost) : null,
			quantity: u.quantity,
			unitCost: u.unitCost
		};
		const lotUses = usesByLot.get(u.lotId);
		if (lotUses) lotUses.push(use);
		else usesByLot.set(u.lotId, [use]);
	}

	return lotRows.map((l): LedgerItemLot => {
		const jobId = refId(l.originRef, 'job');
		const jobInput = jobId !== null && (l.origin === 'market' || l.origin === 'correction');
		return {
			lotId: l.lotId,
			acquiredAt: l.acquiredAt,
			origin: l.origin,
			jobId,
			jobFormula: l.blueprintTypeId === null ? null : jobName(l.blueprintTypeId),
			// Only reaction and fuel block jobs make batches; manufacturing (1) here is a fuel block job.
			fuelBlockJob: l.origin === 'job' && l.activityId === 1,
			priceSource: l.priceSource,
			quantity: l.quantity,
			remaining: l.remaining,
			unitCost: l.unitCost,
			correctionRef: jobInput ? correctionRef({ kind: 'job_input', jobId, typeId }) : null,
			corrected: jobInput && l.origin === 'correction',
			uses: usesByLot.get(l.lotId) ?? []
		};
	});
}

/** The user's purchases, sales and transfers of `typeId` (tracking-on connections), newest first. */
async function itemTrades(env: Pick<Env, 'DB'>, userId: string, typeId: number): Promise<LedgerItemTrade[]> {
	const db = getCoreDb(env.DB);
	const rows = await db
		.select({
			ref: ledgerPrices.ref,
			incoming: ledgerPrices.incoming,
			at: ledgerPrices.at,
			quantity: ledgerPrices.quantity,
			unitPrice: ledgerPrices.unitPrice,
			sourceKind: ledgerPrices.sourceKind,
			sourceText: ledgerPrices.sourceText,
			needsReview: ledgerPrices.needsReview,
			taxSource: ledgerPrices.taxSource,
			brokerFeeSource: ledgerPrices.brokerFeeSource,
			transfer: ledgerPrices.transfer
		})
		.from(ledgerPrices)
		.where(
			and(
				eq(ledgerPrices.userId, userId),
				eq(ledgerPrices.typeId, typeId),
				sql.raw(trackedRef('ledger_prices', 'ref'))
			)
		);
	return rows
		.map((p): LedgerItemTrade => {
			const contract = p.ref.startsWith('contract:');
			// A transfer on the market has its price, one by contract has none.
			const priced = !(contract && p.transfer);
			return {
				ref: p.ref,
				kind: contract ? 'contract' : 'market',
				direction: p.transfer ? 'transfer' : p.incoming ? 'in' : 'out',
				at: p.at,
				quantity: p.quantity,
				unitPrice: priced ? p.unitPrice : null,
				sourceKind: priced ? p.sourceKind : null,
				sourceText: priced ? p.sourceText : null,
				needsReview: p.needsReview,
				estimatedFees: !p.transfer && (p.taxSource === 'estimated' || p.brokerFeeSource === 'estimated')
			};
		})
		.sort((a, b) => b.at - a.at || a.ref.localeCompare(b.ref));
}

/** One page of the item's batches (the item page table and `/profits/data/item-batches`); null for an unknown type. */
export async function ledgerItemBatches(
	env: Pick<Env, 'DB' | 'CACHE'>,
	userId: string,
	typeId: number,
	page: number
): Promise<Paged<LedgerItemLot> | null> {
	const found = await itemOf(env, typeId);
	return found && paginate(await itemLots(env, found.dataset, userId, typeId), page, SHORT_PAGE_SIZE);
}

/** One page of the item's trades (the item page table and `/profits/data/item-trades`); null for an unknown type. */
export async function ledgerItemTrades(
	env: Pick<Env, 'DB' | 'CACHE'>,
	userId: string,
	typeId: number,
	page: number
): Promise<Paged<LedgerItemTrade> | null> {
	if (!(await itemOf(env, typeId))) return null;
	return paginate(await itemTrades(env, userId, typeId), page, SHORT_PAGE_SIZE);
}

/**
 * The `/profits/ledger/[typeId]` page: what the user holds of `typeId` (remaining batches of tracking-on
 * connections) at what average cost, its value today with the visitor's settings (`stockUnitValue`), the
 * batches and the trades, one page each. Null when the type is not in the dataset.
 */
export async function ledgerItemPage(
	env: Env,
	locals: Pick<App.Locals, 'settings' | 'user'>,
	userId: string,
	typeId: number,
	pages: { batches: number; trades: number }
): Promise<LedgerItemPageData | null> {
	const found = await itemOf(env, typeId);
	if (!found) return null;
	const [lots, trades, calc] = await Promise.all([
		itemLots(env, found.dataset, userId, typeId),
		itemTrades(env, userId, typeId),
		loadCalc(env, locals)
	]);

	let heldQuantity = 0;
	let heldCost = 0;
	for (const l of lots) {
		heldQuantity += l.remaining;
		heldCost += l.remaining * l.unitCost;
	}
	const unitValue = calc ? stockUnitValue(calc.ctx, typeId) : null;
	return {
		item: found.item,
		heldQuantity,
		averagePaid: heldQuantity > 0 ? heldCost / heldQuantity : null,
		unitValue,
		gain: heldQuantity > 0 && unitValue !== null ? heldQuantity * unitValue - heldCost : null,
		points: lots.map((l) => ({
			at: l.acquiredAt,
			unitCost: l.unitCost,
			quantity: l.quantity,
			origin: l.origin
		})),
		batches: paginate(lots, pages.batches, SHORT_PAGE_SIZE),
		trades: paginate(trades, pages.trades, SHORT_PAGE_SIZE)
	};
}

/** Page data while the profits layout shows its login / enable message instead of the page. */
export function emptyItemPage(typeId: number): LedgerItemPageData {
	const none = paginate([], 1);
	return {
		item: { typeId, name: '', formula: false },
		heldQuantity: 0,
		averagePaid: null,
		unitValue: null,
		gain: null,
		points: [],
		batches: none,
		trades: none
	};
}
