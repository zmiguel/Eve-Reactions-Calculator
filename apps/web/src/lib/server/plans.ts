import { getCoreDb, plannerPlans } from '@reactions/db';
import { and, asc, eq } from 'drizzle-orm';
import { MAX_ACCOUNT_PLANS, type AccountPlan } from '#lib/planner/plans.js';
import { decodeShare } from '#lib/planner/state.js';

type PlanRow = typeof plannerPlans.$inferSelect;
type Db = Pick<Env, 'DB'>;

/** `null` for a code this release cannot read (saves are checked, so only after a rollback). */
async function planOf(row: PlanRow): Promise<AccountPlan | null> {
	const shared = await decodeShare(row.code);
	return shared && { id: row.planId, name: row.name, state: shared.state, revision: row.revision };
}

/** The account's planner plans, oldest first. */
export async function listPlans(env: Db, userId: string): Promise<AccountPlan[]> {
	const rows = await getCoreDb(env.DB)
		.select()
		.from(plannerPlans)
		.where(eq(plannerPlans.userId, userId))
		.orderBy(asc(plannerPlans.createdAt), asc(plannerPlans.planId));
	return (await Promise.all(rows.map(planOf))).filter((p) => p !== null);
}

export interface PlanWrite {
	id: string;
	name: string;
	/** Share code of the state; the caller has checked that it decodes. */
	code: string;
	/** Revision this version is based on; `null` = a plan the account does not have yet. */
	revision: number | null;
}

export type PlanWriteResult =
	| { status: 'saved'; revision: number }
	| { status: 'conflict'; saved: AccountPlan | null }
	| { status: 'full' };

/**
 * Saves a plan unless the account's version is no longer the one it is based on. Repeating a save whose
 * answer was lost succeeds: the stored plan is then the one sent.
 */
export async function savePlan(
	env: Db,
	userId: string,
	plan: PlanWrite,
	now = Date.now()
): Promise<PlanWriteResult> {
	const db = getCoreDb(env.DB);
	const own = and(eq(plannerPlans.userId, userId), eq(plannerPlans.planId, plan.id));
	if (plan.revision === null) {
		const added = await env.DB.prepare(
			`INSERT INTO planner_plans (user_id, plan_id, name, code, revision, created_at)
			SELECT ?1, ?2, ?3, ?4, 1, ?5
			WHERE (SELECT COUNT(*) FROM planner_plans WHERE user_id = ?1) < ?6
			ON CONFLICT DO NOTHING`
		)
			.bind(userId, plan.id, plan.name, plan.code, now, MAX_ACCOUNT_PLANS)
			.run();
		if (added.meta.changes) return { status: 'saved', revision: 1 };
	} else {
		const revision = plan.revision + 1;
		const updated = await db
			.update(plannerPlans)
			.set({ name: plan.name, code: plan.code, revision })
			.where(and(own, eq(plannerPlans.revision, plan.revision)));
		if (updated.meta.changes) return { status: 'saved', revision };
	}
	const [row] = await db.select().from(plannerPlans).where(own);
	if (!row) return plan.revision === null ? { status: 'full' } : { status: 'conflict', saved: null };
	if (row.name === plan.name && row.code === plan.code) return { status: 'saved', revision: row.revision };
	return { status: 'conflict', saved: await planOf(row) };
}

export async function deletePlan(env: Db, userId: string, planId: string): Promise<void> {
	await getCoreDb(env.DB)
		.delete(plannerPlans)
		.where(and(eq(plannerPlans.userId, userId), eq(plannerPlans.planId, planId)));
}
