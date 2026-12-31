import { REPLAY_CAPTURE_TRACKS, type RecordedReplayCapture, type ReplayCaptureTrack } from './format/capture';

const CAPTURE_LABELS: Readonly<Record<ReplayCaptureTrack, string>> = {
  cursorSamples: 'Mouse path',
  viewportSamples: 'Camera detail',
  cursorClicks: 'Clicks',
  prayerClicks: 'Prayer click timing',
  menuEvents: 'Menus',
  presentationSamples: 'Layout',
  modifierSamples: 'Held keys/buttons',
  overlays: 'Markers and plugin settings',
};

export function replayCaptureNotice(capture: RecordedReplayCapture | undefined): string | null {
  if (!capture) return null;
  const stopped: string[] = [];
  for (const track of REPLAY_CAPTURE_TRACKS) {
    const at = capture[track]?.stoppedAtMs ?? null;
    if (at === null) continue;
    const seconds = Math.floor(at / 1000);
    stopped.push(`${CAPTURE_LABELS[track]} at ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
  }
  return stopped.length > 0 ? `Capture limit reached: ${stopped.join('; ')}. Combat replay continues.` : null;
}
