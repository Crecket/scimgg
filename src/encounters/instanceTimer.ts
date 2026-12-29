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

/** Shows the timer over a player's head for this tick. */
export function emitInstanceTimer(tickEvents: TickEvents, playerId: ActorId, tick: number): void {
  tickEvents.emit({
    type: 'overhead_text',
    anchor: { kind: 'actor', actorId: playerId },
    overheadText: String(instanceTimerAt(tick)),
    durationCycles: 30,
  });
}
