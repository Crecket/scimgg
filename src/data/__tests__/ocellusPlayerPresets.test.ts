import { describe, expect, it } from 'vitest';
import { getDefaultLoadout } from '../../hooks/encounterLoadoutStorage';
import { findEquipmentCatalogItem } from '../equipmentCatalog';
import { getEquipmentVerificationStatus } from '../equipmentSupport';
import { findInventoryItem } from '../inventoryItemCatalog';
import { EQUIPMENT_PRESETS } from '../playerPresets';

describe('Ocellus loadouts', () => {
  const { equipment, inventory, supplies } = getDefaultLoadout('ocellus');
  const ids = inventory.map((item) => item?.id);

  it('opens with the bow, the melee switch in zig-zag order and the specials under it', () => {
    expect(Object.keys(EQUIPMENT_PRESETS.ocellus)).toEqual(['max_tbow', 'naked']);
    expect(equipment.weapon).toBe(20997);
    expect(ids).toHaveLength(28);
    expect(ids).not.toContain(undefined);
    // Scythe, hauberk, plateskirt, amulet, helm, gloves, cape.
    expect([0, 4, 1, 5, 2, 6, 3].map((slot) => ids[slot])).toEqual([22325, 24420, 24421, 29801, 24419, 22981, 21295]);
    expect(ids[7]).toBe(12926);
    expect(ids.slice(8, 12)).toEqual([21003, 33631, 23685, 23733]);
    expect(ids.slice(12, 16)).toEqual([6685, 6685, 3024, 3024]);
    expect(ids.slice(26)).toEqual([25818, 27281]);
    expect(supplies).toMatchObject({ equippedAmmo: { id: 33595 }, blowpipe: { id: 11230 } });
  });

  it('carries only supported items', () => {
    for (const id of [...Object.values(equipment), ...ids.filter((item) => item !== undefined)]) {
      const piece = findEquipmentCatalogItem(id);
      expect(piece ?? findInventoryItem(id), `item ${id}`).toBeDefined();
      if (piece?.slot === 'weapon') expect(getEquipmentVerificationStatus(piece)).not.toBe('unverified');
    }
  });
});
