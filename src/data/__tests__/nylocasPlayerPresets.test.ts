import { describe, expect, it } from 'vitest';
import { getDefaultLoadout } from '../../hooks/encounterLoadoutStorage';
import { findEquipmentCatalogItem } from '../equipmentCatalog';
import { getEquipmentVerificationStatus } from '../equipmentSupport';
import { findInventoryItem } from '../inventoryItemCatalog';

describe('Nylocas loadouts', () => {
  it('opens with a supported weapon for each of the three styles', () => {
    const { equipment, inventory, supplies } = getDefaultLoadout('nylocas');
    const ids = inventory.map((item) => item?.id);
    expect(ids).toHaveLength(28);
    expect(equipment.weapon).toBe(22325);
    expect([ids[3], ids[7]]).toEqual([12926, 31113]);
    expect(supplies.blowpipe?.id).toBe(11230);
    for (const id of [...Object.values(equipment), ...ids]) {
      if (id === undefined) throw new Error('an empty slot');
      const piece = findEquipmentCatalogItem(id);
      expect(piece ?? findInventoryItem(id), `item ${id}`).toBeDefined();
      if (piece?.slot === 'weapon') expect(getEquipmentVerificationStatus(piece)).not.toBe('unverified');
    }
  });
});
