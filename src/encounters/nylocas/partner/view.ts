import type { ActorId } from '../../../core/actors/types';
import { getChinchompaArea } from '../../../core/combat/player/chinchompa';
import { isScythe } from '../../../core/combat/player/scythe';
import { isCoreEvent } from '../../../core/events/types';
import type { PartnerObservation, PartnerTick } from '../../../core/partners/observation';
import { type PartnerView, sameTile, type Tile } from '../../../core/partners/view';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { getSpellCastInfo } from '../../../data/spellCatalog';
import { NYLOCAS_STYLES, type NylocasPillar, type NylocasStyle, nylocasNpcId } from '../../../npcs/nylocas/constants';
import { nylocasStyleAt } from '../../../npcs/nylocas/nylocas';
import { VASILIAS_ID, VASILIAS_NPC_IDS } from '../../../npcs/nylocas/vasilias';
import { NYLOCAS_KIND } from '../constants';
import { type NylocasRole, nylocasRole, nylocasRoleOfPartner } from '../roles';
import { NYLOCAS_CYCLE, NYLOCAS_WAVE_DELAYS, NYLOCAS_WAVES, type NylocasSpawn } from '../waves';
import { nextChangeAfter, type SeenVasilias } from './boss';
import { isDuo, nylocasDuty } from './duties';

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
  /** The supports that have fallen. */
  readonly fallen: readonly NylocasPillar[];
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
  /** What Nylo Death Indicators no longer draws for anyone in the Party: the hits on their way will kill it. */
  readonly foreseen: readonly ActorId[];
  /** The form the boss has, or null while he cannot be attacked. */
  readonly bossStyle: NylocasStyle | null;
  /** Whether the waves are over. */
  readonly cleared: boolean;
  /** Who plays what, as a team agrees outside. */
  readonly roles: Readonly<Record<ActorId, NylocasRole>>;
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
    fallen: (encounter.state.pillars ?? []).flatMap(({ key, fellOn }) => (fellOn === null ? [] : [key])),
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
    bossStyle:
      NYLOCAS_STYLES.find((style) => npcs.some(({ npcTypeId }) => npcTypeId === VASILIAS_NPC_IDS[style])) ?? null,
    cleared: encounter.state.bossTick !== null,
    foreseen: npcs.flatMap(({ id, deathForeseen }) => (deathForeseen ? [id] : [])),
    roles: Object.fromEntries([
      [PLAYER_ACTOR_ID, nylocasRole(state.mechanicsConfig)],
      ...(state.partners ?? []).flatMap(({ id, roleId }) => {
        const role = nylocasRoleOfPartner(roleId);
        return role ? [[id, role]] : [];
      }),
    ]),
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
  readonly planned:
    | (Pick<NylocasSpawn, 'styles' | 'pillar' | 'lane'> & {
        readonly wave: number;
        readonly duty: ReturnType<typeof nylocasDuty>;
      })
    | null;
  /** How full its bar was when last drawn, 0 to 1. */
  readonly health: number;
  /** Who attacked it in the wrong style, and can no longer hurt it. */
  readonly shutOut: readonly ActorId[];
  readonly incoming: readonly Incoming[];
  /** A small one that came by wave 28: it bursts by itself while the team clears what came after. */
  readonly expires: boolean;
  /** Shown dead already, though it still stands. */
  readonly foreseen: boolean;
  /** Whoever last attacked it in its style, or null. */
  readonly lastHit: { readonly by: ActorId; readonly tick: number } | null;
}

export interface NylocasPartnerView extends PartnerView {
  readonly fallen: NylocasFacts['fallen'];
  readonly wave: number;
  readonly roles: NylocasFacts['roles'];
  readonly nylocas: readonly SeenNylocas[];
  /** What the next wave brings, as it will stand when it comes. `appearedOn` is the first tick it can, as the room may hold it back. */
  readonly coming: readonly SeenNylocas[];
  /** Whoever has not attacked for a while: what is theirs is up to the others. */
  readonly idle: readonly ActorId[];
  readonly cleared: boolean;
  readonly boss: SeenVasilias | null;
}

/** Its style on `tick`, as anyone who knows the waves can tell. */
export function styleOn({ planned, style, appearedOn }: SeenNylocas, tick: number): NylocasStyle {
  return planned ? nylocasStyleAt(planned, tick - appearedOn) : style;
}

/** The longest anyone in 40 trios with a boss spawn by 2:57.6 on https://blert.io went from one attack to the next. */
const IDLE_AFTER = 20;
/** The Darker Wave of the trio guide on https://blert.io/guides/tob/nylocas/trio. */
const DIMMED_WAVE = 28;

export function createNylocasObserver(): (seen: PartnerObservation<NylocasFacts>) => NylocasPartnerView {
  const known = new Map<ActorId, SeenNylocas>();
  let dimmedOn: number | null = null;
  let bossCame: number | null = null;
  const lastAttack = new Map<ActorId, number>();
  let wave = 0;
  let nextWave: number | null = null;
  return ({ facts, attacks, ...view }) => {
    const { tick, npcs } = view;
    const duo = isDuo(Object.values(facts.roles));
    if (facts.wave >= DIMMED_WAVE) dimmedOn ??= tick;
    if (facts.wave !== wave) {
      wave = facts.wave;
      nextWave = wave < NYLOCAS_WAVES.length ? tick + NYLOCAS_WAVE_DELAYS[wave - 1] : null;
    }
    // Held back: it tries again a cycle later.
    while (nextWave !== null && nextWave <= tick) nextWave += NYLOCAS_CYCLE;
    const boss = npcs.find(({ id }) => id === VASILIAS_ID);
    if (boss) bossCame ??= tick;
    for (const id of known.keys()) if (!npcs.some((npc) => npc.id === id)) known.delete(id);
    for (const npc of npcs) {
      const form = facts.forms[npc.id];
      if (!form) continue;
      const old = known.get(npc.id);
      const spawns = old || facts.wave === 0 ? [] : NYLOCAS_WAVES[facts.wave - 1];
      const index = spawns.findIndex(
        ({ tile, big, styles }) => sameTile(tile, npc.tile) && big === form.big && styles[0] === form.style,
      );
      known.set(npc.id, {
        ...form,
        ...{ id: npc.id, tile: npc.tile, before: old?.tile ?? null, clickable: npc.clickable },
        appearedOn: old?.appearedOn ?? tick,
        planned: old
          ? old.planned
          : index === -1
            ? null
            : { ...spawns[index], wave: facts.wave, duty: nylocasDuty(facts.wave, index, duo) },
        health: facts.bars[npc.id] ?? old?.health ?? 1,
        shutOut: old?.shutOut ?? [],
        incoming: (old?.incoming ?? []).filter(({ lands }) => lands > tick),
        expires: !form.big && dimmedOn !== null && (old?.appearedOn ?? tick) <= dimmedOn,
        foreseen: facts.foreseen.includes(npc.id),
        lastHit: old?.lastHit ?? null,
      });
    }
    for (const { id } of view.party) if (facts.wave === 0 || !lastAttack.has(id)) lastAttack.set(id, tick);
    for (const { sourceId, targetId, style, lands } of attacks) {
      lastAttack.set(sourceId, tick);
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
            ? { ...nylo, incoming: [...nylo.incoming, { by: sourceId, lands }], lastHit: { by: sourceId, tick } }
            : { ...nylo, shutOut: [...nylo.shutOut, sourceId] },
        );
      }
    }
    return {
      ...{
        ...view,
        fallen: facts.fallen,
        wave: facts.wave,
        roles: facts.roles,
        nylocas: [...known.values()],
        coming: nextWave === null ? [] : comingOn(wave + 1, nextWave, duo),
        cleared: facts.cleared,
        idle: view.party.flatMap(({ id }) => (tick - lastAttack.get(id)! > IDLE_AFTER ? [id] : [])),
      },
      boss:
        boss && bossCame !== null && facts.bossStyle !== null
          ? { style: facts.bossStyle, clickable: boss.clickable, nextChange: nextChangeAfter(tick, bossCame) }
          : null,
    };
  };
}

const comingOn = (wave: number, tick: number, duo: boolean): readonly SeenNylocas[] =>
  NYLOCAS_WAVES[wave - 1].map((spawn, index) => ({
    ...{ id: `coming:${wave}:${index}`, tile: spawn.tile, before: null, clickable: false, appearedOn: tick },
    ...{ style: spawn.styles[0], big: spawn.big, aggressive: spawn.pillar === null },
    planned: { ...spawn, wave, duty: nylocasDuty(wave, index, duo) },
    ...{ health: 1, shutOut: [], incoming: [], expires: false, foreseen: false, lastHit: null },
  }));

/** Tiles from a tile to the nearest one of a Nylocas, 0 under it. */
export function distanceTo(at: Tile, big: boolean, [x, y]: Tile): number {
  const reach = big ? 1 : 0;
  return Math.max(at[0] - x, x - at[0] - reach, at[1] - y, y - at[1] - reach, 0);
}

/** A barrage and a chinchompa reach the 3x3 around the south-west tile of what they are thrown at. */
export const inClump = (tile: Tile, center: Tile): boolean =>
  Math.abs(tile[0] - center[0]) <= 1 && Math.abs(tile[1] - center[1]) <= 1;
