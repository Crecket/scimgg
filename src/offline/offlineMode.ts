/**
 * Turns offline play on and off from the page. The service worker's registration is the setting:
 * nothing else records it, so the switch cannot disagree with what the browser will do.
 */

import { CacheStorage } from '../cache/CacheStorage';
import { OpenRS2Client } from '../cache/OpenRS2Client';
import { log } from '../util/Logger';
import type { DownloadResult, FromWorker, ToWorker } from './messages';
import { OFFLINE_CACHE, storedKey } from './offlineFiles';

const WORKER_URL = '/sw.js';

/** Browsers look for a new version only when the page loads, and a session can last for hours. */
const UPDATE_CHECK_MS = 15 * 60 * 1000;

export type OfflineState =
  | { readonly status: 'unavailable' }
  | { readonly status: 'off' }
  /** `percent` is null until the worker has said how much there is to download. */
  | { readonly status: 'downloading'; readonly percent: number | null }
  /** `noInternet`: the browser had no connection when the download gave up. */
  | { readonly status: 'failed'; readonly noInternet: boolean }
  /** `updateReady`: a newer version is downloaded and waits for a reload. */
  | { readonly status: 'ready'; readonly updateReady: boolean };

export interface OfflineMode {
  subscribe(listener: () => void): () => void;
  getState(): OfflineState;
  enable(): Promise<void>;
  disable(): Promise<void>;
  applyUpdate(): void;
}

/** Copies the game cache the page already holds, so turning offline play on does not download it again. */
async function seedGameCache(): Promise<void> {
  const storage = new CacheStorage();
  try {
    const { id, packSha256 } = await new OpenRS2Client().getManifest();
    const cache = await caches.open(OFFLINE_CACHE);
    const key = storedKey(packSha256);
    if (await cache.match(key)) return;
    // CacheManager records the hash only for a pack it has checked against it.
    if ((await storage.getCacheMeta(id))?.manifestHash !== packSha256) return;
    const pack = await storage.getCacheFile('cache.pack', id);
    if (pack) await cache.put(key, new Response(pack));
  } catch (error) {
    log.warn('Cache', 'Could not reuse the stored game cache for offline play; downloading it instead:', error);
  } finally {
    await storage.close().catch(() => {});
  }
}

function askWorkerToDownload(worker: ServiceWorker): Promise<DownloadResult> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (event: MessageEvent<DownloadResult>) => {
      port1.close();
      resolve(event.data);
    };
    worker.postMessage({ type: 'offline-download' } satisfies ToWorker, [port2]);
  });
}

/** Resolves once `worker` can serve the game, or has given up. */
function installed(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const check = () => {
      if (worker.state === 'activated') resolve(true);
      else if (worker.state === 'redundant') resolve(false);
    };
    worker.addEventListener('statechange', check);
    check();
  });
}

export function createOfflineMode(available: boolean, reload = () => window.location.reload()): OfflineMode {
  let state: OfflineState = available ? { status: 'off' } : { status: 'unavailable' };
  const listeners = new Set<() => void>();
  let registration: ServiceWorkerRegistration | null = null;
  let started = false;
  /** Bumped by every switch, so what an earlier one was waiting for no longer changes the state. */
  let turn = 0;

  const setState = (next: OfflineState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  const watched = new WeakSet<ServiceWorkerRegistration>();
  const refreshReady = () => setState({ status: 'ready', updateReady: Boolean(registration?.waiting) });

  const setFailed = () => setState({ status: 'failed', noInternet: navigator.onLine === false });

  const watchUpdates = (target: ServiceWorkerRegistration) => {
    if (watched.has(target)) return;
    watched.add(target);
    const watchWorker = (worker: ServiceWorker | null) =>
      worker?.addEventListener('statechange', () => {
        if (state.status === 'ready' && registration === target) refreshReady();
      });
    watchWorker(target.installing);
    target.addEventListener('updatefound', () => watchWorker(target.installing));
  };

  /** Follows `target` to a finished copy. */
  const follow = async (target: ServiceWorkerRegistration, thisTurn: number, verify: boolean) => {
    registration = target;
    watchUpdates(target);
    let ok = true;
    if (!target.active) {
      setState({ status: 'downloading', percent: null });
      const worker = target.installing ?? target.waiting;
      ok = worker !== null && (await installed(worker));
    } else if (verify) {
      // Turned off and on again without a reload, the browser revives the old worker as it was,
      // without installing it, but its files are gone.
      ok = (await askWorkerToDownload(target.active)).ok;
    }
    if (turn !== thisTurn) return;
    if (ok) refreshReady();
    else setFailed();
  };

  const start = async () => {
    navigator.serviceWorker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
      if (data?.type !== 'offline-progress' || state.status !== 'downloading') return;
      const { receivedBytes, totalBytes } = data;
      setState({
        status: 'downloading',
        percent: totalBytes > 0 ? Math.floor((receivedBytes / totalBytes) * 100) : 100,
      });
    });
    setInterval(() => {
      // Rejects without internet, which is no fault here.
      if (state.status === 'ready' && !state.updateReady) registration?.update().catch(() => {});
    }, UPDATE_CHECK_MS);
    const thisTurn = turn;
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing && turn === thisTurn) await follow(existing, thisTurn, false);
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (available && !started) {
        started = true;
        start().catch((error) => log.warn('Cache', 'Could not read the offline play state:', error));
      }
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    async enable() {
      if (!available || state.status === 'downloading' || state.status === 'ready') return;
      const thisTurn = ++turn;
      setState({ status: 'downloading', percent: null });
      try {
        await seedGameCache();
        if (turn !== thisTurn) return;
        const target = await navigator.serviceWorker.register(WORKER_URL, { updateViaCache: 'none' });
        if (turn !== thisTurn) {
          // Turned off while the browser was registering it, before there was anything to turn off.
          if (state.status === 'off') await target.unregister();
          return;
        }
        await follow(target, thisTurn, true);
      } catch (error) {
        log.warn('Cache', 'Could not turn on offline play:', error);
        if (turn === thisTurn) setFailed();
      }
    },
    async disable() {
      if (!available) return;
      turn++;
      setState({ status: 'off' });
      const target = registration ?? (await navigator.serviceWorker.getRegistration('/'));
      registration = null;
      await target?.unregister();
      await caches.delete(OFFLINE_CACHE);
    },
    applyUpdate() {
      const waiting = registration?.waiting;
      if (!waiting) return;
      waiting.addEventListener('statechange', () => {
        if (waiting.state === 'activated') reload();
      });
      waiting.postMessage({ type: 'offline-activate' } satisfies ToWorker);
    },
  };
}

/** Service workers need HTTPS (or localhost), and only a build has the files to list. */
export const offlineMode = createOfflineMode(
  import.meta.env.PROD && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'caches' in globalThis,
);
