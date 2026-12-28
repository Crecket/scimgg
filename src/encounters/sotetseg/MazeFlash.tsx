import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';

/** Policy: how long the light takes to come up over the end of the teleport, is full, and takes to go, in client cycles. */
const RISE_CYCLES = 11;
const FULL_CYCLES = 15;
const FADE_CYCLES = 45;

/** How strong the white light over the view is, `since` cycles after a maze moved the team. */
export function mazeFlashOpacity(since: number): number {
  if (since < 0) return Math.max(0, 1 + since / RISE_CYCLES);
  return Math.min(1, Math.max(0, 1 - (since - FULL_CYCLES) / FADE_CYCLES));
}

/** The bright white light as a maze begins, for the runner and for those who stay above. Clicks go through it. */
export function MazeFlash({ snapshot, cycle, viewSize }: EncounterInterfaceOverlayProps) {
  if (snapshot.kind !== 'sotetseg') return null;
  const { maze, teleportsOn = maze?.startedOn } = snapshot.state;
  if (teleportsOn === undefined || !viewSize) return null;
  const opacity = mazeFlashOpacity(cycle - teleportsOn * CLIENT_CYCLES_PER_TICK);
  if (opacity === 0) return null;
  return <div style={{ width: viewSize.width, height: viewSize.height, background: '#fff', opacity }} />;
}
