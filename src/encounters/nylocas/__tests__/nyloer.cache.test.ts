import { expect, it } from 'vitest';
import { NYLOCAS_STYLES, nylocasNpcId } from '../../../npcs/nylocas/constants';
import { ArchiveNpcTypeLoader } from '../../../rs/config/npctype/NpcTypeLoader';
import { openRealCache, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';

const CONFIG_INDEX = 2;
const NPC_ARCHIVE = 9;

it.skipIf(skipWithoutRealCache('pinned'))(
  "the names and levels Nyloer's left click goes by are the cache's",
  async () => {
    const { cache, info } = await openRealCache([CONFIG_INDEX], 'pinned');
    const types = new ArchiveNpcTypeLoader(info, cache.getIndex(CONFIG_INDEX).getArchive(NPC_ARCHIVE));
    const names = { melee: 'Nylocas Ischyros', range: 'Nylocas Toxobolos', magic: 'Nylocas Hagios' };
    for (const style of NYLOCAS_STYLES) {
      for (const aggressive of [false, true]) {
        const [small, big] = [false, true].map((isBig) => types.load(nylocasNpcId(style, isBig, aggressive)));
        expect([small.name, small.combatLevel, big.name, big.combatLevel]).toEqual([
          names[style],
          162,
          names[style],
          260,
        ]);
      }
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);
