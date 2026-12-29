import type { ActorId } from '../../../core/actors/types';
import { canUseAction } from '../../../core/itemActions';
import type { MovementPlan } from '../../../core/partners/movement';
import type { Tile } from '../../../core/partners/view';
import type { PlayableAction } from '../../../core/playerInput';
import type { NylocasStyle } from '../../../npcs/nylocas/constants';
import { VASILIAS_FIRST_CHANGE, VASILIAS_FORM_TICKS, VASILIAS_ID } from '../../../npcs/nylocas/vasilias';
import { type NylocasWeapon, type SpecialWeapon, specialOf } from './gear';
import type { NylocasPartnerView } from './view';

/** The part of the room after the waves: waiting for Nylocas Vasilias, and fighting him in whatever form he has. */

/** The boss as he looks, and what anyone who knows him can count. */
export interface SeenVasilias {
  readonly style: NylocasStyle;
  readonly clickable: boolean;
  /** The first tick he can have another form. Everyone's attack on him is dropped on it. */
  readonly nextChange: number;
}

export const nextChangeAfter = (tick: number, appearedOn: number): number => {
  const age = tick - appearedOn - VASILIAS_FIRST_CHANGE;
  return (
    appearedOn +
    VASILIAS_FIRST_CHANGE +
    (age < 0 ? 0 : (Math.floor(age / VASILIAS_FORM_TICKS) + 1) * VASILIAS_FORM_TICKS)
  );
};

/**
 * What 40 fast trios hit each form with, the first of them it carries: 90% of the hits on the melee one were a Scythe's and
 * 78% of those on the ranged one a Twisted bow's.
 */
const WEAPONS: Readonly<Record<NylocasStyle, readonly number[]>> = {
  melee: [22325, 29084], // Scythe of Vitur, Sulphur blades
  range: [20997, 12926], // Twisted bow, toxic blowpipe
  magic: [31113], // Eye of Ayak
};

export interface BossAim {
  readonly targetId: ActorId;
  readonly weapon: NylocasWeapon | SpecialWeapon;
  readonly special?: true;
}

/**
 * The special attack the next attack is to be, in the order of the maintainer and of those of the fast trios who came with
 * full energy: a godsword's or claws' to open with, a Scythe, a surge potion, and the crossbow's as the last shot of the
 * first ranged form there is energy for.
 */
function specialNow({ boss, self, tick }: NylocasPartnerView, usual: NylocasWeapon | undefined): SpecialWeapon | null {
  const weapon = boss && specialOf(self, boss.style);
  if (!weapon || self.special.energy < weapon.energy) return null;
  if (weapon.style === 'melee') return self.special.energy === 100 ? weapon : null;
  const next = Math.max(tick + 1, self.nextAttackTick);
  return next + (usual?.attack.attackSpeed ?? 0) >= boss.nextChange ? weapon : null;
}

/** The attack for the form he has. Without a weapon for it a partner leaves him alone: a wrong hit heals him. */
export function aimAtBoss(view: NylocasPartnerView, weapons: readonly NylocasWeapon[]): BossAim | null {
  const { boss } = view;
  if (!boss?.clickable) return null;
  const weapon = WEAPONS[boss.style].map((id) => weapons.find((carried) => carried.id === id)).find(Boolean);
  const special = specialNow(view, weapon);
  if (special) return { targetId: VASILIAS_ID, weapon: special, special: true };
  return weapon ? { targetId: VASILIAS_ID, weapon } : null;
}

/** What a surge potion gives back, by its doses with the fewest first. */
const SURGE = 25;
const SURGE_POTIONS: readonly number[] = [30884, 30881, 30878, 30875];

/** The special attack switched on as its attack comes up. */
export const specialClicks = ({ self, tick }: NylocasPartnerView, aim: BossAim | null): PlayableAction[] =>
  aim?.special && !self.special.active && self.nextAttackTick <= tick + 1 ? [{ type: 'specialAttackToggle' }] : [];

/** A surge potion once none of it goes to waste. */
export function surgeClicks({ self, tick }: NylocasPartnerView): PlayableAction[] {
  if (self.special.energy > 100 - SURGE || self.timers.surgePotionCooldownTicks > 0) return [];
  if (!canUseAction(self.itemCooldowns, 'potion', tick + 1)) return [];
  const inventoryIndex = self.inventory.findIndex((item) => item !== null && SURGE_POTIONS.includes(item.id));
  return inventoryIndex === -1 ? [] : [{ type: 'itemAction', inventoryIndex }];
}

/** Around him, where the same teams stood most: north, east, west and south, so that nobody has to walk for a Scythe. */
const PLACES: readonly Tile[] = [
  [32, 27],
  [34, 25],
  [29, 24],
  [31, 27],
  [31, 22],
];

export function bossGround({ boss, roles, self }: NylocasPartnerView): MovementPlan {
  const order: readonly ActorId[] = Object.keys(roles).sort();
  const place = PLACES[Math.max(0, order.indexOf(self.id)) % PLACES.length];
  return {
    outcome: () => null,
    npcAt: ({ tile }) => tile,
    mayAttack: (tick) => tick !== boss?.nextChange,
    distaste: (tile) => Math.max(Math.abs(tile[0] - place[0]), Math.abs(tile[1] - place[1])),
  };
}
