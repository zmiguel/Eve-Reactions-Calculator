import { describe, expect, it } from 'vitest';
import { asEnv, fakeEnv } from '../../test/fakes';
import { insertTrackedFacility } from '../../test/facilities';
import { insertUser } from '../../test/fixtures';
import { facilityPlaces } from './facilities';

describe('facilityPlaces', () => {
	it('names the systems of more facilities than D1 binds parameters (101 systems)', async () => {
		const env = fakeEnv();
		insertUser(env.DB, { userId: 'u1' });
		const insertSystem = env.DB.sqlite.prepare('INSERT INTO systems VALUES (?, ?, 10000002, 0.9, ?)');
		for (let i = 0; i < 101; i++) {
			insertSystem.run(30000001 + i, `System ${i}`, 'highsec');
			insertTrackedFacility(env.DB, 'u1', { facilityId: 1_000_000 + i, systemId: 30000001 + i });
		}

		const places = await facilityPlaces(asEnv(env), 'u1');

		expect(places.size).toBe(101);
		expect(places.get(1_000_100)).toMatchObject({
			systemId: 30000101,
			systemName: 'System 100',
			band: 'highsec'
		});
		expect([...places.values()].every((p) => p.systemName !== null)).toBe(true);
	});
});
