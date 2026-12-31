import {
	getCoreDb,
	inventoryItems,
	inventoryLocations,
	inventorySelection,
	inventorySources,
	systems
} from '@reactions/db';
import { inventoryRole, stockUnitValue, type CalcContext, type Dataset } from '@reactions/engine';
import type { InventoryBucket } from '@reactions/eve';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type {
	InventoryBucketView,
	InventoryFormulaView,
	InventoryMaterialView,
	InventoryPageData,
	InventoryPlaceView,
	InventoryRole,
	InventorySourcePlacesView,
	InventorySourceStatus,
	InventorySummaryView
} from '#lib/inventory/types.js';
import {
	getSource,
	listSources,
	type InventorySourceKind,
	type InventorySourceListing
} from './connections.ts';
import { getDataset } from './data.ts';
import { trackedRef } from './tracked-rows.ts';

/** Buckets in display order. */
export const INVENTORY_BUCKETS: readonly InventoryBucket[] = [
	'hangar',
	'div1',
	'div2',
	'div3',
	'div4',
	'div5',
	'div6',
	'div7',
	'deliveries',
	'jobs'
];

export function isInventoryBucket(value: string): value is InventoryBucket {
	return (INVENTORY_BUCKETS as readonly string[]).includes(value);
}

export interface InventoryPlaceKey {
	locationId: number;
	bucket: InventoryBucket;
}

export type SelectionChoice = { mode: 'all' | 'none' } | { places: InventoryPlaceKey[] };

/** Rows per selection insert: 3 bound values each, under D1's 100 bound parameters. */
const SELECTION_CHUNK = 30;

const placeKey = (p: { locationId: number; bucket: string }) => `${p.locationId}:${p.bucket}`;

/**
 * Replaces the selection of the account's source `sourceId`. Only buckets holding items of the source
 * or already selected can be chosen (`all` = every one of them); anything else is `invalid` and nothing
 * is written. `missing` when the account has no such source.
 */
export async function saveSelection(
	env: Env,
	userId: string,
	sourceId: number,
	choice: SelectionChoice
): Promise<'saved' | 'missing' | 'invalid'> {
	if (!(await getSource(env, userId, sourceId))) return 'missing';
	const db = getCoreDb(env.DB);
	const [present, selected] = await Promise.all([
		db
			.selectDistinct({ locationId: inventoryItems.locationId, bucket: inventoryItems.bucket })
			.from(inventoryItems)
			.where(eq(inventoryItems.sourceId, sourceId)),
		db
			.select({ locationId: inventorySelection.locationId, bucket: inventorySelection.bucket })
			.from(inventorySelection)
			.where(eq(inventorySelection.sourceId, sourceId))
	]);
	const allowed = new Map([...present, ...selected].map((p) => [placeKey(p), p]));
	let chosen: { locationId: number; bucket: string }[];
	if ('mode' in choice) chosen = choice.mode === 'all' ? [...allowed.values()] : [];
	else {
		if (choice.places.some((p) => !allowed.has(placeKey(p)))) return 'invalid';
		chosen = [...new Map(choice.places.map((p) => [placeKey(p), p])).values()];
	}
	const rows = chosen.map((p) => ({ sourceId, locationId: p.locationId, bucket: p.bucket }));
	const inserts = [];
	for (let start = 0; start < rows.length; start += SELECTION_CHUNK) {
		inserts.push(db.insert(inventorySelection).values(rows.slice(start, start + SELECTION_CHUNK)));
	}
	await db.batch([
		db.delete(inventorySelection).where(eq(inventorySelection.sourceId, sourceId)),
		...inserts
	]);
	return 'saved';
}

/** Statuses whose stored items count: synced, or failed after an earlier sync kept the data. */
const USABLE_STATUSES = ['ok', 'error'];

const isFormula = (dataset: Dataset | null, typeId: number) =>
	dataset !== null && inventoryRole(dataset, typeId) === 'formula';

export interface UserInventorySource {
	sourceId: number;
	ownerName: string;
	kind: InventorySourceKind;
	status: InventorySourceStatus;
	lastSyncedAt: number | null;
	dataAsOf: number | null;
}

export interface UserInventory {
	/** Quantity by type id of everything that is not a formula. */
	stock: Record<number, number>;
	/** Count by reaction blueprint type id. */
	formulas: Record<number, number>;
	/** The `ok`/`error` connections with Inventory on the sums come from. */
	sources: UserInventorySource[];
	/** Oldest `last_synced_at` of those sources; null when none has synced. */
	oldestSyncAt: number | null;
}

/**
 * What the account has in its selected places: the items of the selected (source, location, bucket)
 * of its `ok` and `error` connections with Inventory on, summed per type and split into formulas
 * (reaction blueprints) and stock.
 */
export async function getUserInventory(env: Env, userId: string): Promise<UserInventory> {
	const db = getCoreDb(env.DB);
	const usable = and(
		eq(inventorySources.userId, userId),
		eq(inventorySources.inventoryEnabled, true),
		inArray(inventorySources.status, USABLE_STATUSES)
	);
	const [dataset, sources, items] = await Promise.all([
		getDataset(env),
		db
			.select({
				sourceId: inventorySources.sourceId,
				ownerName: inventorySources.ownerName,
				kind: inventorySources.kind,
				status: inventorySources.status,
				lastSyncedAt: inventorySources.lastSyncedAt,
				dataAsOf: inventorySources.dataAsOf
			})
			.from(inventorySources)
			.where(usable)
			.orderBy(asc(inventorySources.createdAt), asc(inventorySources.sourceId)),
		db
			.select({ typeId: inventoryItems.typeId, quantity: inventoryItems.quantity })
			.from(inventoryItems)
			.innerJoin(
				inventorySelection,
				and(
					eq(inventorySelection.sourceId, inventoryItems.sourceId),
					eq(inventorySelection.locationId, inventoryItems.locationId),
					eq(inventorySelection.bucket, inventoryItems.bucket)
				)
			)
			.innerJoin(inventorySources, eq(inventorySources.sourceId, inventoryItems.sourceId))
			.where(usable)
	]);
	const stock: Record<number, number> = {};
	const formulas: Record<number, number> = {};
	for (const { typeId, quantity } of items) {
		const into = isFormula(dataset, typeId) ? formulas : stock;
		into[typeId] = (into[typeId] ?? 0) + quantity;
	}
	const synced = sources.flatMap((s) => (s.lastSyncedAt === null ? [] : [s.lastSyncedAt]));
	return {
		stock,
		formulas,
		sources: sources.map((s) => ({
			...s,
			kind: s.kind as InventorySourceKind,
			status: s.status as InventorySourceStatus
		})),
		oldestSyncAt: synced.length > 0 ? Math.min(...synced) : null
	};
}

/** "Hangar", "Deliveries", "Industry jobs", the corporation division name or "Division N". */
export function bucketLabel(bucket: InventoryBucket, divisionNames: Record<string, string>): string {
	if (bucket === 'hangar') return 'Hangar';
	if (bucket === 'deliveries') return 'Deliveries';
	if (bucket === 'jobs') return 'Industry jobs';
	const division = bucket.slice(3);
	return divisionNames[division] ?? `Division ${division}`;
}

/**
 * `{"1":"Moon goo"}` division names (hangar `division_names_json` or wallet `wallet_names_json`); bad JSON
 * gives {}.
 */
export function parseDivisionNames(json: string | null): Record<string, string> {
	if (!json) return {};
	try {
		const parsed: unknown = JSON.parse(json);
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
		return Object.fromEntries(
			Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== '')
		);
	} catch {
		return {};
	}
}

/** Display name of a place: its name, else "Structure <id>" ("Station <id>" for an unnamed station). */
export function placeName(place: Pick<InventoryPlaceView, 'locationId' | 'kind' | 'name'>): string {
	if (place.name) return place.name;
	return place.kind === 'station' ? `Station ${place.locationId}` : `Structure ${place.locationId}`;
}

interface StoredItem {
	sourceId: number;
	locationId: number;
	bucket: InventoryBucket;
	typeId: number;
	quantity: number;
}

/** Places of one source: every location holding items or a selected bucket, by name (unnamed last). */
function sourcePlaces(
	source: InventorySourceListing,
	items: readonly StoredItem[],
	selected: ReadonlySet<string>,
	locations: ReadonlyMap<string, { kind: string; name: string | null; systemName: string | null }>,
	dataset: Dataset | null
): InventoryPlaceView[] {
	const divisions = parseDivisionNames(source.divisionNamesJson);
	const buckets = new Map<number, Map<InventoryBucket, { formulas: number; materials: number }>>();
	const bucketOf = (locationId: number, bucket: InventoryBucket) => {
		let place = buckets.get(locationId);
		if (!place) buckets.set(locationId, (place = new Map()));
		let counts = place.get(bucket);
		if (!counts) place.set(bucket, (counts = { formulas: 0, materials: 0 }));
		return counts;
	};
	// One row per (location, bucket, type): counting rows counts distinct types.
	for (const item of items) {
		const counts = bucketOf(item.locationId, item.bucket);
		if (isFormula(dataset, item.typeId)) counts.formulas++;
		else counts.materials++;
	}
	const prefix = `${source.sourceId}:`;
	for (const key of selected) {
		if (!key.startsWith(prefix)) continue;
		const [, locationId, bucket] = key.split(':');
		if (isInventoryBucket(bucket)) bucketOf(Number(locationId), bucket);
	}
	const places = [...buckets].map(([locationId, place]): InventoryPlaceView => {
		const location = locations.get(`${source.sourceId}:${locationId}`);
		const kind = location?.kind;
		return {
			locationId,
			kind: kind === 'station' || kind === 'structure' ? kind : 'unknown',
			name: location?.name ?? null,
			systemName: location?.systemName ?? null,
			buckets: [...place]
				.sort(([a], [b]) => INVENTORY_BUCKETS.indexOf(a) - INVENTORY_BUCKETS.indexOf(b))
				.map(([bucket, counts]): InventoryBucketView => ({
					bucket,
					label: bucketLabel(bucket, divisions),
					selected: selected.has(`${source.sourceId}:${locationId}:${bucket}`),
					...counts
				}))
		};
	});
	return places.sort(
		(a, b) =>
			Number(a.name === null) - Number(b.name === null) ||
			(a.name ?? '').localeCompare(b.name ?? '') ||
			a.locationId - b.locationId
	);
}

const MATERIAL_ROLES: readonly InventoryRole[] = ['fuel', 'raw', 'intermediate', 'product'];

/** Per type: the remaining quantity and its total cost over the user's ledger lots (profit tracking). */
type PaidByType = ReadonlyMap<number, { remaining: number; cost: number }>;

/** "What you have": the selected items of `ok`/`error` sources, formulas and materials by role. */
function summarize(
	sources: readonly InventorySourceListing[],
	places: ReadonlyMap<number, InventoryPlaceView[]>,
	items: readonly StoredItem[],
	selected: ReadonlySet<string>,
	ctx: CalcContext | null,
	dataset: Dataset | null,
	paidByType: PaidByType | null = null
): InventorySummaryView {
	const materials: Record<InventoryRole, InventoryMaterialView[]> = {
		fuel: [],
		raw: [],
		intermediate: [],
		product: []
	};
	const showPaid = paidByType !== null;
	if (sources.length === 0) return { formulas: [], materials, totalValue: 0, showPaid, empty: 'no_sources' };

	const usable = new Set(sources.filter((s) => USABLE_STATUSES.includes(s.status)).map((s) => s.sourceId));
	const placeLabel = (item: StoredItem) => {
		const place = places.get(item.sourceId)?.find((p) => p.locationId === item.locationId);
		const label = place?.buckets.find((b) => b.bucket === item.bucket)?.label ?? item.bucket;
		return `${placeName(place ?? { locationId: item.locationId, kind: 'unknown', name: null })} · ${label}`;
	};
	const formulaTotals = new Map<number, { count: number; places: Set<string> }>();
	const materialTotals = new Map<number, number>();
	for (const item of items) {
		if (!usable.has(item.sourceId)) continue;
		if (!selected.has(`${item.sourceId}:${item.locationId}:${item.bucket}`)) continue;
		if (isFormula(dataset, item.typeId)) {
			const total = formulaTotals.get(item.typeId) ?? { count: 0, places: new Set<string>() };
			total.count += item.quantity;
			total.places.add(placeLabel(item));
			formulaTotals.set(item.typeId, total);
		} else materialTotals.set(item.typeId, (materialTotals.get(item.typeId) ?? 0) + item.quantity);
	}

	const formulaNames = new Map(dataset?.reactions.map((r) => [r.blueprintTypeId, r.formulaName]));
	const typeName = (typeId: number) => dataset?.types[typeId]?.name ?? `Type ${typeId}`;
	const formulas: InventoryFormulaView[] = [...formulaTotals]
		.map(([blueprintTypeId, total]) => ({
			blueprintTypeId,
			name: formulaNames.get(blueprintTypeId) ?? typeName(blueprintTypeId),
			count: total.count,
			places: [...total.places].sort()
		}))
		.sort((a, b) => a.name.localeCompare(b.name));

	let totalValue = 0;
	for (const [typeId, quantity] of materialTotals) {
		const role = dataset && inventoryRole(dataset, typeId);
		if (!role || role === 'formula') continue;
		const unitValue = ctx ? stockUnitValue(ctx, typeId) : null;
		const value = unitValue === null ? null : unitValue * quantity;
		if (value !== null) totalValue += value;
		const lots = paidByType?.get(typeId);
		const paid =
			lots && lots.remaining > 0
				? { unitCost: lots.cost / lots.remaining, covered: Math.min(lots.remaining, quantity) }
				: null;
		materials[role].push({ typeId, name: typeName(typeId), quantity, unitValue, value, paid });
	}
	for (const role of MATERIAL_ROLES) materials[role].sort((a, b) => a.name.localeCompare(b.name));
	const empty = formulas.length === 0 && MATERIAL_ROLES.every((r) => materials[r].length === 0);
	return { formulas, materials, totalValue, showPaid, empty: empty ? 'no_selection' : null };
}

/**
 * `/account/inventory` page data: each connection with Inventory on (stale runs settled) with its
 * places, and "What you have" valued with `stockUnitValue` (`ctx` null: names and quantities only).
 */
export async function inventoryPage(
	env: Env,
	userId: string,
	ctx: CalcContext | null,
	now = Date.now()
): Promise<InventoryPageData> {
	const db = getCoreDb(env.DB);
	const [listed, dataset] = await Promise.all([
		listSources(env, userId, now),
		ctx ? ctx.dataset : getDataset(env)
	]);
	const sources = listed.filter((s) => s.inventoryEnabled);
	const enabled = and(eq(inventorySources.userId, userId), eq(inventorySources.inventoryEnabled, true));
	const [locationRows, itemRows, selectionRows] =
		sources.length === 0
			? [[], [], []]
			: await Promise.all([
					db
						.select({
							sourceId: inventoryLocations.sourceId,
							locationId: inventoryLocations.locationId,
							kind: inventoryLocations.kind,
							name: inventoryLocations.name,
							systemName: systems.name
						})
						.from(inventoryLocations)
						.innerJoin(inventorySources, eq(inventorySources.sourceId, inventoryLocations.sourceId))
						.leftJoin(systems, eq(systems.systemId, inventoryLocations.systemId))
						.where(enabled),
					db
						.select({
							sourceId: inventoryItems.sourceId,
							locationId: inventoryItems.locationId,
							bucket: inventoryItems.bucket,
							typeId: inventoryItems.typeId,
							quantity: inventoryItems.quantity
						})
						.from(inventoryItems)
						.innerJoin(inventorySources, eq(inventorySources.sourceId, inventoryItems.sourceId))
						.where(enabled),
					db
						.select({
							sourceId: inventorySelection.sourceId,
							locationId: inventorySelection.locationId,
							bucket: inventorySelection.bucket
						})
						.from(inventorySelection)
						.innerJoin(inventorySources, eq(inventorySources.sourceId, inventorySelection.sourceId))
						.where(enabled)
				]);
	const items = itemRows.filter((i): i is StoredItem => isInventoryBucket(i.bucket));
	const selected = new Set(selectionRows.map((s) => `${s.sourceId}:${placeKey(s)}`));
	const locations = new Map(locationRows.map((l) => [`${l.sourceId}:${l.locationId}`, l]));

	const places = new Map(
		sources.map((s) => [
			s.sourceId,
			sourcePlaces(
				s,
				items.filter((i) => i.sourceId === s.sourceId),
				selected,
				locations,
				dataset
			)
		])
	);
	const views: InventorySourcePlacesView[] = sources.map((s) => ({
		sourceId: s.sourceId,
		kind: s.kind as InventorySourceKind,
		ownerName: s.ownerName,
		characterName: s.characterName,
		status: s.status as InventorySourceStatus,
		lastSyncedAt: s.lastSyncedAt,
		places: places.get(s.sourceId) ?? []
	}));

	// Profit tracking: remaining FIFO lots per type.
	const { results: lotRows } = await env.DB.prepare(
		`SELECT type_id, SUM(remaining) AS remaining, SUM(remaining * unit_cost) AS cost
		FROM ledger_lots WHERE user_id = ? AND remaining > 0 AND ${trackedRef('ledger_lots', 'origin_ref')} GROUP BY type_id`
	)
		.bind(userId)
		.all<{ type_id: number; remaining: number; cost: number }>();
	const paidByType: PaidByType | null =
		lotRows.length === 0
			? null
			: new Map(lotRows.map((r) => [r.type_id, { remaining: r.remaining, cost: r.cost }]));

	return {
		sources: views,
		summary: summarize(sources, places, items, selected, ctx, dataset, paidByType),
		refreshing: sources.some((s) => s.status === 'running' || s.status === 'pending')
	};
}
