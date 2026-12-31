<script lang="ts">
	import Glance from '$lib/components/Glance.svelte';
	import DeviceGate from '$lib/components/DeviceGate.svelte';
	import { phone } from '$lib/stores/phone.svelte';
</script>

<!-- Where flock opens: everything at a glance (every video is on Stats). It needs
     no profile, but on a phone, which always opens here and shows no "Pick a
     profile" notice, it asks for one: without it extensions stay out of the menu. -->
{#if phone.current}
	<DeviceGate what="flock">
		<Glance />
	</DeviceGate>
{:else}
	<Glance />
{/if}
