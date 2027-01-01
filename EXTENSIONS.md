# Extensions

An extension changes flock or adds to it without touching flock's own code. It
is a file you put in `src/extensions/` of the checkout you build flock from. Git
ignores that folder, so your extensions stay yours and survive a `git pull`; keep
them in a repository of their own if you like.

There is nothing to install from inside the app: extensions are built in, so
after adding or changing one, build and deploy again (`pnpm dev` shows it at
once). **Settings → Extensions** then lists it. *Show for me* is each profile's own
switch; an extension with a part in the worker has a second one, *Runs in the
background*, at the bottom of its own tab, which holds for everyone on that flock.

An extension runs with everything flock itself can do, so only build in code
you trust.

## On the page

Every `.ts` file directly in `src/extensions/` whose default export has a `title`
is an extension. Its id is the file's name up to the first dot. Helper files
without a default export, `.svelte` files and `*.test.ts` are left alone.

```ts
// src/extensions/hello.ts
import type { Extension } from '$lib/extensions';
import HelloPage from './HelloPage.svelte';

const extension: Extension = {
	title: 'Hello',
	description: 'A page that says hello.',
	start() {
		const timer = setInterval(() => console.log('hello'), 60_000);
		return () => clearInterval(timer);
	},
	pages: [{ id: 'hello', label: 'Hello', hint: 'Says hello', Page: HelloPage }]
};

export default extension;
```

Everything but `title` is optional:

| Field | What it brings |
| --- | --- |
| `description` | A sentence for the list in Settings |
| `version` | Its own version, shown behind its name in that list |
| `background` | What its part in the worker does, a few words; gives it the second switch, and a tab to hold it |
| `start` | Runs when flock opens or the extension is switched on for the profile; return a function that undoes it |
| `Settings` | A component with its settings, on a tab of its own |
| `tab` | That tab's name; extensions naming the same tab share it |
| `pages` | Pages, each with a link in the sidebar |
| `Overlay` | A component shown over every page, for popups |
| `severalBrands` | Lets several brands be ticked in the brand selector in Stats: gives the accounts to add up per brand, and optionally something to draw on each brand's row there |
| `dashboardBox` | A box of its own on the Dashboard, under a name: a component handed the ids of the brands in view and the time, and optionally a page to link to |
| `projectNote` | Figures on a project's line on the Dashboard, each a column: a value, a few words, and optionally a bar, a warning and a tooltip. With `keep`, a heading, the project stays listed although nothing of it went out lately, or it is scheduled more than 48 hours ahead; with `same`, projects that are one game are shown as one. Handed the project as one video with all its uploads, and the time |
| `DashboardSettings` | A component on Settings → Stats |
| `pasteReader` | More keys to read from a pasted flock block |
| `productWarnings` | Sentences to warn with before a project's name is changed in Stats |
| `videoActions` | Lines in the right-click menu of the videos in Stats, under the extension's title or a `group` of their own, usable outside Edit mode; each is handed the video's brand, uploads and posts, and answers with a sentence and a page to open |
| `covers` | Pictures kept for a video, offered when its YouTube cover is replaced in Stats |
| `detailsBoxes` | Boxes in the side column of Upload → Details, each for one platform; what they collect is kept in `draft.extras` under a key of their own |
| `uploaded` | Runs for each upload right after it was written, handed its id, brand, platforms and `draft.extras`; answers with a sentence for the page, if any |
| `videoNote` | A few words or small marks on a video's line in Stats, with a tooltip; handed the video's brand and uploads and the time, and asked again as either changes |
| `skipsPreview` | Whether an upload may be confirmed for a platform before its video has loaded on the Review step |
| `active` | Lines saying what it is changing right now; kept with each upload in the Log |

A page is not split by brand unless it says so. One that is asks the sidebar's brand
selector for what it needs as it opens, under a name of its own, and reads the answer:

```ts
import { brands } from '$lib/stores/brands.svelte';

brands.enter('extension:hello', { mode: 'one' }); // 'one', 'many' or 'none'
// then brands.current, or brands.picked (ids) with 'many'
```

A page's `icon` is an SVG path stroked in a 24×24 box, or `logo` a filled one with
its own viewBox. `links` adds smaller links under it: another `view` of the page (its address
gets `&view=<view>`) or an `href` outside flock. `order` sets its place in the sidebar, lowest first (100 when left
out). `phone: true` says the page has a layout for a phone (up to 640 pixels wide)
and puts it in the bar along the bottom there, under `phoneLabel` if its own name is
long. `PhoneSettings` is a component for the phone's short Settings page: what is
worth reaching from anywhere, above all what turns the extension off.

The types, with every detail, are in [`src/lib/extensions.ts`](src/lib/extensions.ts).
For stored settings, `getSetting` and `setSetting` in `src/lib/repo.ts` keep a
JSON value under a key of your choosing in the `app_settings` collection.

A page of numbers or posts reads them newest first and never waits for all of them:

- `dashData` (`src/lib/stores/dashdata.svelte.ts`) has every video's numbers, `posts`
  (`posts.svelte.ts`) every scheduled post. Tell it which brands the page shows with
  `want('extension:mine', brandIds)`, and `want('extension:mine', [])` when it is left.
- `reached(ids, since)` says whether everything from a day on is in. Show a sum or a
  comparison only then. `current(ids)` says all of it was read since the page opened:
  wait for it before changing anything.
- `look(...)` is `old` for numbers of the last visit and `lit` for ones just read again;
  `var(--glow-font)` and `var(--glow-back)` are the animations of your Loading settings.
- For a collection of your own, `streamRows` (`src/lib/rowstream.ts`) hands out the rows
  as they arrive, and `NewestFirst` (`newest.svelte.ts`) does all of the above.

## In the worker

A `.mjs` file in `src/extensions/worker/` runs inside flock's worker. Give it the
same file name as the page's half, and name what it does in that half's
`background`: that is what gives it its switch.

```js
// src/extensions/worker/hello.mjs
export default {
	name: 'hello',
	start({ pb, config, configDir, log, active }) {
		setInterval(() => {
			if (active()) log('hello');
		}, 60_000);
	}
};
```

`start` runs once, whether or not the extension is on. Check `active()` before
every piece of work: it is true while *Runs in the background* is on *and* this
worker is the one doing the publishing. If something has to be finished after
the extension is switched off, use its two halves, `enabled()` and `publishing()`.

An extension that makes a video private or public, or changes its cover, writes a
finished row to `video_changes` (`status` done, `device` starting with `auto-`),
and signs its `title_requests` the same way: the hourly views in Stats then
show the change as automatic, without the hand.

Rebuild or redeploy the worker after a change (`pnpm build:worker` or
`pnpm deploy:worker`).

## Rules that still hold

The platforms' rules apply to extensions too. TikTok, for one, wants the
audience, the interactions and the content disclosure chosen by hand for every
post, with nothing filled in beforehand.
