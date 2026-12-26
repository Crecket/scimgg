/** What the page and the service worker say to each other. */

export type ToWorker =
  /** Take over from the running version now, rather than once every tab of it is closed. */
  | { readonly type: 'offline-activate' }
  /** Download whatever is missing, and answer on the message's port. */
  | { readonly type: 'offline-download' };

export type DownloadResult = { readonly ok: boolean };

export type FromWorker = {
  readonly type: 'offline-progress';
  readonly receivedBytes: number;
  readonly totalBytes: number;
};
