import { ESI_FEATURES, parseScopes } from '@reactions/eve';
import { error, redirect } from '@sveltejs/kit';
import { OFFERED_FEATURES, parseFeatureList } from '#lib/account/features.js';
import { NOT_YOUR_CHARACTER, listCharacters } from '#lib/server/auth/accounts.js';
import { heldFeatures } from '#lib/server/auth/feature-change.js';
import { SSO_NOT_CONFIGURED, SSO_REDIRECT, ssoConfig, startSso } from '#lib/server/auth/sso.js';
import { requireAccount } from '#lib/server/guards.js';
import type { Actions, PageServerLoad } from './$types';

/** `/account/permissions/<characterId>`: the permissions form of the account page's dialog, as a page (no JS). */
export const load: PageServerLoad = async (event) => {
	const { env, user } = requireAccount(event);
	const characterId = Number(event.params.characterId);
	const character = (await listCharacters(env, user.userId)).find((c) => c.characterId === characterId);
	if (!character) error(404, NOT_YOUR_CHARACTER);
	return {
		character: {
			characterId: character.characterId,
			name: character.name,
			features: heldFeatures(character.scopes)
		},
		offeredFeatures: OFFERED_FEATURES
	};
};

export const actions: Actions = {
	/**
	 * `POST ?/save` (`features` values, comma-separated or repeated; none = no scopes) redirects to EVE SSO
	 * asking for exactly the scopes of those features for this character of the session account
	 * (`purpose=features`, back to `/account` with the permissions notice). A POST so the SvelteKit origin
	 * check keeps other sites from starting it: the login can drop scopes and switch off what they enabled.
	 */
	save: async (event) => {
		const { env, user } = requireAccount(event);
		const characterId = Number(event.params.characterId);
		if (!user.characters.some((c) => c.characterId === characterId)) error(404, NOT_YOUR_CHARACTER);
		const form = await event.request.formData();
		const features = parseFeatureList(
			form.getAll('features').filter((v): v is string => typeof v === 'string')
		);
		if (!features) error(400, 'Unknown feature.');

		const config = ssoConfig(env);
		if (!config) error(503, SSO_NOT_CONFIGURED);
		const scopes = parseScopes(features.flatMap((f) => ESI_FEATURES[f])).sort();
		redirect(
			303,
			await startSso(
				config,
				event.cookies,
				{ purpose: 'features', characterId, returnTo: '/account' },
				scopes
			),
			SSO_REDIRECT
		);
	}
};
