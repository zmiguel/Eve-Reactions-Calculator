import { getCoreDb, users } from '@reactions/db';
import {
	DEFAULT_CONSTANTS,
	DEFAULT_SETTINGS,
	decodeSettings,
	encodeSettings,
	type Settings
} from '@reactions/engine';
import { fail, redirect, type Cookies } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { defaultTabsOf } from '#lib/components/listing/links.js';
import { forgetViews } from '#lib/server/cookies.js';
import { getDataset } from '#lib/server/data.js';
import { getAccessibleHubs } from '#lib/server/hubs.js';
import { throttled } from '#lib/server/ledger-actions.js';
import { markLedgerDirty, requestLedgerRebuild } from '#lib/server/ledger-rebuild.js';
import { hasTrackingConnection } from '#lib/server/profits-access.js';
import { persistSettings } from '#lib/server/settings.js';
import {
	normalizeSettings,
	parseSettingsForm,
	profilesInUse,
	referenceErrors,
	systemsFor
} from '#lib/server/settingsForm.js';
import {
	describePath,
	settingsChanges,
	type SettingsChange,
	type SystemSummary
} from '#lib/settings/fields.js';
import type { Actions, PageServerLoad } from './$types';

const NOTICES = ['saved', 'reset', 'imported'] as const;
type Notice = (typeof NOTICES)[number];

const INVALID_IMPORT = 'This share link is not valid (it may be truncated). Your settings were not changed.';

/**
 * Saves the settings; for an account with Profit tracking also recalculates its ledger, which uses the
 * account's fees and reactor profile. Over the account's rate limit the ledger is only marked dirty
 * (the next cron tick rebuilds it): saving never fails on it.
 */
async function saveSettings(locals: App.Locals, cookies: Cookies, settings: Settings) {
	const env = locals.env;
	const userId = locals.user?.userId ?? null;
	await persistSettings(env, cookies, userId, settings);
	// A new default view would stay hidden behind the views picked before.
	if (JSON.stringify(defaultTabsOf(locals.settings)) !== JSON.stringify(defaultTabsOf(settings)))
		forgetViews(cookies);
	if (!userId || !(await hasTrackingConnection(env, userId))) return;
	if (await throttled(env, userId)) await markLedgerDirty(env, userId);
	else await requestLedgerRebuild(env, userId);
}

/** Problems of imported settings as sentences, e.g. `Composite · System: Jita is a highsec system…`. */
function importProblems(errors: Record<string, string>): string[] {
	return Object.entries(errors).map(([path, message]) => {
		const { scope, label } = describePath(path);
		return `${scope} · ${label}: ${message}`;
	});
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const env = locals.env;
	const settings = locals.settings;
	const importCode = url.searchParams.get('import');
	const decoded = importCode ? await decodeSettings(importCode) : null;
	const imported = decoded ? normalizeSettings(decoded) : null;

	const [hubs, systems, dataset, account] = await Promise.all([
		getAccessibleHubs(env, locals.user),
		systemsFor(env, imported ? [settings, imported] : [settings]),
		getDataset(env),
		locals.user
			? getCoreDb(env.DB)
					.select({ updatedAt: users.settingsUpdatedAt })
					.from(users)
					.where(eq(users.userId, locals.user.userId))
					.then(([row]) => ({ updatedAt: row?.updatedAt ?? null }))
			: null
	]);

	let importPreview: { code: string; changes: SettingsChange[]; problems: string[] } | null = null;
	if (importCode && imported) {
		const names: Record<string, string> = Object.fromEntries(hubs.map((h) => [h.hubId, h.name]));
		for (const s of systems.values()) names[`system:${s.id}`] = s.name;
		const hubIds = new Set(hubs.map((h) => h.hubId));
		importPreview = {
			code: importCode,
			changes: settingsChanges(settings, imported, names),
			problems: importProblems(referenceErrors(imported, profilesInUse(imported), systems, hubIds))
		};
	}

	const notice = url.searchParams.get('notice');
	return {
		settings,
		hubs: hubs.map((h) => ({ hubId: h.hubId, name: h.name, private: h.private })),
		systems: Object.fromEntries(systems) as Record<number, SystemSummary>,
		constants: dataset?.constants ?? DEFAULT_CONSTANTS,
		account,
		shareCode: await encodeSettings(settings),
		notice: NOTICES.includes(notice as Notice) ? (notice as Notice) : null,
		importPreview,
		importInvalid: importCode !== null && imported === null ? INVALID_IMPORT : null
	};
};

export const actions: Actions = {
	save: async ({ request, locals, cookies }) => {
		const env = locals.env;
		const hubs = await getAccessibleHubs(env, locals.user);
		const result = await parseSettingsForm(
			env,
			await request.formData(),
			locals.settings,
			new Set(hubs.map((h) => h.hubId))
		);
		if (!result.ok) {
			const { errors, values, systemText } = result;
			return fail(400, { errors, values, systemText });
		}
		await saveSettings(locals, cookies, result.settings);
		redirect(303, '/settings?notice=saved');
	},

	reset: async ({ locals, cookies }) => {
		await saveSettings(locals, cookies, DEFAULT_SETTINGS);
		redirect(303, '/settings?notice=reset');
	},

	import: async ({ request, locals, cookies }) => {
		const env = locals.env;
		const code = (await request.formData()).get('code');
		const decoded = typeof code === 'string' ? await decodeSettings(code) : null;
		if (!decoded) return fail(400, { importError: INVALID_IMPORT });
		const settings = normalizeSettings(decoded);
		const [hubs, systems] = await Promise.all([
			getAccessibleHubs(env, locals.user),
			systemsFor(env, [settings])
		]);
		const problems = importProblems(
			referenceErrors(settings, profilesInUse(settings), systems, new Set(hubs.map((h) => h.hubId)))
		);
		if (problems.length > 0) {
			return fail(400, {
				importError: `These settings cannot be applied: ${problems.join('; ')}. Your settings were not changed.`
			});
		}
		await saveSettings(locals, cookies, settings);
		redirect(303, '/settings?notice=imported');
	}
};
