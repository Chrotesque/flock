import { describe, expect, it } from 'vitest';
import { goneByLink, readGone } from './goneposts';
import { releasesWithHidden, NONE_HIDDEN } from './hiddenvideos';
import type { ReelRow, YouTubeRow } from './releases';

const T0 = Date.parse('2026-12-10T21:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();
const tt = (id: string) => `https://www.tiktok.com/@owlsnest/video/${id}`;

function video(id: string, at: number): YouTubeRow {
	return { id: `rec-${id}`, video_id: id, title: 'Short', published_at: iso(at), privacy: 'public', views: 100, likes: 5, comments: 1, duration: 40, history: [], live: false, thumb: '' };
}
function ttVideo(id: string, at: number, views: number): ReelRow {
	return { id: `rec-${id}`, post_id: id, published_at: iso(at), views, likes: 1, comments: 0, reach: null, permalink: tt(id), caption: 'c', history: [], duration: 30 };
}

describe('gone posts', () => {
	it('reads only posts already called gone', () => {
		const gone = readGone({ tiktok: { '111': { misses: 2, goneAt: iso(T0), url: tt('111') }, '222': { misses: 1, url: tt('222') } } });
		expect(Object.keys(gone.tiktok)).toEqual(['111']);
		expect(goneByLink(gone, 'tiktok', 'https://www.tiktok.com/@x/video/111?lang=de')).not.toBeNull();
		expect(goneByLink(gone, 'tiktok', tt('222'))).toBeNull();
		expect(goneByLink(gone, 'youtube', tt('111'))).toBeNull();
	});

	it('a submission adds up its posts still up and sets the deleted one aside', () => {
		const gone = readGone({ tiktok: { 901: { misses: 2, goneAt: iso(T0), url: tt('901') } } });
		const targets = [
			{ job: 'j1', platform: 'youtube' as const, remote_url: 'https://youtube.com/shorts/aaaaaaaaaaa', jobTitle: 'One', submission: 'j1' },
			{ job: 'j1', platform: 'tiktok' as const, remote_url: tt('901'), jobTitle: 'One', submission: 'j1' },
			{ job: 'j2', platform: 'tiktok' as const, remote_url: tt('902'), jobTitle: 'Two', submission: 'j1' }
		];
		const out = releasesWithHidden(
			[video('aaaaaaaaaaa', T0)],
			[],
			targets,
			[],
			NONE_HIDDEN,
			[ttVideo('901', T0 + 60_000, 3), ttVideo('902', T0 + 45 * 60_000, 7)],
			gone
		);
		const shown = out.filter((r) => !r.hidden);
		expect(shown).toHaveLength(1);
		expect(shown[0].posts.tiktok?.views).toBe(7);
		expect(shown[0].posts.youtube?.views).toBe(100);
		const away = out.filter((r) => r.hidden);
		expect(away).toHaveLength(1);
		expect(away[0].gone).toBe(true);
	});
});
