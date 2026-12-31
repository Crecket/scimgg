import type { RecordedReplayCapture, ReplayCaptureTrack } from '../replay/format/capture';

export function isReplayTrackAvailable(
  capture: RecordedReplayCapture | undefined,
  track: ReplayCaptureTrack,
  playheadMs: number,
): boolean {
  if (!capture) return true;
  const status = capture[track];
  if (!status || status.provenance === 'not-recorded') return false;
  return status.stoppedAtMs === null || playheadMs < status.stoppedAtMs;
}
