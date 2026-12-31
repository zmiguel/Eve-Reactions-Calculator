import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { countedDivisions, countedDivisionSql, countedStreams, countedStreamSql } from '../src/index.ts';

const ALL = [1, 2, 3, 4, 5, 6, 7];
/** `wallet_divisions_json` and the divisions it counts. */
const CASES: [string | null, number[]][] = [
	[null, ALL],
	['[1,3]', [1, 3]],
	['[3,1,1]', [1, 3]],
	['[]', []],
	['["1",2,null]', [2]],
	['[8]', []],
	['{"1":true}', ALL],
	['1', ALL],
	['not json', ALL],
	['', ALL]
];
const STREAMS = [
	...['jobs', 'transactions', 'journal', 'orders', 'contracts', 'blueprints', 'divisions', 'affiliations'],
	...[0, ...ALL, 8, 11].flatMap((n) => [`transactions:${n}`, `journal:${n}`])
];

/** The `values` for which `condition` holds, with `s` a connection of `kind` and `json`. */
async function matching<T>(kind: string, json: string | null, values: T[], condition: string): Promise<T[]> {
	const { results } = await env.DB.prepare(
		`WITH s AS (SELECT ?1 AS kind, ?2 AS wallet_divisions_json)
		SELECT v.value FROM s, json_each(?3) v WHERE ${condition}`
	)
		.bind(kind, json, JSON.stringify(values))
		.all<{ value: T }>();
	return results.map((r) => r.value);
}

describe('counted wallet divisions and streams: the row and the SQL rule agree', () => {
	it.each(CASES)('%s', async (json, divisions) => {
		expect(countedDivisions(json)).toEqual(divisions);
		expect(await matching('corporation', json, ALL, countedDivisionSql('s', 'v.value'))).toEqual(divisions);
		for (const kind of ['character', 'corporation']) {
			const counted = await matching(kind, json, STREAMS, countedStreamSql('s', 'v.value'));
			expect(counted.sort()).toEqual(countedStreams(kind, json).sort());
		}
	});

	it('a personal connection has no division streams, a corporation one pair per counted division', () => {
		expect(countedStreams('character', '[1]')).toEqual([
			'jobs',
			'transactions',
			'journal',
			'orders',
			'contracts'
		]);
		expect(countedStreams('corporation', '[2]')).toEqual([
			'jobs',
			'orders',
			'contracts',
			'transactions:2',
			'journal:2'
		]);
	});
});
