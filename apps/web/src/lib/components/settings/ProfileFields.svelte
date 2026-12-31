<script lang="ts">
	import {
		materialModifier,
		timeModifier,
		type ReactionConstants,
		type ReactorProfile,
		type SecurityBand
	} from '@reactions/engine';
	import { formatPct } from '#lib/format.js';
	import {
		BASIS_OPTIONS,
		INPUT_METHOD_OPTIONS,
		OUTPUT_METHOD_OPTIONS,
		RIG_OPTIONS,
		STRUCTURE_OPTIONS,
		type Option,
		type SystemSummary
	} from '#lib/settings/fields.js';
	import Section from '../account/Section.svelte';
	import NumberField from './NumberField.svelte';
	import SelectField from './SelectField.svelte';
	import SystemAutocomplete from './SystemAutocomplete.svelte';

	interface Props {
		/** Field-name prefix: `shared` or `reactors.<reactor>`. */
		prefix: string;
		profile: ReactorProfile;
		system: SystemSummary | null;
		systemText: string;
		hubs: { hubId: string; name: string; private: boolean }[];
		errors: Record<string, string>;
		constants: ReactionConstants;
		/** True once hydrated: dependent fields are then toggled by script instead of CSS. */
		enhanced: boolean;
	}

	let {
		prefix,
		profile = $bindable(),
		system = $bindable(),
		systemText = $bindable(),
		hubs,
		errors,
		constants,
		enhanced
	}: Props = $props();

	const SKILL_OPTIONS: Option[] = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), name: `Level ${n}` }));
	const ENGINE_BANDS: readonly string[] = ['lowsec', 'nullsec', 'wormhole'];
	const MARKET_SIDES = [
		{
			side: 'input',
			title: 'Buying inputs',
			hub: 'Input hub',
			method: 'Buy inputs with',
			methods: INPUT_METHOD_OPTIONS,
			price: 'Input price %'
		},
		{
			side: 'output',
			title: 'Selling outputs',
			hub: 'Output hub',
			method: 'Sell outputs with',
			methods: OUTPUT_METHOD_OPTIONS,
			price: 'Output price %'
		}
	] as const;
	const SHIPPING_SIDES = [
		{
			side: 'input',
			title: 'Ship inputs to the reactor',
			hint: 'Adds the freight from the input hub to your costs.'
		},
		{
			side: 'output',
			title: 'Ship outputs to the market',
			hint: 'Takes the freight to the output hub off your profit.'
		}
	] as const;

	const hubItems = $derived.by(() => {
		const items: Option[] = hubs.map((h) => ({
			value: h.hubId,
			name: h.private ? `${h.name} (private)` : h.name
		}));
		for (const side of [profile.market.inputHub, profile.market.inputFallbackHub, profile.market.outputHub]) {
			if (!items.some((i) => i.value === side)) items.push({ value: side, name: `${side} (unavailable)` });
		}
		return items;
	});

	// Live preview of the efficiency modifiers for the current form values (engine formulas).
	const preview = $derived.by(() => {
		const band = (
			ENGINE_BANDS.includes(system?.securityBand ?? '') ? system!.securityBand : 'lowsec'
		) as SecurityBand;
		const skill = Number(profile.reactionsSkill);
		const p = { ...profile, reactionsSkill: skill, securityBand: band };
		return {
			band,
			me: materialModifier(p, constants),
			te: Number.isInteger(skill) && skill >= 1 && skill <= 5 ? timeModifier(p, constants) : null
		};
	});

	const field = (name: string) => `${prefix}.${name}`;
	const err = (name: string) => errors[`${prefix}.${name}`];
	const uid = $props.id();
</script>

<!-- Laid out by the width of the settings form; the fields of a card by the width of that card. -->
<div class="grid gap-8 @7xl/form:grid-cols-[minmax(0,3fr)_minmax(0,4fr)]">
	<Section title="Facility" intro="Where your reactions run. This sets materials and time.">
		<div class="card @container">
			<div class="grid grid-cols-2 items-start gap-4 p-5 @min-[30rem]:grid-cols-3">
				<div class="col-span-2 @min-[30rem]:col-span-1">
					<SelectField
						name={field('structure')}
						label="Structure"
						items={STRUCTURE_OPTIONS}
						translate="no"
						bind:value={profile.structure}
						error={err('structure')}
					/>
				</div>
				<SelectField
					name={field('meRig')}
					label="ME rig"
					items={RIG_OPTIONS}
					bind:value={profile.meRig}
					error={err('meRig')}
				/>
				<SelectField
					name={field('teRig')}
					label="TE rig"
					items={RIG_OPTIONS}
					bind:value={profile.teRig}
					error={err('teRig')}
				/>
				<div class="col-span-2">
					<SystemAutocomplete
						{prefix}
						bind:selected={system}
						bind:text={systemText}
						error={err('systemId')}
					/>
				</div>
				<SelectField
					name={field('reactionsSkill')}
					label="Reactions skill"
					items={SKILL_OPTIONS}
					bind:value={() => String(profile.reactionsSkill), (v) => (profile.reactionsSkill = Number(v))}
					error={err('reactionsSkill')}
				/>
				<NumberField
					name={field('facilityTaxPct')}
					label="Facility tax %"
					bind:value={profile.facilityTaxPct}
					error={err('facilityTaxPct')}
				/>
				<NumberField
					name={field('costIndexOverridePct')}
					label="Cost index override %"
					placeholder="From ESI"
					bind:value={profile.costIndexOverridePct}
					error={err('costIndexOverridePct')}
				/>
				<NumberField
					name={field('sccPct')}
					label="SCC surcharge %"
					bind:value={profile.sccPct}
					error={err('sccPct')}
				/>
			</div>
			<!-- The live answer to the fields above it. -->
			<div class="border-t border-line px-5 py-4" aria-live="polite" data-preview>
				<p class="label">Effective modifiers (<span translate="no">{preview.band}</span>)</p>
				<div class="mt-1 grid grid-cols-2 gap-x-4 tabular-nums">
					<p>
						<strong class="figure block text-lg" translate="no" data-preview-me>
							ME ×{preview.me.toFixed(4)}
						</strong>
						<span class="text-xs text-gain">
							<span translate="no">{formatPct((1 - preview.me) * 100, 2)}</span> fewer materials
						</span>
					</p>
					<p>
						<strong class="figure block text-lg" translate="no" data-preview-te>
							TE ×{preview.te === null ? 'n/a' : preview.te.toFixed(4)}
						</strong>
						{#if preview.te !== null}
							<span class="text-xs text-gain">
								<span translate="no">{formatPct((1 - preview.te) * 100, 1)}</span> faster
							</span>
						{/if}
					</p>
				</div>
			</div>
		</div>
	</Section>

	<div class="space-y-8">
		<Section title="Market" intro="Where and how you buy and sell. This sets the price of every item.">
			<div class="card @container">
				<div class="grid gap-x-8 gap-y-6 p-5 @md:grid-cols-2">
					{#each MARKET_SIDES as m (m.side)}
						<div class="group/side space-y-4" data-side={m.side}>
							<h3 class="title-3">{m.title}</h3>
							<SelectField
								name={field(`market.${m.side}Hub`)}
								label={m.hub}
								items={hubItems}
								translate="no"
								bind:value={profile.market[`${m.side}Hub` as const]}
								error={err(`market.${m.side}Hub`)}
							/>
							<!-- Method and price side by side where a side has the room. -->
							<div class="grid items-start gap-4 @min-[20rem]:grid-cols-2 @md:grid-cols-1 @xl:grid-cols-2">
								<SelectField
									name={field(`market.${m.side}Method`)}
									label={m.method}
									items={m.methods}
									bind:value={profile.market[`${m.side}Method` as const]}
									error={err(`market.${m.side}Method`)}
								/>
								<NumberField
									name={field(`market.${m.side}PricePct`)}
									label={m.price}
									bind:value={profile.market[`${m.side}PricePct` as const]}
									error={err(`market.${m.side}PricePct`)}
								/>
								{#if !enhanced || profile.market[`${m.side}Method` as const] === 'contract'}
									<!-- Without JS, CSS shows the basis only while "Contract" is the selected method. -->
									<div
										class={[
											'col-span-full',
											!enhanced && 'hidden group-has-[option[value=contract]:checked]/side:block'
										]}
										data-contract-basis={m.side}
									>
										<SelectField
											name={field(`market.${m.side}ContractBasis`)}
											label="Contract price basis"
											items={BASIS_OPTIONS}
											bind:value={profile.market[`${m.side}ContractBasis` as const]}
											error={err(`market.${m.side}ContractBasis`)}
										/>
									</div>
								{/if}
							</div>
						</div>
					{/each}
				</div>
				<div class="grid items-start gap-x-8 gap-y-4 border-t border-line p-5 @md:grid-cols-2">
					<SelectField
						name={field('market.inputFallbackHub')}
						label="Buy missing inputs from"
						items={hubItems}
						translate="no"
						bind:value={profile.market.inputFallbackHub}
						error={err('market.inputFallbackHub')}
						hint="Used when the input hub lists too few units"
					/>
					<div class="grid grid-cols-2 items-start gap-4">
						<NumberField
							name={field('market.brokerFeePct')}
							label="Broker fee %"
							hint="On buy and sell orders"
							bind:value={profile.market.brokerFeePct}
							error={err('market.brokerFeePct')}
						/>
						<NumberField
							name={field('market.salesTaxPct')}
							label="Sales tax %"
							hint="On sell orders and instant sells"
							bind:value={profile.market.salesTaxPct}
							error={err('market.salesTaxPct')}
						/>
					</div>
				</div>
			</div>
		</Section>

		<Section title="Shipping" intro="Freight between the hubs and your reactor. Off means it costs nothing.">
			<div class="card divide-y divide-line">
				{#each SHIPPING_SIDES as s (s.side)}
					{const shipping = $derived(profile.shipping[s.side])}
					{const off = $derived(enhanced && !shipping.enabled)}
					<fieldset class="group/ship px-5 py-3" data-shipping={s.side}>
						<legend class="sr-only">{s.side === 'input' ? 'Input' : 'Output'} shipping</legend>
						<div class="flex items-center justify-between gap-6">
							<div>
								<label for={`${uid}-${s.side}`} class="cursor-pointer text-sm font-medium text-ink">
									{s.title}
								</label>
								<p id={`${uid}-${s.side}-hint`} class="mt-0.5 text-xs text-muted">{s.hint}</p>
							</div>
							<input
								id={`${uid}-${s.side}`}
								type="checkbox"
								role="switch"
								name={field(`shipping.${s.side}.enabled`)}
								bind:checked={profile.shipping[s.side].enabled}
								aria-describedby={`${uid}-${s.side}-hint`}
								class="switch"
							/>
						</div>
						<!-- CSS alone shows the fields with the switch on; without scripts they are always there. -->
						<div
							class="mt-4 hidden grid-cols-2 items-start gap-4 group-has-checked/ship:grid sm:grid-cols-3 noscript:grid"
						>
							<NumberField
								name={field(`shipping.${s.side}.iskPerM3`)}
								label="ISK per m³"
								disabled={off}
								bind:value={profile.shipping[s.side].iskPerM3}
								error={err(`shipping.${s.side}.iskPerM3`)}
							/>
							<NumberField
								name={field(`shipping.${s.side}.collateralPct`)}
								label="Collateral %"
								disabled={off}
								bind:value={profile.shipping[s.side].collateralPct}
								error={err(`shipping.${s.side}.collateralPct`)}
							/>
							<NumberField
								name={field(`shipping.${s.side}.discountPct`)}
								label="Discount %"
								hint="e.g. a volume discount from your hauling service"
								disabled={off}
								bind:value={profile.shipping[s.side].discountPct}
								error={err(`shipping.${s.side}.discountPct`)}
							/>
						</div>
					</fieldset>
				{/each}
			</div>
		</Section>
	</div>
</div>
