import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../../test/storage';
import {
	LEGACY_KEY,
	MAX_PLAN_NAME,
	PLANS_KEY,
	dropPlan,
	freeName,
	loadPlans,
	storePlan,
	type PlanStorage
} from './plans';
import { emptyState } from './state';

const plan = (id: string, slots = 11) => ({ id, name: `Plan ${id}`, state: { ...emptyState(), slots } });
const throwing: PlanStorage = {
	getItem: () => {
		throw new Error('SecurityError');
	},
	setItem: () => {
		throw new Error('SecurityError');
	}
};

describe('plans in localStorage', () => {
	it('adds, replaces and drops one plan at a time', () => {
		const storage = new MemoryStorage();
		expect(storePlan(storage, plan('a'))).toBe(true);
		storePlan(storage, plan('b'));
		storePlan(storage, plan('a', 50));
		expect(loadPlans(storage)).toEqual([plan('a', 50), plan('b')]);
		dropPlan(storage, 'a');
		expect(loadPlans(storage)).toEqual([plan('b')]);
	});

	it('takes the single plan of older releases once and leaves its entry alone', () => {
		const storage = new MemoryStorage();
		const legacy = { ...emptyState(), slots: 150 };
		storage.setItem(LEGACY_KEY, JSON.stringify(legacy));
		const [first] = loadPlans(storage);
		expect(first).toMatchObject({ name: 'Plan 1', state: legacy });
		expect(loadPlans(storage)).toEqual([first]);
		dropPlan(storage, first.id);
		expect(loadPlans(storage)).toEqual([]);
		expect(JSON.parse(storage.getItem(LEGACY_KEY)!)).toEqual(legacy);
	});

	it('skips entries it cannot read and keeps them when others are saved', () => {
		const storage = new MemoryStorage();
		const newer = { ...plan('x'), state: { v: 2 } };
		storage.setItem(PLANS_KEY, JSON.stringify([newer, plan('a')]));
		expect(loadPlans(storage)).toEqual([plan('a')]);
		storePlan(storage, plan('a', 20));
		expect(JSON.parse(storage.getItem(PLANS_KEY)!)).toEqual([newer, plan('a', 20)]);
	});

	it('has no plans without usable storage or with garbage, and reports refused writes', () => {
		expect(loadPlans(undefined)).toEqual([]);
		expect(loadPlans(throwing)).toEqual([]);
		for (const key of [PLANS_KEY, LEGACY_KEY]) {
			const storage = new MemoryStorage();
			storage.setItem(key, '{not json');
			expect(loadPlans(storage)).toEqual([]);
		}
		expect(storePlan(undefined, plan('a'))).toBe(false);
		expect(storePlan(throwing, plan('a'))).toBe(false);
		expect(() => dropPlan(throwing, 'a')).not.toThrow();
	});
});

describe('freeName', () => {
	it('numbers names that are taken, within the length limit', () => {
		expect(freeName('Fuel', [])).toBe('Fuel');
		expect(freeName('Fuel', ['Fuel'])).toBe('Fuel 2');
		expect(freeName('Fuel 2', ['Fuel', 'Fuel 2', 'Fuel 3'])).toBe('Fuel 4');
		const long = 'x'.repeat(MAX_PLAN_NAME);
		expect(freeName(long, [long]).length).toBeLessThanOrEqual(MAX_PLAN_NAME);
	});
});
