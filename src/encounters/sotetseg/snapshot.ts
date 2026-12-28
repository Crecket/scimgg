import type { ActorId } from '../../core/actors/types';
import type { Coordinate } from '../../types/simulation';

export interface SotetsegMaze {
  /** Who was chosen. Only they are shown the whole path. */
  readonly runnerId: ActorId;
  /** The tick everyone was moved to its start. */
  readonly startedOn: number;
  /** The safe tiles in walking order. */
  readonly path: readonly Coordinate[];
  /** The safe tile the runner stands on, which glows for everyone else. */
  readonly lit: Coordinate | null;
}

export interface SotetsegHiddenPartner {
  readonly id: ActorId;
  readonly hidden: true;
}

export interface SotetsegPublicState {
  /** 1 to 3: one more than the mazes begun. */
  readonly phase: 1 | 2 | 3;
  readonly maze?: SotetsegMaze;
  /** The partners the user cannot see during a maze: the runner is in the Shadow Realm, apart from everyone else. */
  readonly partners?: readonly SotetsegHiddenPartner[];
}

export type SotetsegVisuals = Record<string, never>;
