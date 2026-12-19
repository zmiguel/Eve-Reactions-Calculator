import { beforeEach, describe, expect, it, vi } from 'vitest';
import { asEnv, fakeEnv } from '../../test/fakes';
import { NOW, insertUser, loadSde, putKv } from '../../test/fixtures';
import { insertItems, insertSource, selectBucket, selection, typesByRole } from '../../test/inventory';
import { clearDataMemo } from './data';
import { bucketLabel, getUserInventory, saveSelection } from './inventory';

const alpha = { characterId: 90000001, name: 'Alpha' };
const gamma = { characterId: 90000003, name: 'Gamma' };
const JITA = 60003760;
const STRUCTURE = 1035466617946;

beforeEach(() => {
	vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
	clearDataMemo();
});

async function accounts() {
	const env = fakeEnv();
	const sde = await loadSde();
	await putKv(env, sde);
	insertUser(env.DB, { userId: 'u1' }, [alpha]);
	insertUser(env.DB, { userId: 'u2' }, [gamma]);
	return { env, types: typesByRole(sde.dataset) };
}

describe('getUserInventory', () => {
	it('sums the selected buckets of ok/error sources and splits formulas from stock', async () => {
		const { env, types } = await accounts();
		const personal = insertSource(env.DB, {
			userId: 'u1',
			characterId: alpha.characterId,
			ownerName: 'Alpha'
		});
		const corp = insertSource(env.DB, {
			userId: 'u1',
			characterId: alpha.characterId,
			kind: 'corporation',
			ownerId: 98000001,
			ownerName: 'Seed Corp',
			status: 'error',
			lastSyncedAt: NOW - 7_200_000
		});
		const pending = insertSource(env.DB, {
			userId: 'u1',
			characterId: alpha.characterId,
			kind: 'corporation',
			ownerId: 98000002,
			status: 'running',
			syncStartedAt: NOW
		});
		insertItems(env.DB, personal, JITA, 'hangar', { [types.formula]: 2, [types.fuel]: 100, [types.raw]: 5 });
		insertItems(env.DB, personal, JITA, 'deliveries', { [types.raw]: 1000 });
		insertItems(env.DB, personal, STRUCTURE, 'hangar', { [types.raw]: 7, [types.product]: 3 });
		// Formulas installed in reaction jobs count as formulas when selected.
		insertItems(env.DB, personal, STRUCTURE, 'jobs', { [types.formula]: 1 });
		insertItems(env.DB, personal, JITA, 'jobs', { [types.formula]: 5 });
		insertItems(env.DB, corp, STRUCTURE, 'div2', { [types.fuel]: 40, [types.formula]: 1 });
		insertItems(env.DB, corp, STRUCTURE, 'div3', { [types.intermediate]: 9 });
		insertItems(env.DB, pending, JITA, 'hangar', { [types.intermediate]: 500 });
		selectBucket(env.DB, personal, JITA, 'hangar');
		selectBucket(env.DB, personal, STRUCTURE, 'hangar');
		selectBucket(env.DB, personal, STRUCTURE, 'jobs');
		selectBucket(env.DB, corp, STRUCTURE, 'div2');
		selectBucket(env.DB, pending, JITA, 'hangar');

		// Another account with the same owner and places: never counted.
		const other = insertSource(env.DB, { userId: 'u2', characterId: gamma.characterId });
		insertItems(env.DB, other, JITA, 'hangar', { [types.fuel]: 1_000_000, [types.formula]: 50 });
		selectBucket(env.DB, other, JITA, 'hangar');

		const inventory = await getUserInventory(asEnv(env), 'u1');
		expect(inventory.formulas).toEqual({ [types.formula]: 4 });
		expect(inventory.stock).toEqual({ [types.fuel]: 140, [types.raw]: 12, [types.product]: 3 });
		expect(inventory.sources).toEqual([
			{
				sourceId: personal,
				ownerName: 'Alpha',
				kind: 'character',
				status: 'ok',
				lastSyncedAt: NOW - 3_600_000,
				dataAsOf: NOW - 4_000_000
			},
			{
				sourceId: corp,
				ownerName: 'Seed Corp',
				kind: 'corporation',
				status: 'error',
				lastSyncedAt: NOW - 7_200_000,
				dataAsOf: NOW - 4_000_000
			}
		]);
		expect(inventory.oldestSyncAt).toBe(NOW - 7_200_000);

		expect(await getUserInventory(asEnv(env), 'u3')).toEqual({
			stock: {},
			formulas: {},
			sources: [],
			oldestSyncAt: null
		});
	});

	it('leaves out connections with Inventory off; their data is kept', async () => {
		const { env, types } = await accounts();
		const on = insertSource(env.DB, { userId: 'u1', characterId: alpha.characterId, ownerName: 'Alpha' });
		const off = insertSource(env.DB, {
			userId: 'u1',
			characterId: alpha.characterId,
			kind: 'corporation',
			ownerId: 98000001,
			ownerName: 'Seed Corp',
			inventoryEnabled: false,
			trackingEnabled: true
		});
		insertItems(env.DB, on, JITA, 'hangar', { [types.raw]: 5 });
		insertItems(env.DB, off, JITA, 'hangar', { [types.raw]: 100, [types.formula]: 1 });
		selectBucket(env.DB, on, JITA, 'hangar');
		selectBucket(env.DB, off, JITA, 'hangar');

		const inventory = await getUserInventory(asEnv(env), 'u1');
		expect(inventory.stock).toEqual({ [types.raw]: 5 });
		expect(inventory.formulas).toEqual({});
		expect(inventory.sources.map((s) => s.sourceId)).toEqual([on]);
		expect(env.DB.rows('SELECT quantity FROM inventory_items WHERE source_id = ?', off)).toHaveLength(2);
	});
});

describe('saveSelection', () => {
	it('replaces the selection with buckets of the source only', async () => {
		const { env, types } = await accounts();
		const source = insertSource(env.DB, { userId: 'u1', characterId: alpha.characterId });
		const other = insertSource(env.DB, { userId: 'u2', characterId: gamma.characterId });
		insertItems(env.DB, source, JITA, 'hangar', { [types.raw]: 1 });
		insertItems(env.DB, source, JITA, 'deliveries', { [types.raw]: 1 });
		insertItems(env.DB, other, STRUCTURE, 'hangar', { [types.raw]: 1 });
		// A selected bucket whose items are gone stays selectable.
		selectBucket(env.DB, source, STRUCTURE, 'div1');
		const e = asEnv(env);

		expect(
			await saveSelection(e, 'u1', source, { places: [{ locationId: JITA, bucket: 'deliveries' }] })
		).toBe('saved');
		expect(selection(env.DB, source)).toEqual([`${JITA}:deliveries`]);

		expect(
			await saveSelection(e, 'u1', source, { places: [{ locationId: STRUCTURE, bucket: 'hangar' }] })
		).toBe('invalid');
		expect(await saveSelection(e, 'u1', source, { places: [{ locationId: JITA, bucket: 'div1' }] })).toBe(
			'invalid'
		);
		expect(selection(env.DB, source)).toEqual([`${JITA}:deliveries`]);

		expect(await saveSelection(e, 'u1', source, { mode: 'all' })).toBe('saved');
		expect(selection(env.DB, source)).toEqual([`${JITA}:deliveries`, `${JITA}:hangar`]);
		expect(await saveSelection(e, 'u1', source, { mode: 'none' })).toBe('saved');
		expect(selection(env.DB, source)).toEqual([]);

		expect(await saveSelection(e, 'u1', other, { mode: 'all' })).toBe('missing');
		expect(selection(env.DB, other)).toEqual([]);
	});

	it('keeps a selected bucket without items selectable', async () => {
		const { env } = await accounts();
		const source = insertSource(env.DB, { userId: 'u1', characterId: alpha.characterId });
		selectBucket(env.DB, source, STRUCTURE, 'hangar');
		expect(
			await saveSelection(asEnv(env), 'u1', source, { places: [{ locationId: STRUCTURE, bucket: 'hangar' }] })
		).toBe('saved');
		expect(selection(env.DB, source)).toEqual([`${STRUCTURE}:hangar`]);
	});

	it('writes selections larger than one insert chunk', async () => {
		const { env } = await accounts();
		const source = insertSource(env.DB, { userId: 'u1', characterId: alpha.characterId });
		for (let i = 0; i < 40; i++) insertItems(env.DB, source, JITA + i, 'hangar', { 34: 1 });
		expect(await saveSelection(asEnv(env), 'u1', source, { mode: 'all' })).toBe('saved');
		expect(selection(env.DB, source)).toHaveLength(40);
	});
});

describe('bucketLabel', () => {
	it('names hangars, deliveries, industry jobs and divisions with the "Division N" fallback', () => {
		const names = { '2': 'Moon goo' };
		expect(bucketLabel('hangar', names)).toBe('Hangar');
		expect(bucketLabel('deliveries', names)).toBe('Deliveries');
		expect(bucketLabel('jobs', names)).toBe('Industry jobs');
		expect(bucketLabel('div2', names)).toBe('Moon goo');
		expect(bucketLabel('div7', names)).toBe('Division 7');
	});
});
