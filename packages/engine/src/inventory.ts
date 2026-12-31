import { LineItemBag, producerIndex, sellLine, type CalcContext } from './calculate.ts';
import { isFuelBlock } from './constants.ts';
import type { Dataset, Reaction } from './types.ts';
import { UNREFINED_TIERS } from './unrefined.ts';

/** What a relevant inventory type is to the reactions of a dataset. */
export type InventoryRole = 'formula' | 'fuel' | 'raw' | 'intermediate' | 'product';

interface InventoryIndex {
	relevant: ReadonlySet<number>;
	formulas: ReadonlySet<number>;
	consumed: ReadonlySet<number>;
	/** First consuming reaction (lowest blueprint id) by material type id. */
	firstConsumer: ReadonlyMap<number, Reaction>;
	/**
	 * First unrefined reaction (lowest blueprint id) whose product yields a material, by that material's
	 * type id.
	 */
	firstReprocessor: ReadonlyMap<number, Reaction>;
}

const inventoryCache = new WeakMap<Dataset, InventoryIndex>();

function inventoryIndex(dataset: Dataset): InventoryIndex {
	let index = inventoryCache.get(dataset);
	if (!index) {
		const relevant = new Set<number>();
		const formulas = new Set<number>();
		const consumed = new Set<number>();
		const firstConsumer = new Map<number, Reaction>();
		const firstReprocessor = new Map<number, Reaction>();
		for (const r of [...dataset.reactions].sort((a, b) => a.blueprintTypeId - b.blueprintTypeId)) {
			for (const m of r.materials) if (!firstConsumer.has(m.typeId)) firstConsumer.set(m.typeId, r);
			if (UNREFINED_TIERS.includes(r.tier))
				for (const m of dataset.reprocess[r.product.typeId]?.materials ?? [])
					if (!firstReprocessor.has(m.typeId)) firstReprocessor.set(m.typeId, r);
		}
		for (const r of dataset.reactions) {
			formulas.add(r.blueprintTypeId);
			relevant.add(r.blueprintTypeId);
			relevant.add(r.product.typeId);
			for (const m of r.materials) {
				consumed.add(m.typeId);
				relevant.add(m.typeId);
			}
			if (UNREFINED_TIERS.includes(r.tier)) {
				for (const m of dataset.reprocess[r.product.typeId]?.materials ?? []) relevant.add(m.typeId);
			}
		}
		index = { relevant, formulas, consumed, firstConsumer, firstReprocessor };
		inventoryCache.set(dataset, index);
	}
	return index;
}

/**
 * Types worth reading from an inventory: every reaction's formula (blueprint), materials and product,
 * plus the reprocessed outputs of the unrefined reactions' products (Unrefined and Prismaticite tiers).
 */
export function inventoryTypeIds(dataset: Dataset): ReadonlySet<number> {
	return inventoryIndex(dataset).relevant;
}

const trackedCache = new WeakMap<Dataset, ReadonlySet<number>>();

/**
 * Types the profit tracking ledger tracks (`runLedger`) and the tracking sync stores trades of:
 * {@link inventoryTypeIds} plus the blueprints making a reaction material (`makes: 'material'`, the fuel
 * blocks) and every material of them. Trades and contract items of other types are `untracked`.
 */
export function trackedTypeIds(dataset: Dataset): ReadonlySet<number> {
	let tracked = trackedCache.get(dataset);
	if (!tracked) {
		const ids = new Set(inventoryTypeIds(dataset));
		for (const bp of dataset.manufacturing ?? []) {
			if (bp.makes !== 'material') continue;
			ids.add(bp.blueprintTypeId);
			for (const m of bp.materials) ids.add(m.typeId);
		}
		tracked = ids;
		trackedCache.set(dataset, tracked);
	}
	return tracked;
}

/** Whether `blueprintTypeId` is a manufacturing blueprint making a reaction material (a fuel block). */
export function isMaterialBlueprint(
	dataset: Pick<Dataset, 'manufacturing'>,
	blueprintTypeId: number
): boolean {
	return (dataset.manufacturing ?? []).some(
		(bp) => bp.blueprintTypeId === blueprintTypeId && bp.makes === 'material'
	);
}

/**
 * Role of `typeId` among the dataset's reactions, null when not in {@link inventoryTypeIds}. First match
 * wins: `formula` (a reaction blueprint), `fuel` (a fuel block), `intermediate` (produced by a reaction
 * and consumed by another), `product` (produced, consumed by none), `raw` (produced by no reaction).
 */
export function inventoryRole(dataset: Dataset, typeId: number): InventoryRole | null {
	const { relevant, formulas, consumed } = inventoryIndex(dataset);
	if (!relevant.has(typeId)) return null;
	if (formulas.has(typeId)) return 'formula';
	if (isFuelBlock(dataset, typeId)) return 'fuel';
	if (producerIndex(dataset).has(typeId)) return consumed.has(typeId) ? 'intermediate' : 'product';
	return 'raw';
}

/**
 * Net realisable value of one unit of `typeId`: its output price (output hub, sell method, price %) minus
 * sell fees, tax and output shipping, with the profile of the reaction making it, else of the first
 * reaction consuming it, else of the first unrefined reaction whose product reprocesses into it, else
 * the composite profile (a type no reaction touches, like a fuel block ingredient). Null when the type
 * has no price.
 */
export function stockUnitValue(ctx: CalcContext, typeId: number): number | null {
	const index = inventoryIndex(ctx.dataset);
	const reaction =
		producerIndex(ctx.dataset).get(typeId) ??
		index.firstConsumer.get(typeId) ??
		index.firstReprocessor.get(typeId);
	const profile = ctx.profiles[reaction?.reactor ?? 'composite'];
	if (!profile) return null;
	const bag = new LineItemBag();
	sellLine(bag, { ctx, missing: new Set() }, profile, typeId, 1, { countMissing: false, withCosts: true });
	const [line] = bag.list();
	return line.unitPrice === null ? null : line.total - line.fees - line.shipping;
}
