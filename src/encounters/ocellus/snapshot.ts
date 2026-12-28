import type { ActorId, DamageType } from '../../core/actors/types';
import type { Coordinate } from '../../types/simulation';
import type { OcellusQuadrant } from './arena';
import type { OcellusSource } from './constants';

/** Something that is about to hurt whoever holds one of its tiles as `tick` begins. */
export interface OcellusDanger {
  readonly source: OcellusSource;
  readonly tick: number;
  readonly tiles: readonly Coordinate[];
  readonly damage: readonly [number, number];
  readonly attackType: DamageType;
  /** Standing in it is what stops him from healing: a crack in phase 1. */
  readonly block?: true;
}

export interface OcellusPublicState {
  /** The phase, absent once he is dead. */
  readonly stage?: 1 | 2 | 3 | 4;
  readonly tankId?: ActorId;
  readonly quadrant?: OcellusQuadrant;
  /** The tick of his next sweep, which comes after every second attack. */
  readonly sweepTick?: number;
  readonly sweeps?: number;
  /** The style he turns away or sends back. */
  readonly guard?: 'melee' | 'range';
  readonly cueCutBeforeTick?: number;
}

export interface OcellusObject {
  readonly locId: number;
  readonly tile: Coordinate;
  readonly rotation: number;
  readonly shape: number;
  readonly seqId?: number;
  readonly startTick?: number;
}

export interface OcellusVisuals {
  /** The floor, portals, rocks and rubble as they stand. */
  readonly objects: readonly OcellusObject[];
  readonly dangers: readonly OcellusDanger[];
  /** Tiles that hurt on every tick from `from` up to `until`. */
  readonly ground: readonly { readonly tiles: readonly Coordinate[]; readonly from: number; readonly until: number }[];
  /** Where to go for something good: the orange portal, or a Soul Fragment. */
  readonly goals: readonly { readonly tile: Coordinate; readonly playerId?: ActorId }[];
  /** The ticks a protection prayer must be up on (a style), or down on (null). */
  readonly prayers: readonly { readonly tick: number; readonly style: DamageType | null }[];
  /** The ticks void chains crash, on the tile held two ticks before. */
  readonly chains: readonly number[];
  /** The quadrants still standing. */
  readonly open: readonly OcellusQuadrant[];
}
