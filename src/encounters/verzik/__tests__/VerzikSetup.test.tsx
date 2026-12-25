// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobilePracticeControls } from '../../../components/MobilePracticeControls';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { DEFAULT_MECHANICS_CONFIG } from '../../../types/simulation';
import { encounterControlsForKind } from '../../modules';
import { VERZIK_PHASE_JUMPS, VERZIK_START_KEY, VERZIK_WEBS_HP_KEY, VerzikEncounter } from '../VerzikEncounter';
import { VerzikSetup, verzikSetupSummary } from '../VerzikSetup';

afterEach(() => {
  cleanup();
});

describe('Verzik mobile Practice', () => {
  it('lists the phase jumps as the mobile phase list and runs the chosen jump', () => {
    const engine = new SimulationEngine({
      encounter: new VerzikEncounter(),
      enableIntro: false,
      mechanics: { [VERZIK_START_KEY]: 'phase-three' },
    });
    const state = engine.getState();
    const controls = encounterControlsForKind('verzik')!;
    const execute = vi.fn();
    render(
      <MobilePracticeControls
        simulationState={state}
        engine={engine}
        mechanicsConfig={engine.getMechanicsConfig()}
        onMechanicsConfigChange={vi.fn()}
        mechanicsToggles={controls.mechanicsToggles}
        debugActions={controls.debugActions}
        onExecuteEncounterCommand={execute}
        exportEncounterGear={() => 'gear'}
        onSetBossHp={vi.fn()}
        onRestart={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Back to Practice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Jump to phase' }));
    // The shared phase list, which Mobile lays out as one full-width row per jump under the page title.
    const phases = document.querySelector<HTMLElement>('.osm-tools__practice-content .boss-health-phases');
    expect(phases).not.toBeNull();
    const jumps = within(phases!).getAllByRole('button');
    expect(jumps.map((button) => button.getAttribute('aria-label'))).toEqual(
      Object.values(VERZIK_PHASE_JUMPS).map(({ label, hp }) => `Set Verzik Vitur to ${label} (${hp} HP)`),
    );
    fireEvent.click(within(phases!).getByRole('button', { name: /to Enrage/ }));
    expect(execute).toHaveBeenCalledExactlyOnceWith({ encounter: 'verzik', type: 'jump-to-phase', phase: 'enrage' });
  });

  it('jumps to Webs at the chosen health and saves an edit without touching the fight', () => {
    const onChange = vi.fn();
    const execute = vi.fn();
    const config = { ...DEFAULT_MECHANICS_CONFIG, [VERZIK_WEBS_HP_KEY]: '30' };
    render(
      <VerzikSetup
        config={config}
        onChange={onChange}
        surface="practice"
        run={{ stage: 3, execute, startedWith: '' }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Set Verzik Vitur to Webs (788 HP)' }));
    expect(execute).toHaveBeenCalledExactlyOnceWith({
      encounter: 'verzik',
      type: 'jump-to-phase',
      phase: 'webs',
      hpPercent: 30,
    });
    fireEvent.change(screen.getByLabelText('Webs at'), { target: { value: '22' } });
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...config, [VERZIK_WEBS_HP_KEY]: '22' });
    expect(execute).toHaveBeenCalledOnce();
  });
});

describe('Verzik setup', () => {
  it('lists the Webs start in the fight setup and names it in the summary', () => {
    const onChange = vi.fn();
    render(
      <VerzikSetup
        config={{ ...DEFAULT_MECHANICS_CONFIG, [VERZIK_START_KEY]: 'phase-three' }}
        onChange={onChange}
        surface="rail"
      />,
    );
    fireEvent.click(screen.getByText('Webs'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ [VERZIK_START_KEY]: 'webs' }));
    expect(verzikSetupSummary({ ...DEFAULT_MECHANICS_CONFIG, [VERZIK_START_KEY]: 'webs' })).toBe('Webs · 26% HP');
  });

  it('offers her starting health only while Webs is the start', () => {
    const onChange = vi.fn();
    const setup = (start: string, hp?: string) => (
      <VerzikSetup
        config={{
          ...DEFAULT_MECHANICS_CONFIG,
          [VERZIK_START_KEY]: start,
          ...(hp === undefined ? {} : { [VERZIK_WEBS_HP_KEY]: hp }),
        }}
        onChange={onChange}
        surface="rail"
      />
    );
    const { rerender } = render(setup('enrage'));
    expect(screen.queryByLabelText('Start Verzik at')).toBeNull();
    rerender(setup('webs'));
    const field = screen.getByLabelText<HTMLInputElement>('Start Verzik at');
    expect(field.value).toBe('26');
    expect(screen.getByText('683 HP')).toBeTruthy();
    fireEvent.change(field, { target: { value: '150' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ [VERZIK_WEBS_HP_KEY]: '100' }));
    rerender(setup('webs', '40'));
    expect(screen.getByText('1050 HP')).toBeTruthy();
  });
});
