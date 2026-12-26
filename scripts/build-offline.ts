/**
 * `npm run build`'s offline step: packs the small files of a finished build, then writes `sw.js`, the
 * service worker that keeps the game on a player's device once they turn on offline play. Runs last,
 * so what it lists is what ships.
 *
 *   npx tsx scripts/build-offline.ts [dist-directory]
 *
 * With `--withdraw` it writes a `sw.js` that removes offline play from every device that has it instead;
 * docs/architecture/offline-play.md has the steps.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'vite';
import {
  type CompactIndex,
  encodePack,
  expandIndex,
  GAME_CACHE_PATH,
  OFFLINE_CACHE,
  type OfflineIndex,
  PACK_DIR,
  packGroupOf,
} from '../src/offline/offlineFiles';

/**
 * The only shipped files left out: the decoder only Node runs, and the worker itself. Everything else is
 * listed, so every encounter works offline (they share one script and one game cache).
 */
const NOT_OFFLINE = new Set(['/bzip2.wasm', '/bzip2-module.js', '/sw.js']);

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function builtPaths(dist: string): string[] {
  return readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `/${path.relative(dist, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')}`)
    .filter((file) => !NOT_OFFLINE.has(file) && !file.startsWith(`${PACK_DIR}/`) && !file.includes('/.'))
    .sort();
}

/** Writes the packs into `dist` and returns the index of everything an offline copy needs. */
export function writeOfflineFiles(dist: string): CompactIndex {
  const files: Record<string, [string, number]> = {};
  const grouped = new Map<string, [string, Uint8Array][]>();
  for (const file of builtPaths(dist)) {
    const bytes = readFileSync(path.join(dist, file));
    const group = packGroupOf(file);
    if (group !== null) {
      grouped.set(group, [...(grouped.get(group) ?? []), [file, bytes]]);
      continue;
    }
    files[file] = [sha256(bytes), bytes.length];
  }
  if (!files[GAME_CACHE_PATH])
    throw new Error(`${dist} has no ${GAME_CACHE_PATH}: run \`npm run setup\` and build again`);

  rmSync(path.join(dist, PACK_DIR), { recursive: true, force: true });
  mkdirSync(path.join(dist, PACK_DIR), { recursive: true });
  const packs: Record<string, [string, number]> = {};
  const contents = new Map<string, Uint8Array>();
  for (const [group, members] of grouped) {
    const bytes = encodePack(members);
    contents.set(group, bytes);
    packs[group] = [sha256(bytes), bytes.length];
  }
  const index = { files, packs };
  for (const [group, { url }] of Object.entries(expandIndex(index).packs)) {
    writeFileSync(path.join(dist, url), contents.get(group)!);
  }
  return index;
}

export async function buildOffline(dist: string): Promise<OfflineIndex> {
  const index = writeOfflineFiles(dist);
  await build({
    configFile: false,
    logLevel: 'warn',
    define: { __OFFLINE_INDEX__: JSON.stringify(index) },
    build: {
      outDir: dist,
      emptyOutDir: false,
      copyPublicDir: false,
      target: ['chrome98', 'edge98', 'firefox94', 'safari15', 'ios15'],
      rolldownOptions: {
        input: path.join(import.meta.dirname, '../src/offline/serviceWorker.ts'),
        output: { format: 'iife', entryFileNames: 'sw.js' },
      },
    },
  });
  return expandIndex(index);
}

/** No fetch handler, so every request goes to the network as soon as it takes over. */
const WITHDRAWN_WORKER = `// Offline play was withdrawn: this removes it from the devices that have it.
addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => {
  event.waitUntil(caches.delete('${OFFLINE_CACHE}').finally(() => registration.unregister()));
});
`;

export function withdrawOffline(dist: string): void {
  writeFileSync(path.join(dist, 'sw.js'), WITHDRAWN_WORKER);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { withdraw: { type: 'boolean' } } });
  const dist = path.resolve(positionals[0] ?? 'dist');
  if (values.withdraw) {
    withdrawOffline(dist);
    console.log(`[build-offline] ${dist}: sw.js now removes offline play`);
  } else {
    const { files, packs } = await buildOffline(dist);
    const all = [...Object.values(files), ...Object.values(packs)];
    const workerBytes = statSync(path.join(dist, 'sw.js')).size;
    const megabytes = all.reduce((sum, file) => sum + file.size, 0) / 1e6;
    console.log(
      `[build-offline] ${dist}: ${all.length} files, ${megabytes.toFixed(1)} MB for offline play; sw.js is ${workerBytes} bytes`,
    );
  }
}
