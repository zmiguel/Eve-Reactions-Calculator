import { runsPerCycleDetail, type CalcContext, type PlanInput, type PlanTarget } from '@reactions/engine';
import type { z } from 'zod';
import { dailyVolumes, hubDailyVolumes, productVolumes, volumeTypes } from '#lib/planner/plan.js';
import type { HubInfo } from '../hubs.ts';
import { getRegionVolumes } from '../planner.ts';
import { ApiError, invalidParam } from './http.ts';
import { MAX_PLAN_SLOTS, type PlanBody } from './schemas.ts';

type Body = z.output<typeof PlanBody>;

/**
 * Turns body targets, by slug or blueprint id, into engine targets (default 1 line). An unknown reaction
 * answers 404. A quantity needing more than `MAX_PLAN_SLOTS` full slots of its reaction answers 400, like
 * `lines`.
 */
export function resolveTargets(ctx: CalcContext, targets: Body['targets']): PlanTarget[] {
	const { dataset } = ctx;
	return targets.map((t, i) => {
		const reaction = dataset.reactions.find((r) =>
			t.slug === undefined ? r.blueprintTypeId === t.blueprintTypeId : r.slug === t.slug
		);
		if (!reaction) throw new ApiError(404, 'NOT_FOUND', `Unknown reaction "${t.slug ?? t.blueprintTypeId}".`);
		if (t.quantity !== undefined) {
			const { runs } = runsPerCycleDetail(
				reaction,
				ctx.profiles[reaction.reactor],
				ctx.settings.cycleDays,
				dataset.constants
			);
			const max = MAX_PLAN_SLOTS * runs * reaction.product.quantity;
			if (t.quantity > max) {
				throw invalidParam(`targets.${i}.quantity`, `Too big: expected number to be <=${max}`);
			}
		}
		const target: PlanTarget =
			t.quantity === undefined
				? { blueprintTypeId: reaction.blueprintTypeId, lines: t.lines ?? 1 }
				: { blueprintTypeId: reaction.blueprintTypeId, lines: 1, quantity: t.quantity };
		return t.auto ? { ...target, auto: true } : target;
	});
}

/**
 * Planner input of a `POST /plan` body: `dailyVolumes` are the 30-day average daily volumes from
 * `market_stats` in the region of each product's output hub and `inputDailyVolumes` those of each input
 * hub's region (as on `/planner`).
 */
export async function buildPlanInput(
	env: Pick<Env, 'DB'>,
	ctx: CalcContext,
	hubs: HubInfo[],
	body: Body
): Promise<PlanInput> {
	const targets = resolveTargets(ctx, body.targets);
	const regionOf = new Map(hubs.map((h) => [h.hubId, h.regionId]));
	const regionIds = Object.values(ctx.profiles).flatMap((p) =>
		[p.market.outputHub, p.market.inputHub].flatMap((hubId) => regionOf.get(hubId) ?? [])
	);
	const volumes = await getRegionVolumes(env, regionIds, volumeTypes(ctx.dataset));
	const regionHubs = hubs.map((h) => ({ hubId: h.hubId, regionId: h.regionId, regionName: null }));
	return {
		ctx,
		totalSlots: body.totalSlots,
		targets,
		buyInsteadOfBuild: body.buyInsteadOfBuild,
		stock: body.stock,
		ownedFormulas: body.ownedFormulas,
		dailyVolumes: dailyVolumes(
			productVolumes({ dataset: ctx.dataset, profiles: ctx.profiles, volumes, hubs: regionHubs })
		),
		inputDailyVolumes: hubDailyVolumes({ volumes, hubs: regionHubs }),
		shareSlots: body.shareSlots
	};
}
