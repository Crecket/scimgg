import type { ReplayPrayerClick } from '../core/ReplayRecorder';
import type { ReplayFrameStore } from '../core/replayFrameStore';
import { frameIndexAtMs, frameStartMs, type ReplayTimelineFrame } from '../core/replayTimeline';
import { PRAYER_FLICK_BARS, type PrayerFlickClick, prunePrayerFlickClicks } from './prayerFlick';
import { EMPTY_PRAYER_FLICK_SNAPSHOT, type PrayerFlickSnapshot } from './prayerFlickTimeline';

/**
 * What the Prayer Flick Helper shows at a point in a replay: the recorded clicks made by then,
 * against the recorded ticks' real starts and lengths. Ticks are numbered by frame, so the bars
 * always run on even where the engine's own tick numbers jump.
 */
function replayPrayerFlickSnapshot(
  frames: readonly ReplayTimelineFrame[],
  clicks: readonly ReplayPrayerClick[],
  frameIndex: number,
  clickCount: number,
): PrayerFlickSnapshot {
  const startTime = frameStartMs(frames, frameIndex);
  const previousStartTimes: number[] = [];
  for (let index = frameIndex - 1; index >= 0 && previousStartTimes.length < PRAYER_FLICK_BARS; index--) {
    previousStartTimes.push(frameStartMs(frames, index));
  }
  const window = {
    tick: frameIndex,
    startTime,
    durationMs: frameStartMs(frames, frameIndex + 1) - startTime,
    previousStartTimes,
  };
  // From the last click back to the first the bars cannot show, so a long fight costs no more than a short one.
  const oldestStartMs = frameStartMs(frames, frameIndex - (PRAYER_FLICK_BARS - 1));
  const shown: PrayerFlickClick[] = [];
  for (let index = clickCount - 1; index >= 0; index--) {
    const { tMs, arrivalMs, kind } = clicks[index];
    if (arrivalMs < oldestStartMs) break;
    shown.push({ id: index, kind, clickTime: tMs, arrivalTime: arrivalMs });
  }
  return { window, clicks: prunePrayerFlickClicks(shown.reverse(), window) };
}

/** How many clicks, in time order, were made at or before `playheadMs`. */
function clicksMadeBy(clicks: readonly ReplayPrayerClick[], playheadMs: number): number {
  let lower = 0;
  let upper = clicks.length;
  while (lower < upper) {
    const middle = (lower + upper) >> 1;
    if (clicks[middle].tMs <= playheadMs) lower = middle + 1;
    else upper = middle;
  }
  return lower;
}

/**
 * The frame on screen and the time in it. A scrub preview shows its frame from the start, a takeover's
 * the frame completed.
 */
function displayedTime(store: ReplayFrameStore): { frameIndex: number; playheadMs: number } | null {
  const { history, preview, playheadMs } = store.getSnapshot();
  if (!history?.length) return null;
  if (!preview) return { frameIndex: frameIndexAtMs(history, playheadMs), playheadMs };
  const { frameIndex, completedBoundary } = preview;
  return { frameIndex, playheadMs: frameStartMs(history, completedBoundary ? frameIndex + 1 : frameIndex) };
}

/** Whether the replay holds prayer click times at the point on screen. */
export function hasReplayPrayerClicks(store: ReplayFrameStore): boolean {
  const displayed = displayedTime(store);
  return displayed !== null && store.isTrackAvailable('prayerClicks', displayed.playheadMs);
}

/**
 * Reads the helper's snapshot off the replay playhead. The result keeps its identity until the
 * tick or the clicks on screen change, so playback re-renders the panel only then.
 */
export function createReplayPrayerFlickReader(store: ReplayFrameStore): () => PrayerFlickSnapshot {
  let key: readonly unknown[] = [];
  let snapshot = EMPTY_PRAYER_FLICK_SNAPSHOT;
  return () => {
    const { history } = store.getSnapshot();
    const displayed = displayedTime(store);
    if (!history || !displayed) return EMPTY_PRAYER_FLICK_SNAPSHOT;
    const clicks = store.getPrayerClicks();
    const clickCount = clicksMadeBy(clicks, displayed.playheadMs);
    const nextKey = [history, clicks, displayed.frameIndex, clickCount];
    if (nextKey.some((value, index) => value !== key[index])) {
      key = nextKey;
      snapshot = replayPrayerFlickSnapshot(history, clicks, displayed.frameIndex, clickCount);
    }
    return snapshot;
  };
}

/** How far through the tick on screen the playhead is, `0` to `1`. */
export function replayTickProgress(store: ReplayFrameStore): number {
  const { history } = store.getSnapshot();
  const displayed = displayedTime(store);
  if (!history || !displayed) return 0;
  const startMs = frameStartMs(history, displayed.frameIndex);
  const lengthMs = frameStartMs(history, displayed.frameIndex + 1) - startMs;
  return lengthMs > 0 ? Math.min(1, Math.max(0, (displayed.playheadMs - startMs) / lengthMs)) : 0;
}
