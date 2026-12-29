import type { ActorId } from '../../core/actors/types';
import type { Coordinate } from '../../types/simulation';
import { SOTETSEG_ROOM_CYCLE } from './constants';

export interface SotetsegMaze {
  /** Who was chosen. Only they are shown the whole path. */
  readonly runnerId: ActorId;
  /** The tick everyone was moved to its start. */
  readonly startedOn: number;
  /** The safe tiles in walking order, in the arena; the runner's lie under them in the Shadow Realm. */
  readonly path: readonly Coordinate[];
  /** The arena tile over the one the runner stands on, which glows for everyone else. */
  readonly lit: Coordinate | null;
  /** The Shadow Realm tiles that went off under the runner on this tick. */
  readonly wrong: readonly Coordinate[];
  /** The runner is back in the arena, where their view is no longer dark, and the maze ends with the room's cycle. */
  readonly isRunnerOut: boolean;
}

/** The room's clock on `tick`, from 1 to 4. The tornado is looked for on 4. */
export const sotetsegRoomTick = (tick: number, roomOffset: number): number =>
  ((tick + roomOffset) % SOTETSEG_ROOM_CYCLE) + 1;

export interface SotetsegHiddenPartner {
  readonly id: ActorId;
  readonly hidden: true;
}

export interface SotetsegPublicState {
  /** 1 to 3: one more than the mazes begun. */
  readonly phase: 1 | 2 | 3;
  /** Added to a tick, its place in the room's 4-tick cycle ({@link sotetsegRoomTick}). */
  readonly roomOffset: number;
  /** The tick of the last practice jump, which took what was in the air with it. */
  readonly jumpedOn?: number;
  readonly maze?: SotetsegMaze;
  /** The partners the user cannot see during a maze: the runner is in the Shadow Realm, apart from everyone else. */
  readonly partners?: readonly SotetsegHiddenPartner[];
}

export type SotetsegVisuals = Record<string, never>;
