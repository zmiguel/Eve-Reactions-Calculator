import { isHttpError, type RequestEvent } from '@sveltejs/kit';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_ACCOUNT_PLANS } from '#lib/planner/plans.js';
import { emptyState, encodeShare } from '#lib/planner/state.js';
import { listPlans } from '#lib/server/plans.js';
import { asEnv, fakeEnv, type FakeEnv } from '../../../../test/fakes';
import { insertUser } from '../../../../test/fixtures';
import { DELETE, PUT } from './+server';

let env: FakeEnv;
beforeEach(() => {
	env = fakeEnv();
	insertUser(env.DB, { userId: 'u1' });
	insertUser(env.DB, { userId: 'u2' });
});

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const state = (slots: number) => ({ ...emptyState(), slots });

async function call(
	handler: typeof PUT | typeof DELETE,
	id: string,
	{ userId = 'u1' as string | null, body = undefined as unknown } = {}
): Promise<{ status: number; body: unknown }> {
	const event = {
		params: { id },
		request: new Request('https://reactions.coalition.space/planner/plans/x', {
			method: 'PUT',
			body: typeof body === 'string' ? body : JSON.stringify(body)
		}),
		locals: { env: asEnv(env), user: userId ? { userId } : null }
	} as unknown as RequestEvent;
	try {
		const response = (await (handler as (e: RequestEvent) => unknown)(event)) as Response;
		return { status: response.status, body: response.status === 204 ? null : await response.json() };
	} catch (e) {
		if (isHttpError(e)) return { status: e.status, body: e.body };
		throw e;
	}
}

const put = async (n: number, slots: number, revision: number | null, userId = 'u1', name = 'Mine') =>
	call(PUT, uuid(n), { userId, body: { name, code: await encodeShare(state(slots)), revision } });

describe('/planner/plans/[id]', () => {
	it('saves a new plan and later versions of it, for its account only', async () => {
		expect(await put(1, 20, null)).toEqual({ status: 200, body: { revision: 1 } });
		expect(await put(1, 30, 1, 'u1', ' Renamed ')).toEqual({ status: 200, body: { revision: 2 } });
		expect(await listPlans(asEnv(env), 'u1')).toEqual([
			{ id: uuid(1), name: 'Renamed', state: state(30), revision: 2 }
		]);
		expect(await listPlans(asEnv(env), 'u2')).toEqual([]);
		// The same id on another account is another plan.
		expect(await put(1, 99, 2, 'u2')).toEqual({ status: 409, body: { saved: null } });
		await call(DELETE, uuid(1), { userId: 'u2' });
		expect(await listPlans(asEnv(env), 'u1')).toHaveLength(1);
	});

	it('refuses a save based on an older revision and returns the stored plan', async () => {
		await put(1, 20, null);
		await put(1, 30, 1);
		const saved = { id: uuid(1), name: 'Mine', state: state(30), revision: 2 };
		expect(await put(1, 40, 1)).toEqual({ status: 409, body: { saved } });
		expect(await put(1, 40, null)).toEqual({ status: 409, body: { saved } });
		expect(await listPlans(asEnv(env), 'u1')).toEqual([saved]);
	});

	it('a repeated save (its answer was lost) succeeds', async () => {
		await put(1, 20, null);
		expect(await put(1, 20, null)).toEqual({ status: 200, body: { revision: 1 } });
		await put(1, 30, 1);
		expect(await put(1, 30, 1)).toEqual({ status: 200, body: { revision: 2 } });
	});

	it('deletes a plan; saving it afterwards is a conflict without a stored plan', async () => {
		await put(1, 20, null);
		expect((await call(DELETE, uuid(1))).status).toBe(204);
		expect((await call(DELETE, uuid(1))).status).toBe(204);
		expect(await put(1, 30, 1)).toEqual({ status: 409, body: { saved: null } });
		expect(await put(1, 30, null)).toEqual({ status: 200, body: { revision: 1 } });
	});

	it('keeps a limited number of plans per account', async () => {
		for (let n = 1; n <= MAX_ACCOUNT_PLANS; n++) expect((await put(n, n, null)).status).toBe(200);
		expect(await put(99, 5, null)).toMatchObject({ status: 403 });
		expect((await put(1, 50, 1)).status).toBe(200);
		expect((await put(99, 5, null, 'u2')).status).toBe(200);
		await call(DELETE, uuid(2));
		expect((await put(99, 5, null)).status).toBe(200);
	});

	it('refuses anonymous visitors, bad ids and invalid plans', async () => {
		const code = await encodeShare(state(20));
		const body = { name: 'Mine', code, revision: null };
		expect((await call(PUT, uuid(1), { userId: null, body })).status).toBe(401);
		expect((await call(DELETE, uuid(1), { userId: null })).status).toBe(401);
		expect((await call(PUT, 'mine', { body })).status).toBe(404);
		for (const bad of [
			'{not json',
			null,
			{ ...body, name: '  ' },
			{ ...body, name: 'x'.repeat(61) },
			{ ...body, code: 'garbage' },
			{ ...body, revision: 0 }
		])
			expect((await call(PUT, uuid(1), { body: bad })).status).toBe(400);
		expect(env.DB.rows('SELECT * FROM planner_plans')).toEqual([]);
	});
});
