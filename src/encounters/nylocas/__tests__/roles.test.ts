import { describe, expect, it } from 'vitest';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { ENCOUNTER_CORE_MODULES } from '../../modules';
import { RAID_SCALE_KEY } from '../../raidScale';
import { NYLOCAS_CONTROLS } from '../controls';
import { NYLOCAS_ROLE_KEY, NYLOCAS_ROLES, nylocasRole } from '../roles';

const codec = NYLOCAS_CONTROLS.routeQuery!;
const read = (search: string) => codec.read(new URLSearchParams(search));

describe('Nylocas roles', () => {
  it.each(NYLOCAS_ROLES)('carries $role in the address, and back', ({ role }) => {
    expect(codec.write({ [NYLOCAS_ROLE_KEY]: role })).toBe(`role=${role}`);
    expect(read(`?role=${role}`)).toEqual({ [NYLOCAS_ROLE_KEY]: role });
  });

  it('keeps the raid scale beside the role', () => {
    expect(codec.write({ [NYLOCAS_ROLE_KEY]: 'mage', [RAID_SCALE_KEY]: '5' })).toBe('role=mage&scale=5');
    expect(read('?role=mage&scale=5')).toEqual({ [NYLOCAS_ROLE_KEY]: 'mage', [RAID_SCALE_KEY]: '5' });
  });

  it('leaves the saved role alone without one in the address, and reads an unknown one as the default', () => {
    expect(read('')).toBeNull();
    expect(read('?scale=4')).toEqual({ [RAID_SCALE_KEY]: '4' });
    expect(read('?role=healer')).toEqual({ [NYLOCAS_ROLE_KEY]: 'ranger' });
    expect(nylocasRole({})).toBe('ranger');
  });

  it("starts each role in its own preset, which carries the role's name", () => {
    const descriptor = ENCOUNTER_CORE_MODULES.find(({ descriptor: { kind } }) => kind === 'nylocas')?.descriptor;
    for (const { role, label } of NYLOCAS_ROLES) {
      const key = descriptor?.defaultPreset?.({ [NYLOCAS_ROLE_KEY]: role }) ?? '';
      expect(EQUIPMENT_PRESETS.nylocas[key]?.name).toBe(label);
    }
  });
});
