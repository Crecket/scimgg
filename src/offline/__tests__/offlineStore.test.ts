import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  encodePack,
  OFFLINE_CACHE,
  type OfflineFile,
  type OfflineIndex,
  packGroupOf,
  storedKey,
} from '../offlineFiles';
import { createOfflineReader, downloadMissing, offlinePathOf, pruneStored, replaceStored } from '../offlineStore';
import { createFakeCaches } from './fakeCaches';

const bytesOf = (text: string) => new TextEncoder().encode(text);
const server = new Map<string, Uint8Array>();
const requested: string[] = [];

/** Publishes `bytes` at `url` and returns the index entry for it. */
function publish(url: string, bytes: Uint8Array): OfflineFile {
  server.set(url, bytes);
  return { url, hash: createHash('sha256').update(bytes).digest('hex'), size: bytes.length };
}

function release(script: string, icon = 'icon 4151'): OfflineIndex {
  return {
    files: {
      [`/assets/${script}.js`]: publish(`/assets/${script}.js`, bytesOf(script)),
      '/osrs-cache/cache.pack': publish('/osrs-cache/cache.pack?v=1', bytesOf('the game cache')),
    },
    packs: {
      shell: publish(`/shell-${script}.bin`, encodePack([['/index.html', bytesOf(`page of ${script}`)]])),
      'items-1': publish(`/items-${icon}.bin`, encodePack([['/assets/items/4151.png', bytesOf(icon)]])),
    },
  };
}

const progress = vi.fn();
const read = async (index: OfflineIndex, path: string) => (await createOfflineReader(index)(path))?.text() ?? null;

beforeEach(() => {
  vi.stubGlobal('caches', createFakeCaches());
  vi.stubGlobal('fetch', async (url: string) => {
    requested.push(url);
    const bytes = server.get(url);
    return bytes ? new Response(bytes.slice()) : new Response(null, { status: 404 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  progress.mockReset();
  server.clear();
  requested.length = 0;
});

describe('the offline copy', () => {
  it('serves every file of the version it downloaded, packed or not', async () => {
    const index = release('v1');
    await downloadMissing(index, progress);
    expect(await read(index, '/index.html')).toBe('page of v1');
    expect(await read(index, '/assets/items/4151.png')).toBe('icon 4151');
    expect(await read(index, '/osrs-cache/cache.pack')).toBe('the game cache');
    const icon = await createOfflineReader(index)('/assets/items/4151.png');
    expect(icon?.headers.get('Content-Type')).toBe('image/png');
    expect(progress.mock.lastCall?.[0]).toBe(progress.mock.lastCall?.[1]);
  });

  it('opens a page of the build as itself, and every other route as the game', async () => {
    const index: OfflineIndex = {
      files: {},
      packs: {
        shell: publish(
          '/shell.bin',
          encodePack([
            ['/index.html', bytesOf('the game')],
            ['/yama/index.html', bytesOf('the Yama page')],
          ]),
        ),
      },
    };
    await downloadMissing(index, progress);
    const open = (path: string) => read(index, offlinePathOf(index, new URL(path, 'http://localhost'), true)!);
    expect(await open('/yama')).toBe('the Yama page');
    expect(await open('/yama/?popout=1')).toBe('the Yama page');
    expect(await open('/inferno/')).toBe('the game');
    expect(await open('/')).toBe('the game');
    // Not a route, so the network decides what it is.
    expect(await open('/legal/terms.html')).toBeNull();
  });

  it('downloads only what a new release changed, then drops what only the old one used', async () => {
    const old = release('v1');
    await downloadMissing(old, progress);
    requested.length = 0;
    const next = release('v2');
    await downloadMissing(next, progress);
    expect(requested).toEqual(['/assets/v2.js', '/shell-v2.bin']);
    // The running version keeps working until the new one takes over.
    expect(await read(old, '/index.html')).toBe('page of v1');
    await pruneStored(next);
    expect(await read(old, '/index.html')).toBeNull();
    expect(await read(next, '/osrs-cache/cache.pack')).toBe('the game cache');
  });

  it('carries on after an interrupted download', async () => {
    const index = release('v1');
    const page = server.get('/shell-v1.bin');
    server.delete('/shell-v1.bin');
    await expect(downloadMissing(index, progress)).rejects.toThrow('/shell-v1.bin: 404');
    requested.length = 0;
    server.set('/shell-v1.bin', page!);
    await downloadMissing(index, progress);
    expect(requested).toEqual(['/shell-v1.bin', '/items-icon 4151.bin']);
  });

  it('never stores bytes that are not the published ones', async () => {
    const index = release('v1');
    server.set('/assets/v1.js', bytesOf('another deploy'));
    await expect(downloadMissing(index, progress)).rejects.toThrow('does not match');
    expect(requested).toEqual(['/assets/v1.js', '/assets/v1.js']);
    expect(await read(index, '/assets/v1.js')).toBeNull();
  });

  it('does not report a finished copy when it was turned off meanwhile', async () => {
    progress.mockImplementation((received: number) => {
      if (received > 0) void caches.delete(OFFLINE_CACHE);
    });
    await expect(downloadMissing(release('v1'), progress)).rejects.toThrow('removed while downloading');
  });

  it('answers nothing, and recreates nothing, once deleted', async () => {
    const index = release('v1');
    await downloadMissing(index, progress);
    await caches.delete(OFFLINE_CACHE);
    expect(await read(index, '/index.html')).toBeNull();
    expect(await caches.has(OFFLINE_CACHE)).toBe(false);
  });

  it('uses a game cache the page stored beforehand', async () => {
    const index = release('v1');
    const pack = index.files['/osrs-cache/cache.pack'];
    await (await caches.open(OFFLINE_CACHE)).put(storedKey(pack.hash), new Response('the game cache'));
    await downloadMissing(index, progress);
    expect(requested).not.toContain(pack.url);
  });
});

describe('replacing a damaged file', () => {
  const damaged = async () => {
    const index = release('v1');
    await downloadMissing(index, progress);
    const pack = index.files['/osrs-cache/cache.pack'];
    await (await caches.open(OFFLINE_CACHE)).put(storedKey(pack.hash), new Response('damaged'));
    return { pack, stored: () => read(index, '/osrs-cache/cache.pack') };
  };

  it('stores the published bytes in its place', async () => {
    const { pack, stored } = await damaged();
    await replaceStored(pack, new Response('the game cache'));
    expect(await stored()).toBe('the game cache');
  });

  it('stores neither other bytes nor an error page', async () => {
    const { pack, stored } = await damaged();
    await replaceStored(pack, new Response('another cache'));
    await replaceStored(pack, new Response('the game cache', { status: 503 }));
    expect(await stored()).toBe('damaged');
  });

  it('does not bring back a copy that was turned off', async () => {
    const { pack } = await damaged();
    await caches.delete(OFFLINE_CACHE);
    await replaceStored(pack, new Response('the game cache'));
    expect(await caches.has(OFFLINE_CACHE)).toBe(false);
  });
});

describe('offlinePathOf', () => {
  const index = release('v1');
  const at = (path: string, navigation = false) => offlinePathOf(index, new URL(path, 'http://localhost'), navigation);

  it('opens a route as its own page, and a file opened in a tab as itself', () => {
    expect(at('/', true)).toBe('/index.html');
    expect(at('/inferno?popout=1', true)).toBe('/inferno/index.html');
    expect(at('/inferno/', true)).toBe('/inferno/index.html');
    expect(at('/licenses.txt', true)).toBeNull();
    expect(at('/legal/terms.html', true)).toBe('/legal/terms.html');
  });

  it('leaves a game cache of another version to the network', () => {
    const { hash } = index.files['/osrs-cache/cache.pack'];
    expect(at(`/osrs-cache/cache.pack?v=${hash}`)).toBe('/osrs-cache/cache.pack');
    expect(at(`/osrs-cache/cache.pack?v=${hash}&retry=1`)).toBe('/osrs-cache/cache.pack');
    expect(at('/osrs-cache/cache.pack')).toBe('/osrs-cache/cache.pack');
    expect(at('/osrs-cache/cache.pack?v=another')).toBeNull();
    // A file whose `?v=` is not one of the index's hashes.
    expect(at('/assets/v1.js?v=15a18ebf3e')).toBe('/assets/v1.js');
  });

  it('leaves alone what this version does not hold', () => {
    expect(at('/assets/v0.js')).toBeNull();
    expect(at('/fonts/Any.ttf')).toBeNull();
    expect(at('/assets/v1.js')).toBe('/assets/v1.js');
  });
});

it('splits item icons by id, so a new item changes one pack', () => {
  expect(packGroupOf('/assets/items/4151.png')).toBe('items-1');
  expect(packGroupOf('/assets/items/28338.png')).toBe('items-7');
  expect(packGroupOf('/osrs-cache/cache.pack')).toBeNull();
  expect(packGroupOf('/osrs-cache/manifest.json')).toBe('shell');
  expect(packGroupOf('/manifest.json')).toBe('shell');
  expect(packGroupOf('/yama/index.html')).toBe('shell');
  // Not in the shell, which every release downloads again.
  expect(packGroupOf('/icons/icon-512.png')).toBe('icons');
});
