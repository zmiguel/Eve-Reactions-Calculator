import { error, type RequestEvent } from '@sveltejs/kit';
import { z } from 'zod';
import { MAX_ACCOUNT_PLANS, MAX_PLAN_NAME } from '#lib/planner/plans.js';
import { decodeShare } from '#lib/planner/state.js';
import { deletePlan, savePlan } from '#lib/server/plans.js';
import type { RequestHandler } from './$types';

const PlanId = z.uuid();
const PlanBody = z.object({
	name: z.string().trim().min(1).max(MAX_PLAN_NAME),
	/** The state as a share code: it fits the request size limit where the pasted lists would not. */
	code: z.string(),
	revision: z.number().int().positive().nullable()
});

function accountPlan({ locals, params }: Pick<RequestEvent, 'locals'> & { params: { id: string } }) {
	if (!locals.user) error(401, 'you are logged out (log in again in another tab, then try again)');
	const id = PlanId.safeParse(params.id);
	if (!id.success) error(404, 'Not Found');
	return { env: locals.env, userId: locals.user.userId, id: id.data };
}

/** Saves a plan to the account: `{ revision }`, or 409 `{ saved }` when another version is stored there. */
export const PUT: RequestHandler = async (event) => {
	const { env, userId, id } = accountPlan(event);
	const body = PlanBody.safeParse(await event.request.json().catch(() => null));
	if (!body.success || !(await decodeShare(body.data.code))) error(400, 'the plan is not valid');
	const result = await savePlan(env, userId, { id, ...body.data });
	if (result.status === 'full') {
		error(403, `an account keeps up to ${MAX_ACCOUNT_PLANS} plans, delete one first`);
	}
	if (result.status === 'conflict') return Response.json({ saved: result.saved }, { status: 409 });
	return Response.json({ revision: result.revision });
};

export const DELETE: RequestHandler = async (event) => {
	const { env, userId, id } = accountPlan(event);
	await deletePlan(env, userId, id);
	return new Response(null, { status: 204 });
};
