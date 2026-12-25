<script lang="ts">
	import { base } from '$app/paths';
	import { page } from '$app/state';
	import { brands } from '$lib/stores/brands.svelte';
	import { activeExtensions, shownExtensionPages } from '$lib/extensions';

	/**
	 * A page an extension brings (extensions.ts), picked by `?page=`;
	 * with none named, or one this build does not have or has switched off,
	 * the first switched on. A build without the folder has no link here and
	 * shows only the note below.
	 */
	const pages = $derived(shownExtensionPages());
	let current = $derived(pages.find((p) => p.id === page.url.searchParams.get('page')) ?? pages[0]);

	brands.load();
	// Not split by brand, unless the page itself says otherwise as it opens.
	$effect.pre(() => brands.enter(`extension:${current?.id ?? ''}`, { mode: 'none' }));
</script>

{#if current}
	<current.Page />
{:else}
	<div class="page">
		<header class="head">
			<h1>Extensions</h1>
			{#if activeExtensions().some((ext) => ext.pages?.length)}
				<p>No extension shows a page right now. <a href="{base}/settings?section=extensions">Settings → Extensions</a> has their switches.</p>
			{:else}
				<p>
					No extension that brings a page is installed or switched on.
					<a href="{base}/settings?section=extensions">Settings → Extensions</a> lists what there is.
				</p>
			{/if}
		</header>
	</div>
{/if}

<style>
	.page {
		max-width: 1180px;
		margin: 0 auto;
	}

	.head {
		margin-bottom: 20px;
	}

	h1 {
		font-size: 23px;
	}

	.head p {
		margin: 5px 0 0;
		font-size: 13px;
		color: var(--text-dim);
	}

	.head a {
		color: var(--pink-soft);
	}
</style>
