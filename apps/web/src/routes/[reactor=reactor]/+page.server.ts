import { listReactions, rankRows } from '@reactions/engine';
import { error } from '@sveltejs/kit';
import { formatIsk, formatRelative } from '#lib/format.js';
import { loadCalc } from '#lib/server/context.js';
import {
	MAX_HISTORY_DAYS,
	buildTierSections,
	dateBounds,
	isValidDateParam,
	summarizeSettings
} from '#lib/server/listing.js';
import { REACTOR_LABEL } from '#lib/site.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url, locals }) => {
	const reactor = params.reactor;
	const bounds = dateBounds(Date.now());
	const date = url.searchParams.get('date') || null;
	if (date !== null && !isValidDateParam(date, bounds)) {
		error(
			400,
			`Invalid date "${date}": use YYYY-MM-DD between ${bounds.min} and ${bounds.max} (last ${MAX_HISTORY_DAYS} days).`
		);
	}
	const page = { reactor, date, bounds, noindex: date !== null };
	const calc = await loadCalc(locals.env, locals, { date });
	if (!calc) return { ...page, listing: null };

	const { ctx, dataset, market, hubs } = calc;
	const rows = listReactions(ctx, { reactor });
	const profile = ctx.profiles[reactor];
	const warnings = [...calc.warnings];
	if (profile.costIndexMissing) warnings.push('COST_INDEX_MISSING');
	const pricesAge = formatRelative(market.snapshotAt, Date.now());
	const best = rankRows(rows)[0];
	const bestProfit = best?.best.totals.profitPerSlotDay ?? null;
	const label = REACTOR_LABEL[reactor];
	const description =
		`${label} reaction profits for EVE Online: ${rows.length} reactions priced ` +
		(date ? `as of ${date}.` : 'live.') +
		(bestProfit !== null ? ` Best: ${best.reaction.name} at ${formatIsk(bestProfit)} ISK/slot/day.` : '') +
		(date ? '' : ` Prices updated ${pricesAge}.`);
	return {
		...page,
		listing: {
			description,
			sections: buildTierSections(reactor, rows, dataset),
			settings: summarizeSettings(profile, hubs),
			warnings,
			approximate: ctx.inputPrices.approximate,
			pricesAsOf: date ?? market.snapshotAt,
			pricesAge
		}
	};
};
