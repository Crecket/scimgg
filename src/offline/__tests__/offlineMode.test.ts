import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OFFLINE_CACHE } from '../offlineFiles';
import { createOfflineMode } from '../offlineMode';
import { createFakeCaches } from './fakeCaches';

vi.mock('../../cache/OpenRS2Client', () => ({
  OpenRS2Client: class {
    getManifest = async () => {
      throw new Error('no manifest in this test');
    };
  },
}));
vi.mock('../../util/Logger', () => ({ log: { warn: () => {}, debug: () => {} } }));

class FakeWorker extends EventTarget {
  readonly postMessage = vi.fn((message: { type: string }, transfer?: MessagePort[]) => {
    if (message.type === 'offline-download') transfer?.[0].postMessage({ ok: this.canDownload });
  });
  canDownload = true;
  constructor(public state: string) {
    super();
  }
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  active: FakeWorker | null = null;
  readonly update = vi.fn(async () => {});
  readonly unregister = vi.fn(async () => true);
}

let registration: FakeRegistration;
let existing: FakeRegistration | undefined;
let container: EventTarget & { getRegistration?: unknown; register?: ReturnType<typeof vi.fn> };

beforeEach(() => {
  registration = new FakeRegistration();
  existing = undefined;
  container = new EventTarget();
  container.getRegistration = async () => existing;
  container.register = vi.fn(async () => registration);
  vi.stubGlobal('navigator', { serviceWorker: container });
  vi.stubGlobal('caches', createFakeCaches());
});
afterEach(() => vi.unstubAllGlobals());

const mounted = (reload = vi.fn()) => {
  const mode = createOfflineMode(true, reload);
  mode.subscribe(() => {});
  return mode;
};
const report = (receivedBytes: number) =>
  container.dispatchEvent(
    Object.assign(new Event('message'), { data: { type: 'offline-progress', receivedBytes, totalBytes: 200 } }),
  );

describe('offline mode', () => {
  it('is off, and registers nothing, until it is turned on', async () => {
    const mode = mounted();
    await Promise.resolve();
    expect(mode.getState()).toEqual({ status: 'off' });
    expect(container.register).not.toHaveBeenCalled();
  });

  it('shows the download, then that it is ready', async () => {
    const mode = mounted();
    const worker = new FakeWorker('installing');
    registration.installing = worker;
    const enabling = mode.enable();
    await vi.waitFor(() => expect(container.register).toHaveBeenCalled());
    report(50);
    expect(mode.getState()).toEqual({ status: 'downloading', percent: 25 });
    worker.become('activated');
    await enabling;
    expect(mode.getState()).toEqual({ status: 'ready', updateReady: false });
  });

  it('reports a download that failed', async () => {
    const mode = mounted();
    registration.installing = new FakeWorker('redundant');
    await mode.enable();
    expect(mode.getState()).toEqual({ status: 'failed', noInternet: false });
  });

  it('downloads again when the browser revives a worker whose files were deleted', async () => {
    const mode = mounted();
    registration.active = new FakeWorker('activated');
    await mode.enable();
    expect(registration.active.postMessage).toHaveBeenCalledWith({ type: 'offline-download' }, [expect.anything()]);
    expect(mode.getState()).toEqual({ status: 'ready', updateReady: false });
  });

  it('turns off during a download, deleting what was stored, and stays off', async () => {
    const mode = mounted();
    const worker = new FakeWorker('installing');
    registration.installing = worker;
    const enabling = mode.enable();
    await vi.waitFor(() => expect(container.register).toHaveBeenCalled());
    await caches.open(OFFLINE_CACHE);
    await mode.disable();
    worker.become('redundant');
    await enabling;
    expect(registration.unregister).toHaveBeenCalled();
    expect(await caches.has(OFFLINE_CACHE)).toBe(false);
    expect(mode.getState()).toEqual({ status: 'off' });
  });

  it('is still on after a reload, and offers a downloaded update', async () => {
    existing = registration;
    registration.active = new FakeWorker('activated');
    const reload = vi.fn();
    const mode = mounted(reload);
    await vi.waitFor(() => expect(mode.getState()).toEqual({ status: 'ready', updateReady: false }));

    const next = new FakeWorker('installing');
    registration.installing = next;
    registration.dispatchEvent(new Event('updatefound'));
    registration.waiting = next;
    next.become('installed');
    expect(mode.getState()).toEqual({ status: 'ready', updateReady: true });

    mode.applyUpdate();
    expect(next.postMessage).toHaveBeenCalledWith({ type: 'offline-activate' });
    expect(reload).not.toHaveBeenCalled();
    next.become('activated');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('checks for a new version every 15 minutes while it is on, and never while it is off', async () => {
    vi.useFakeTimers();
    try {
      mounted();
      await vi.advanceTimersByTimeAsync(900_000);
      expect(registration.update).not.toHaveBeenCalled();

      existing = registration;
      registration.active = new FakeWorker('activated');
      mounted();
      await vi.advanceTimersByTimeAsync(900_000);
      expect(registration.update).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});
