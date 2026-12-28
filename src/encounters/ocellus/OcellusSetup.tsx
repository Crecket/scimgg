import { PhasePresetList } from '../../components/BossHealthControl';
import { MechanicsSettings } from '../../components/MechanicsSettings';
import type { MechanicsConfig } from '../../types/simulation';
import type { EncounterSetupControlsProps } from '../practiceChrome';
import { OCELLUS_HP, OCELLUS_P1_HP } from './constants';
import { OCELLUS_CONTROLS, OCELLUS_PHASES, OCELLUS_START_KEY, readOcellusStart } from './controls';

const JUMP_HP = { p1: OCELLUS_P1_HP, p2: OCELLUS_HP, p3: OCELLUS_HP, p4: Math.floor(OCELLUS_HP / 4) } as const;

export function ocellusSetupSummary(config: MechanicsConfig): string {
  const start = readOcellusStart(config[OCELLUS_START_KEY]);
  return OCELLUS_PHASES.find(({ phase }) => phase === start)!.label;
}

export function OcellusSetup({ config, onChange, surface, run }: EncounterSetupControlsProps) {
  if (surface === 'rail') {
    return (
      <MechanicsSettings
        config={{ ...config, [OCELLUS_START_KEY]: readOcellusStart(config[OCELLUS_START_KEY]) }}
        onConfigChange={onChange}
        mechanicsToggles={OCELLUS_CONTROLS.mechanicsToggles}
        debugActions={[]}
      />
    );
  }
  if (!run) return null;
  return (
    <PhasePresetList
      presets={OCELLUS_PHASES.map(({ phase, label }) => ({ label, hp: JUMP_HP[phase] }))}
      bossName="Ocellus"
      onApply={(_, index) =>
        run.execute({ encounter: 'ocellus', type: 'jump-to-phase', phase: OCELLUS_PHASES[index].phase })
      }
    />
  );
}
