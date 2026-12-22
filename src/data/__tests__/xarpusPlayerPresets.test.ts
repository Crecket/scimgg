import { describe, expect, it } from 'vitest';
import { getDefaultLoadout } from '../../hooks/encounterLoadoutStorage';
import { findEquipmentCatalogItem } from '../equipmentCatalog';
import { getEquipmentVerificationStatus } from '../equipmentSupport';
import { findInventoryItem } from '../inventoryItemCatalog';
import { EQUIPMENT_PRESETS } from '../playerPresets';

describe('Xarpus loadouts', () => {
  it('opens with Scythe, the Defence specials down column 1 and the blowpipe in column 4', () => {
    expect(Object.keys(EQUIPMENT_PRESETS.xarpus)).toEqual(['max_scythe', 'naked']);
    const { equipment, inventory, supplies } = getDefaultLoadout('xarpus');
    expect(equipment.weapon).toBe(22325);
    const ids = inventory.map((item) => item?.id);
    expect(ids).toHaveLength(28);
    expect(ids).not.toContain(undefined);
    expect(ids.slice(0, 8)).toEqual([21003, 13652, 23685, 12926, 11804, 12625, 3024, 3024]);
    expect(ids.slice(26)).toEqual([25818, 27281]);
    expect(supplies.blowpipe?.id).toBe(11230);
    for (const [slot, id] of ids.entries()) {
      if (id === 6685) expect(slot % 4).toBeLessThan(2);
      if (id === 3024) expect(slot % 4).toBeGreaterThanOrEqual(2);
    }
  });

  it('carries only supported items', () => {
    const { equipment, inventory } = EQUIPMENT_PRESETS.xarpus.max_scythe;
    for (const id of [...Object.values(equipment), ...inventory.flatMap((item) => (item ? [item.id] : []))]) {
      const piece = findEquipmentCatalogItem(id);
      expect(piece ?? findInventoryItem(id), `item ${id}`).toBeDefined();
      if (piece?.slot === 'weapon') expect(getEquipmentVerificationStatus(piece)).not.toBe('unverified');
    }
  });
});
