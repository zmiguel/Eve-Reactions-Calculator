<script lang="ts">
	import PermissionsForm from '#lib/components/account/PermissionsForm.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Seo from '#lib/seo/Seo.svelte';

	let { data } = $props();
</script>

<Seo
	title="Permissions of {data.character.name}"
	description="Choose what this site may read for one of your EVE Online characters."
	path="/account/permissions/{data.character.characterId}"
	noindex
/>

<PageHeader title="Permissions of {data.character.name}" />
<div class="card max-w-2xl p-5">
	<PermissionsForm character={data.character} offeredFeatures={data.offeredFeatures}>
		{#snippet actions()}
			<a href="/account" class="btn">Cancel</a>
		{/snippet}
	</PermissionsForm>
</div>
