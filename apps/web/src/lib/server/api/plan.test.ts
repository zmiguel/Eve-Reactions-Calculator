import { describe, expect, it } from 'vitest';
import { asEnv, fakeEnv } from '../../../test/fakes';
import { NOW, defaults, insertSystems, loadSde, putKv } from '../../../test/fixtures';
import { loadCalc } from '../context';
import { clearDataMemo } from '../data';
import { publicHubs } from './data';
import { buildPlanInput, resolveTargets } from './plan';
import { PlanBody } from './schemas';

describe('resolveTargets', () => {
	async function calcCtx() {
		clearDataMemo();
		const env = fakeEnv();
		insertSystems(env.DB);
		await putKv(env, await loadSde());
		return (await loadCalc(asEnv(env), { settings: defaults(), user: null }))!.ctx;
	}

	it('resolves slugs and blueprint ids, defaulting to one line', async () => {
		const ctx = await calcCtx();
		expect(
			resolveTargets(ctx, [
				{ slug: 'fullerides' },
				{ blueprintTypeId: 46205, lines: 3 },
				{ slug: 'crystalline-carbonide', quantity: 10_000 }
			])
		).toEqual([
			{ blueprintTypeId: 46209, lines: 1 },
			{ blueprintTypeId: 46205, lines: 3 },
			{ blueprintTypeId: 46205, lines: 1, quantity: 10_000 }
		]);
	});

	it('keeps the auto-fill mark and leaves unmarked targets without one', async () => {
		const ctx = await calcCtx();
		expect(
			resolveTargets(ctx, [
				{ slug: 'fullerides', auto: false },
				{ blueprintTypeId: 46205, lines: 3, auto: true },
				{ slug: 'crystalline-carbonide', quantity: 12_300, auto: true }
			])
		).toEqual([
			{ blueprintTypeId: 46209, lines: 1 },
			{ blueprintTypeId: 46205, lines: 3, auto: true },
			{ blueprintTypeId: 46205, lines: 1, quantity: 12_300, auto: true }
		]);
	});

	it('404s for an unknown reaction', async () => {
		const ctx = await calcCtx();
		expect(() => resolveTargets(ctx, [{ slug: 'nope' }])).toThrow(
			expect.objectContaining({ status: 404, code: 'NOT_FOUND', message: 'Unknown reaction "nope".' })
		);
	});
});

describe('buildPlanInput', () => {
	it("takes daily volumes from market_stats of each hub's region", async () => {
		clearDataMemo();
		const env = fakeEnv();
		insertSystems(env.DB);
		await putKv(env, await loadSde());
		const insert = env.DB.sqlite.prepare(
			`INSERT INTO market_stats (region_id, type_id, avg_daily_volume_30d, avg_price_5d, avg_price_30d, last_date, updated_at)
			VALUES (?, ?, ?, 1, 1, '2026-10-05', ?)`
		);
		insert.run(10000002, 16670, 1234, NOW);
		insert.run(10000043, 16671, 99, NOW); // Amarr's region
		insert.run(10000002, 34, 5, NOW); // a reaction input
		const settings = defaults();
		const hubs = await publicHubs(asEnv(env));
		const { ctx } = (await loadCalc(asEnv(env), { settings, user: null }))!;
		const body = PlanBody.parse({
			totalSlots: 20,
			targets: [{ slug: 'crystalline-carbonide' }],
			stock: { 34: 10 }
		});
		const input = await buildPlanInput(asEnv(env), ctx, hubs, body);
		expect(input).toMatchObject({
			totalSlots: 20,
			targets: [{ blueprintTypeId: 46205, lines: 1 }],
			buyInsteadOfBuild: [],
			stock: { 34: 10 },
			ownedFormulas: {}
		});
		// Only the regions the profiles trade in are read.
		expect(input.dailyVolumes).toEqual({ ...input.dailyVolumes, jita: { 34: 5, 16670: 1234 }, amarr: {} });
	});
});
