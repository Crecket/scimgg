import type { ActorId } from '../core/actors/types';
import type { TickEvents } from '../core/events/TickEvents';

/** The clock an instance of the Theatre of Blood runs on from the moment it is made, 0 to 3. */
export const INSTANCE_CYCLE_TICKS = 4;

/** What the timer shows on `tick`. A click made while it shows 0 is taken on the first tick of a cycle. */
export function instanceTimerAt(tick: number): number {
  return tick % INSTANCE_CYCLE_TICKS;
}

/** The first tick at or after `tick` that starts a cycle. */
export function nextInstanceCycle(tick: number): number {
  return tick + ((INSTANCE_CYCLE_TICKS + 1 - (tick % INSTANCE_CYCLE_TICKS)) % INSTANCE_CYCLE_TICKS);
}

/**
 * ToB QoL's colors for the Nylocas and Xarpus rooms, green on the tick to go in on and red on the others
 * (BSD-2-Clause, `RoomSceneOverlay.drawInstanceTimer`):
 * https://github.com/damencs/tob-qol/blob/1dcf317412e5ecabfc8f2f337539d5db3c153e01/src/main/java/com/tobqol/rooms/RoomSceneOverlay.java
 */
const GO_COLOR = '#00ff00';
const WAIT_COLOR = '#ff0000';

/** Shows the timer over a player's head for this tick. */
export function emitInstanceTimer(tickEvents: TickEvents, playerId: ActorId, tick: number): void {
  const shown = instanceTimerAt(tick);
  tickEvents.emit({
    type: 'overhead_text',
    anchor: { kind: 'actor', actorId: playerId },
    overheadText: String(shown),
    overheadTextColor: shown === 0 ? GO_COLOR : WAIT_COLOR,
    durationCycles: 30,
  });
}
