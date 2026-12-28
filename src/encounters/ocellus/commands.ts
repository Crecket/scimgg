export type OcellusPhase = 'p1' | 'p2' | 'p3' | 'p4';

export type OcellusEncounterCommand = {
  readonly encounter: 'ocellus';
  readonly type: 'jump-to-phase';
  readonly phase: OcellusPhase;
};
