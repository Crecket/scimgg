import { PhasePresetList } from '../../components/BossHealthControl';
import { MechanicsSettings } from '../../components/MechanicsSettings';
import type { MechanicsConfig } from '../../types/simulation';
import type { EncounterSetupControlsProps } from '../practiceChrome';
import { XARPUS_START_HP } from './constants';
import { readXarpusStart, XARPUS_CONTROLS, XARPUS_PHASES, XARPUS_START_KEY, xarpusPhaseInfo } from './controls';

const PRESETS = XARPUS_PHASES.map(({ phase, label }) => ({ label, phase, hp: XARPUS_START_HP }));

export function xarpusSetupSummary(config: MechanicsConfig): string {
  return xarpusPhaseInfo(readXarpusStart(config[XARPUS_START_KEY])).label;
}

export function XarpusSetup({ config, onChange, surface, run }: EncounterSetupControlsProps) {
  if (surface === 'rail') {
    return (
      <MechanicsSettings
        config={{ ...config, [XARPUS_START_KEY]: readXarpusStart(config[XARPUS_START_KEY]) }}
        onConfigChange={onChange}
        mechanicsToggles={XARPUS_CONTROLS.mechanicsToggles.filter(({ key }) => key === XARPUS_START_KEY)}
        debugActions={[]}
      />
    );
  }
  if (!run) return null;
  return (
    <PhasePresetList
      presets={PRESETS}
      bossName="Xarpus"
      onApply={(_, index) =>
        run.execute({ encounter: 'xarpus', type: 'jump-to-phase', phase: XARPUS_PHASES[index].phase })
      }
    />
  );
}
