/**
 * Opt-in browser check of offline play against a finished build: what only a real service worker shows,
 * which is two windows, two releases and damaged storage. Loopback only; needs Playwright Chromium.
 *
 *   npm run build && npx tsx scripts/check-offline-play.mts [dist-directory]
 *
 * The second release is the same build with another script, made in memory; `dist` is only read.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright';
import { contentTypeOf, encodePack, GAME_CACHE_PATH, OFFLINE_CACHE, storedKey } from '../src/offline/offlineFiles';
import { withdrawOffline } from './build-offline';

const dist = path.resolve(process.argv[2] ?? 'dist');
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const scriptIn = (html: string) => /\/assets\/index-[\w-]+\.js/.exec(html)![0];
const V1 = scriptIn(readFileSync(path.join(dist, 'index.html'), 'utf-8'));
const V2 = '/assets/index-release2.js';
const PACK_HASH = sha256(readFileSync(path.join(dist, GAME_CACHE_PATH)));

/** A host serving `dist`, where a release can be published over it and the connection can be cut. */
async function host() {
  /** Files that differ from `dist`; null is one that is gone. */
  const published = new Map<string, Uint8Array | null>();
  let online = true;
  const read = (file: string): Uint8Array | null => {
    const over = published.get(file);
    if (over !== undefined) return over;
    try {
      return readFileSync(path.join(dist, file));
    } catch {
      return null;
    }
  };
  const server = createServer((request, response) => {
    if (!online) return void request.socket.destroy();
    const { pathname } = new URL(request.url!, 'http://localhost');
    const file = /\.[^/]+$/.test(pathname) ? path.posix.normalize(pathname) : '/index.html';
    const bytes = read(file);
    const fixedName = file === '/sw.js' || file === '/index.html';
    response.writeHead(bytes ? 200 : 404, {
      'Content-Type': contentTypeOf(file),
      'Cache-Control': fixedName ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    response.end(bytes);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    publish: (file: string, bytes: Uint8Array) => published.set(file, bytes),
    /** The next release: another script and the page that names it. The old ones are gone. */
    publishRelease2() {
      const text = (file: string) => Buffer.from(read(file)!).toString();
      const html = text('/index.html').replace(V1, V2);
      const script = Buffer.from(`${text(V1)}\n// release 2\n`);
      let worker = text('/sw.js');
      const shellHash = /shell:\[[`"']([0-9a-f]{64})/.exec(worker)![1];
      const oldShell = Buffer.from(read(`/assets/offline/shell-${shellHash.slice(0, 10)}.bin`)!);
      const start = 4 + oldShell.readUInt32BE(0);
      const entries = JSON.parse(oldShell.subarray(4, start).toString()) as Record<string, [number, number]>;
      const shell = encodePack(
        Object.entries(entries).map(([file, [from, to]]) => [
          file,
          file === '/index.html' ? Buffer.from(html) : oldShell.subarray(start + from, start + to),
        ]),
      );
      worker = worker
        .replace(V1, V2)
        .replace(sha256(read(V1)!), sha256(script))
        .replace(shellHash, sha256(shell));
      published.set('/index.html', Buffer.from(html));
      published.set(V1, null);
      published.set(V2, script);
      published.set(`/assets/offline/shell-${shellHash.slice(0, 10)}.bin`, null);
      published.set(`/assets/offline/shell-${sha256(shell).slice(0, 10)}.bin`, shell);
      published.set('/sw.js', Buffer.from(worker));
    },
    goOffline() {
      online = false;
      server.closeAllConnections();
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
type Host = Awaited<ReturnType<typeof host>>;

/** Loads the app and waits for it to finish, or fail. */
async function open(page: Page, url: string): Promise<void> {
  if (page.url() === url) await page.reload();
  else await page.goto(url);
  await started(page);
}

async function started(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const screen = document.querySelector('.loading-screen');
      return document.querySelector('.loading-retry-button') || (document.querySelector('.app-container') && !screen);
    },
    undefined,
    { timeout: 60_000 },
  );
  const failure = await page.evaluate(() =>
    document.querySelector('.loading-retry-button')
      ? document.querySelector('.loading-detail-text')?.textContent
      : null,
  );
  assert.equal(failure, null, `the loading screen failed: ${failure}`);
}

const versionOf = (page: Page) => page.evaluate(() => document.documentElement.outerHTML).then(scriptIn);

const storedKeys = (page: Page) =>
  page.evaluate(async (name) => {
    if (!(await caches.has(name))) return [];
    return (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname).sort();
  }, OFFLINE_CACHE);

/** SHA-256 of what is stored under `key`, or null. */
const storedHash = (page: Page, key: string) =>
  page.evaluate(
    async ([name, at]) => {
      const response = await (await caches.open(name)).match(at);
      if (!response) return null;
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await response.arrayBuffer()));
      return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    },
    [OFFLINE_CACHE, key],
  );

const until = (page: Page, what: string, test: () => Promise<boolean>, timeout = 20_000) =>
  (async () => {
    for (const end = Date.now() + timeout; !(await test()); await page.waitForTimeout(100)) {
      assert(Date.now() < end, `timed out waiting until ${what}`);
    }
  })();

/** Opens the app with offline play already on, so the service worker answers for it. */
async function openOffline(context: BrowserContext, site: Host): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${site.url}/licenses.txt`);
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
  });
  await open(page, `${site.url}/`);
  assert(await page.evaluate(() => navigator.serviceWorker.controller !== null), 'the worker does not answer yet');
  return page;
}

/** Browsers do this after a page load, but not at a moment that can be waited for. */
const checkForUpdate = (page: Page) =>
  page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration('/'))!.update();
  });

async function downloadRelease2(page: Page, site: Host): Promise<void> {
  site.publishRelease2();
  await checkForUpdate(page);
  await until(page, 'release 2 is downloaded', () => updateWaits(page));
}

const updateWaits = (page: Page) =>
  page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration('/'))?.waiting));

const scenarios: Record<string, (context: BrowserContext, site: Host) => Promise<void>> = {
  async 'a popout opened while a version waits leaves the first window alone'(context, site) {
    const page = await openOffline(context, site);
    const before = await storedKeys(page);
    await downloadRelease2(page, site);
    const [popout] = await Promise.all([
      page.waitForEvent('popup'),
      // As the app opens it.
      page.evaluate(() => void window.open('/?popout=1', 'popout', 'popup,width=900,height=700')),
    ]);
    // Long enough for a takeover, had the popout started one, to show.
    await popout.waitForTimeout(2_000);
    await started(popout);
    assert.equal(await versionOf(popout), V1, 'the popout opened another version');
    assert(await updateWaits(page), 'the new version took over');
    const after = new Set(await storedKeys(page));
    assert.deepEqual(
      before.filter((key) => !after.has(key)),
      [],
      'files of the running version were deleted',
    );
    const own = await page.evaluate(async (script) => (await fetch(script)).status, V1);
    assert.equal(own, 200, 'the first window cannot load its own script');
  },

  async 'Reload is refused with two windows, and switches version with one'(context, site) {
    const page = await openOffline(context, site);
    await downloadRelease2(page, site);
    const popout = await context.newPage();
    await popout.goto(`${site.url}/licenses.txt`);
    const toast = page.locator('.update-toast');
    const reload = toast.getByRole('button', { name: 'Reload' });
    await reload.click();
    await page.waitForTimeout(2_000);
    assert(await updateWaits(page), 'the new version took over with two windows open');
    assert.equal(await versionOf(page), V1, 'the window switched version');
    await toast.getByText('Close other windows first').waitFor({ timeout: 5_000 });
    await popout.close();
    await Promise.all([page.waitForEvent('load'), reload.click()]);
    await started(page);
    assert.equal(await versionOf(page), V2);
    await until(page, 'files only the old version used are deleted', async () => {
      const keys = await storedKeys(page);
      return !keys.includes(storedKey(sha256(readFileSync(path.join(dist, V1)))));
    });
  },

  async 'a damaged game cache in IndexedDB is not reused'(context, site) {
    const page = await context.newPage();
    await open(page, `${site.url}/`);
    const damaged = await page.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const opening = indexedDB.open('osrs-yama-cache');
          opening.onerror = () => reject(opening.error);
          opening.onsuccess = () => {
            const transaction = opening.result.transaction('blobs', 'readwrite');
            let count = 0;
            transaction.objectStore('blobs').openCursor().onsuccess = (event) => {
              const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
              if (!cursor) return;
              if (cursor.value.path === 'cache.pack') {
                new Uint8Array(cursor.value.data)[1000] ^= 0xff;
                cursor.update(cursor.value);
                count++;
              }
              cursor.continue();
            };
            transaction.oncomplete = () => {
              opening.result.close();
              resolve(count);
            };
          };
        }),
    );
    assert.equal(damaged, 1, 'found no stored game cache to damage');
    await page.getByRole('checkbox', { name: 'Play offline', includeHidden: true }).dispatchEvent('click');
    await until(page, 'offline play is on', () =>
      page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration('/'))?.active)),
    );
    assert.equal(await storedHash(page, storedKey(PACK_HASH)), PACK_HASH, 'the damaged copy was stored');
  },

  async 'a damaged offline game cache is replaced when the game asks again'(context, site) {
    const page = await openOffline(context, site);
    await page.goto(`${site.url}/licenses.txt`);
    await page.evaluate(
      async ([name, key]) => {
        await (await caches.open(name)).put(key, new Response('damaged'));
        await new Promise((resolve, reject) => {
          const deleting = indexedDB.deleteDatabase('osrs-yama-cache');
          deleting.onsuccess = resolve;
          deleting.onerror = () => reject(deleting.error);
        });
      },
      [OFFLINE_CACHE, storedKey(PACK_HASH)],
    );
    await open(page, `${site.url}/`);
    await until(
      page,
      'the stored copy is the published one',
      async () => (await storedHash(page, storedKey(PACK_HASH))) === PACK_HASH,
    );
  },

  async 'deleted files are downloaded again at startup, and then work offline'(context, site) {
    const page = await openOffline(context, site);
    const before = await storedKeys(page);
    await page.evaluate((name) => caches.delete(name), OFFLINE_CACHE);
    await open(page, `${site.url}/`);
    await until(page, 'every file is stored again', async () => {
      const keys = await storedKeys(page);
      return before.every((key) => keys.includes(key));
    });
    site.goOffline();
    await open(page, `${site.url}/`);
    assert.equal(await versionOf(page), V1);
    // Turned on, and not shown as failed for lack of a connection.
    const box = page.getByRole('checkbox', { name: 'Play offline', includeHidden: true });
    await until(page, 'the setting shows on', async () => (await box.getAttribute('aria-checked')) === 'true');
  },

  async 'withdrawing removes the worker and its files'(context, site) {
    const page = await openOffline(context, site);
    const directory = mkdtempSync(path.join(tmpdir(), 'scimgg-check-offline-'));
    try {
      withdrawOffline(directory);
      site.publish('/sw.js', readFileSync(path.join(directory, 'sw.js')));
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
    await checkForUpdate(page);
    await until(page, 'the worker is gone', () =>
      page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length === 0),
    );
    assert.equal(await page.evaluate((name) => caches.has(name), OFFLINE_CACHE), false, 'the files are still stored');
    await open(page, `${site.url}/`);
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller), null);
  },
};

let failures = 0;
const browser: Browser = await chromium.launch({ chromiumSandbox: true });
try {
  for (const [name, run] of Object.entries(scenarios)) {
    const site = await host();
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      await run(context, site);
      console.log(`ok    ${name}`);
    } catch (error) {
      failures++;
      console.log(`FAIL  ${name}\n      ${(error as Error).message.split('\n')[0]}`);
    } finally {
      await context.close();
      site.close();
    }
  }
} finally {
  await browser.close();
}
console.log(failures === 0 ? 'offline play: all passed' : `offline play: ${failures} failed`);
process.exitCode = failures === 0 ? 0 : 1;
