# flock

> [!IMPORTANT]
> ## 🚧 In active development 🚧
>
> I use flock every day while I build it, and `master` moves fast. Now and
> then a commit breaks something; a fix usually follows within hours. If
> something stops working, check the latest commits or pull again later.

flock schedules a video out to YouTube, Instagram, TikTok and Facebook, with
its own text and its own release time for each platform.

- **Write for each platform separately.** YouTube takes a title and a
  description, Instagram, TikTok and Facebook a caption.
- **Automate the edits you always make.** Each platform can have "replace X
  with Y" rules, applied when you confirm.
- **See exactly what goes out** before anything is sent.
- **Test a format.** Mark videos made differently on purpose as a format
  test; Stats compares them, at the same age, with as many made the
  usual way.
- **Your PC can be off at release time.** The video and the schedule go to a
  PocketBase instance (on a NAS, say), and a worker publishes from there.

All four publish for real. Facebook takes reels on a Page.

## Requirements

- Node 22+ and pnpm
- A PocketBase instance of its own, reachable from your PC and from the
  machine the worker runs on (port 8091 in the examples)
- A developer app for each platform you want to publish to — see
  [The worker](#the-worker)

## Install

Get the code:

```bash
git clone https://github.com/Chrotesque/flock.git
cd flock
pnpm install
```

Put the PocketBase superuser details in `scripts/.pb-creds.json`:

```json
{ "url": "http://<host>:8091", "email": "you@example.com", "password": "…" }
```

Create the collections. This is safe to re-run; run it again after every
update, since a new version may add collections or fields:

```bash
pnpm setup-pb
```

Point the app at the same instance in `.env` (start from `.env.example`):

```bash
PUBLIC_POCKETBASE_URL=http://<host>:8091
```

## Run the app

For development:

```bash
pnpm dev
```

To publish it, set `FLOCK_DEPLOY_DEST` in `.env` to PocketBase's `pb_public`
folder, then:

```bash
pnpm deploy
```

Opened over https, the browser can install flock as an app with its own icon and
window: the install button in Chrome's or Edge's address bar, *Add to Home
Screen* on a phone.

This builds the app and mirrors it into that folder. PocketBase serves it
straight away, with no restart.

> [!WARNING]
> The mirror deletes anything in that folder that is not part of the build.
> Point it only at a `pb_public` that belongs to flock. `pnpm deploy:dry` shows
> what would change.

**From flock's website.** The same page also opens at
<https://flock-scheduler.netlify.app/app/>. It asks once for your server's
address (the one flock opens at), keeps it in that browser, and talks only to
that server. The browser has to reach the server over https, and it needs a
profile picked again there, since to the browser it is a new site. *Change…* under
Settings → Storage and defaults names another server.

`pnpm build:site` builds that copy into `site/app/` and zips `site/` into
`site/site.zip`, ready to upload to a static host.

**Showing flock inside another site (iframe):**

1. Copy `pb_hooks/strip_xframe.pb.js` into PocketBase's `pb_hooks/` folder (a
   container mounts it at `/pb/pb_hooks`).
2. Set `FLOCK_FRAME_ANCESTORS` in PocketBase's environment to that site's
   origin.
3. Restart PocketBase.

**Sending the numbers compressed** (about a fifth of the size, which helps over a slow
connection): copy `pb_hooks/gzip.pb.js` into the same folder. PocketBase restarts by
itself when a file there changes, so do it while no post is due.

## The worker

Confirming an upload only queues it. The worker is a separate process that
keeps running when no browser is open. It:

- publishes each release. YouTube gets the video right away and releases it at
  the slot itself; TikTok and Instagram are held until their slot.
- lists the watch and upload folders, copies videos from your PC to the
  network, and files finished videos into their NAS folder.
- reads YouTube's, Instagram's, TikTok's and Facebook's numbers for the
  Stats page (followers included),
- looks up the TikTok accounts a caption @mentions, so the compose screen
  shows whose each one is before it goes out, and
- scores titles with vidIQ if you set that up.

A platform you have not set up just leaves its releases waiting in the queue.

Start from the example config. It will hold your client secrets, and git
ignores it:

```bash
cp worker/.worker-config.example.json worker/.worker-config.json
```

### YouTube

In the [Google Cloud console](https://console.cloud.google.com):

1. Create a project and enable **YouTube Data API v3** and **YouTube Analytics
   API** (*APIs & Services → Library*).
2. Set up the **OAuth consent screen** as **External**, and add each Google
   account that owns a channel as a **test user**.
3. Under *Credentials*, create an **OAuth client ID** of type **Desktop app**.

Put the client ID and secret in the config, then connect a channel:

```bash
pnpm worker:auth
```

Run it once per channel. `pnpm worker:youtube` lists the channels the worker
can upload to; with several, each brand picks its own in Settings → Brands.

Good to know:

- **Publish the consent screen.** While it is in *Testing*, Google ends the
  connection after 7 days and you would re-run `worker:auth` every week.
- **Playlists need a broader permission.** Connect with
  `pnpm worker:auth --with-playlists` to have videos added to playlists.
  Without it they are skipped, and the Review step says so.
- **Subscribers per video** and Stats' YouTube **skip rate** (plays
  that never became an engaged view) come from YouTube Analytics, about two
  days late. A channel connected before flock asked for Analytics (0.16.40)
  keeps flock's own subscriber estimate and shows no YouTube skip rate until it
  is connected again.
- **Covers need a verified channel** (youtube.com/verify). An upload with a cover
  waits for YouTube to finish processing before the cover is set. What YouTube did
  not take, *To finish* in the sidebar lists with a link to the video in Studio.
- **Stats cost API quota.** The YouTube numbers in Stats come from the
  newest 50 videos, read every 30 seconds, and each channel's subscriber count,
  read every 10 minutes: under half of the 10,000 units a day. Uploads have
  their own allowance of 100 a day; the units also pay for playlist adds, renames
  and Calendar edits. At 8,000 units the automatic reads stop until the quota
  resets (Refresh in Stats still reads until 9,000), so the last 1,000
  are always left for those. `statsSeconds`, `statsVideos`, `statsBudget` and
  `statsCeiling` in the config adjust it.

### TikTok

TikTok cannot schedule, so the worker uploads at the slot and TikTok posts once
it has processed the video, usually a minute or two later.

On the [TikTok for Developers](https://developers.tiktok.com) portal:

1. Create an app with **Login Kit** and the **Content Posting API**, turn on
   **Direct Post**, and tick the `user.info.basic`, `video.publish` and
   `video.upload` scopes (the last sends a video as a draft instead).
2. Under Login Kit's **Desktop** tab, register the redirect URI
   `http://localhost:8765/tiktok`. Put the same address in the config as
   `tiktok.redirectUri`.
3. Put the **client key** and **client secret** in the config as
   `tiktok.clientKey` and `tiktok.clientSecret`. Until the app is reviewed, use
   its **sandbox** keys and add your account as a **target user**.

Then connect, signed in to the TikTok account that will post:

```bash
pnpm worker:auth --tiktok
```

- To add another account, switch accounts in TikTok in that browser and run it
  again.
- If the browser lands on a page that does not load, paste that page's address
  into the terminal.
- `pnpm worker:tiktok` shows who each account posts as, which audiences it
  offers and whether Stats reads its numbers.

**TikTok in Stats** (optional): add the **Display API** to the app and
tick `video.list` and `user.info.stats` too — on a live app that is a
portal revision TikTok reviews; a sandbox can grant them straight away. Then
sign each account in again with them:

```bash
pnpm worker:auth --tiktok --with-stats
```

The worker then reads the account's newest public videos (views, likes,
comments, shares) and its follower count every 10 minutes into PocketBase's
`post_stats` (`ttStatsPosts`, `ttStatsSeconds`; 0 turns it off), and links
each post flock made to its video. Without `--with-stats` the sign-in asks for
posting only, and TikTok shows no videos in Stats.

To try it on a sandbox without touching your running worker's config:
`pnpm tiktok:demo init` writes `worker/.worker-config.demo.json` (TikTok key,
secret and redirect URI and the PocketBase address copied from your config —
put the sandbox's key and secret there if yours is the live app's), `pnpm
tiktok:demo sign-in` signs a sandbox target user in with the reading scopes,
and `pnpm tiktok:demo read` reads its videos and followers once. A brand whose
TikTok account has the same handle shows them.

**Signing in from flock's page.** The info button (ⓘ) in Stats turns red
while a brand's TikTok account cannot be read, and its popup has *Continue
with TikTok*. TikTok sends the browser back to flock's `/connect/tiktok` page,
which has to be registered on the app as a redirect URI (on flock's website:
`https://flock-scheduler.netlify.app/app/connect/tiktok`). Something has to
answer it: set `"pageSignin": "stats"` in the worker config's `tiktok` section
(or `true` to ask for posting only), or run `pnpm tiktok:demo serve` for the
sandbox while signing in.

Limits:

- **Private accounts only, until TikTok approves your app for public posting**
  (its app review, then its Content Posting API audit). Until then, posts are
  visible to the account alone.
- **Videos:** MP4, MOV or WebM, under 4 GB.
- **Cover:** TikTok takes no cover image, only a moment in the video. When the
  upload has a *Cover* image (picked while writing for another platform),
  the worker holds it for 0.2 s at the end of the TikTok video (or the
  beginning) and makes that moment the cover; this needs ffmpeg
  and ffprobe where the worker runs (on the PATH, beside the config, or named
  by `ffmpegPath` / `FLOCK_FFMPEG`). Without an image, or without ffmpeg, the
  cover is the *Cover frame* set in TikTok's options, and the post says why.

### Instagram

Every video goes out as a Reel: MP4 or MOV, under 1 GB, 3 seconds to 15
minutes. The worker uploads it up to 14 hours before its slot and publishes
it on the minute. Instagram sometimes refuses an upload it had accepted in
full, and a connection can drop. In either case the worker starts the upload
again, pausing longer each time (up to 10 minutes), for up to 12 hours; then
the post fails, and To finish offers a Retry. A reel that gets through after
its slot goes out at once. Until it goes out the post can still be moved or
edited in flock; an edit to its text, options or cover uploads it again.

You need:

- a **professional** (Business or Creator) Instagram account, **linked to a
  Facebook Page** you manage;
- a Meta app of type **Business** on
  [developers.facebook.com](https://developers.facebook.com), with Instagram set
  up for Facebook login. In Development mode, having a role on the app is
  enough; no App Review is needed.

Put the app's **App ID** and **App secret** (*App settings → Basic* — not the
Instagram app ID) in the config as `instagram.appId` and
`instagram.appSecret`, then run:

```bash
pnpm worker:auth --instagram --token
```

It lists the permissions you need and waits for a token. To make one, in the
[Graph API Explorer](https://developers.facebook.com/tools/explorer):

1. Set *Meta App* to your app and choose *User Token*.
2. Add the listed permissions.
3. Click *Generate Access Token* and allow the Page and the Instagram account.
4. Paste the token at the prompt.

The worker keeps each Page's own token, which does not expire.

- **Several accounts:** with more than one Page, it lists them; answer `1,2` or
  `all`. Running it again adds or refreshes accounts and drops none.
- **Consent screen instead of a token:** leave out `--token`. That needs the
  *Facebook Login for Business* product; a configuration id goes in
  `instagram.configId`. Once the app is Live, Facebook only sends you back to
  an address registered on the app, so the token route is the simpler one.
- `pnpm worker:instagram` shows each account and how much of its daily
  allowance (100 posts) is used.
- **Covers:** a cover image is placed on your Page as an *unpublished* photo
  (it never appears there), handed to Instagram, then deleted. A failed
  connection is tried again for up to five minutes; after that the reel uses
  its *Cover frame*, and *To finish* warns that it went out without its cover.
- **Paid partnership label** and **trial reels** (shown only to people who do
  not follow the account) need an online storage; see below. Without the label
  ticked, *To finish* lists each reel so it can be added in the Instagram app.
- **Reel views:** with `instagram_manage_insights` granted, the worker also
  reads each account's newest 100 posts, their views and each reel's skip rate
  every 10 minutes, into PocketBase's `post_stats` (`igStatsPosts`,
  `igStatsSeconds`; 0 turns it off), and Stats shows them.

#### Trial reels and the Paid partnership label

Instagram keeps a reel a trial, and shows its *Paid partnership* label, only when
it fetches the video from a link, so the worker puts it in a private online storage for the minutes that takes and
deletes it again. Any S3-compatible storage works; with Cloudflare R2:

1. Create a bucket and leave it private. A lifecycle rule that deletes objects
   after 1 day is a good second safety net.
2. Create an API token with *Object Read & Write* for that bucket only.
3. Run this where the worker's config is, and enter the endpoint, bucket name
   and both keys. It tests them before saving:

```bash
pnpm worker:auth --storage
```

The Details step then offers the **Paid partnership label** while writing for
Instagram. If Instagram refuses the label, the reel goes out without it and *To
finish* asks for it.

For trial reels, switch **Trial reels** on for the brand in Settings → Brands, and tick
*Post as a trial reel* on the Details step while writing for Instagram. Under
Settings → Instagram you choose who shares a trial with everyone: you, in the
Instagram app, or Instagram itself if it does well.

To keep the storage free of charge, flock uploads nothing that would take the
bucket past 8 GB, or past 10,000 requests in a month, and nothing at all when
it cannot check. The post then fails and says why; a trial never goes out as a
normal reel instead. Other reels do not use the storage. Stats' info
button (ⓘ) shows what is used.

### Facebook

Every video goes out as a public Reel on a Facebook **Page**: MP4 (or MOV),
3 to 90 seconds. Facebook holds a reel for its release time itself, so the
worker uploads it as soon as the slot is within four weeks; a slot less than
ten minutes away goes out at once. A Page allows 30 reels a day through the
API.

It uses the same Meta app as Instagram, which has to be **Live** (*App Mode* at
the top of the app's dashboard): in Development mode, Facebook shows the reels
only to people with a role on the app. Going Live needs the privacy policy,
terms and data deletion addresses filled in under *App settings → Basic*;
posting to your own Pages needs no App Review.

The Pages your Instagram accounts are linked to are ready to use without
another step. For other Pages, or to choose which:

```bash
pnpm worker:auth --facebook --token
```

It works like the Instagram setup: it lists the permissions (`pages_show_list`,
`pages_read_engagement`, `pages_manage_posts`), takes a token from the
Graph API Explorer, lists every Page the token can post to, and keeps each
Page's own token. Running it again adds or refreshes Pages and drops none.
`pnpm worker:facebook` shows which Pages the worker posts to.

Then choose each brand's Page in Settings → *Brands*.

- **Covers:** a cover image becomes the reel's cover on the Page. A failed
  connection is tried again for up to five minutes. If Facebook refuses it, or
  the five minutes pass, the reel goes out with a frame Facebook picks, the
  post's entry in the Log says why, and *To finish* warns of it.
- **Reel numbers:** the worker reads each Page's newest 100 reels every 10
  minutes — every reel on the Page, including the ones Instagram shares there —
  with their likes and comments, for Stats (`fbStatsPosts`,
  `fbStatsSeconds`; 0 turns it off). Their **views** need one more permission,
  `read_insights`: add it in the Graph API Explorer and run the setup again
  (`pnpm worker:auth --instagram --token`, or `--facebook --token` if you
  listed your Pages that way). Until then Stats says the views are not
  read.

### vidIQ (optional)

Make a key at `app.vidiq.com/account/settings/mcp`, put it in the config as
`vidiqKey`, and check it without spending credits:

```bash
pnpm worker:vidiq
```

The Details step then has a **Score title** button beside the YouTube title.
Each score costs credits.

### Run it

```bash
pnpm worker:dry    # show what is queued, upload nothing
pnpm worker        # run
pnpm worker:once   # one pass, then exit
pnpm worker:stats  # one stats read, then exit
```

If it starts with *Cannot reach http://…:8091*, PocketBase is not reachable yet.
The worker keeps retrying for five minutes.

#### One worker or two

- **No NAS:** run one worker on your PC with `"role": "all"` (the default). It
  does everything.
- **A NAS that stays on:** run a `"role": "nas"` worker there and a
  `"role": "local"` worker on your PC.
  - The NAS worker publishes, files videos, keeps the stats, scores titles and
    lists the network folders.
  - The PC worker lists your PC's folders, opens the folder dialog, plays
    previews and fetches files named in a pasted block. Its config needs only
    `pocketbaseUrl` and `"role": "local"`.
- **Keep the platform logins in one config.** A PC worker with them takes over
  while the NAS worker is down, but TikTok replaces its login on every use, so
  two copies soon stop working.
- **Never run an `all` worker beside the others.** One worker per role runs on
  a machine; starting a second does nothing.

The sidebar shows a tile per worker, *PC* and *NAS* (or one, *Worker*): a green
dot while it runs, a red dot for a PC that is off, red *Down* for the one that
publishes, amber *Covering* while the PC does the NAS worker's work as well.
While one is at work, a ring round its dot shows how far it is. A tile opens the
*Worker* page: everything the workers did in the last 48 hours, newest first,
with a check, an X and the reason, or how far it is.

#### Without Node: a single program

```bash
pnpm build:worker
```

This writes `dist/worker/flock-worker.exe` (or `<FLOCK_BUILD_DIR>/worker/`
when `.env` sets `FLOCK_BUILD_DIR`, see `.env.example`). Copy it and your
`.worker-config.json` into one folder on the other machine.

- It takes the same flags as `pnpm worker`, and `flock-worker auth --tiktok`
  connects an account.
- It reads the config beside itself, or wherever `FLOCK_WORKER_CONFIG` points.
  A downloaded copy saved as `worker-config.json` (browsers drop the leading
  dot) is read too.
- It is unsigned, so Windows may warn the first time.

On Windows the build also writes **`flock-worker-background.exe`**, which runs
without a window:

- It shows the flock icon in the notification area: double-click to open
  flock, right-click to open the log, the warning settings or stop it.
- **When a post did not go out** (it failed, or its slot passed unsent), a
  warning slides in on your second screen and stays on top until you press
  *Dismiss*. *Open in flock* opens that upload, where *Retry* is. Dismissing
  it only hides it on this PC: the post stays in flock's *To finish*. A post
  dismissed or retried in flock leaves the warning by itself.
- *Warning settings…* in the icon's menu picks the screen (second, main, the
  one with the mouse, or a particular one), where on it, the size, pulsing,
  sliding in, and whether the posts are named (off for screen recordings).
  *Show a test warning* shows how it looks.
- **Start with Windows** in the same menu starts it when you sign in. It shows
  in Windows' Settings → Apps → Startup too. If you used to start it from a
  shortcut in the Startup folder, delete that shortcut.
- `flock-worker-background.exe --stop` stops it too.
- It logs to `flock-worker.log` beside itself. If it cannot start (no config,
  flock out of reach for five minutes, one already running), a message box
  says why.
- Hovering a worker's tile in the sidebar shows the machine and the worker's
  version.

Local folders are paths on the worker's own machine: after moving the worker,
set them again in Settings.

#### On a NAS, in a container

`pnpm build:worker` also writes `flock-worker.cjs` beside it, the whole
worker for plain Node. Put it and the config in one folder on the NAS, and
create a container from `node:24-alpine` with:

- that folder mounted at `/config`, running `node /config/flock-worker.cjs`;
- `FLOCK_WORKER_ROLE=nas`, and `FLOCK_PB_URL` set to an address of PocketBase
  the container can reach (a LAN address is safest);
- every share holding a network folder or a destination mounted at
  `/mnt/user/<share>`. A folder typed in Settings as `\\server\share\folder` is
  read as `/mnt/user/share/folder`;
- `--restart unless-stopped`, and on Unraid `--user 99:100` with `UMASK=000`
  so copied videos stay editable over SMB;
- `FLOCK_RESTART_ON_UPDATE=1`, so it restarts itself on a new version;
- for TikTok cover images, static Linux `ffmpeg` and `ffprobe` binaries in
  the config folder, executable by the container's user (`chmod 755`). Not
  `apk add`: it needs root, which `--user` takes away;
- for the player in Stats: port 8790 mapped, `FLOCK_PREVIEW_HOST=0.0.0.0`,
  an https address in front of that port (Tailscale Serve, for example — the
  page is https, so the browser will not play from plain http), and
  `FLOCK_PREVIEW_URL` set to that address.

To update it, set `FLOCK_WORKER_DEST` in `.env` to that folder (as your PC
reaches it) and run:

```bash
pnpm deploy:worker
```

It copies the new worker in and waits until the worker has finished what it
was doing and restarted. To connect another account to the NAS config:

```bash
FLOCK_WORKER_CONFIG=\\nas\appdata\flock_worker\.worker-config.json pnpm worker:auth --tiktok
```

Then restart the container.

## Using flock

### First start

**Pick a profile.** Nothing can be uploaded or changed until this browser is
on one: the Log signs every change with the profile's name. There are no
logins — pick an existing profile or add one; a profile can be a person or a
machine. Each has its own columns in Stats, *To finish* Indicator, time zones
and hidden videos, while brands, uploads and folders are shared by everyone.
Opening flock from another address counts as another browser.

### Brands and accounts

- **Everything belongs to a brand:** platform defaults, rules, release times,
  templates. A fresh install has one, *My brand*; rename it and add more under
  Settings → Brands. A new brand starts as a copy of the one in view.
- **Pick the brand in the sidebar.** With several, the *Brand* menu there says
  whose uploads, numbers or settings the page shows. Each page remembers its
  own choice, so looking at another brand elsewhere never moves an upload you
  are composing. Where a page can show several, the menu has tick boxes: tick
  as many as you like, or press a name for just that one. Settings → Brands
  puts the menu at the top of the sidebar or above *Worker*.
- **Switching brand mid-upload** keeps the video and the text, and resets each
  platform's options and schedule to that brand's.
- **Each brand posts as its own accounts.** Settings → Brands lists every
  account the worker can post as; pick one per platform. A platform without an
  account is not offered for that brand, and a post never goes out on another
  brand's account.
- **Instagram's daily allowance** (100 posts per account per 24 hours) shows
  beside the account in Settings and on the Review step.

### Giving flock a video

- **Upload it in the browser.** Drop a file on the picker. Fine up to a few
  hundred MB; there is no resume, and the limit is 5 GB.
- **Use a watch folder.** Add folders in Settings → *Watch folders*: *Choose
  folder…* opens the folder dialog on the PC the worker runs on, *Type a path*
  takes a network path like `\\nas\videos\incoming`. Their videos appear in one
  *Watch folders* list on the Upload step.
  - A **network** folder (*LAN*) is used where it lies: no upload, and no size
    limit.
  - A **local** folder's video is copied to a network watch folder when you
    confirm. With several network folders, a radio button in Settings picks
    which.
- **Use an upload folder.** See [Upload folders](#upload-folders).

Right-click a file in any list to play it. Previews come from the PC worker
(port 8790), so they work while it runs, in a browser on that PC.

The lists are as fresh as the worker's last scan; nothing shows before it has
run once. A file that has been uploaded before is hidden; *Show N uploaded
before* brings it back.

### Uploading, step by step

Upload has four steps: Upload, Details, Schedule, Review.

**The project**, at the top left on every step, is what the video is about, such
as the game's name. Continue waits until it is settled: for a project you have
already, choose which of its submissions this is, or a new one; for a name
close to one you have, flock asks whether you meant that; a name of its own
starts a new project.

**1. Upload.** Drop a video on the picker, or drag one from a list on the right
onto a video box. One video goes to every platform. Press a platform under *Own
file* to give it a video of its own; that arrangement is remembered.

**2. Details.** The platform buttons in the top bar switch which platform you
are writing for.

- A yellow **!** means that platform still needs something; a green check
  means it is done.
- Hover a button for two controls: turn the platform on or off for this upload
  (left), and its options for this upload (right).
- Type a template's name in braces, like `{outro}`, to drop it in.
- While writing a TikTok caption, the part past about 100 characters turns
  red: that is what TikTok hides behind "more".

The boxes on the right follow the platform you are writing for:

- **YouTube, Instagram and Facebook:** an optional *Cover* image (JPEG or PNG, up
  to 8 MB for Instagram and 10 MB for the others). One image serves all; the switch
  in the box's corner gives Instagram its own. TikTok takes the same image
  (Instagram's, when it has its own); its *Cover Time* box only asks
  where in the video it goes, *Beginning* or *End* (the default).
- **YouTube:** *Paid Promotion*, which shows viewers "Includes paid promotion",
  and playlists, from the channel's own. Click the field, tick as
  many as you like, then *Done*; each shows as a tag with an × to take it off.
- **TikTok:** the *Post to TikTok* box. *Send: As a post* (the default) or
  *As a draft*: a draft is only the video, put in the TikTok inbox at its slot;
  click TikTok's notification to finish it there, caption and settings
  included (*Copy the caption for TikTok* takes the caption along). An account
  signed in before drafts existed has to be signed in again first. A post has
  the choices TikTok wants made on every post:
  - who can view the video, from what the account offers, with nothing
    preselected;
  - whether viewers may comment, Duet or Stitch, all off until ticked;
  - the *Content Disclosure Setting*, for promotional or branded content.

  The box reads the account afresh from TikTok each time it is shown. If TikTok
  says the account cannot post right now, the box says so and the upload
  waits.

Continue unlocks once every platform you ticked is written for and has a video.

**3. Schedule.** A calendar of the coming days, starting today: 14 days, or 7 to
14 with *Show N days* (at most 12 while a second time zone is shown). Drag a
platform's icon to another day or hour — a label beside it names the slot under
the pointer — then pick :00, :15, :30 or :45 from the bar that opens; or type
the exact date and time underneath.

- A platform set to *Profiles* in Settings shows its profiles as buttons here:
  pick one to fill in its next day and time.
- *Release immediately* takes a platform off the hours: it shows under today's
  date instead.
- Striped hours are taken: another video of the same brand goes out in them
  (hover one to see which), so nothing of this upload can land there. Continue
  waits while a slot sits in one. Other brands' videos do not count. Tick
  *Override* beside *Today* to use them anyway, for this upload only.
- The dropdown above the hours adds a second time zone's clock.

**4. Review.** The video plays beside exactly what each platform gets and when,
and which account each post goes out as. Warnings show here too, such as a
playlist the channel's connection cannot add to, or another brand's name in a
post's text, the video's file name or its upload folder.

- To confirm, press the tick, then press it again within two seconds while it
  shows **!!!**.
- With TikTok in the upload, the tick waits until TikTok's video has played on
  the stage: TikTok asks for a preview before posting. A video from a folder
  plays through the PC worker, so it has to be running.

### Pasting a prepared upload

Text written elsewhere, in a chat with an assistant say, goes in with one
**Ctrl+V** anywhere in flock, as a *flock block*: a JSON object starting with
`"flock": 1`.

```json
{
  "flock": 1,
  "brand": "My brand",
  "project": "The game: its subtitle",
  "thumbnail": "C:/Users/me/Pictures/cover.png",
  "youtube": { "title": "…", "description": "…", "tags": ["…"], "playlists": ["…", "…"], "paidPromotion": true, "schedule": "2026-10-13 18:00" },
  "instagram": { "caption": "…", "paidPartnership": true, "trialReel": false, "schedule": "2026-10-13 19:30" },
  "tiktok": { "caption": "…", "schedule": "now" }
}
```

flock opens Upload, switches to the brand, ticks each platform named and fills
it in. A note in the corner says what was filled. With several brands, a
`brand` that matches none (a typo) fills nothing: the note asks which brand it
is for, suggesting the closest one.

- **`project`** fills the project's name (`product` works too). Which of its
  submissions the upload is, you still choose yourself.
- **Tags** go into YouTube's *Other* box.
- **`playlists`** takes one title or a list (`"playlist"` works too). A title
  the channel has no playlist for is named in the note.
- **`schedule`** is local time, or `"now"`. It fills the Schedule step, where
  you can still change it.
- **`paidPromotion`** (YouTube), **`paidPartnership`** and **`trialReel`** (both
  Instagram) tick that platform's box, `false` unticks it; left out, the box stays
  as it is. `trialReel` needs *Trial reels* switched on for the brand.
- **`thumbnail`** is the cover image for every platform, read
  by the worker from its own disk (JPEG or PNG, up to 8 MB).
- **Never filled:** TikTok's audience, interaction and disclosure choices.
  Those are picked by hand on every post.

Anything else on the clipboard pastes as usual.

### Upload folders

An upload folder holds one subfolder per video. Add upload folders in
Settings, local or on the network, like watch folders.

- **A subfolder is ready to upload when a `flock.json` appears in it**, within
  a second or two (the worker watches the folders). That file is a flock
  block, as above. In it, a bare file name like `"thumb.png"`
  means an image in the same subfolder.
- **Ready to upload** in the sidebar counts them per brand: *New*, *Started* or
  *Mixed*. Hover a brand for its folders, and click one to open Upload, filled
  from the file, with the subfolder's videos in an *Upload Folder* box.
- **One video for every platform:** a folder with a single video has it picked;
  with several, you choose.
- **Progress is kept.** Click it again later, after a restart or on
  another computer, and it is where you left it. TikTok's choices are made
  again.
- **If `flock.json` changes**, the Upload Folder box offers to fill from it
  again.
- **Once uploaded**, it leaves the list and the worker renames
  `flock.json` to `flock_uploaded.json`. A new `flock.json` in the same folder
  lists it again.
- **Not uploading it?** *Take it off the list* in the Upload Folder box.

### Other screens

**Update available!** slides in above *Worker* when a newer flock has been
deployed than the open page runs (it looks every five minutes and whenever
you come back to the tab), with a line or two on what changed (hover it for
all of them). Click it to reload. It waits while a video is
uploading, and asks for a second click when an upload being composed would
be lost.

**Dashboard** is the page flock opens on: everything at a glance, for every brand or
the ones ticked in the sidebar. On top are the projects with something out in the
last 24 or 48 hours, with the exact views of that on each platform and together, and says
whether it is over, about or under what the brand's other videos of the kind had at the
same age (average is within 20 %); each platform's number is green when over, red
when under and grey otherwise, and its mark is stacked for several posts. `2/3 submissions` says how
many of the project's submissions the numbers are of. Click a project to open it: every submission with its
title and its own numbers, those from before too; a click on a title finds it in Stats.
Above each brand's projects are the views and followers of its last 24 hours, against a usual day. *Scheduled* is
what goes out in the next 48 hours, by project, and names a brand with nothing scheduled; there `1/3 submissions` is how many of the
project's are still to go out. Posts that went wrong
stand on top. Extensions can add figures to a project's line, keep an older project or one
scheduled for later listed while something about it still runs, and add boxes of their own.

**Stats** is every video and its numbers. For the brand picked in the sidebar it
shows what follows. *Month over month*, right of the filter, opens the brand's
**months** (with several brands in view, one at a time):
views, likes and comments in each whole month of the last year against the
month before, all platforms together and each below, with the month still
running on top, judged by what its days so far come to over the whole month —
YouTube's from YouTube Analytics, Instagram's from its account insights,
Facebook's and TikTok's only for months flock read from their first day.
It opens as a graph, one line for each of the three, green where a month rose
on the one before and red where it fell, the stronger the bigger the change;
*List* shows the months as a table. Beside it, pick the timeframe: the last
30 to 360 days, or *Lifetime*; it opens on 180 days.

- **One filter for all of it:** the timeframe (the last 30 days by default,
  up to 180), which platforms (all of them is *Combined*), which kinds (Shorts,
  long form, live) and whether unlisted, private and hidden videos are shown. Every
  number on the page counts only the videos out in the timeframe. Click it to
  change it; the choice is kept per browser.
- **Today, this week, this month, this quarter and this year:** videos out,
  the views on them and the followers gained (or lost) on every platform
  together, shortened from 1,000 up (80.6k). Hover the views for the exact
  figure, the views gained and each platform's share, and the followers for
  each platform's. These count every video the filter
  keeps, whatever its timeframe. Followers count from when the worker first
  read each account.
- **Every video:** YouTube videos and Instagram reels, with a video posted to
  both as one row (the same upload, or posted within two hours of each other).
  One that did not go out through flock says *non-flock-upload*.
  Followers, views, likes and comments show the total and each platform's
  below. *Comments* are other people's: the posting account's own are left out
  on YouTube and Instagram; TikTok and Facebook do not say who wrote one. For
  YouTube this needs an API key of your Google Cloud project, in a file named
  `youtube-api.key` beside the worker's config. *Followers* are those a video brought: Facebook counts them per reel
  itself. YouTube and Instagram only say how many an account has, so each rise
  in that count is credited to the videos gaining views at the time, in
  proportion (the newest video when none was). Hover a number to see where it
  came from. Videos out before the worker first read an account show —. Counts
  from 1,000 up are shortened (1.2k, 85.8k, 102k); hover one for the exact
  figure. A line shows its views from release, with what is usual for its kind
  dashed. *vs usual* gives one arrow for every platform together, with how far
  off the usual it is, and each platform's arrow below it: ahead (green), about
  usual (grey) or behind (yellow). *Skipped* is the share of views dropped at
  the start: Instagram's estimate of those skipped within the first 3 seconds,
  and YouTube's plays that never became an engaged view, together on top and
  each below (weighed by views). A fresh reel shows — until Instagram has a
  figure, a Short until YouTube Analytics has caught up, about two days.
  *Engaged* is the engagement rate by views: likes and comments over views
  × 100, every platform together on top (weighed by views) and each below.
  Click a column's name to sort by it, best first. Where a column holds
  several platforms' numbers, a small menu asks whether to sort by all of them
  or by one; pick the same one again for the other way round. Click a video to
  play it and to see its views from release, how long it runs, where it is saved
  on the NAS, and its upload overview. Under that, each platform shows
  when the video went out, a *Link* to it, an *Info* button with everything the
  platform reports about it, and the views it gained in each of its first 14
  hours. It plays the copy flock filed
  in the upload's NAS folder, streamed by the NAS worker; a video sent from the
  browser plays from flock's own copy when the worker cannot. Click the
  picture to play or pause. Hover the speaker for the volume (top right
  before it plays, so you can set it first; ↑ ↓ work too, and the browser
  remembers it). The full-screen button, a double-click or F goes full
  screen and Esc comes back. A video that did not go out through flock has no
  copy to play. A number that has moved since you opened the
  dashboard turns green, as in `940 (+9)`; the refresh button (the two
  arrows at the top right) resets those.
  The ring around it fills with the day's YouTube units; it turns yellow once
  only a press reads YouTube, and red, without a press, once nothing does until
  the quota resets.
- **The newest days come first.** Each day shows as soon as it is read; totals,
  the boxes on top and *vs usual* follow once everything they count is in.
- **It opens on the numbers of your last visit** in this browser while it reads
  fresh ones. Numbers older than five minutes are dimmed until their day is
  read again, then light up for a moment. A tab at the top
  edge says how old they are; it turns green for
  a moment once they are updated, and red when they could not be.
- **The status icon** (ⓘ, top right): green when all is well, yellow when a
  limit is half used, orange when it is nearly used, red on an error or a
  limit used up. Hover it for when each platform was last read, YouTube's
  quota for the day and Instagram's posts in the last 24 hours.
- **Ratio View**, the switch left of the status icon: a heatmap of each
  video on each platform against your usual there — its reach (views against
  the usual at the same age), likes and comments per view, and skip rate.
  Green is better than your usual on that platform, amber worse, plain about
  the same; a dashed dot means under 100 views, too few to say. The top row
  shows each platform's usual (the middle of the listed videos with 100+
  views — filter to Shorts for Shorts' own). Hover a cell for its numbers.
  Each column's name sorts every platform together against its usual; the
  marks under it sort by one platform (click again for the other way). Once
  it is on, the platforms' marks beside the switch add a platform or take it
  out. Titles are cut to 20 characters to make room. Meanwhile the filter's
  platforms are greyed and not in effect — its timeframe, kinds and
  visibility still are. The browser remembers the switch and the platforms.
- **Stored on the NAS**, folded away at the bottom: the newest uploads, with a
  delete per upload (press it twice).
- **A row is a project**, with every number of it added up. A project holds
  submissions, and a submission its posts, one or several per platform. Where
  there is more than one, the arrow beside the name opens the lines under it:
  each submission, and each single post of a platform with several. Every
  project starts folded. *vs usual* holds each
  post against its own usual, so several videos do not look better for being
  several.
- **A deleted post** stays under its submission, crossed out with its last
  numbers and counted nowhere.
- **Uploads from before 22 December 2026** are a project each, whatever they
  are called; from then on the same name is the same project.
- **Moving a project or submission** in edit mode, on a right-click (*Move
  Project/Submission*; *Move to…* in the Calendar): puts a
  project's posts, a submission or a single post into another submission or
  project, posts made by hand included. *Rename* under *Project* renames the whole
  project. Both stay in flock. A warning says when it would change what an
  extension counts the video for. The search beside *Total* finds projects and
  titles.
- **Renaming a video:** press the pencil at the top right twice within two
  seconds (■ stops editing), then right-click a row and pick *Rename* under *YouTube*. Type the new name and tick where it
  goes — *All platforms*, or some only; the worker renames it within seconds
  and each platform's line says when it is done. YouTube renames the title
  (51 units of the day's quota); on Facebook the caption's first line is the
  name and the rest of the caption stays. Instagram and TikTok are listed but
  cannot be ticked: neither lets an app change a post once it is out.
- **Private or public, and another cover** (YouTube): in the same menu, *Make
  Private* asks for how long — 15 or 30 minutes, 1, 1.5 or 2 hours, or ∞ for
  no timer — and *Make Public* asks for a second press; the worker does it within
  seconds (51 units). With a time it makes the video public again by itself
  (another 51 units), with flock closed too, and keeps trying if YouTube cannot
  be reached; the row says *private until 14:32*, and *Make Public* ends it
  early. A video made private this way
  stays in the list, marked *private*, and its views go on counting. *Replace
  Cover* shows the cover on YouTube now, the ones not used yet and, greyed out,
  the ones used before, each with when it was replaced; or choose a picture of
  yours (JPEG or PNG, up to 10 MB; 50 units). It knows the covers flock put on,
  not one changed in YouTube Studio. A
  scheduled video is released from the Calendar instead.
- **Deleting an Instagram post:** in the same menu, *Delete* under *Instagram*
  takes three presses and cannot be undone: the post goes with its likes and
  comments, and out of the numbers here. It is there only for accounts whose
  sign-in has `instagram_manage_contents` (add it in the Graph API Explorer and
  run `pnpm worker:auth:instagram` again).
- The menu lists only what works on that video right now. Where a project has
  several posts on a platform, right-click the one meant, on its own line.
- **What was done and when:** an opened row's *Views per hour* notes each
  rename, new cover, and time it was made private or public in the hour it
  happened. A small hand in front means someone did it, no hand that an
  extension did.
- **Hiding a video**, a test post say: in edit mode, right-click its row and
  pick *Hide*. It leaves the list, the totals, the periods and what counts as
  usual, for every browser; *Undo* in the pink banner brings the last one back.
  It hides the video's posts on the platforms in view: with all of them
  (*Combined*) that is the whole video, with one platform chosen only its post
  there — the way to take a test reel off a real Short it was paired with by
  time. In edit mode hidden videos stay in the list, faded and left out of the
  totals, so you can right-click one and pick *Show Again*;
  *Hidden* in the filter shows them outside edit mode too.
- **Comments:** in edit mode, right-click a row and pick *Add Comment* to write
  a note on the video (up to 1,000 characters). It stays in flock, shared by
  every profile: a bubble marks the row, its text shows on hover and in the
  opened row. Saved empty, the comment is deleted.
- **Extensions** can add lines of their own to that right-click menu; those work
  outside edit mode too.
- **Jestr campaigns**, with the Jestr extension on: a *Jestr* column ticks
  the videos that are campaign videos. An upload is marked with the *Jestr
  campaign* box on the Details step (shown for YouTube, Instagram and TikTok);
  older videos are marked in edit mode (the pencil at the top right) on their
  checkbox, or from the row's right-click menu when the column is off.

TikTok's numbers are read once its accounts are signed in with
`--with-stats`, and Facebook's views once its Pages grant `read_insights`.
When each platform was last read, and today's YouTube quota, sit behind the
ⓘ at the top right.

**On a phone** (a screen up to 640 pixels wide) flock is the Dashboard, Stats, the
Calendar, any page of an extension made for a phone and a short Settings page.
The bar along the bottom switches between them. Tapping the page you are on
goes back to its start. With several brands, *Settings* opens a small menu first: the
brand every page shows, one at a time, and the way to Settings. flock asks for a profile as it opens while the browser has
none, and a pink dot on *Settings* says that a newer flock is out.

- *Stats*: the filter is the funnel. A row is the
  project (the title for a video that has none) over its release, the
  platforms it is on, followers, views, likes and comments, which turn pink once
  there are any. Tap a total for each platform's part. Each column has an icon
  for its name (an eye for views, a thumb for likes), which stays at the top as
  you scroll. Hold a row for half a second for its menu: renaming, covers, private
  or public, comments and the rest of what Edit mode has on a wider screen.
  *Month over month*, Ratio View, the periods, Jestr, the
  curve, *vs usual*, *Skipped* and *Engaged* are left out there.
- *Calendar*: a list of days, opening on today, under a strip of the week with
  how many uploads go out on each day. Swipe the strip for other weeks, tap the
  month's name for the whole month, tap a day to go to it, and the calendar icon
  to come back to today. Tap an upload for every post of it, with its time, its
  text and a link to it. *Change time*, *Release now* and *Delete* at the bottom
  work on the posts you tick; the last two take three taps. A post that can no
  longer be changed says why. Editing its text needs a wider screen.
- *Settings*: reloading into a newer flock, switching off what an extension does by
  itself for the brand chosen, and the profile. Everything else needs a wider screen.

**Calendar** shows every release on a grid of all 24 hours, starting two days
before today: 14 days, or 7 to 14 from *Show N days*. Hold the middle mouse button
and drag sideways for earlier or later days (the Schedule step's grid does the
same, and scrolls up or down with it). Each upload is one small
box of its platforms' icons in its hour, past ones without a fill, and the
current hour is marked in pink; hover a box to read every post of that upload,
with its project beside the date. Behind a platform's name a green $ says the
post is marked as paid for and, for a brand with trial reels, a blue hourglass that
the reel is a trial; a grey one says it is not. The last line names the format it tests,
*Standard* for none. Like Stats it opens on what
your last visit showed while it reads the schedule afresh, the days on screen first;
*Edit* waits until all of it is read.
It opens read-only: press *Edit* twice within two seconds, then drag an icon
to move that platform's post, or a box's grip (its left edge; none on an upload that is
already out) to move the whole upload, to another day or hour at least 5 minutes ahead (15 for Facebook) — until 2 minutes before it
goes out, 15 for a Facebook reel. After a drop,
or on a click on an icon or a grip, pick :00, :15, :30 or :45. In Edit mode
each box also shows its upload's project under the icons: the part
before a colon, and a name typed in capitals in normal capitals. The *Project
Names* switch above the grid shows it all the time, for your profile. A YouTube
video or Facebook reel already uploaded moves there too: the worker gives the
platform the new time within seconds. Right-click any post of an upload to
release all of it at once or delete it, or tick the platforms to release or
delete just those; each button takes three presses within two seconds apiece,
and a post already out is left out and says why on hover. A YouTube video or
Facebook reel waiting on the platform is put out or deleted there by the
worker. A post that can no longer move, because it is out or
about to go out, shakes and says why. With several brands, tick the ones to show
in the sidebar's *Brand* menu.

The same menu's *Edit this upload* opens it in Upload with everything filled
in — each post's text as typed, its options, time and cover, and the video
already stored — and confirming there saves over it; Review lists what saving
will change first. A post flock still holds (Instagram and TikTok until just
before their time) changes completely, a different video included. A YouTube
video already uploaded takes a new title, description, tags, playlists, paid
promotion and cover, and a Facebook reel a new caption and cover, from the worker; given another
video, either is deleted there and uploaded again. A post that is out, or about to go out, opens locked and
says why. TikTok's audience and the other choices it wants made by hand are
picked again.

**Log** lists every change with its time and the machine that made it. Filter
by category, search, or click a machine to see only its entries. It cannot be
edited or cleared. Its *Worker* tab shows the worker's output live, kept for 14
days: the place to look when a post did not come out as asked. Its *Update*
tab lists what changed in flock itself, one short line per change with its
date and version, filterable by Added, Changed, Fixed and Removed.

Each upload in the Log says, per post, whether it was sent to go out
*Immediately* or *Scheduled* for a slot. Click it to open its overview. It
shows the video (click its name to play it), each post's text as typed and as
sent, every setting, the account and the slot as confirmed, and the warnings
the Review step showed. Beside that is what happened next: each post's state
and link, and everything the worker logged about the upload. Uploads from
before flock 0.12.0 show what their stored upload still holds, with
*Immediately* or *Scheduled* worked out from the stored times (dashed).

**An upload made for the wrong brand** can be moved from its overview: under
*Brand*, pick where it goes (with two brands, the button already names the
other one), read what will happen to each post, and press *Move to …* three
times, each within two seconds. The worker does it within seconds:

- A post nothing was sent for yet just goes out as the new brand's account.
- A YouTube video or Facebook reel already on the old account is deleted
  there, then uploaded again to the new one. Before its slot nobody has seen
  it; after, its views and comments go with it. The YouTube channel needs the
  connection made with `--with-playlists`, which can delete.
- An Instagram reel held for its slot is stopped before it is posted. One
  already live stays up (flock cannot delete it; do it in Instagram) and is
  posted again on the new account.
- TikTok posts are not moved.

**To finish**, in the sidebar, is a card for what needs attention and for
YouTube videos with something left to do by hand: a green check when
nothing needs doing now, a yellow-to-pink border with an exclamation mark when
something does, and **red, slowly pulsing, when a post did not go out**
(it failed, or its slot passed and it was never sent). It turns **gold, with a
wobbling medal, when a video is doing far better than usual** (below); only red
outranks that. Its second line says what is listed. Click it to
open the list over the page.

- **Needs attention** comes first, for every brand: failed posts, posts never
  sent, uploads that hang, videos not yet copied to the NAS, a private YouTube
  video given a slot, a reel that went out without its cover, a stopped
  worker, a TikTok or Instagram account that
  cannot post while posts wait for it, and YouTube's stats or quota. Each post
  shows its platform and brand and links to the upload's overview in the Log;
  *Dismiss* takes it off the list once dealt with (the Log keeps it). The rest
  go by themselves once fixed.
- A failed post has **Retry** too, here and on its overview in the Log: press it
  twice within two seconds to send it again. It goes out at its slot if that is
  still ahead (the button shows the time), or at once if it has passed. A post
  the platform already has a link for is never retried.
- A **gold row** celebrates a video doing far better than usual: its views on
  YouTube, Instagram and TikTok added up (Facebook is not counted) are at least
  half as much again as the middle of the brand's top 15% from the last 30 days.
  It shows the views per platform and how much better it did; the gold
  checkmark takes it off the list. Only the brands chosen under *Finishing steps
  for* are celebrated, and a brand needs at least ten other videos in those 30
  days before any is.
- Each video row has the thumbnail (hover it to see it larger), the title (opens the
  video), whether YouTube reports paid promotion (green $ ticked, red not) and,
  beside it, whether the reel's Paid partnership label was sent by flock or
  marked done here (Instagram does not report it), and
  what is left by hand: the YouTube mark for Studio (a cover or paid promotion
  YouTube does not report on the video) and, when the upload has
  an Instagram reel, the Instagram mark for its Paid partnership label (added
  in the Instagram app, unless it was ticked on the upload) — each a yellow dot while open, a check once
  done, a grey ring while the reel is not out yet. *Open in Studio* opens the
  video in YouTube Studio and counts both as done; the label itself is added
  in the Instagram app on a phone (the website cannot). Reels going out from
  20 Oct 2026 on are listed. A legend in the list's top right says what
  each mark and colour means. Only Shorts get a row: long videos and live
  streams are never listed.
- From confirm until YouTube has the video, the row shows a turning ring:
  the upload went through, and YouTube is still to answer.
- With the **Jestr extension** on (it is not part of the published app), every Short on a
  connected channel is listed with a *Jestr* button; press it once the video is
  linked on [Jestr](https://jestr.gg). A scheduled video's button works once it
  is public.
- With several brands, the sidebar's brand selector, while the list is open, chooses
  whose finishing steps and Jestr buttons are listed; the brands left out show
  only posts that failed or were never sent. The choice is kept with
  your profile.
- Settings → *Other* can hide it, for a clean screen recording, say.
  Nothing on it is lost.

### Settings

**General** is shared by every brand:

- *Storage and defaults:* the NAS folders finished videos are copied to (the
  filled circle marks the default), the watch folders, the upload folders, and
  this browser's name.
- *Brands:* add, rename, order and delete brands, and pick each brand's
  accounts. Deleting a brand keeps its uploads, and anything queued still goes
  out. Also where the sidebar shows the *Brand* menu, for your profile.
- *Stats:* the columns of its list of videos. Drag them into
  order in the preview, or move them one place at a time below it, and untick
  any you do not want. The thumbnail and the title always lead.
- *Other:* YouTube's official branding, whether the *To finish* Indicator
  shows (each of its states is drawn there with what it means), extra time
  zones for the calendar, and *Loading*: whether fresh numbers light up, how
  strongly and what of them (font, background or both), and which brands are
  kept ready in the background, dragged into the order they are read in.
- *Profiles:* *Switch* puts this browser on another profile. *Copy to me*
  replaces your profile's settings with another's; *Delete* removes a profile,
  whose browsers are then asked for one again. Copy and Delete take three
  presses.
- *Extensions:* your own additions to flock, each with its version. *Show for me* is your profile's
  own; one that also works in the background has a second switch for that, for
  everyone, at the bottom of its own tab. None come with flock; [EXTENSIONS.md](EXTENSIONS.md)
  shows how to write one.

**The brand picked in the sidebar** has:

- *Templates:* reusable text, dropped in on Details by typing `{name}`.
- **Per platform:** display order, release timing, default options and
  adaptation rules.
  - A platform switched off here starts unticked on a new upload; you can still
    tick it.
  - **Release timing** is one fixed time, or *Profiles*: named patterns like
    "Horror", each with an optional time and set of weekdays.
  - **Adaptation rules** run top to bottom, each on the result of the one
    before. A box at the bottom tries them on sample text.
  - YouTube's defaults include the video's language and the title's (English
    (US) unless changed).

## The website

`site/` is the source of [flock's website](https://flock-scheduler.netlify.app),
which the developer portals link to: an overview, how it works, the privacy
policy and the terms. It is plain HTML, uploaded by hand to a static host; edit
it here and upload the folder again.

## Where things live

- **Videos, schedules, settings and the log** are in PocketBase. A video copied
  to a NAS folder is copied, never moved.
- **Nothing is written before you confirm an upload**, except a project's
  progress, which is kept as you go.
- **In the browser** only: its profile, each page's brands, the video arrangement
  and view choices such as filters.
