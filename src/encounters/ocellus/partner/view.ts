import type { ActorId, DamageType } from '../../../core/actors/types';
import type { PartnerObservation, PartnerTick } from '../../../core/partners/observation';
import { type PartnerView, sameTile, type Tile } from '../../../core/partners/view';
import { cornerTiles } from '../arena';
import { OCELLUS_ID, OCELLUS_KIND } from '../constants';
import type { OcellusPublicState, OcellusVisuals } from '../snapshot';

/** Everything here is drawn as it stands, or is the same in every fight (the count to his next sweep). */
export interface OcellusFacts {
  readonly state: OcellusPublicState;
  readonly visuals: Omit<OcellusVisuals, 'objects'>;
}

/** Leaves out his hitpoints, the attacks he will choose, how hard anything hits, and every seed. */
export function ocellusFacts({ state: { encounter } }: PartnerTick): OcellusFacts {
  if (encounter.kind !== OCELLUS_KIND) throw new Error(`an Ocellus partner cannot read '${encounter.kind}'`);
  const { objects: _objects, ...visuals } = encounter.visuals;
  return structuredClone({ state: encounter.state, visuals });
}

export interface OcellusPartnerView extends PartnerView, OcellusFacts {
  /** His south-west tile. */
  readonly stand: Tile | null;
  /** The tile held a tick ago. */
  readonly heldBefore: Tile;
  /** Attacks on this character still in the air. */
  readonly incoming: readonly { readonly style: DamageType; readonly lands: number }[];
  /** The style he last threw. */
  readonly lastStyle: DamageType | null;
  /** The corner it stands at while it tanks, a place in {@link cornerTiles} and always an even one. */
  readonly corner: number;
}

export function createOcellusObserver(): (seen: PartnerObservation<OcellusFacts>) => OcellusPartnerView {
  let jumpedOn: number | undefined;
  let last: Tile | null = null;
  let incoming: OcellusPartnerView['incoming'][number][] = [];
  let lastStyle: DamageType | null = null;
  let corner = 0;
  let stoodOn: Tile | null = null;
  let sweepDue: number | undefined;
  let tankId: ActorId | undefined;

  return ({ facts, attacks, ...view }) => {
    const { tick, self, npcs } = view;
    if (facts.state.cueCutBeforeTick !== jumpedOn) {
      jumpedOn = facts.state.cueCutBeforeTick;
      incoming = [];
      lastStyle = null;
      sweepDue = undefined;
      stoodOn = null;
    }
    const stand = npcs.find(({ id }) => id === OCELLUS_ID)?.tile ?? null;
    const his = attacks.filter(({ sourceId, targetId }) => sourceId === OCELLUS_ID && targetId === self.id);
    incoming = [...incoming, ...his.map(({ style, lands }) => ({ style, lands }))].filter(({ lands }) => lands > tick);
    lastStyle = his.at(-1)?.style ?? lastStyle;

    if (facts.state.stage === 3 && stand !== null) {
      const tiles = cornerTiles([stand[0], stand[1]]);
      if (stoodOn === null || !sameTile(stoodOn, stand) || tankId !== facts.state.tankId) {
        // Whichever corner is nearest as he turns up.
        corner = [0, 2, 4, 6].reduce((best, at) =>
          distance(tiles[at], self.tile) < distance(tiles[best], self.tile) ? at : best,
        );
        sweepDue = undefined;
      }
      stoodOn = stand;
      if (sweepDue !== undefined && tick >= sweepDue) corner = (corner + 2) % tiles.length;
      // Never the middle of a side for want of a clean corner: the next side round whose two ends are both clear.
      const spoilt = (tile: Tile) =>
        [...facts.visuals.ground, ...facts.visuals.dangers.filter(({ source }) => source === 'Rubble')].some(
          ({ tiles: bad }) => bad.some((other) => sameTile(other, tile)),
        );
      const clean = [0, 2, 4, 6]
        .map((on) => (corner + on) % tiles.length)
        .find((at) => !spoilt(tiles[at]) && !spoilt(tiles[at + 1]));
      corner = clean ?? corner;
      sweepDue =
        facts.state.sweepTick !== undefined && facts.state.sweepTick > tick ? facts.state.sweepTick : undefined;
    }
    tankId = facts.state.tankId;
    const heldBefore = last ?? self.tile;
    last = self.tile;
    return { ...view, ...facts, stand, heldBefore, incoming: [...incoming], lastStyle, corner };
  };
}

export const distance = (a: Tile, b: Tile): number => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
