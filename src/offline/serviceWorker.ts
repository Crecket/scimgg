/**
 * The service worker behind Settings → Offline play, bundled to `dist/sw.js` by
 * scripts/build-offline.ts. Only registered once a player turns it on; see
 * docs/architecture/offline-play.md. Kept small, because browsers fetch it again and again to look for
 * updates; without the app's polyfills, it must not use what they add (Object.hasOwn, Array.at).
 */

import type { DownloadResult, FromWorker, ToWorker } from './messages';
import { type CompactIndex, expandIndex } from './offlineFiles';
import { createOfflineReader, downloadMissing, offlinePathOf, pruneStored } from './offlineStore';

/** The build's own index. Part of the worker's bytes, so a release that changes any file is a new worker. */
declare const __OFFLINE_INDEX__: CompactIndex;

// TypeScript's `webworker` library cannot be loaded beside `dom`, so only what is used here is typed.
interface ExtendableEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface WorkerFetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(response: Promise<Response>): void;
}
interface WorkerMessageEvent extends ExtendableEvent {
  readonly data: ToWorker;
  readonly ports: readonly MessagePort[];
}
interface WorkerScope {
  readonly registration: ServiceWorkerRegistration;
  readonly clients: {
    matchAll(options?: {
      includeUncontrolled?: boolean;
    }): Promise<ReadonlyArray<{ postMessage(message: FromWorker): void }>>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: WorkerFetchEvent) => void): void;
  addEventListener(type: 'message', listener: (event: WorkerMessageEvent) => void): void;
}

const scope = self as unknown as WorkerScope;
const index = expandIndex(__OFFLINE_INDEX__);
const readOffline = createOfflineReader(index);

const downloadAll = () =>
  downloadMissing(index, (receivedBytes, totalBytes) => {
    void scope.clients.matchAll({ includeUncontrolled: true }).then((clients) => {
      for (const client of clients) client.postMessage({ type: 'offline-progress', receivedBytes, totalBytes });
    });
  });

/** A reload is the player's own moment to update: with one tab open, it takes the downloaded version. */
async function updatesOnThisLoad(): Promise<boolean> {
  const { waiting } = scope.registration;
  if (!waiting || (await scope.clients.matchAll()).length > 1) return false;
  waiting.postMessage({ type: 'offline-activate' } satisfies ToWorker);
  return true;
}

scope.addEventListener('install', (event) => event.waitUntil(downloadAll()));

scope.addEventListener('activate', (event) => {
  // A newer version still downloading has files here that this index does not name; it prunes when its turn comes.
  if (!scope.registration.installing) event.waitUntil(pruneStored(index));
});

scope.addEventListener('message', (event) => {
  if (event.data?.type === 'offline-activate') {
    event.waitUntil(scope.skipWaiting());
  } else if (event.data?.type === 'offline-download') {
    const answer = (result: DownloadResult) => event.ports[0]?.postMessage(result);
    event.waitUntil(
      downloadAll().then(
        () => answer({ ok: true }),
        () => answer({ ok: false }),
      ),
    );
  }
});

scope.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  const isNavigation = request.mode === 'navigate';
  const path = offlinePathOf(index, url, isNavigation);
  if (path === null) return;
  event.respondWith(
    (async () => {
      if (isNavigation && path === '/index.html' && (await updatesOnThisLoad())) {
        // This worker cannot answer for the next one, so the browser asks again once it has taken over.
        return new Response('', { headers: { 'Content-Type': 'text/html', Refresh: '0' } });
      }
      return (await readOffline(path).catch(() => null)) ?? fetch(request);
    })(),
  );
});
