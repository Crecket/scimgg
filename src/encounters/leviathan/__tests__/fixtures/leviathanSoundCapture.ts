// Server-sent sounds in the two Awakened packet logs (P1, a full kill, and P2) and the normal-mode one (N, leviathan-normal-packet-data-1.txt), recorded as `synth_sound` (bare) and `sound_area` (positioned, with a range) packets, checked against the 76 community recordings of 2026-11-25 to 2026-12-02 (`sound` and `area_sound` events). The logs are private and stay out of the repository; the counts are P1's unless another source is named.

/**
 * Each server sound's shape: `synth` is a bare `synth_sound`, `area` a `sound_area` with that range in tiles. Delays are client cycles. 1678 also loops 5 times, which the sim does not model. Every record agrees except 7031's range: 15 in P1 (86 of 86, the oldest log), 10 in P2 (13 of 13) and the recordings (3,236 of 3,236), so 10.
 */
export const LEVIATHAN_SERVER_SOUND_SHAPES = {
  1678: { kind: 'synth', delayCycles: 0 },
  3308: { kind: 'area', range: 5, delayCycles: 0 },
  7023: { kind: 'synth', delayCycles: 0 },
  7025: { kind: 'synth', delayCycles: 0 },
  7026: { kind: 'synth', delayCycles: 0 },
  7028: { kind: 'synth', delayCycles: 2 },
  7030: { kind: 'synth', delayCycles: 0 },
  7031: { kind: 'area', range: 10, delayCycles: 0 },
  7032: { kind: 'synth', delayCycles: 9 },
  7034: { kind: 'area', range: 15, delayCycles: 9 },
  7035: { kind: 'area', range: 5, delayCycles: 0 },
  7037: { kind: 'synth', delayCycles: 0 },
  7039: { kind: 'area', range: 3, delayCycles: 0 },
  7040: { kind: 'synth', delayCycles: 0 },
  7041: { kind: 'synth', delayCycles: 0 },
  7043: { kind: 'synth', delayCycles: 5 },
  7044: { kind: 'synth', delayCycles: 17 },
  7045: { kind: 'synth', delayCycles: 0 },
  7050: { kind: 'synth', delayCycles: 4 },
  7051: { kind: 'synth', delayCycles: 41 },
  7486: { kind: 'synth', delayCycles: 10 },
} as const;

export type LeviathanServerSoundId = keyof typeof LEVIATHAN_SERVER_SOUND_SHAPES;

/**
 * How often each sound played and what it played with, in P1 (P2 where named). Ticks are P1's server ticks; the boss spawned on 6604 and died on 7162.
 */
export const LEVIATHAN_SOUND_EVIDENCE: Readonly<Record<LeviathanServerSoundId, string>> = {
  1678: "on every roar's debris tick, with the roar's end clip 10280 or its roar clip 10282: N 1428 and 1456 (volley roars), the enrage roar on P1 7130 and P2 2853 (with the pathfinder arrival graphics 2298), and 487 of 487 roar debris ticks in the recordings; never on the enrage's continuing debris sets (P1 7138, 7148, 7158)",
  3308: '124 plays with 7035 on a tile: every rock 6, 7 or 8 ticks after a 20, 50 or 80 cycle graphic (93 of 93 before the kill), and the first spit at a tile 2 ticks after its launch (31 of 31; 0 of 19 later spits)',
  7023: 'with graphic 2492 on the player whenever a magic orb hurt them (P2 6 of 6, P1 1 of 1)',
  7025: 'with graphic 2491 on the player when a melee orb hurt them (N 1471 and 1472, 2 of 2; recordings 14 of 15); none on a bite (N 3 of 3)',
  7026: 'with graphic 2490 on the player when a ranged orb hurt them (P2 1 of 1)',
  7028: 'on each spit launch (projectile 2472), 50 of 50',
  7030: 'on each magic orb launch (projectile 2489), 24 of 24',
  7031: 'on its centre (2081, 6372) on every tick it took a hit, zeros included, 86 of 86 (P2 13 of 13)',
  7032: 'with the spit start clip 10288, 5 of 5',
  7034: 'on its centre on the kill tick 7162',
  7035: 'with 3308',
  7037: 'with the spawn clip 10291 on 6604',
  7039: 'on each lightning orb tile as it landed (2504), 305 of 305',
  7040: 'on each melee orb launch (projectile 2488), 6 of 6',
  7041: 'on each ranged orb launch (projectile 2487), 20 of 20',
  7043: 'with every roar clip 10282: the 11 wounds and the enrage roar on 7131, twice on the enrage wound 7129 (P2 2852), the volley roars on N 1429 and 1457, and 628 of 628 roar clips in the recordings',
  7044: 'with the explosion start clip 10290, 5 of 5',
  7045: 'on the blast (graphic 2505), 5 of 5',
  7050: 'on every beam tick (2503, 2493), 210 of 210',
  7051: 'with the spin start clip 10285, 6 of 6',
  7486: 'on the wound tick of each Lightning Barrage, 6 of 6',
};
