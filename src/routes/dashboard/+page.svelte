<script lang="ts">
	import Dashboard from '$lib/components/Dashboard.svelte';
	import DeviceGate from '$lib/components/DeviceGate.svelte';
	import { phone } from '$lib/stores/phone.svelte';
</script>

<!-- Where flock opens. An overlay over the other pages until 0.27.4. It needs
     no profile, but on a phone, which always opens here and shows no "Pick a
     profile" notice, it asks for one: without it extensions stay out of the menu. -->
{#if phone.current}
	<DeviceGate what="flock">
		<Dashboard />
	</DeviceGate>
{:else}
	<Dashboard />
{/if}
