import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';

/** Policy: how long the light is full, and how long it takes to go, in client cycles. */
const FULL_CYCLES = 15;
const FADE_CYCLES = 45;

/** How strong the white light over the view is, `since` cycles after a maze moved the team. */
export function mazeFlashOpacity(since: number): number {
  if (since < 0) return 0;
  return Math.min(1, Math.max(0, 1 - (since - FULL_CYCLES) / FADE_CYCLES));
}

/** Recorded: interface 98 lies black over the runner's view, at opacity 150 of 255, from a tick after they arrive until they are back. */
const DARK_OPACITY = 105 / 255;
const DARK_AFTER_CYCLES = CLIENT_CYCLES_PER_TICK;

/** The bright white light as a maze begins, for the runner and for those who stay above, and the dark of the Shadow Realm. Clicks go through both. */
export function MazeFlash({ snapshot, cycle, viewSize, hideFlash }: EncounterInterfaceOverlayProps) {
  const maze = snapshot.kind === 'sotetseg' ? snapshot.state.maze : undefined;
  if (maze === undefined || !viewSize) return null;
  const since = cycle - maze.startedOn * CLIENT_CYCLES_PER_TICK;
  const light = hideFlash ? 0 : mazeFlashOpacity(since);
  const isDark = maze.runnerId === PLAYER_ACTOR_ID && !maze.isRunnerOut && since >= DARK_AFTER_CYCLES;
  if (light === 0 && !isDark) return null;
  const layer = { position: 'absolute', inset: 0 } as const;
  return (
    <div style={{ position: 'relative', width: viewSize.width, height: viewSize.height }}>
      {isDark && (
        <div data-testid="shadow-realm-dark" style={{ ...layer, background: '#000', opacity: DARK_OPACITY }} />
      )}
      {light > 0 && <div data-testid="maze-light" style={{ ...layer, background: '#fff', opacity: light }} />}
    </div>
  );
}
