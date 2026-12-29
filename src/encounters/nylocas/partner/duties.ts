import type { ActorId } from '../../../core/actors/types';
import type { Tile } from '../../../core/partners/view';
import type { NylocasStyle } from '../../../npcs/nylocas/constants';
import type { NylocasRole } from '../roles';
import type { NylocasSpawn } from '../waves';
import { distanceTo, type NylocasPartnerView, type SeenNylocas } from './view';

/** Who goes for what, so that a team does not hit the same one twice. */

const PARTS = { g: 'mage', r: 'ranger', m: 'melee' } as const satisfies Record<string, NylocasRole>;
type Part = (typeof PARTS)[keyof typeof PARTS];

/**
 * Who takes each spawn of a wave, in the order of `waves.ts`: one letter goes for it, a second helps, and `-` is left to
 * whoever has nothing else. From the trio guide on https://blert.io/guides/tob/nylocas/trio (2026-12-29), and where that
 * says nothing or gives a choice, whoever attacked it most in 40 trios with a boss spawn by 2:57.6 on https://blert.io.
 */
const DUTIES: readonly string[] = [
  'm gm r', // 1
  'r m g',
  'g r m',
  'm gm r',
  'g m rm', // 5
  'm r g',
  'm g rg',
  'r m gr',
  'g rg m',
  'g g r r r r', // 10
  'g g g g mr',
  'm m gm r r',
  'm r m r g',
  'r g r g m',
  'g r - m r', // 15
  'g r r',
  'g g rm',
  'r r r',
  'g gr mr',
  'm g r', // 20
  'r r m m g g',
  'g m m r',
  'gm r r r',
  'm g r',
  'g r m', // 25
  'g m g',
  'g r g',
  'g - r r - -',
  'gm g m r r',
  'g r m r', // 30
  'g r r r r r',
];

export const nylocasDuty = (wave: number, index: number): readonly Part[] =>
  [...DUTIES[wave - 1].split(' ')[index]].flatMap((letter) =>
    letter === '-' ? [] : [PARTS[letter as 'g' | 'r' | 'm']],
  );

const PART_OF_STYLE = { magic: 'mage', range: 'ranger', melee: 'melee' } as const satisfies Record<NylocasStyle, Part>;

/** A team without one of the three parts has its Melee Freeze play it. In a team with all of them that one has the east lane. */
function plays(
  role: NylocasRole,
  part: Part,
  lane: NylocasSpawn['lane'] | null,
  team: ReadonlySet<NylocasRole>,
): boolean {
  if (part === 'ranger' || !team.has('freezer')) return role === part;
  const own = !team.has(part) || (lane === 'east' && team.has('mage') && team.has('melee'));
  return own ? role === 'freezer' : role === part;
}

interface Player {
  readonly id: ActorId;
  readonly tile: Tile;
  readonly role: NylocasRole;
}

/** Ticks after an attack that whoever made it is left to finish what it did not kill. */
const FINISHES = 5;

/** Where a character stands in line for a Nylocas. */
export interface Turn {
  /** How many of the team go before it: 0 for whoever the Nylocas belongs to. */
  readonly after: number;
  /** Whoever it belongs to has nothing nearer of its own, so that one is about to attack it. */
  readonly next: boolean;
}

export function turnsFor(
  { self, party, roles, tick }: NylocasPartnerView,
  open: readonly SeenNylocas[],
): ReadonlyMap<ActorId, Turn> {
  const players = [self, ...party].flatMap(({ id, tile, alive }): Player[] =>
    alive && roles[id] ? [{ id, tile, role: roles[id] }] : [],
  );
  const team = new Set(players.map(({ role }) => role));
  const claim = (nylo: SeenNylocas, { id, tile, role }: Player): number => {
    const lane = nylo.planned?.lane ?? null;
    const duty = nylo.planned?.duty ?? [PART_OF_STYLE[nylo.style]];
    const finishing = nylo.lastHit?.by === id && tick - nylo.lastHit.tick <= FINISHES;
    const part = duty.findIndex((wanted) => plays(role, wanted, lane, team));
    return (finishing ? 0 : part === -1 ? 3000 : 1000 * (part + 1)) + distanceTo(nylo.tile, nylo.big, tile);
  };
  const lines = open.map((nylo) => ({
    nylo,
    line: players
      .filter(({ id }) => !nylo.shutOut.includes(id))
      .map((player) => ({ id: player.id, claim: claim(nylo, player) }))
      .sort((a, b) => a.claim - b.claim || (a.id < b.id ? -1 : 1)),
  }));
  const nearest = new Map<ActorId, { readonly nylo: ActorId; readonly claim: number }>();
  for (const { nylo, line } of lines) {
    const first = line[0];
    if (first && first.claim < (nearest.get(first.id)?.claim ?? Number.POSITIVE_INFINITY)) {
      nearest.set(first.id, { nylo: nylo.id, claim: first.claim });
    }
  }
  return new Map(
    lines.map(({ nylo, line }) => {
      const after = Math.max(
        0,
        line.findIndex(({ id }) => id === self.id),
      );
      return [nylo.id, { after, next: after > 0 && nearest.get(line[0].id)?.nylo === nylo.id }];
    }),
  );
}
