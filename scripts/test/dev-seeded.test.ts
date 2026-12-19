import { describe, expect, it } from 'vitest';
import webConfig from '../../apps/web/cloudflare.config.ts';
import { SEEDED_MODE, SEEDED_PERSIST } from '../dev-seeded.ts';

describe('dev:seeded', () => {
	it('points the UPDATER binding of the web config at the seeded updater, never the dev one', () => {
		const { worker } = webConfig({ isPreview: false, mode: SEEDED_MODE });
		expect(worker.env.UPDATER).toMatchObject({ worker: 'reactions-updater-seeded' });
	});

	it('serves the seeded state, not .wrangler/state', () => {
		expect(SEEDED_PERSIST).toBe('../../.wrangler/seeded');
	});
});
