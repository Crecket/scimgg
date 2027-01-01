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
 * Who takes each spawn of a wave, in the order of `waves.ts`. They go for it in this order, a capital whatever the
 * others do and a small letter only to help, and `-` is left to whoever has nothing else. A number is the age it is left alone
 * until, so that its splits come after the wave check that they would hold up. From the trio guide on
 * https://blert.io/guides/tob/nylocas/trio (2026-12-29), and where that says nothing or gives a choice, what most of 40
 * trios with a boss spawn by 2:57.6 did on https://blert.io.
 */
const DUTIES: readonly string[] = [
  'M GM R', // 1
  'R M18 g',
  'G R m',
  'm GM R',
  'G M RM', // 5
  'M R G',
  'M G RG',
  'R M GR',
  'G RG M',
  'Gr G R R R R', // 10
  'G G G G MR',
  'M M Gm R R',
  'M22 R M R G',
  'R14 G R Gr M',
  'G R - M R', // 15
  'G R R',
  'G G Rm',
  'R16 R16 R14',
  'G3 Gr3 Mr3',
  'M G R', // 20
  'R R M M G G',
  'G M M R',
  'Gm R R R',
  'M G R',
  'G R M', // 25
  'G M10 G',
  'G R G',
  'g - r r - -',
  'Gm G M R R',
  'G R M R', // 30
  'G R R R R R',
];

interface Duty {
  readonly parts: readonly { readonly part: Part; readonly helps: boolean }[];
  /** The age it is left alone until. */
  readonly from: number;
}

const PLAN: readonly (readonly Duty[])[] = DUTIES.map((wave) =>
  wave.split(' ').map((duty) => {
    const [, letters, from] = /^([a-zA-Z-]+)(\d*)$/.exec(duty)!;
    return {
      parts: [...letters].flatMap((letter) =>
        letter === '-'
          ? []
          : [
              {
                part: PARTS[letter.toLowerCase() as 'g' | 'r' | 'm'],
                helps: letter === letter.toLowerCase(),
              },
            ],
      ),
      from: Number(from),
    };
  }),
);

export const nylocasDuty = (wave: number, index: number): Duty => PLAN[wave - 1][index];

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

/** Whether the guide has this one go for it, whatever the others do. */
export function isJob({ self, party, roles }: NylocasPartnerView, { planned }: Pick<SeenNylocas, 'planned'>): boolean {
  const role = roles[self.id];
  if (!planned || !role) return false;
  const team = new Set([self, ...party].flatMap(({ id, alive }) => (alive && roles[id] ? [roles[id]] : [])));
  return planned.duty.parts.some(({ part, helps }) => !helps && plays(role, part, planned.lane, team));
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
  { self, party, roles, tick, idle }: NylocasPartnerView,
  open: readonly SeenNylocas[],
): ReadonlyMap<ActorId, Turn> {
  const players = [self, ...party].flatMap(({ id, tile, alive }): Player[] =>
    alive && roles[id] && !idle.includes(id) ? [{ id, tile, role: roles[id] }] : [],
  );
  const team = new Set(players.map(({ role }) => role));
  const claim = (nylo: SeenNylocas, { id, tile, role }: Player): number => {
    const lane = nylo.planned?.lane ?? null;
    const duty = nylo.planned?.duty.parts.map(({ part }) => part) ?? [PART_OF_STYLE[nylo.style]];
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
