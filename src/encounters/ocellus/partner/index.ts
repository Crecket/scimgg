import { canUseAction } from '../../../core/itemActions';
import { COMBAT_PARAMS, combatController, type GearSet } from '../../../core/partners/controller';
import { definePartnerSupport, partnerStrategy } from '../../../core/partners/partner';
import type { PlayableAction } from '../../../core/playerInput';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { PrayerType } from '../../../types/simulation';
import { OCELLUS_BLADE_ID, OCELLUS_ID, OCELLUS_KIND } from '../constants';
import { OCELLUS_MAX_PARTNERS } from '../players';
import { ocellusGround } from './ground';
import { createOcellusObserver, distance, type OcellusPartnerView, ocellusFacts } from './view';

const { max_scythe: MELEE, max_tbow: RANGED } = EQUIPMENT_PRESETS.xarpus;
const ANGLERFISH = 13441;
const COMBAT_POTION: readonly number[] = [23694, 23691, 23688, 23685];
const RANGING_POTION: readonly number[] = [23742, 23739, 23736, 23733];
/** Weapons, brews and thrall runes the role never uses, which make room for the bow, its armour and food. */
const LEFT_OUT: ReadonlySet<number> = new Set([21003, 13652, 11804, 12926, 6685, 25818, 27281]);

const { weapon, amulet, body, legs } = RANGED.equipment;
const BOW: GearSet = {
  worn: { weapon, amulet, body, legs },
  attack: { attackRange: 10, attackSpeed: 5, meleeReach: 'cardinal' },
};
const CARRIED = [weapon, amulet, body, legs, 23733].filter((id) => id !== undefined);

function inventory() {
  const carried = [...CARRIED];
  return MELEE.inventory.map((item) =>
    item !== null && LEFT_OUT.has(item.id) ? { id: carried.shift() ?? ANGLERFISH } : item,
  );
}

function openingGear({ equipment, attackRange, attackSpeed, meleeReach }: OcellusPartnerView['self']): GearSet {
  return {
    worn: { weapon: equipment.weapon, amulet: equipment.amulet, body: equipment.body, legs: equipment.legs },
    attack: { attackRange, attackSpeed, meleeReach },
  };
}

const PRAYERS = {
  melee: PrayerType.ProtectMelee,
  magic: PrayerType.ProtectMagic,
  range: PrayerType.ProtectRange,
} as const;
const prayerAgainst = (style: string | null): PrayerType | null =>
  style !== null && style in PRAYERS ? PRAYERS[style as keyof typeof PRAYERS] : null;

/** The prayer for the next tick's hits. The spin wants none on the tick before each of its own. */
function protect({ tick, state, self, visuals, incoming, lastStyle }: OcellusPartnerView): PrayerType | null {
  const called = visuals.prayers.find((prayer) => prayer.tick === tick + 1);
  if (called) return prayerAgainst(called.style);
  const landing = incoming.find(({ lands }) => lands === tick + 1);
  if (landing) return prayerAgainst(landing.style);
  if (state.stage === 1 && state.guard === 'melee') return prayerAgainst(lastStyle);
  return state.stage === 3 && state.tankId === self.id ? PrayerType.ProtectMelee : null;
}

function target({ npcs, self }: OcellusPartnerView) {
  const clickable = npcs.filter((npc) => npc.clickable);
  const bombs = clickable
    .filter(({ id }) => id !== OCELLUS_ID && id !== OCELLUS_BLADE_ID)
    .sort((a, b) => distance(a.tile, self.tile) - distance(b.tile, self.tile));
  return (bombs[0] ?? clickable.find(({ id }) => id === OCELLUS_BLADE_ID) ?? clickable[0])?.id ?? null;
}

/** With the bow whenever he turns melee away, he is out of its reach, or it is a bomb. */
const shoots = ({ state }: OcellusPartnerView, targetId: string | null): boolean =>
  state.stage === 1 || state.stage === 2 || state.guard === 'melee' || (targetId !== null && targetId !== OCELLUS_ID);

function drink(view: OcellusPartnerView): PlayableAction[] {
  const { self, tick, state } = view;
  const run: PlayableAction[] = !self.running && self.runEnergy > 0 ? [{ type: 'runToggle' }] : [];
  if (state.stage === undefined || self.hp <= 60 || self.prayerPoints <= 20) return run;
  if (!canUseAction(self.itemCooldowns, 'potion', tick + 1)) return run;
  const early = state.stage <= 2;
  const skill = early ? self.stats.ranged : self.stats.strength;
  if (skill.current > skill.max) return run;
  const doses = early ? RANGING_POTION : COMBAT_POTION;
  const slot = self.inventory.findIndex((item) => item !== null && doses.includes(item.id));
  return slot === -1 ? run : [...run, { type: 'itemAction', inventoryIndex: slot }];
}

const ocellusDuo = partnerStrategy<OcellusPartnerView, typeof COMBAT_PARAMS, Record<never, never>>({
  id: 'ocellus-duo',
  label: 'Duo',
  about: 'Tanks him first, camping his corners clockwise, and hits from behind while you tank.',
  loadout: {
    equipment: MELEE.equipment,
    inventory: inventory(),
    supplies: {
      ...(MELEE.supplies ?? createEmptyCombatSupplies()),
      equippedAmmo: RANGED.supplies?.quiverAmmo ?? null,
    },
  },
  params: COMBAT_PARAMS,
  switchesTo: () => [BOW],
  create: (params) => {
    let opening: GearSet | null = null;
    return combatController<OcellusPartnerView>(
      {
        target,
        protect,
        gear: (view, targetId) => {
          opening ??= openingGear(view.self);
          return shoots(view, targetId) ? BOW : opening;
        },
        boost: (view, targetId) => (shoots(view, targetId) ? PrayerType.Rigour : PrayerType.Piety),
        prepare: drink,
        movement: ocellusGround,
      },
      params,
    );
  },
});

/** The simulated partner for Ocellus: a duo. */
export const ocellusPartners = definePartnerSupport({
  kind: OCELLUS_KIND,
  maxPartners: OCELLUS_MAX_PARTNERS,
  facts: ocellusFacts,
  createObserver: createOcellusObserver,
  roles: [ocellusDuo],
});
