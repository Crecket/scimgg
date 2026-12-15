import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../../core/constants';
import {
  ENCOUNTER_VISUAL_EVENT,
  type EncounterVisualEvent,
  isEncounterVisualEvent,
} from '../../../core/events/encounterVisual';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { WHISPERER_ID, WHISPERER_NPC_ID, WHISPERER_TENTACLE_NPC_ID } from '../../../npcs/whisperer/whisperer';
import type { NpcAnimationSet, SkeletalClipRef } from '../../../render/npc/animationTypes';
import { NpcAnimationController } from '../../../render/npc/NpcAnimationController';
import type { CacheInfo } from '../../../rs/cache/CacheInfo';
import { SeqType } from '../../../rs/config/seqtype/SeqType';
import type { SkeletalSeq } from '../../../rs/model/skeletal/SkeletalSeq';
import type { Coordinate } from '../../../types/simulation';
import * as C from '../constants';
import { WHISPERER_START_PHASE_KEY } from '../controls';
import { WHISPERER_RENDER_CONFIG } from '../renderConfig';
import { SEED_PATTERNS } from '../specials/seeds';
import { RisingWhisperer } from './fixtures/risingWhisperer';
import {
  CAPTURE_BIND,
  CAPTURE_CLIP_FRAMES,
  CAPTURE_CROSSINGS,
  CAPTURE_ENRAGE,
  CAPTURE_LIGHT_SEEDS,
  CAPTURE_SPECIALS,
  CAPTURE_TENTACLE,
  CAPTURE_TENTACLE_RISES,
  CAPTURE_TILES,
  CAPTURE_VOLLEY_SHOTS,
  CAPTURE_VOLLEYS,
  CAPTURE_WAVE_DELAYS,
} from './fixtures/whispererCapture';

let arena: ReturnType<typeof getArenaConfig>;
let unbounded: boolean;
beforeEach(() => {
  arena = getArenaConfig();
  unbounded = getArenaAllowUnboundedFallback();
  setArenaConfig({ bounds: null, collisionMap: null, walkableTiles: null }, true);
});
afterEach(() => {
  setArenaConfig(arena, unbounded);
});

/** Every cue of a run started at `phase`, with ticks counted from its start. */
function cuesOf(phase: string, ticks: number) {
  const engine = new SimulationEngine({
    encounter: new RisingWhisperer(7),
    mechanics: { infiniteHealth: true, [WHISPERER_START_PHASE_KEY]: phase },
  });
  const started = engine.getState().currentTick;
  const cues: { tick: number; cue: EncounterVisualEvent }[] = [];
  for (let i = 0; i < ticks; i++) {
    engine.advanceTick(engine.getState().playerPosition);
    for (const event of engine.getLastTickEvents()) {
      if (event.type !== ENCOUNTER_VISUAL_EVENT) continue;
      // The scene drops a batch with a value out of range without a word.
      if (!isEncounterVisualEvent(event)) throw new TypeError(`The scene drops ${JSON.stringify(event)}`);
      cues.push({ tick: engine.getState().currentTick - started, cue: event });
    }
  }
  return cues;
}

const clipTicks = (cues: ReturnType<typeof cuesOf>, clip: string) =>
  cues.filter(({ cue }) => cue.animations.some(({ clipId }) => clipId === clip)).map(({ tick }) => tick);

/** Length, `frameStep` and forced priority of her sequences in pinned cache 2772. */
const BOSS_SEQS: Readonly<Record<number, readonly [length: number, frameStep: number, forcedPriority: number]>> = {
  10227: [120, 1, 3],
  10230: [120, -1, 5],
  10234: [60, -1, 7],
  10237: [60, -1, 7],
  10238: [60, -1, 7],
  10243: [60, -1, 7],
  10244: [60, -1, 7],
  10247: [60, 1, 7],
  10248: [60, 1, 7],
  10250: [60, 1, 7],
  10251: [90, 90, 7],
  10252: [120, 1, 7],
  10254: [150, -1, 7],
  10256: [60, 1, 7],
  10257: [90, 90, 7],
  10259: [120, 1, 7],
};

const CACHE_INFO: CacheInfo = {
  name: 'test',
  game: 'oldschool',
  environment: 'test',
  revision: 0,
  timestamp: '1970-01-01T00:00:00.000Z',
  size: 0,
};

function bossClip(seqId: number, loops: boolean): SkeletalClipRef {
  const [skeletalEnd, frameStep, forcedPriority] = BOSS_SEQS[seqId];
  const seqType = Object.assign(new SeqType(seqId, CACHE_INFO), { frameStep, forcedPriority });
  return {
    kind: 'skeletal',
    id: String(seqId),
    seqId,
    seqType,
    seq: {} as SkeletalSeq,
    skeletalStart: 0,
    skeletalEnd,
    loops,
  };
}

/** The clip and frame her model shows 2 cycles into each tick, through the renderer's own controller. */
function bossFrames(cues: ReturnType<typeof cuesOf>, ticks: number): (readonly [number, number] | null)[] {
  const config = WHISPERER_RENDER_CONFIG.preloadNpcTypes?.find(({ npcTypeId }) => npcTypeId === WHISPERER_NPC_ID);
  const clips = Object.fromEntries(
    Object.entries(config?.attackClips ?? {}).map(([clipId, seqId]) => [
      clipId,
      bossClip(seqId, config?.loopingAttackClips?.includes(clipId) === true),
    ]),
  );
  const animationSet: NpcAnimationSet = { idle: bossClip(10230, false), attackClips: clips };
  const still = () => {};
  const controller = new NpcAnimationController({
    animationSet,
    modelAdapter: {
      resetPose: still,
      applyFrame: still,
      applyFrameInterleaved: still,
      applySkeletal: still,
      resize: still,
      commitPose: still,
    },
  });
  const frames: (readonly [number, number] | null)[] = [];
  for (let tick = 0; tick <= ticks; tick++) {
    for (const { cue } of cues.filter((entry) => entry.tick === tick)) {
      for (const { actorId, clipId, delayCycles } of cue.animations) {
        if (actorId === WHISPERER_ID) controller.triggerAttack({ clip: clips[clipId], delayClientTicks: delayCycles });
      }
    }
    for (let cycle = 0; cycle < 30; cycle++) {
      controller.update({
        deltaMs: 20,
        speedMultiplier: 1,
        turn: { isTurning: false, turnDeltaSigned: 0 },
        movement: { isMoving: false },
      });
      if (cycle !== 2) continue;
      const state = controller.getFrameState();
      frames.push(state && state.seqId !== 10230 ? [state.seqId, state.currentFrameIndex] : null);
    }
  }
  return frames;
}

describe('recorded facts of the regular fight', () => {
  it.each(
    CAPTURE_CLIP_FRAMES,
  )('shows her recorded clip and frame on every tick: $special, from its $from', (capture) => {
    const { special, from, frames } = capture;
    const cues = cuesOf(special, 75);
    // Awakened only lengthens the middle: a special's start and its end each keep the recorded ticks.
    const start = {
      teleport: clipTicks(cues, 'teleport')[0],
      pull: clipTicks(cues, 'appear')[0],
      end: special === 'souls' ? clipTicks(cues, 'fade')[0] : (clipTicks(cues, 'screechBlast').at(-1) ?? 0),
    }[from];
    const shown = bossFrames(cues, start + frames.length);
    for (const [index, recorded] of frames.entries()) {
      const ours = shown[start + index];
      if (recorded?.[1] === 0) {
        // Sent with a delay: frame 0 is not drawn yet, and the pose under it, the chant, shows.
        expect(ours?.[0], `tick ${index}`).toBe(C.WHISPERER_SPECIAL_SEQS.soulChant);
        continue;
      }
      expect(ours?.[0] ?? null, `tick ${index}`).toBe(recorded?.[0] ?? null);
      if (ours && recorded) expect(Math.abs(ours[1] - recorded[1]), `tick ${index}`).toBeLessThanOrEqual(3);
    }
  });

  it('stands where she and the player stood', () => {
    expect([C.WHISPERER_TILE, C.START_TILE, C.SCREECH_TILE]).toEqual([
      CAPTURE_TILES.boss,
      CAPTURE_TILES.start,
      CAPTURE_TILES.screech,
    ]);
  });

  it('opens, and spaces its volleys, as recorded', () => {
    expect(CAPTURE_VOLLEYS[0].tick).toBe(C.FIRST_VOLLEY_DELAY_TICKS);
    for (let i = 1; i < CAPTURE_VOLLEYS.length; i++) {
      const [before, volley] = [CAPTURE_VOLLEYS[i - 1], CAPTURE_VOLLEYS[i]];
      if (before.specials !== volley.specials) continue;
      const late = volley.specials >= C.LATE_VOLLEY_SPECIALS;
      expect(volley.tick - before.tick).toBe(late ? C.LATE_VOLLEY_INTERVAL_TICKS : C.VOLLEY_INTERVAL_TICKS);
    }
    const fired = cuesOf('opening', 20).filter(({ cue }) => cue.projectiles.length > 0);
    expect(fired[0].tick).toBe(CAPTURE_VOLLEYS[0].tick);
  });

  it('raises, lashes and splashes its tentacles on the recorded ticks and cycles', () => {
    const lastShot = CAPTURE_VOLLEY_SHOTS - 1;
    expect(CAPTURE_TENTACLE_RISES).toEqual(CAPTURE_VOLLEYS.map(({ tick }) => tick + lastShot + C.TENTACLE_DELAY_TICKS));
    expect([C.TENTACLE_HIT_TICKS, C.TENTACLE_LIFE_TICKS]).toEqual([
      CAPTURE_TENTACLE.hitTicks,
      CAPTURE_TENTACLE.despawnTicks,
    ]);
    const wave = cuesOf('opening', 18).find(({ cue }) =>
      cue.graphics.some(({ spotAnimId }) => spotAnimId === C.WHISPERER_SPOTANIMS.tentacleRise),
    );
    // Two shots more than the regular volley, two ticks later.
    expect(wave?.tick).toBe(CAPTURE_TENTACLE_RISES[0] + 2);
    const delays = (ids: readonly number[]) => [
      ...new Set(wave?.cue.graphics.filter(({ spotAnimId }) => ids.includes(spotAnimId)).map((g) => g.delayCycles)),
    ];
    expect(delays([C.WHISPERER_SPOTANIMS.tentacleLash])).toEqual([CAPTURE_TENTACLE.lashDelayCycles]);
    expect(delays(C.TENTACLE_SPLASHES)).toEqual(CAPTURE_TENTACLE.splashDelayCycles);
  });

  it('holds a tentacle in the last frame of its lash until it is gone', () => {
    const tentacle = WHISPERER_RENDER_CONFIG.preloadNpcTypes?.find(
      ({ npcTypeId }) => npcTypeId === WHISPERER_TENTACLE_NPC_ID,
    );
    expect(tentacle?.loopingAttackClips).toEqual(['lash']);
  });

  it('times each special and its bind as recorded', () => {
    for (const kind of ['seeds', 'screech', 'souls'] as const) {
      const { teleport, pulse, end, bind } = CAPTURE_SPECIALS[kind];
      expect(pulse - teleport, kind).toBe(C.SPECIAL_ACTIVATION_TICKS[kind]);
      expect(bind - end, kind).toBe(C.SPECIAL_END_TICKS[kind].bind);
    }
    const { screech, souls } = CAPTURE_SPECIALS;
    expect(screech.nextVolley - screech.bind).toBe(C.BIND_NEXT_VOLLEY_TICKS);
    expect(souls.nextVolley - souls.bind).toBe(C.BIND_NEXT_VOLLEY_TICKS);
    expect(souls.end - souls.chantEnd).toBe(C.SOULS_PAYOUT_TICKS);
    expect([C.BIND_LAND_TICKS, C.CHASE_DELAY_TICKS, C.CHASE_TICKS]).toEqual([
      CAPTURE_BIND.land,
      CAPTURE_BIND.chase,
      CAPTURE_BIND.steps,
    ]);

    const cues = cuesOf('screech', 60);
    const [teleport] = clipTicks(cues, 'teleport');
    const blasts = clipTicks(cues, 'screechBlast').map((tick) => tick - teleport);
    expect(blasts.slice(0, 3)).toEqual(screech.blasts.map((tick) => tick - screech.teleport));
  });

  it('crosses a tick after the click, and enrages on the recorded ticks', () => {
    for (const [click, crossed] of CAPTURE_CROSSINGS) expect(crossed - click).toBe(C.CROSSING_TICKS);
    expect([C.ENRAGE_PULL_TICKS, C.ENRAGE_FIRST_SHOT_TICKS]).toEqual([CAPTURE_ENRAGE.pull, CAPTURE_ENRAGE.firstShot]);
    const shots = cuesOf('enrage', 16).filter(({ cue }) => cue.projectiles.length > 0);
    expect(shots[1].tick - shots[0].tick).toBe(CAPTURE_ENRAGE.shotEvery);
  });

  it('has the recorded light seeds as one of its patterns', () => {
    const key = (tiles: readonly Coordinate[]) => tiles.map(String).sort().join(' ');
    const patterns = SEED_PATTERNS.map((seeds) => key(seeds.filter(({ light }) => light).map(({ tile }) => tile)));
    expect(patterns).toContain(key(CAPTURE_LIGHT_SEEDS));
  });

  it('runs the screech over the water at the recorded pace', () => {
    const blast = cuesOf('screech', 40).find(({ cue }) =>
      cue.animations.some(({ clipId }) => clipId === 'screechBlast'),
    );
    const wave = new Map(
      blast?.cue.graphics.flatMap(({ spotAnimId, target, delayCycles }) =>
        spotAnimId === C.SPECIAL_SPOTANIMS.screechWave && target.kind === 'tile'
          ? [[String(target.position), delayCycles] as const]
          : [],
      ),
    );
    for (const { tile, delay } of CAPTURE_WAVE_DELAYS) {
      // A standing column and the cover behind it stay dry.
      if (wave.has(String(tile))) expect(wave.get(String(tile)), String(tile)).toBe(delay);
    }
    expect(wave.get('32,21')).toBe(5);
    expect(wave.get('32,40')).toBe(56);
  });
});
