import { z } from 'zod';
import { PlannerStateSchema, type PlannerState } from './state';

/** localStorage: the plans kept in this browser, `[{ id, name, state }]`. */
export const PLANS_KEY = 'planner:plans:v1';
/** localStorage: id of the plan shown last. */
export const ACTIVE_KEY = 'planner:active';
/** localStorage: the one plan of releases before several plans; read once, then left alone. */
export const LEGACY_KEY = 'planner:v1';
export const MAX_PLAN_NAME = 60;
/** Plans one account may keep (the `/planner` load sends them all). */
export const MAX_ACCOUNT_PLANS = 20;
export const FIRST_PLAN_NAME = 'Plan 1';

export interface SavedPlan {
	id: string;
	name: string;
	state: PlannerState;
}

/** A plan saved to the account; saves carry the revision they are based on. */
export interface AccountPlan extends SavedPlan {
	revision: number;
}

export type PlanStorage = Pick<Storage, 'getItem' | 'setItem'>;

const SavedPlanSchema = z.object({ id: z.string().min(1), name: z.string(), state: PlannerStateSchema });

/** The stored list as is: entries this release cannot read are kept when others are written. */
function storedEntries(store: PlanStorage): unknown[] {
	try {
		const value: unknown = JSON.parse(store.getItem(PLANS_KEY) ?? '[]');
		return Array.isArray(value) ? value : [];
	} catch {
		return [];
	}
}

const isEntry = (entry: unknown, id: string) =>
	typeof entry === 'object' && entry !== null && 'id' in entry && entry.id === id;

/** This browser's plans; the single plan of older releases becomes the first one. */
export function loadPlans(store: PlanStorage | undefined): SavedPlan[] {
	try {
		if (!store) return [];
		if (store.getItem(PLANS_KEY) === null) {
			const legacy = PlannerStateSchema.safeParse(JSON.parse(store.getItem(LEGACY_KEY) ?? 'null'));
			if (!legacy.success) return [];
			const plan = { id: crypto.randomUUID(), name: FIRST_PLAN_NAME, state: legacy.data };
			storePlan(store, plan);
			return [plan];
		}
		return storedEntries(store).flatMap((entry) => {
			const parsed = SavedPlanSchema.safeParse(entry);
			return parsed.success ? [parsed.data] : [];
		});
	} catch {
		return [];
	}
}

/**
 * Adds or replaces one plan; the others are re-read first, so tabs editing different plans do not undo
 * each other. `false` when the browser refuses (storage full or disabled).
 */
export function storePlan(store: PlanStorage | undefined, { id, name, state }: SavedPlan): boolean {
	try {
		if (!store) return false;
		const entries = storedEntries(store);
		const index = entries.findIndex((entry) => isEntry(entry, id));
		entries.splice(index < 0 ? entries.length : index, 1, { id, name, state });
		store.setItem(PLANS_KEY, JSON.stringify(entries));
		return true;
	} catch {
		return false;
	}
}

export function dropPlan(store: PlanStorage | undefined, id: string): void {
	try {
		store?.setItem(PLANS_KEY, JSON.stringify(storedEntries(store).filter((entry) => !isEntry(entry, id))));
	} catch {
		// Storage is disabled: nothing was stored either.
	}
}

/** `base` when it is free, else `base` with the first free number from 2 ("Fuel" → "Fuel 2" → "Fuel 3"). */
export function freeName(base: string, taken: readonly string[]): string {
	if (!taken.includes(base)) return base;
	const root = base.replace(/ \d+$/, '').slice(0, MAX_PLAN_NAME - 5);
	let n = 2;
	while (taken.includes(`${root} ${n}`)) n++;
	return `${root} ${n}`;
}
