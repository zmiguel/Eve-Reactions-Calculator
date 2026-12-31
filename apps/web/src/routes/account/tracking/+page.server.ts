import { TrackingSettings } from '@reactions/engine';
import { fail } from '@sveltejs/kit';
import { getDataset } from '#lib/server/data.js';
import { requireAccount } from '#lib/server/guards.js';
import { getAccessibleHubs } from '#lib/server/hubs.js';
import { TOO_MANY, throttled } from '#lib/server/ledger-actions.js';
import { rebuildNotice, requestLedgerRebuild } from '#lib/server/ledger-rebuild.js';
import {
	facilitySettingsFromForm,
	getTrackingSettings,
	listFacilities,
	listUnreadBlueprints,
	saveTrackingSettings,
	trackingSettingsPage,
	type TrackingSettingsPageData
} from '#lib/server/tracking-settings.js';
import { parseDecimal } from '#lib/settings/fields.js';
import type { Actions, PageServerLoad } from './$types';

/**
 * Stores `settings`, then rebuilds the ledger (or marks it for the next pass). Callers check
 * `throttled` first: the rebuild is updater work.
 */
async function saveAndRebuild(env: Env, userId: string, settings: TrackingSettings) {
	await saveTrackingSettings(env, userId, settings);
	const { rebuilt } = await requestLedgerRebuild(env, userId);
	return { notice: rebuildNotice('Saved.', rebuilt) };
}

export const load: PageServerLoad = async (event): Promise<TrackingSettingsPageData> => {
	const { env, user } = requireAccount(event);
	return trackingSettingsPage(env, user);
};

export const actions: Actions = {
	contracts: async (event) => {
		const { env, user } = requireAccount(event);
		const form = await event.request.formData();
		const current = await getTrackingSettings(env, user.userId);
		const parsed = TrackingSettings.safeParse({
			...current,
			contractRule: {
				hubId: String(form.get('hubId') ?? ''),
				basis: form.get('basis'),
				expectedPct: parseDecimal(String(form.get('expectedPct') ?? '')),
				tolerancePct: parseDecimal(String(form.get('tolerancePct') ?? ''))
			}
		});
		if (!parsed.success) {
			const rejected = new Set(parsed.error.issues.map((issue) => issue.path.at(-1)));
			return fail(400, {
				form: 'contracts' as const,
				error: 'Some values are invalid, so nothing was saved. Fix the highlighted fields.',
				errors: {
					expectedPct: rejected.has('expectedPct') ? 'Enter a number from 1 to 200.' : undefined,
					tolerancePct: rejected.has('tolerancePct') ? 'Enter a number from 0 to 50.' : undefined
				}
			});
		}
		const hubs = await getAccessibleHubs(env, user);
		if (!hubs.some((h) => h.hubId === parsed.data.contractRule.hubId)) {
			return fail(400, { form: 'contracts' as const, error: 'This market hub is not available to you.' });
		}
		if (await throttled(env, user.userId)) return fail(429, { form: 'contracts' as const, error: TOO_MANY });
		return { form: 'contracts' as const, ...(await saveAndRebuild(env, user.userId, parsed.data)) };
	},

	/**
	 * What EVE could not tell about the facilities of the user's tracked jobs: posted facilities are
	 * merged into the stored ones (see `facilitySettingsFromForm`).
	 */
	facilities: async (event) => {
		const { env, user } = requireAccount(event);
		const form = await event.request.formData();
		const [current, dataset] = await Promise.all([getTrackingSettings(env, user.userId), getDataset(env)]);
		const listed = await listFacilities(env, user.userId, dataset, current);
		const result = facilitySettingsFromForm(form, listed, current.facilities);
		if (!result.ok) return fail(400, { form: 'facilities' as const, error: result.error });
		const parsed = TrackingSettings.safeParse({ ...current, facilities: result.facilities });
		if (!parsed.success) {
			return fail(400, {
				form: 'facilities' as const,
				error: 'Pick a structure and rigs from the lists.'
			});
		}
		if (await throttled(env, user.userId)) return fail(429, { form: 'facilities' as const, error: TOO_MANY });
		return { form: 'facilities' as const, ...(await saveAndRebuild(env, user.userId, parsed.data)) };
	},

	/** The period the Overview and Jobs tabs open on: display only, no recalculation. */
	period: async (event) => {
		const { env, user } = requireAccount(event);
		const form = await event.request.formData();
		const current = await getTrackingSettings(env, user.userId);
		const parsed = TrackingSettings.safeParse({ ...current, defaultPeriod: form.get('defaultPeriod') });
		if (!parsed.success) return fail(400, { form: 'period' as const, error: 'Pick a period from the list.' });
		await saveTrackingSettings(env, user.userId, parsed.data);
		return { form: 'period' as const, notice: 'Saved.' };
	},

	/**
	 * How reaction output used by manufacturing jobs counts, and the ME assumed for blueprints that could
	 * not be read. Posted blueprints are merged into the stored ones; each must be one of the user's
	 * manufacturing jobs' without a read ME.
	 */
	manufacturing: async (event) => {
		const { env, user } = requireAccount(event);
		const form = await event.request.formData();
		const [current, blueprints] = await Promise.all([
			getTrackingSettings(env, user.userId),
			listUnreadBlueprints(env, user.userId)
		]);
		const knownBlueprints = new Set(blueprints.map((b) => b.blueprintTypeId));
		const blueprintMe: Record<string, number> = { ...current.blueprintMe };
		for (const [key, value] of form) {
			const blueprint = /^me-(.+)$/.exec(key)?.[1];
			if (blueprint === undefined) continue;
			if (!knownBlueprints.has(blueprint)) {
				return fail(400, {
					form: 'manufacturing' as const,
					error: 'That blueprint is not among your manufacturing jobs.'
				});
			}
			blueprintMe[blueprint] = value === '' ? NaN : Number(value);
		}
		const parsed = TrackingSettings.safeParse({
			...current,
			manufacturingUse: form.get('manufacturingUse') ?? current.manufacturingUse,
			blueprintMe
		});
		if (!parsed.success) {
			return fail(400, {
				form: 'manufacturing' as const,
				error: 'Pick how used output counts, and enter an ME from 0 to 10.'
			});
		}
		if (await throttled(env, user.userId))
			return fail(429, { form: 'manufacturing' as const, error: TOO_MANY });
		return { form: 'manufacturing' as const, ...(await saveAndRebuild(env, user.userId, parsed.data)) };
	}
};
