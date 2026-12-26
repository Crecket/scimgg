/** The service worker's work, apart from its events: downloading, serving and pruning the offline copy. */

import {
  contentTypeOf,
  GAME_CACHE_PATH,
  OFFLINE_CACHE,
  type OfflineFile,
  type OfflineIndex,
  openPack,
  packGroupOf,
  storedKey,
} from './offlineFiles';

function filesOf(index: OfflineIndex): OfflineFile[] {
  return [...Object.values(index.files), ...Object.values(index.packs)];
}

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function missingFiles(index: OfflineIndex): Promise<OfflineFile[]> {
  const cache = await caches.open(OFFLINE_CACHE);
  const stored = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
  return filesOf(index).filter((file) => !stored.has(storedKey(file.hash)));
}

/** A wrong copy can sit in the HTTP cache or at a server mid-deploy, so one that fails its hash is fetched once more. */
async function download(file: OfflineFile): Promise<ArrayBuffer> {
  for (const cache of ['default', 'reload'] as const) {
    const response = await fetch(file.url, { cache });
    if (!response.ok) throw new Error(`${file.url}: ${response.status}`);
    const bytes = await response.arrayBuffer();
    if ((await sha256(bytes)) === file.hash) return bytes;
  }
  throw new Error(`${file.url} does not match its published checksum`);
}

/**
 * Downloads the files of `index` that are not stored yet. Each is kept as soon as it arrives, so an
 * interrupted download carries on where it stopped. Rejects unless everything ends up stored.
 */
export async function downloadMissing(
  index: OfflineIndex,
  onProgress: (receivedBytes: number, totalBytes: number) => void,
): Promise<void> {
  const missing = await missingFiles(index);
  const total = missing.reduce((sum, file) => sum + file.size, 0);
  const cache = await caches.open(OFFLINE_CACHE);
  let received = 0;
  onProgress(received, total);
  for (const file of missing) {
    await cache.put(storedKey(file.hash), new Response(await download(file)));
    received += file.size;
    onProgress(received, total);
  }
  // Turning offline play off deletes the cache, and writes to a deleted one still succeed.
  if ((await missingFiles(index)).length > 0) throw new Error('the offline copy was removed while downloading');
}

/** Stores `response` in place of the copy of `file` held now, unless its bytes are wrong or offline play is off. */
export async function replaceStored(file: OfflineFile, response: Response): Promise<void> {
  const bytes = await response.arrayBuffer();
  if (!response.ok || (await sha256(bytes)) !== file.hash || !(await caches.has(OFFLINE_CACHE))) return;
  await (await caches.open(OFFLINE_CACHE)).put(storedKey(file.hash), new Response(bytes));
}

/** Deletes every stored file that `index` does not name. */
export async function pruneStored(index: OfflineIndex): Promise<void> {
  const keep = new Set(filesOf(index).map((file) => storedKey(file.hash)));
  const cache = await caches.open(OFFLINE_CACHE);
  for (const request of await cache.keys()) {
    if (!keep.has(new URL(request.url).pathname)) await cache.delete(request);
  }
}

/** The path a request reads from the offline copy, or null when it is not part of it. */
export function offlinePathOf(index: OfflineIndex, url: URL, isNavigation: boolean): string | null {
  // A route asks for its own page, which the reader replaces with the game's when the build has none.
  // A real file opened in a tab (licenses.txt) is not a route.
  const isRoute = isNavigation && !/\.[^/]+$/.test(url.pathname);
  const path = isRoute ? `${url.pathname.replace(/\/$/, '')}/index.html` : url.pathname;
  if (path in index.files) {
    // The page names the game cache it needs by hash. Fonts have a `?v=` too, but not one of these hashes.
    const wanted = path === GAME_CACHE_PATH ? url.searchParams.get('v') : null;
    return wanted === null || wanted === index.files[path].hash ? path : null;
  }
  const group = packGroupOf(path);
  return group !== null && group in index.packs ? path : null;
}

/** Answers from the stored copy; null when the file is not there (never packed, or deleted by the browser). */
export function createOfflineReader(index: OfflineIndex): (path: string) => Promise<Response | null> {
  const packs = new Map<string, ReturnType<typeof openPack>>();

  const readStored = async (file: OfflineFile): Promise<Response | undefined> => {
    // `has` first: opening a cache creates it, and turning offline play off has deleted it.
    if (!(await caches.has(OFFLINE_CACHE))) return undefined;
    return (await caches.open(OFFLINE_CACHE)).match(storedKey(file.hash));
  };

  return async (path) => {
    if (path in index.files) {
      const stored = await readStored(index.files[path]);
      return stored ? new Response(stored.body, { headers: { 'Content-Type': contentTypeOf(path) } }) : null;
    }
    const group = packGroupOf(path);
    if (group === null || !(group in index.packs)) return null;
    let pack = packs.get(group);
    if (!pack) {
      const stored = await readStored(index.packs[group]);
      if (!stored) return null;
      // Another request may have opened it meanwhile.
      pack = packs.get(group) ?? stored.blob().then(openPack);
      packs.set(group, pack);
      pack.catch(() => packs.delete(group));
    }
    const open = await pack;
    // The index does not list what a pack holds, so only here is it known whether a route has its own page.
    const file = open(path) ?? (path.endsWith('/index.html') ? open('/index.html') : null);
    return file && new Response(file, { headers: { 'Content-Type': contentTypeOf(path) } });
  };
}
