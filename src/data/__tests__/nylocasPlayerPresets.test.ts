import { describe, expect, it } from 'vitest';
import { NYLOCAS_ROLE_PRESETS, NYLOCAS_ROLES } from '../../encounters/nylocas/roles';
import { getDefaultLoadout } from '../../hooks/encounterLoadoutStorage';
import { findEquipmentCatalogItem } from '../equipmentCatalog';
import { getEquipmentVerificationStatus } from '../equipmentSupport';
import { findInventoryItem } from '../inventoryItemCatalog';

const loadoutOf = (role: keyof typeof NYLOCAS_ROLE_PRESETS) => getDefaultLoadout('nylocas', NYLOCAS_ROLE_PRESETS[role]);

describe('Nylocas loadouts', () => {
  it.each(NYLOCAS_ROLES)('gives the $label working items and a weapon for each style', ({ role }) => {
    const { equipment, inventory, supplies } = loadoutOf(role);
    const carried = inventory.flatMap((item) => item?.id ?? []);
    for (const id of [...Object.values(equipment), ...carried]) {
      const piece = findEquipmentCatalogItem(id);
      expect(piece ?? findInventoryItem(id), `item ${id}`).toBeDefined();
      if (piece?.slot === 'weapon') expect(getEquipmentVerificationStatus(piece), piece.name).not.toBe('unverified');
    }
    // Scythe, blowpipe and Eye of Ayak.
    expect([equipment.weapon, ...carried]).toEqual(expect.arrayContaining([22325, 12926, 31113]));
    expect(supplies.blowpipe?.id).toBe(11230);
    // Room for the off-hand a two-handed weapon drops.
    expect(inventory).toHaveLength(28);
    expect(inventory).toContain(null);
  });

  it('puts the roles that freeze on Ancients with Ice Barrage ready, and the others on Arceuus', () => {
    for (const role of ['mage', 'freezer'] as const) {
      expect(loadoutOf(role).supplies).toMatchObject({ spellbook: 'ancient', selectedSpell: 'Ice Barrage' });
    }
    for (const role of ['ranger', 'melee'] as const) expect(loadoutOf(role).supplies.spellbook).toBe('arceuus');
  });

  it('gives every role a full melee, ranged and magic switch', () => {
    const melee = [22325, 28254, 30753, 30756, 21295, 22981, 29801];
    const ranged = [20997, 12926, 11664, 13072, 13073, 28955, 8842, 33639];
    const magic = [31113, 31106];
    for (const { role } of NYLOCAS_ROLES) {
      const { equipment, inventory } = loadoutOf(role);
      const held = [...Object.values(equipment), ...inventory.flatMap((item) => item?.id ?? [])];
      expect(held, role).toEqual(expect.arrayContaining([...melee, ...ranged, ...magic]));
    }
  });

  it('keeps the crossbow in slot 8, slot 10 free for a dropped off-hand, and no Occult necklace', () => {
    for (const { role } of NYLOCAS_ROLES) {
      const { equipment, inventory } = loadoutOf(role);
      expect([inventory[7]?.id, inventory.indexOf(null)], role).toEqual([26374, 9]);
      expect([equipment.amulet, ...inventory.map((item) => item?.id)], role).not.toContain(12002);
    }
    for (const role of ['mage', 'freezer'] as const) expect(loadoutOf(role).inventory[8]?.id).toBe(12926);
  });

  it('gives each role its own tools', () => {
    const has = (role: keyof typeof NYLOCAS_ROLE_PRESETS, id: number) => {
      const { equipment, inventory } = loadoutOf(role);
      return equipment.weapon === id || inventory.some((item) => item?.id === id);
    };
    const holders = (id: number) => NYLOCAS_ROLES.flatMap(({ role }) => (has(role, id) ? [role] : []));
    expect(holders(26374)).toHaveLength(NYLOCAS_ROLES.length); // Zaryte crossbow
    for (const { role } of NYLOCAS_ROLES) {
      expect(loadoutOf(role).supplies).toMatchObject({ equippedAmmo: { id: 33595 }, quiverAmmo: { id: 21944 } });
    }
    expect(holders(21006)).toEqual(['mage', 'freezer']); // Kodai wand
    expect(holders(11959)).toEqual(['ranger']); // Black chinchompa
    expect(holders(29084)).toEqual(['freezer', 'melee']); // Sulphur blades
  });
});
