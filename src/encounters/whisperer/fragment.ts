import type { EncounterSetupNoteRule } from '../../core/encounters/setupNotes';
import { BLACKSTONE_FRAGMENT_ITEM_ID, GLOWING_BLACKSTONE_FRAGMENT_ITEM_ID } from '../../data/itemIds';
import type { Inventory } from '../../types/inventory';

export function isFragment(itemId: number): boolean {
  return itemId === BLACKSTONE_FRAGMENT_ITEM_ID || itemId === GLOWING_BLACKSTONE_FRAGMENT_ITEM_ID;
}

/**
 * The inventory with a dull fragment in it: "Without the fragment, the player will refuse to fight her"
 * (https://oldschool.runescape.wiki/w/Blackstone_fragment). One that lacks it gets it in its last free slot, where
 * utilities sit; a full one stays as it is (`WHISPERER_SETUP_NOTES`).
 */
export function withFragment(inventory: Inventory): Inventory {
  if (inventory.some((item) => item !== null && isFragment(item.id))) {
    return inventory.map((item) =>
      item?.id === GLOWING_BLACKSTONE_FRAGMENT_ITEM_ID ? { ...item, id: BLACKSTONE_FRAGMENT_ITEM_ID } : item,
    );
  }
  const free = inventory.lastIndexOf(null);
  return inventory.map((item, slot) => (slot === free ? { id: BLACKSTONE_FRAGMENT_ITEM_ID } : item));
}

export const WHISPERER_SETUP_NOTES: readonly EncounterSetupNoteRule[] = [
  {
    id: 'no-room-for-fragment',
    message: 'Free an inventory slot for the Blackstone fragment. Her specials need it.',
    applies: ({ inventory }) =>
      inventory !== undefined && !withFragment(inventory).some((item) => item !== null && isFragment(item.id)),
  },
];
