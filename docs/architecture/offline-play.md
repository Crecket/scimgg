# Offline play

Settings → Offline → Play offline keeps the whole game on the player's device. It is off by default, and until it is turned on no service worker is registered and nothing extra is downloaded.

The copy is the whole app, not only what was opened before: every encounter is in the one script and the one game cache, and every image is included. Only links to other sites need internet.

## Pieces

- [`scripts/build-offline.ts`](../../scripts/build-offline.ts) is the last step of `npm run build`. It packs the thousands of small files into a few under `dist/assets/offline/`, then writes `dist/sw.js` with an index of every file and its SHA-256.
- [`offlineFiles.ts`](../../src/offline/offlineFiles.ts) defines the index, the pack format and which file goes in which pack. The build and the service worker share it.
- [`offlineStore.ts`](../../src/offline/offlineStore.ts) downloads, serves and prunes the copy; [`serviceWorker.ts`](../../src/offline/serviceWorker.ts) connects it to the browser's events.
- [`offlineMode.ts`](../../src/offline/offlineMode.ts) is the switch. The service worker's registration is the setting; nothing else records it.

A development server has no `sw.js`, so the setting is disabled there. Use `npm run build` and `npm run preview`.

## What an update downloads

Files are stored by content hash in one cache that every version shares, so a release downloads only hashes that are not stored yet:

| Change | Downloaded |
|---|---|
| Code only | The script, usually the stylesheet, and the small `shell` pack (the page and manifests) |
| An item icon | That icon's pack: icons are split by item id |
| An interface sprite | The `interface` pack |
| The game cache | `cache.pack`, whose hash changes only when its contents do |

Turning it on copies the game cache the page already keeps in IndexedDB instead of downloading it again. The two copies are separate, so the game cache takes its size twice. An interrupted download keeps the files that finished and continues from there.

## How a version takes over

A version is served whole. The new worker downloads in the background while the running one keeps serving its own files, and only takes over once everything is stored. That happens on the next reload with a single tab open, when the last tab closes, or from Reload in the update toast or Settings. It then deletes the files only the old version used.

The browser looks for a new version on each page load, and the page asks again every 15 minutes (`UPDATE_CHECK_MS`). A check fetches only `sw.js`, a few KB, or nothing but headers when the host supports ETags. [`UpdateToast`](../../src/components/UpdateToast.tsx) says when one is downloaded. It waits for the fight or replay on screen to end, and shows only with offline play on.

Because the running version answers first, a player with offline play on sees a release one reload later than others.

## Hosting

- `sw.js` must be served as JavaScript and must not be cached for long; browsers fetch it again to find updates.
- Everything else is checked against its hash, so a wrong copy is refused rather than stored.
- To withdraw the feature, serve an `sw.js` that unregisters itself. Deleting the file leaves existing players on their stored version.

## Design choices

- **Off by default.** Most visits are online, and the copy takes about 20 MB more storage.
- **One cache keyed by content hash**, not one per version, so a small release never downloads the game cache or unchanged images again.
- **Images are packed.** In a prototype, storing about 7,200 images separately took 17 to 20 seconds to install, against about 1 second packed. Item icons are split by id so that one new icon does not replace every pack.
- **`sw.js` has a fixed name.** The stored page would only ever know an old hashed name, and would never find the next version. The hashes of the other files are inside it, so any change to them changes it.
- **`sw.js` is small.** It leaves out the app's polyfills and every URL it can work out from a name and hash.
- **A version is served whole** instead of mixing stored and fresh files, so the script, images and game cache always match.
- **The toast waits for the fight to end.** Over a fight it could take a click meant for the game, and reloading would end the fight.
- **No service worker library.** What is needed is small, and common precaching tools store every file separately.
