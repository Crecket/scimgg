export type XarpusPhase = 'exhumed' | 'base' | 'enrage';

export type XarpusEncounterCommand = {
  readonly encounter: 'xarpus';
  readonly type: 'jump-to-phase';
  readonly phase: XarpusPhase;
};
