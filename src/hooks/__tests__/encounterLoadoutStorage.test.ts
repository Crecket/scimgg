import { describe, expect, it } from 'vitest';
import { EQUIPMENT_PRESETS } from '../../data/playerPresets';
import { createEmptyCombatSupplies } from '../../types/encounterLoadout';
import { normalizeLoadoutMap } from '../encounterLoadoutStorage';

describe('normalizeLoadoutMap', () => {
  it.each([25633, 999999999])('preserves off-catalog saved item %s without requesting a repair', (itemId) => {
    const preset = EQUIPMENT_PRESETS.yama_p3['learner-mage'];
    const loadout = {
      equipment: { ...preset.equipment, weapon: itemId },
      inventory: [{ id: itemId }, ...preset.inventory.slice(1)],
      supplies: preset.supplies,
    };
    const normalized = normalizeLoadoutMap({ yama_p3: loadout });
    expect(normalized.repaired).toBe(false);
    expect(normalized.map.yama_p3?.equipment.weapon).toBe(itemId);
    expect(normalized.map.yama_p3?.equipment.head).toBe(preset.equipment.head);
    expect(normalized.map.yama_p3?.inventory).toEqual(loadout.inventory);
    expect(loadout.equipment.weapon).toBe(itemId);
  });

  it('drops the runtime stack quantity on an inventory slot', () => {
    const preset = EQUIPMENT_PRESETS.yama_p3['learner-mage'];
    const loadout = {
      equipment: preset.equipment,
      inventory: [{ id: 11959, quantity: 198000 }, ...preset.inventory.slice(1)],
      supplies: preset.supplies,
    };

    const normalized = normalizeLoadoutMap({ yama_p3: loadout });

    expect(normalized.map.yama_p3?.inventory[0]).toEqual({ id: 11959 });
  });

  it('loads dragon darts into a saved blowpipe that names none, and leaves a loaded one', () => {
    const preset = EQUIPMENT_PRESETS.inferno.max_tbow;
    const saved = (blowpipe: unknown) => ({ ...preset, supplies: { ...preset.supplies, blowpipe } });

    const normalized = normalizeLoadoutMap({
      inferno: saved(null),
      zulrah: saved({ id: 28991 }), // Atlatl dart: no blowpipe loads it
      sol_heredit: saved({ id: 25849 }),
    });

    expect(normalized.map.inferno?.supplies.blowpipe).toEqual({ id: 11230 });
    expect(normalized.map.zulrah?.supplies.blowpipe).toEqual({ id: 11230 });
    expect(normalized.map.sol_heredit?.supplies.blowpipe).toEqual({ id: 25849 });
  });
});

describe('retired-kind loadout consolidation', () => {
  const waves = EQUIPMENT_PRESETS.inferno.max_tbow;
  const zuk = EQUIPMENT_PRESETS.inferno.atlatl_eclipse;
  const saved = (preset: typeof waves) => ({
    equipment: preset.equipment,
    inventory: preset.inventory,
    supplies: preset.supplies ?? createEmptyCombatSupplies(),
  });
  const yama = saved(EQUIPMENT_PRESETS.yama_p3['learner-mage']);

  it('moves a Zuk-only save onto the Inferno', () => {
    const { map, repaired } = normalizeLoadoutMap({ zuk: saved(zuk), yama_p3: yama });
    expect(repaired).toBe(true);
    expect(map).not.toHaveProperty('zuk');
    expect(map.inferno).toEqual(saved(zuk));
    expect(map.yama_p3).toEqual(normalizeLoadoutMap({ yama_p3: yama }).map.yama_p3);
  });

  it('keeps a waves-only save as it is, with nothing to repair', () => {
    const { map, repaired } = normalizeLoadoutMap({ inferno: saved(waves) });
    expect(repaired).toBe(false);
    expect(map).toEqual({ inferno: saved(waves) });
  });

  it('lets the saved Zuk loadout win when both were saved', () => {
    const { map, repaired } = normalizeLoadoutMap({ inferno: saved(waves), zuk: saved(zuk) });
    expect(repaired).toBe(true);
    expect(map).toEqual({ inferno: saved(zuk) });
  });

  it('is idempotent: a consolidated map needs no further repair', () => {
    const first = normalizeLoadoutMap({ inferno: saved(waves), zuk: saved(zuk), yama_p3: yama });
    const second = normalizeLoadoutMap(JSON.parse(JSON.stringify(first.map)));
    expect(second.repaired).toBe(false);
    expect(second.map).toEqual(first.map);
  });

  it('forgets a saved Nylocas set that has since been corrected, and keeps an edited or a current one', () => {
    const { mage } = EQUIPMENT_PRESETS.nylocas;
    // The Mage's set before the user's own layout replaced it (0 is a free slot).
    const inventory = [
      ...[22325, 29801, 30753, 28254, 21295, 22981, 30756, 0, 20997, 33639, 8842, 12926, 21006, 13652, 11804, 27641],
      ...[26374, 0, 0, 0, 13441, 13441, 3024, 23733, 4417, 30875, 23685, 27281],
    ].map((id) => (id === 0 ? null : { id }));
    const earlier = { ...mage, equipment: { ...mage.equipment, amulet: 12002 }, inventory };
    expect(normalizeLoadoutMap({ nylocas: earlier })).toEqual({ map: {}, repaired: true });

    const edited = { ...earlier, equipment: { ...earlier.equipment, ring: 25975 } };
    expect(normalizeLoadoutMap({ nylocas: edited }).map.nylocas?.equipment.ring).toBe(25975);
    for (const preset of Object.values(EQUIPMENT_PRESETS.nylocas))
      expect(normalizeLoadoutMap({ nylocas: preset }).map.nylocas?.equipment).toEqual(preset.equipment);
  });
});
