import { MechanicsSettings } from '../../components/MechanicsSettings';
import type { MechanicsConfig } from '../../types/simulation';
import type { EncounterSetupControlsProps } from '../practiceChrome';
import { SOTETSEG_CONTROLS, SOTETSEG_MAZE_ROLE_KEY, SOTETSEG_START_KEY, sotetsegStartLabel } from './controls';

const togglesFor = (...keys: readonly string[]) =>
  SOTETSEG_CONTROLS.mechanicsToggles.filter(({ key }) => keys.includes(key));
const RAIL_TOGGLES = togglesFor(SOTETSEG_START_KEY, SOTETSEG_MAZE_ROLE_KEY);
const PRACTICE_TOGGLES = togglesFor(SOTETSEG_MAZE_ROLE_KEY);

export const sotetsegSetupSummary = (config: MechanicsConfig): string => sotetsegStartLabel(config);

/** Start at heads the setup as it does for the other Theatre bosses. Practice jumps by phase instead. */
export function SotetsegSetup({ config, onChange, surface }: EncounterSetupControlsProps) {
  return (
    <MechanicsSettings
      config={config}
      onConfigChange={onChange}
      mechanicsToggles={surface === 'rail' ? RAIL_TOGGLES : PRACTICE_TOGGLES}
      debugActions={[]}
    />
  );
}
