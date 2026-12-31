/**
 * Which corporation wallet divisions and which streams of a connection count for Profit tracking. Each
 * rule is here twice, for a loaded row and for a query; `tracking-streams.test.ts` holds both to the
 * same cases.
 */

/** Every wallet division of a corporation. */
export const WALLET_DIVISIONS = [1, 2, 3, 4, 5, 6, 7];

/**
 * The wallet divisions a corporation connection counts: `wallet_divisions_json` (`[1,3]`), null or
 * unreadable = every division.
 */
export function countedDivisions(json: string | null): number[] {
	if (json === null) return WALLET_DIVISIONS;
	try {
		const parsed: unknown = JSON.parse(json);
		return Array.isArray(parsed) ? WALLET_DIVISIONS.filter((d) => parsed.includes(d)) : WALLET_DIVISIONS;
	} catch {
		return WALLET_DIVISIONS;
	}
}

/**
 * {@link countedDivisions} as an SQL condition: `source` (alias of `inventory_sources`) counts `division`.
 * The `+` drops the column's affinity: a stored `"1"` is no division, as in the row rule.
 */
export const countedDivisionSql = (source: string, division: string): string => {
	const json = `${source}.wallet_divisions_json`;
	return `NOT (CASE WHEN json_valid(${json}) THEN json_type(${json}) = 'array' ELSE 0 END
		AND +(${division}) NOT IN (SELECT value FROM json_each(CASE WHEN json_valid(${json}) THEN ${json} ELSE '[]' END)))`;
};

/**
 * The streams a connection counts: personal `jobs`, `transactions`, `journal`, `orders`, `contracts`;
 * corporation `jobs`, `orders`, `contracts` plus `transactions:<n>` and `journal:<n>` per counted wallet
 * division n. Not among them: `blueprints`, read only while manufacturing jobs wait for their
 * blueprint's ME, the expiry rows `divisions` and `affiliations`, and rows of divisions no longer counted.
 */
export function countedStreams(kind: string, walletDivisionsJson: string | null): string[] {
	if (kind !== 'corporation') return ['jobs', 'transactions', 'journal', 'orders', 'contracts'];
	return [
		'jobs',
		'orders',
		'contracts',
		...countedDivisions(walletDivisionsJson).flatMap((n) => [`transactions:${n}`, `journal:${n}`])
	];
}

/** {@link countedStreams} as an SQL condition: `source` (alias of `inventory_sources`) counts `stream`. */
export const countedStreamSql = (source: string, stream: string): string =>
	`(${stream} IN ('jobs', 'orders', 'contracts')
		OR (${source}.kind <> 'corporation' AND ${stream} IN ('transactions', 'journal'))
		OR (${source}.kind = 'corporation' AND (${stream} GLOB 'transactions:[1-7]' OR ${stream} GLOB 'journal:[1-7]')
			AND ${countedDivisionSql(source, `CAST(substr(${stream}, instr(${stream}, ':') + 1) AS INTEGER)`)}))`;
