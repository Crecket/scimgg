# Offline play

Settings → Offline → Play offline keeps the whole game on the player's device. It is off by default, and until it is turned on no service worker is registered and nothing extra is downloaded.

The copy is the whole app, not only what was opened before: every encounter is in the one script and the one game cache, and every image is included. Only links to other sites need internet.

## Pieces

- [`scripts/build-offline.ts`](../../scripts/build-offline.ts) is the last step of `npm run build`. It packs the thousands of small files into a few under `dist/assets/offline/`, then writes `dist/sw.js` with an index of every file and its SHA-256.
- [`offlineFiles.ts`](../../src/offline/offlineFiles.ts) defines the index, the pack format and which file goes in which pack. The build and the service worker share it.
- [`offlineStore.ts`](../../src/offline/offlineStore.ts) downloads, serves and prunes the copy; [`serviceWorker.ts`](../../src/offline/serviceWorker.ts) connects it to the browser's events.
- [`offlineMode.ts`](../../src/offline/offlineMode.ts) is the switch. The service worker's registration is the setting; nothing else records it.
- [`check-offline-play.mts`](../../scripts/check-offline-play.mts) tries all of it in a real browser (see [Checking it](#checking-it)).

A development server has no `sw.js`, so the setting is disabled there. Use `npm run build` and `npm run preview`.

## What an update downloads

Files are stored by content hash in one cache that every version shares, so a release downloads only hashes that are not stored yet:

| Change | Downloaded |
|---|---|
| Code only | The script, usually the stylesheet, and the small `shell` pack (the pages and manifests) |
| An item icon | That icon's pack: icons are split by item id |
| An interface sprite | The `interface` pack |
| The game cache | `cache.pack`, whose hash changes only when its contents do |

Turning it on copies the game cache the page already keeps in IndexedDB instead of downloading it again, if that copy still matches its published hash. The two copies are separate, so the game cache takes its size twice. An interrupted download keeps the files that finished and continues from there.

## How a version takes over

A version is served whole. The new worker downloads in the background while the running one keeps serving its own files. Once everything is stored it waits, and takes over in one of two ways:

- Every Scim.GG window is closed. The next one opens the new version.
- The player presses Reload in the update toast or Settings.

It then deletes the files only the old version used, so it must not take over while another window runs that version. Reload is therefore refused while other windows are open, popouts included: the toast and Settings say to close them first, and the button can be pressed again. The waiting worker decides this, because only it can see every window. An ordinary browser reload, a second tab or a popout opens the running version and changes nothing.

The browser looks for a new version on each page load, and the page asks again every 15 minutes (`UPDATE_CHECK_MS`). A check fetches only `sw.js`, a few KB, or nothing but headers when the host supports ETags. [`UpdateToast`](../../src/components/UpdateToast.tsx) says when one is downloaded. It waits for the fight or replay on screen to end, and shows only with offline play on.

The running version always answers first, so a player with offline play on sees a release only once it has taken over.

## Repair

- **Missing files.** Each time the app starts, it asks the running worker to compare what is stored with its index and download what is gone. When nothing is, this needs no network and shows nothing. Settings says "Ready" only after this check, and shows the download or its failure otherwise. It looks for missing files, and does not hash the ones that are there.
- **A damaged game cache.** The game checks its cache against the published hash, and on a mismatch asks once more with `retry` in the URL. The worker never answers that from its stored copy: it passes on a fresh download, and stores it in place of the old copy if its hash is right.
- **A game cache of another version.** A request whose `?v=` is not this version's hash goes to the network.
- **A worker that stops.** The page gives up on a repair after five minutes without word from the worker, or when the worker is replaced. Turning offline play on again continues where it stopped.

A window that becomes visible again checks that offline play was not turned off in another one.

## Pages

A route opens its own page when the build has one (`/yama` opens `yama/index.html`), and the game's page otherwise. Every `.html` file is in the `shell` pack.

## Hosting

- Serve `sw.js` as JavaScript, and make sure neither browsers nor a CDN cache it. A host that gives all `.js` files a long or immutable cache lifetime **must** exempt `/sw.js`, by exact match: `Cache-Control: no-cache`, and no CDN caching. Otherwise players stay on their first version, and withdrawing cannot reach them. The page registers it with `updateViaCache: 'none'`, but that skips only the browser's own cache, not a CDN's.
- Publish a release's other files before its `sw.js`. A browser that finds the new `sw.js` first downloads files that are not there yet, and the update fails until its next check.
- Add any page or file of your own to `dist/` before `scripts/build-offline.ts` runs. What it does not list is not available offline, and a page it does not list opens as the game.
- Everything else is checked against its hash, so a wrong copy is refused rather than stored.

### Withdrawing it

Deleting `sw.js` leaves players on their stored version for good. To take offline play away, replace it with one that takes over at once, deletes the stored files and unregisters itself. In one release:

1. Remove the setting and the toast: `OfflineSettings`, `UpdateToast`, and the Offline entries in [`entries.ts`](../../src/settingsSearch/entries.ts). A page that still has the switch would register the withdrawing worker and call it ready.
2. In `package.json`, change the last step of `npm run build` to `tsx scripts/build-offline.ts --withdraw` (and the test in `build-offline.test.ts` that expects the old step). For a build already made, run `npx tsx scripts/build-offline.ts --withdraw dist`.
3. Check that `dist/sw.js` begins with "Offline play was withdrawn", then publish: the other files first, `sw.js` last.
4. Keep serving that `sw.js` in every later release. A player who returns after a year still has the old worker.

A returning player opens the stored version once more. The browser then finds the replacement, and the next load comes from the network.

## Checking it

`npm run build && npx tsx scripts/check-offline-play.mts [dist]` needs Playwright's Chromium (`npx playwright install chromium`) and takes a minute or two. It serves the build on loopback with a made-up second release and covers what Vitest cannot: a popout opened while a version waits, Reload with one and two windows, damaged copies of the game cache, deleted files, playing without a connection, and withdrawing. It is not part of `npm test` or CI; run it after changing `src/offline/`.

## Design choices

- **Off by default.** Most visits are online, and the copy takes about 20 MB more storage.
- **One cache keyed by content hash**, not one per version, so a small release never downloads the game cache or unchanged images again.
- **Images are packed.** In a prototype, storing about 7,200 images separately took 17 to 20 seconds to install, against about 1 second packed. Item icons are split by id so that one new icon does not replace every pack.
- **`sw.js` has a fixed name.** The stored page would only ever know an old hashed name, and would never find the next version. The hashes of the other files are inside it, so any change to them changes it.
- **`sw.js` is small.** It leaves out the app's polyfills and every URL it can work out from a name and hash.
- **A reload does not update.** The worker could treat a page load as the moment to switch, but cannot tell a reload from a new popout, and switching then deletes files the first window still needs.
- **A version is served whole** instead of mixing stored and fresh files, so the script, images and game cache always match.
- **The toast waits for the fight to end.** Over a fight it could take a click meant for the game, and reloading would end the fight.
- **No service worker library.** What is needed is small, and common precaching tools store every file separately.
