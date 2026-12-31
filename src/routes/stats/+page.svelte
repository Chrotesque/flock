<script lang="ts">
	import Dashboard from '$lib/components/Dashboard.svelte';
	import DeviceGate from '$lib/components/DeviceGate.svelte';
	import { phone } from '$lib/stores/phone.svelte';
</script>

<!-- Every video's numbers; the Dashboard until 0.31. It needs no profile, but
     on a phone, which shows no "Pick a profile" notice, it asks for one:
     without it extensions stay out of the menu. -->
{#if phone.current}
	<DeviceGate what="flock">
		<Dashboard />
	</DeviceGate>
{:else}
	<Dashboard />
{/if}
