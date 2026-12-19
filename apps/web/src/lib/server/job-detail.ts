import {
	getCoreDb,
	ledgerLots,
	ledgerPrices,
	ledgerUses,
	priceCorrections,
	trackedJobs
} from '@reactions/db';
import {
	DEFAULT_CONSTANTS,
	isMaterialBlueprint,
	jobMaterialBonus,
	manufacturingNames,
	resolveFacility,
	type TrackingSettings
} from '@reactions/engine';
import { and, asc, eq, inArray, like, sql } from 'drizzle-orm';
import type {
	JobDetail,
	JobDetailData,
	JobInputLot,
	JobInputView,
	JobLink,
	JobManufacturingUse,
	JobMaterialBonusView,
	JobOutputDetail,
	JobSaleView
} from '#lib/jobs/types.js';
import { facilityEve } from './facilities.ts';
import {
	NOTE,
	SQL,
	formulaOf,
	rowContext,
	toRow,
	typeName,
	type JobSqlRow,
	type JobsLocals,
	type ManufacturingSqlRow,
	type RowContext
} from './jobs.ts';
import { isPositiveId, refId, trackedRef } from './ledger-item.ts';
import { correctionRef } from './price-corrections.ts';
import { resolveProfiles } from './profiles.ts';
import { getTrackingSettings } from './tracking-settings.ts';

/**
 * The reaction material bonus of job `j` as the ledger computes it: the facility as EVE tells it with
 * the user's facility settings filling in, else the account reactor profile's ME rig (the profile of
 * the formula's reactor). Null without the dataset or a known product.
 */
async function materialBonusView(
	env: Env,
	locals: JobsLocals,
	c: RowContext,
	j: JobSqlRow,
	settings: TrackingSettings['facilities']
): Promise<JobMaterialBonusView | null> {
	const reaction = c.dataset?.reactions.find((r) => r.blueprintTypeId === j.blueprint_type_id);
	const productTypeId = reaction?.product.typeId ?? j.product_type_id;
	if (!c.dataset || productTypeId === null) return null;
	const place = c.facilities.get(j.facility_id);
	const facility = resolveFacility(facilityEve(place), settings[String(j.facility_id)]);
	const profiles = c.ctx?.profiles ?? (await resolveProfiles(env, locals.settings, new Set())).profiles;
	const profile = profiles[reaction?.reactor ?? 'composite'];
	const bonus = jobMaterialBonus(
		c.dataset.industry,
		productTypeId,
		facility,
		{
			structure: profile.structure,
			meRig: profile.meRig,
			teRig: profile.teRig,
			reactionsSkill: profile.reactionsSkill,
			securityBand: profile.securityBand
		},
		DEFAULT_CONSTANTS
	);
	return {
		facility: place?.name ?? 'Unknown structure',
		band: facility.band,
		source: bonus.source,
		reactorSettingsSystem: place?.systemId != null && place.systemId === profile.systemId,
		parts: bonus.parts.map(({ kind, name, reduction }) => ({ kind, name, reduction })),
		profileRig: bonus.profileRig && {
			...bonus.profileRig,
			// The engine's rule: the facility's band, unless unknown or highsec (no reaction band there).
			band: facility.band === null || facility.band === 'highsec' ? profile.securityBand : facility.band
		},
		reduction: 1 - bonus.multiplier
	};
}

/**
 * The job page: the job (a tracking-on connection's job of the signed-in user, else null),
 * its inputs with the lots they came from, where its output went, and the jobs before and after it.
 */
export async function jobDetailPage(
	env: Env,
	locals: JobsLocals,
	jobId: number,
	now = Date.now()
): Promise<JobDetailData | null> {
	if (!isPositiveId(jobId)) return null;
	const userId = locals.user.userId;
	const db = env.DB;
	const jobRef = `job:${jobId}`;
	const [[jobRes, stateRes, manufacturingRes], c, tracking] = await Promise.all([
		db.batch([
			db.prepare(SQL.jobs).bind(userId, null, null, null, jobId, 1),
			db.prepare(SQL.state).bind(userId),
			db.prepare(SQL.manufacturing).bind(userId, jobRef)
		]),
		rowContext(env, locals, now),
		getTrackingSettings(env, userId)
	]);
	const raw = (jobRes.results as unknown as JobSqlRow[])[0];
	if (!raw) return null;
	// A manufacturing job has a page only when it built fuel blocks.
	const fuelBlock = raw.activity_id === 1;
	if (fuelBlock && !(c.dataset && isMaterialBlueprint(c.dataset, raw.blueprint_type_id))) return null;
	const state = stateRes.results[0] as { rebuilt_at: number | null; dirty: number } | undefined;
	const row = toRow(raw, c);
	const orm = getCoreDb(env.DB);

	const [inputRows, outputRows, corrections] = await Promise.all([
		orm
			.select({
				lotId: ledgerLots.lotId,
				typeId: ledgerLots.typeId,
				acquiredAt: ledgerLots.acquiredAt,
				origin: ledgerLots.origin,
				originRef: ledgerLots.originRef,
				priceSource: ledgerLots.priceSource,
				quantity: ledgerUses.quantity,
				unitCost: ledgerUses.unitCost
			})
			.from(ledgerUses)
			.innerJoin(
				ledgerLots,
				and(eq(ledgerLots.userId, ledgerUses.userId), eq(ledgerLots.lotId, ledgerUses.lotId))
			)
			.where(
				and(
					eq(ledgerUses.userId, userId),
					eq(ledgerUses.useKind, 'job'),
					eq(ledgerUses.useRef, jobRef),
					trackedRef(userId, ledgerLots.originRef)
				)
			)
			.orderBy(asc(ledgerLots.acquiredAt), asc(ledgerLots.lotId)),
		orm
			.select({
				kind: ledgerUses.useKind,
				ref: ledgerUses.useRef,
				quantity: ledgerUses.quantity,
				saleAt: ledgerPrices.at,
				saleUnitPrice: ledgerPrices.unitPrice
			})
			.from(ledgerUses)
			.innerJoin(
				ledgerLots,
				and(eq(ledgerLots.userId, ledgerUses.userId), eq(ledgerLots.lotId, ledgerUses.lotId))
			)
			.leftJoin(
				ledgerPrices,
				and(
					eq(ledgerUses.useKind, 'sale'),
					eq(ledgerPrices.userId, ledgerUses.userId),
					eq(ledgerPrices.ref, ledgerUses.useRef),
					eq(ledgerPrices.typeId, ledgerLots.typeId),
					eq(ledgerPrices.incoming, false)
				)
			)
			.where(
				and(
					eq(ledgerUses.userId, userId),
					eq(ledgerLots.origin, 'job'),
					eq(ledgerLots.originRef, jobRef),
					inArray(ledgerUses.useKind, ['job', 'sale']),
					trackedRef(userId, ledgerUses.useRef)
				)
			)
			.orderBy(asc(ledgerUses.useRef)),
		orm
			.select({ ref: priceCorrections.targetRef, note: priceCorrections.note })
			.from(priceCorrections)
			.where(
				and(
					eq(priceCorrections.userId, userId),
					eq(priceCorrections.targetKind, 'job_input'),
					like(priceCorrections.targetRef, `job:${jobId}:%`)
				)
			)
	]);
	const correctionNotes = new Map(corrections.map((c) => [c.ref, c.note]));

	// Formulas of the jobs before (made an input lot) and after (used the output).
	const linkedIds = new Set<number>();
	for (const l of inputRows) {
		const maker = l.origin === 'job' ? refId(l.originRef, 'job:') : null;
		if (maker !== null) linkedIds.add(maker);
	}
	for (const u of outputRows) {
		const user = u.kind === 'job' ? refId(u.ref, 'job:') : null;
		if (user !== null) linkedIds.add(user);
	}
	const linkedJobs = linkedIds.size
		? await orm
				.select({
					jobId: trackedJobs.jobId,
					activityId: trackedJobs.activityId,
					blueprintTypeId: trackedJobs.blueprintTypeId,
					startDate: trackedJobs.startDate
				})
				.from(trackedJobs)
				.where(
					and(
						eq(trackedJobs.userId, userId),
						inArray(trackedJobs.activityId, [1, 9, 11]),
						sql`${trackedJobs.jobId} IN (SELECT value FROM json_each(${JSON.stringify([...linkedIds])}))`
					)
				)
		: [];
	// Reaction jobs and fuel block jobs (the manufacturing jobs whose batches reach a reaction job).
	const linked = new Map(
		linkedJobs
			.filter((j) => j.activityId !== 1 || (c.dataset && isMaterialBlueprint(c.dataset, j.blueprintTypeId)))
			.map((j) => [j.jobId, j])
	);
	const link = (id: number, quantity: number): JobLink | null => {
		const job = linked.get(id);
		return job === undefined
			? null
			: { jobId: id, formula: formulaOf(c.dataset, job.blueprintTypeId), startDate: job.startDate, quantity };
	};

	// Inputs in formula (or blueprint) order, then anything else the job took.
	const reaction = fuelBlock
		? undefined
		: c.dataset?.reactions.find((r) => r.blueprintTypeId === raw.blueprint_type_id);
	const blueprint = fuelBlock
		? c.dataset?.manufacturing?.find((b) => b.blueprintTypeId === raw.blueprint_type_id)
		: undefined;
	const order = new Map((reaction ?? blueprint)?.materials.map((m, i) => [m.typeId, i]) ?? []);
	const inputs = new Map<number, JobInputView>();
	const from = new Map<number, JobLink>();
	for (const l of inputRows) {
		const maker = l.origin === 'job' ? refId(l.originRef, 'job:') : null;
		const madeBy = maker === null ? null : link(maker, l.quantity);
		if (madeBy) {
			const known = from.get(madeBy.jobId);
			if (known) known.quantity += l.quantity;
			else from.set(madeBy.jobId, { ...madeBy });
		}
		const fallback =
			(l.origin === 'market' || l.origin === 'correction') && refId(l.originRef, 'job:') === jobId;
		const ref = fallback ? correctionRef({ kind: 'job_input', jobId, typeId: l.typeId }) : null;
		const corrected = fallback && l.origin === 'correction';
		const lot: JobInputLot = {
			lotId: l.lotId,
			acquiredAt: l.acquiredAt,
			origin: l.origin,
			priceSource: l.priceSource,
			quantity: l.quantity,
			unitCost: l.unitCost,
			cost: l.quantity * l.unitCost,
			madeBy,
			correctionRef: ref,
			corrected,
			correctionNote: corrected && ref !== null ? (correctionNotes.get(ref) ?? null) : null
		};
		const input = inputs.get(l.typeId);
		if (input) {
			input.quantity += lot.quantity;
			input.cost += lot.cost;
			input.lots.push(lot);
		} else {
			inputs.set(l.typeId, {
				typeId: l.typeId,
				name: typeName(c.dataset, l.typeId),
				quantity: lot.quantity,
				cost: lot.cost,
				lots: [lot]
			});
		}
	}
	const sales = new Map<string, JobSaleView>();
	const to = new Map<number, JobLink>();
	for (const u of outputRows) {
		if (u.kind === 'job') {
			const used = refId(u.ref, 'job:');
			const next = used === null ? null : link(used, u.quantity);
			if (!next) continue;
			const known = to.get(next.jobId);
			if (known) known.quantity += u.quantity;
			else to.set(next.jobId, next);
		} else {
			const sale = sales.get(u.ref);
			if (sale) sale.quantity += u.quantity;
			else
				sales.set(u.ref, {
					ref: u.ref,
					kind: u.ref.startsWith('contract:') ? 'contract' : 'market',
					at: u.saleAt,
					quantity: u.quantity,
					netUnitValue: u.saleUnitPrice
				});
		}
	}
	const usedBy = [...to.values()].sort((a, b) => a.jobId - b.jobId);
	const basis = tracking.manufacturingUse === 'zero' ? 'cost' : 'buy_value';
	const manufacturing = (manufacturingRes.results as unknown as ManufacturingSqlRow[]).map(
		(m): JobManufacturingUse => {
			const names = manufacturingNames(c.dataset, m.blueprint_type_id);
			const productTypeId = names.productTypeId ?? m.product_type_id;
			return {
				jobId: m.job_id,
				product:
					productTypeId === null
						? null
						: { typeId: productTypeId, name: names.product ?? typeName(c.dataset, productTypeId) },
				at: m.start_date,
				quantity: m.quantity,
				unitValue: m.quantity > 0 ? m.value / m.quantity : 0,
				basis
			};
		}
	);

	let output: JobOutputDetail | null = null;
	if (row.output) {
		const unitValueNow = c.value(row.output.typeId);
		output = {
			...row.output,
			sales: [...sales.values()].sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || a.ref.localeCompare(b.ref)),
			usedBy,
			manufacturing,
			unitValueNow,
			unsoldValueNow: unitValueNow === null ? null : unitValueNow * row.output.unsoldQty
		};
	}
	const made = reaction
		? { typeId: reaction.product.typeId, quantity: reaction.product.quantity }
		: blueprint
			? { typeId: blueprint.productTypeId, quantity: blueprint.productQuantity }
			: null;
	const productTypeId = raw.product_type_id ?? made?.typeId ?? null;
	// A running job with current results: its unit cost and expected profit for the output it will make
	// (a fuel block job: its unit cost only, it makes no profit of its own).
	let running: Partial<Pick<JobDetail, 'unitCost' | 'expectedProfit' | 'expectedNote'>> &
		Pick<JobDetail, 'runningOutputQty'> = { runningOutputQty: null };
	if (row.status === 'running' && row.inputCost !== null && made) {
		const outputQty = raw.runs * made.quantity;
		const totalCost = row.inputCost + (row.jobCost ?? 0);
		const unitValueNow = fuelBlock ? null : c.value(made.typeId);
		running = {
			runningOutputQty: outputQty,
			unitCost: outputQty > 0 ? totalCost / outputQty : null,
			expectedProfit: unitValueNow === null ? null : outputQty * unitValueNow - totalCost,
			expectedNote: fuelBlock || unitValueNow !== null ? null : c.ctx ? NOTE.unvalued : NOTE.noMarket
		};
	}
	return {
		now,
		kind: fuelBlock ? 'fuel_block' : 'reaction',
		materialBonus: fuelBlock ? null : await materialBonusView(env, locals, c, raw, tracking.facilities),
		job: {
			...row,
			...running,
			realizedNote: row.status === 'running' ? NOTE.runningRealized : row.expectedNote,
			product:
				productTypeId === null ? null : { typeId: productTypeId, name: typeName(c.dataset, productTypeId) }
		},
		inputs: [...inputs.values()].sort(
			(a, b) =>
				(order.get(a.typeId) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.typeId) ?? Number.MAX_SAFE_INTEGER) ||
				a.typeId - b.typeId
		),
		output,
		chain: { from: [...from.values()].sort((a, b) => a.jobId - b.jobId), to: usedBy },
		rebuiltAt: state?.rebuilt_at ?? null,
		dirty: Boolean(state?.dirty)
	};
}
