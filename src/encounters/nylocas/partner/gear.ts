import type { GearSet } from '../../../core/partners/controller';
import type { PartnerSelf } from '../../../core/partners/view';
import { getItemAction } from '../../../data/itemEffects';
import { isRunePouchItem } from '../../../data/runePouch';
import type { NylocasStyle } from '../../../npcs/nylocas/constants';
import type { PlayerEquipment } from '../../../rs/model/PlayerModelLoader';
import { createEmptyCombatSupplies, type EncounterLoadout } from '../../../types/encounterLoadout';
import type { EncounterPreset } from '../../../types/player';

/**
 * What a partner attacks with, found among what it carries: a role plays with any part of this, and leaves a style alone
 * that it has no weapon for.
 */
export interface NylocasWeapon {
  readonly id: number;
  readonly style: NylocasStyle;
  readonly attack: GearSet['attack'];
  /** How often one attack kills one with full health: 600 to 1500 attacks each in this engine, in the role's gear. */
  readonly kills: { readonly small: number; readonly big: number };
  /** Reaches the 3x3 around its target. */
  readonly clump?: true;
  /** Swings through what stands beside its target, across from whoever swings it. */
  readonly sweeps?: true;
  /** Worth its slow speed for the first hit on one that has just come in. */
  readonly opens?: true;
  /** Hits like this only with a spell of that reach selected. */
  readonly casts?: true;
}

/** One that is only taken in hand for its special attack. */
export interface SpecialWeapon extends Pick<NylocasWeapon, 'id' | 'style' | 'attack'> {
  readonly energy: number;
}

const reach = (attackRange: number, attackSpeed: number): GearSet['attack'] => ({
  ...{ attackRange, attackSpeed, meleeReach: 'cardinal' },
});
const WEAPONS: readonly NylocasWeapon[] = [
  { id: 12926, style: 'range', attack: reach(5, 2), kills: { small: 0.73, big: 0.47 } }, // Toxic blowpipe
  { id: 20997, style: 'range', attack: reach(10, 5), kills: { small: 0.87, big: 0.77 }, opens: true }, // Twisted bow
  { id: 11959, style: 'range', attack: reach(9, 3), kills: { small: 0.68, big: 0.35 }, clump: true }, // Black chinchompa
  { id: 31113, style: 'magic', attack: reach(8, 3), kills: { small: 0.75, big: 0.5 } }, // Eye of Ayak
  { id: 21006, style: 'magic', attack: reach(10, 5), kills: { small: 0.8, big: 0.6 }, clump: true, casts: true }, // Kodai wand
  { id: 29084, style: 'melee', attack: reach(1, 4), kills: { small: 0.91, big: 0.67 } }, // Sulphur blades
  { id: 22325, style: 'melee', attack: reach(1, 5), kills: { small: 0.79, big: 0.83 }, sweeps: true }, // Scythe of Vitur
];

/** For the boss, the best of a style first. */
const SPECIALS: readonly SpecialWeapon[] = [
  { id: 11804, style: 'melee', attack: reach(1, 6), energy: 50 }, // Bandos godsword
  { id: 13652, style: 'melee', attack: reach(1, 4), energy: 50 }, // Dragon claws
  { id: 26374, style: 'range', attack: reach(8, 5), energy: 75 }, // Zaryte crossbow
];

/** For each slot the best piece first. A slot with none of them keeps what is on. */
const PIECES: Readonly<Record<NylocasStyle, Readonly<Partial<Record<keyof PlayerEquipment, readonly number[]>>>>> = {
  range: {
    ...{ head: [11664], body: [13072], legs: [13073], hands: [8842] }, // Elite void, ranger helm
    ...{ cape: [28955], amulet: [33639] }, // Blessed Dizana's quiver, necklace of rupture
  },
  magic: {
    ...{ head: [11664], body: [13072], legs: [13073], hands: [31106] }, // Elite void, confliction gauntlets
    ...{ amulet: [12002, 33639], shield: [27251, 25818] }, // Occult or rupture necklace, Elidinis' ward (f) or Book of the Dead
  },
  melee: {
    ...{ head: [28254], body: [30753], legs: [30756], hands: [22981] }, // Torva, Oathplate, ferocious gloves
    ...{ cape: [21295], amulet: [29801] }, // Infernal cape, amulet of rancour
  },
};
const ALL_PIECES: ReadonlySet<number> = new Set(Object.values(PIECES).flatMap((slots) => Object.values(slots).flat()));

type Carried = Pick<PartnerSelf, 'equipment' | 'inventory'>;
const carries = ({ equipment, inventory }: Carried, id: number): boolean =>
  Object.values(equipment).includes(id) || inventory.some((item) => item?.id === id);

export const weaponsOf = (self: Carried, casts: boolean): readonly NylocasWeapon[] =>
  WEAPONS.filter((weapon) => (casts || !weapon.casts) && carries(self, weapon.id));

export const specialOf = (self: Carried, style: NylocasStyle): SpecialWeapon | undefined =>
  SPECIALS.find((weapon) => weapon.style === style && carries(self, weapon.id));

/** Once on, a weapon attacks as the game shows it does: `attack` is what to expect of one still to be taken in hand. */
export const attackOf = (weapon: Pick<NylocasWeapon, 'id' | 'attack'>, self: PartnerSelf): GearSet['attack'] =>
  self.equipment.weapon === weapon.id
    ? { attackRange: self.attackRange, attackSpeed: self.attackSpeed, meleeReach: self.meleeReach }
    : weapon.attack;

export function gearFor(weapon: Pick<NylocasWeapon, 'id' | 'style' | 'attack'>, self: PartnerSelf): GearSet {
  const pieces = Object.entries(PIECES[weapon.style]).flatMap(([slot, ids]) => {
    const id = ids.find((piece) => carries(self, piece));
    return id === undefined ? [] : [[slot, id]];
  });
  return { worn: { weapon: weapon.id, ...Object.fromEntries(pieces) }, attack: attackOf(weapon, self) };
}

const SUPER_RESTORE = 3024;
const ANGLERFISH = 13441;
/** Left empty, for the off-hand a two-handed weapon drops. */
const FREE_SLOTS = 2;

/**
 * A role's preset, with food and restores where it is empty or holds what no partner uses, such as a Crystal halberd.
 */
export function nylocasLoadout({ equipment, inventory, supplies }: EncounterPreset): EncounterLoadout {
  let left = FREE_SLOTS;
  let filled = 0;
  return {
    equipment,
    inventory: inventory.map((item) => {
      const used =
        item !== null &&
        ([...WEAPONS, ...SPECIALS].some(({ id }) => id === item.id) ||
          ALL_PIECES.has(item.id) ||
          isRunePouchItem(item.id) ||
          getItemAction(item.id) !== undefined);
      if (used) return item;
      if (left-- > 0) return null;
      return { id: filled++ % 2 === 0 ? SUPER_RESTORE : ANGLERFISH };
    }),
    supplies: supplies ?? createEmptyCombatSupplies(),
  };
}
