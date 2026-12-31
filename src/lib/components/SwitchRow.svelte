<script lang="ts">
	/** A setting as a row to tap on a phone: its name, a line under it and a switch at the right end. */
	let {
		label,
		sub = '',
		checked,
		disabled = false,
		small = false,
		onchange
	}: {
		label: string;
		sub?: string;
		checked: boolean;
		disabled?: boolean;
		/** One of the parts of the row above it. */
		small?: boolean;
		onchange: (next: boolean) => void;
	} = $props();
</script>

<button class="row" class:small role="switch" aria-checked={checked} {disabled} onclick={() => onchange(!checked)}>
	<span class="words">
		<span class="name">{label}</span>
		{#if sub}<span class="sub">{sub}</span>{/if}
	</span>
	<span class="track" class:on={checked}><i></i></span>
</button>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 14px;
		width: 100%;
		min-height: 52px;
		padding: 8px 0;
		text-align: left;
		-webkit-tap-highlight-color: transparent;
	}

	.small {
		min-height: 46px;
		padding-left: 14px;
	}

	.words {
		flex: 1;
		min-width: 0;
	}

	.name {
		display: block;
		font-size: 15px;
		font-weight: 600;
	}

	.small .name {
		font-size: 14px;
		font-weight: 500;
	}

	.sub {
		display: block;
		margin-top: 2px;
		font-size: 12px;
		line-height: 1.4;
		color: var(--text-dim);
	}

	.track {
		flex: none;
		width: 46px;
		height: 28px;
		padding: 3px;
		border-radius: 999px;
		background: var(--border-strong);
		transition: background 0.16s;
	}

	.track.on {
		background: var(--pink);
	}

	i {
		display: block;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: #fff;
		transition: transform 0.16s;
	}

	.on i {
		transform: translateX(18px);
	}

	@media (prefers-reduced-motion: reduce) {
		.track,
		i {
			transition: none;
		}
	}
</style>
