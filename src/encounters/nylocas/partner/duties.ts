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
 * until, so that its splits come after the wave check that they would hold up, or what comes before it is done first. From the trio guide on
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
  'R8 M GR',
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

/**
 * The same for two players, one of them the ranger: the other, `g`, has the magic and the melee ones both. From 78 duos with
 * a boss spawn by 3:24 on https://blert.io (2027-01-01): a capital where at least 60% of them took it, a small letter
 * from 20%. They let all three big ones of wave 17 go. Wave 15's west one that goes for the players is the ranger's in
 * 76 of 99 duos of any speed.
 */
const DUO_DUTIES: readonly string[] = [
  '- G R', // 1
  'R R G',
  'G R -',
  'G G R',
  'G G R', // 5
  'G R Gr',
  'G r R',
  'R G G',
  'g R G',
  'R R R R R R', // 10
  'G G Gr G R',
  'G G - - G',
  'G28 R G R Rg',
  'R16 r R G G',
  'R R - G Rg', // 15
  'R R Rg',
  '- - -',
  'R16 R14 R',
  'G3 G10 gr',
  '- G R', // 20
  'R R - - g R',
  'g - G -',
  '- Rg R R',
  'G Gr R',
  '- R G', // 25
  '- G21 G',
  'g R G',
  '- - Rg R - -',
  '- g G R R',
  'G R g R', // 30
  'Gr R R r R R',
];

interface Duty {
  readonly parts: readonly { readonly part: Part; readonly helps: boolean }[];
  /** The age it is left alone until. */
  readonly from: number;
}

const planOf = (duties: readonly string[]): readonly (readonly Duty[])[] =>
  duties.map((wave) =>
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

const PLAN = planOf(DUTIES);
const DUO_PLAN = planOf(DUO_DUTIES);

export const nylocasDuty = (wave: number, index: number, duo = false): Duty => (duo ? DUO_PLAN : PLAN)[wave - 1][index];

/** Two players of whom one is the ranger, so that the other has both other styles. */
export const isDuo = (roles: readonly NylocasRole[]): boolean =>
  roles.length === 2 && roles.filter((role) => role === 'ranger').length === 1;

const PART_OF_STYLE = { magic: 'mage', range: 'ranger', melee: 'melee' } as const satisfies Record<NylocasStyle, Part>;

/** In a party this large the Melee Freeze is a second Mage. */
export const SECOND_MAGE_FROM = 5;

type Member = Pick<Player, 'id' | 'role'>;

/**
 * Whether `member` has this part of a Nylocas. A team without one of the three parts has its Melee Freeze play it, and in
 * a party of four with all of them that one has the east lane. Two who play the same part share the lanes, one the east
 * and one the others, as in 12 rooms of five with a boss spawn by 2:54 on https://blert.io. There both Mages went for
 * most of the big magic ones.
 */
function plays(
  { id, role }: Member,
  part: Part,
  { lane = null, big = false }: { readonly lane?: NylocasSpawn['lane'] | null; readonly big?: boolean },
  team: readonly Member[],
  players: number,
): boolean {
  const has = (wanted: NylocasRole) => team.some((member) => member.role === wanted);
  if (players === 2 && has('ranger')) return (part === 'ranger') === (role === 'ranger');
  const second = players >= SECOND_MAGE_FROM && has('mage');
  if (has('freezer') && !second && part !== 'ranger') {
    const own = !has(part) || (lane === 'east' && has('mage') && has('melee'));
    if (own) return role === 'freezer';
  }
  const partOf = (member: Member) => (member.role === 'freezer' ? (second ? 'mage' : null) : member.role);
  if (partOf({ id, role }) !== part) return false;
  const sharing = team.filter((member) => partOf(member) === part);
  if (sharing.length < 2 || lane === null || (part === 'mage' && big)) return true;
  // The Mage before the Melee Freeze, and otherwise in the order they were picked.
  const order = [...sharing].sort((a, b) =>
    a.role === b.role ? (a.id < b.id ? -1 : 1) : a.role === 'freezer' ? 1 : -1,
  );
  return (lane === 'east' ? order[1] : order[0]).id === id;
}

/** Whether the guide has this one go for it, whatever the others do. */
export function isJob(
  { self, party, roles }: NylocasPartnerView,
  { planned, big }: Pick<SeenNylocas, 'planned' | 'big'>,
): boolean {
  const role = roles[self.id];
  if (!planned || !role) return false;
  const team = [self, ...party].flatMap(({ id, alive }) => (alive && roles[id] ? [{ id, role: roles[id] }] : []));
  return planned.duty.parts.some(
    ({ part, helps }) =>
      !helps && plays({ id: self.id, role }, part, { lane: planned.lane, big }, team, party.length + 1),
  );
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
  const claim = (nylo: SeenNylocas, { id, tile, role }: Player): number => {
    const duty = nylo.planned?.duty.parts.map(({ part }) => part) ?? [PART_OF_STYLE[nylo.style]];
    const finishing = nylo.lastHit?.by === id && tick - nylo.lastHit.tick <= FINISHES;
    const part = duty.findIndex((wanted) =>
      plays({ id, role }, wanted, { lane: nylo.planned?.lane, big: nylo.big }, players, party.length + 1),
    );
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
