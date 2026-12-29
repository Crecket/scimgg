import type { NylocasPillar } from '../../npcs/nylocas/constants';

export interface NylocasPillarState {
  readonly key: NylocasPillar;
  readonly hp: number;
  /** Null while it stands. */
  readonly fellOn: number | null;
}

export interface NylocasPublicState {
  /** The last wave that spawned, 0 before the first. */
  readonly wave: number;
  /** Every Nylocas not gone yet, dying ones included. */
  readonly alive: number;
  readonly cap: number;
  /** Times a wave has been held back by a full room. */
  readonly stalls: number;
  /** Null while everyone is outside. */
  readonly startTick: number | null;
  /** The tick the boss drops in, or null while there are waves to clear. */
  readonly bossTick: number | null;
  /** Absent in recordings from before supports could fall. */
  readonly pillars?: readonly NylocasPillarState[];
}

export type NylocasVisuals = Record<string, never>;
