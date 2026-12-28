import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';

/** Policy: how long the light is full, and how long it takes to go, in client cycles. */
const FULL_CYCLES = 15;
const FADE_CYCLES = 45;

/** How strong the white light over the view of a player he chooses is, `since` cycles after they were moved. */
export function chosenFlashOpacity(since: number): number {
  if (since < 0) return 0;
  return Math.min(1, Math.max(0, 1 - (since - FULL_CYCLES) / FADE_CYCLES));
}

/** The bright white light as the user is taken to the Shadow Realm. Clicks go through it. */
export function ChosenFlash({ snapshot, cycle, viewSize }: EncounterInterfaceOverlayProps) {
  const maze = snapshot.kind === 'sotetseg' ? snapshot.state.maze : undefined;
  if (maze?.runnerId !== PLAYER_ACTOR_ID || !viewSize) return null;
  const opacity = chosenFlashOpacity(cycle - maze.startedOn * CLIENT_CYCLES_PER_TICK);
  if (opacity === 0) return null;
  return <div style={{ width: viewSize.width, height: viewSize.height, background: '#fff', opacity }} />;
}
