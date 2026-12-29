import type { ActorId } from '../../../core/actors/types';
import { getChinchompaArea } from '../../../core/combat/player/chinchompa';
import { isScythe } from '../../../core/combat/player/scythe';
import { isCoreEvent } from '../../../core/events/types';
import type { PartnerObservation, PartnerTick } from '../../../core/partners/observation';
import { type PartnerView, sameTile, type Tile } from '../../../core/partners/view';
import { getSpellCastInfo } from '../../../data/spellCatalog';
import { NYLOCAS_STYLES, type NylocasPillar, type NylocasStyle, nylocasNpcId } from '../../../npcs/nylocas/constants';
import { nylocasStyleAt } from '../../../npcs/nylocas/nylocas';
import { NYLOCAS_KIND } from '../constants';
import { NYLOCAS_WAVES } from '../waves';

interface Form {
  readonly style: NylocasStyle;
  readonly big: boolean;
  readonly aggressive: boolean;
}
const FORMS: ReadonlyMap<number, Form> = new Map(
  NYLOCAS_STYLES.flatMap((style) =>
    [false, true].flatMap((big) =>
      [false, true].map((aggressive) => [nylocasNpcId(style, big, aggressive), { style, big, aggressive }] as const),
    ),
  ),
);

/** What one tick of the room shows. */
export interface NylocasFacts {
  /** The last wave that came in. */
  readonly wave: number;
  /** Each Nylocas by its looks. */
  readonly forms: Readonly<Record<ActorId, Form>>;
  /** Health bars on the ticks a hit draws them, 0 to 1. */
  readonly bars: Readonly<Record<ActorId, number>>;
  /** Who threw a barrage or a chinchompa on this tick, by the look of it. */
  readonly clumped: readonly ActorId[];
  /** Who swung a Scythe on this tick. */
  readonly swept: readonly ActorId[];
}

/**
 * Reads the room for a partner. What it leaves out: whom an aggressive one goes for, a split's pillar, how hard
 * anything will hit, health without a bar, and every seed.
 */
export function nylocasFacts({ state, events }: PartnerTick): NylocasFacts {
  const { encounter, npcs } = state;
  if (encounter.kind !== NYLOCAS_KIND) throw new Error(`a Nylocas partner cannot read '${encounter.kind}'`);
  const hit = new Set(events.flatMap((event) => (isCoreEvent(event, 'hit_applied') ? [event.targetId] : [])));
  return {
    wave: encounter.state.wave,
    forms: Object.fromEntries(
      npcs.flatMap(({ id, npcTypeId }) => {
        const form = FORMS.get(npcTypeId);
        return form ? [[id, { ...form }]] : [];
      }),
    ),
    bars: Object.fromEntries(npcs.filter(({ id }) => hit.has(id)).map(({ id, hp, maxHp }) => [id, hp / maxHp])),
    clumped: events.flatMap((event) =>
      isCoreEvent(event, 'attack_started') &&
      (getChinchompaArea(event.weaponId) !== undefined ||
        (event.spellId !== undefined && getSpellCastInfo(event.spellId)?.multiTarget !== undefined))
        ? [event.sourceId]
        : [],
    ),
    swept: events.flatMap((event) =>
      isCoreEvent(event, 'attack_started') && isScythe(event.weaponId) ? [event.sourceId] : [],
    ),
  };
}

/** An attack in the air in a style that hurts it. */
interface Incoming {
  readonly by: ActorId;
  readonly lands: number;
}

export interface SeenNylocas extends Form {
  readonly id: ActorId;
  readonly tile: Tile;
  /** Where it was a tick ago, or null on its first. */
  readonly before: Tile | null;
  readonly clickable: boolean;
  readonly appearedOn: number;
  /** Its styles by age and what it goes for, for one of a wave: they are the same in every room. Null for a split. */
  readonly planned: { readonly styles: readonly NylocasStyle[]; readonly pillar: NylocasPillar | null } | null;
  /** How full its bar was when last drawn, 0 to 1. */
  readonly health: number;
  /** Who attacked it in the wrong style, and can no longer hurt it. */
  readonly shutOut: readonly ActorId[];
  readonly incoming: readonly Incoming[];
  /** The last player it attacked, or null. */
  readonly attacked: ActorId | null;
}

export interface NylocasPartnerView extends PartnerView {
  readonly wave: number;
  readonly nylocas: readonly SeenNylocas[];
}

/** Its style on `tick`, as anyone who knows the waves can tell. */
export function styleOn({ planned, style, appearedOn }: SeenNylocas, tick: number): NylocasStyle {
  return planned ? nylocasStyleAt(planned, tick - appearedOn) : style;
}

export function createNylocasObserver(): (seen: PartnerObservation<NylocasFacts>) => NylocasPartnerView {
  const known = new Map<ActorId, SeenNylocas>();
  return ({ facts, attacks, ...view }) => {
    const { tick, npcs } = view;
    for (const id of known.keys()) if (!npcs.some((npc) => npc.id === id)) known.delete(id);
    for (const npc of npcs) {
      const form = facts.forms[npc.id];
      if (!form) continue;
      const old = known.get(npc.id);
      const spawn =
        old || facts.wave === 0
          ? undefined
          : NYLOCAS_WAVES[facts.wave - 1].find(
              ({ tile, big, styles }) => sameTile(tile, npc.tile) && big === form.big && styles[0] === form.style,
            );
      known.set(npc.id, {
        ...form,
        ...{ id: npc.id, tile: npc.tile, before: old?.tile ?? null, clickable: npc.clickable },
        appearedOn: old?.appearedOn ?? tick,
        planned: old ? old.planned : spawn ? { styles: spawn.styles, pillar: spawn.pillar } : null,
        health: facts.bars[npc.id] ?? old?.health ?? 1,
        shutOut: old?.shutOut ?? [],
        incoming: (old?.incoming ?? []).filter(({ lands }) => lands > tick),
        attacked: attacks.find(({ sourceId }) => sourceId === npc.id)?.targetId ?? old?.attacked ?? null,
      });
    }
    for (const { sourceId, targetId, style, lands } of attacks) {
      const target = known.get(targetId);
      if (!target) continue;
      const from = [view.self, ...view.party].find(({ id }) => id === sourceId)?.tile;
      const reached = [...known.values()].filter(
        (nylo) =>
          nylo.id === targetId ||
          (facts.clumped.includes(sourceId) && inClump(nylo.tile, target.tile)) ||
          // Which ones the sweep takes along does not show, only that it shuts out those of another style.
          (facts.swept.includes(sourceId) &&
            nylo.style !== style &&
            from !== undefined &&
            distanceTo(nylo.tile, nylo.big, from) <= 1),
      );
      for (const nylo of reached) {
        if (nylo.shutOut.includes(sourceId)) continue;
        known.set(
          nylo.id,
          nylo.style === style
            ? { ...nylo, incoming: [...nylo.incoming, { by: sourceId, lands }] }
            : { ...nylo, shutOut: [...nylo.shutOut, sourceId] },
        );
      }
    }
    return { ...view, wave: facts.wave, nylocas: [...known.values()] };
  };
}

/** Tiles from a tile to the nearest one of a Nylocas, 0 under it. */
export function distanceTo(at: Tile, big: boolean, [x, y]: Tile): number {
  const reach = big ? 1 : 0;
  return Math.max(at[0] - x, x - at[0] - reach, at[1] - y, y - at[1] - reach, 0);
}

/** A barrage and a chinchompa reach the 3x3 around the south-west tile of what they are thrown at. */
export const inClump = (tile: Tile, center: Tile): boolean =>
  Math.abs(tile[0] - center[0]) <= 1 && Math.abs(tile[1] - center[1]) <= 1;
