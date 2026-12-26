<script lang="ts">
	import { tick } from 'svelte';
	import Modal from './Modal.svelte';
	import CharCount from './CharCount.svelte';
	import { portal } from '$lib/portal';
	import { videoComments } from '$lib/stores/videocomments.svelte';
	import { COMMENT_MAX } from '$lib/videocomments';

	/** Writes one video's comment from the Dashboard's Edit mode (videocomments.ts); saved empty, it is taken off. */
	let { title, keys, onclose }: { title: string; keys: string[]; onclose: () => void } = $props();

	let open = $state(true);
	$effect(() => {
		if (!open) onclose();
	});

	// Captured once: what is typed stays, whatever arrives from another browser meanwhile.
	// svelte-ignore state_referenced_locally
	const before = videoComments.of(keys);
	let text = $state(before?.text ?? '');
	let saving = $state(false);
	let error = $state('');
	const unchanged = $derived(text.trim() === (before?.text ?? ''));

	async function save() {
		if (saving || unchanged) return;
		saving = true;
		error = '';
		try {
			await videoComments.set(keys, text, title);
			open = false;
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			saving = false;
		}
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
			event.preventDefault();
			void save();
		}
	}

	let field = $state<HTMLTextAreaElement | null>(null);
	$effect(() => {
		void tick().then(() => field?.focus());
	});
</script>

<div use:portal>
	<Modal bind:open title="Comment" subtitle={title} width="560px">
		<textarea
			class="textarea"
			rows="6"
			maxlength={COMMENT_MAX}
			aria-label="Comment on “{title}”"
			placeholder="Seen in flock only, by every profile."
			bind:this={field}
			bind:value={text}
			onkeydown={onKey}
		></textarea>
		<div class="under">
			{#if error}<span class="bad">Not saved: {error}</span>
			{:else if before}<span>{before.by ? `${before.by}, ` : ''}{new Date(before.at).toLocaleString()}</span>{/if}
			<span class="count"><CharCount value={text} limit={COMMENT_MAX} /></span>
		</div>

		{#snippet footer()}
			<button class="btn btn-ghost" onclick={() => (open = false)}>Cancel</button>
			<button class="btn btn-primary" onclick={save} disabled={unchanged || saving}>
				{saving ? 'Saving…' : before && !text.trim() ? 'Delete comment' : 'Save'}
			</button>
		{/snippet}
	</Modal>
</div>

<style>
	.textarea {
		width: 100%;
		resize: vertical;
	}

	.under {
		display: flex;
		gap: 12px;
		margin-top: 8px;
		font-size: 12px;
		color: var(--text-faint);
	}

	.count {
		margin-left: auto;
	}

	.bad {
		color: var(--danger);
	}
</style>
