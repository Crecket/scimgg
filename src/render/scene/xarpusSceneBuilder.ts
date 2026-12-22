import { XARPUS_SPOT_ANIM_IDS } from '../../encounters/xarpus/constants';
import type { SimulationState } from '../../types/simulation';
import type { EncounterEffectFilter } from '../effects/NpcProjectileFlights';
import { configureEncounterScene } from './encounterSceneBuilder';
import { SceneCompositor } from './SceneCompositor';
import type { SceneBuilderFactory } from './sceneBuilderFactory';

const SPOT_ANIM_IDS: ReadonlySet<number> = new Set(XARPUS_SPOT_ANIM_IDS);

/** The common scene, which drops the cues of a fight a practice jump replaced. */
class XarpusSceneCompositor extends SceneCompositor {
  protected override encounterEffectFilter(state: SimulationState): EncounterEffectFilter | undefined {
    if (state.encounter.kind !== 'xarpus') return undefined;
    const cut = state.encounter.state.cueCutBeforeTick;
    if (cut === undefined) return undefined;
    return (spotAnimId, tick) => tick >= cut || !SPOT_ANIM_IDS.has(spotAnimId);
  }
}

export const createXarpusSceneBuilder: SceneBuilderFactory = (options) =>
  configureEncounterScene(new XarpusSceneCompositor(), options);
