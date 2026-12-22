import { REPLAY_PLUGIN_SETTING_KEYS, type ReplayPluginSettings } from '../core/replayPresentation';
import { normalizeInventoryTags } from '../hooks/useInventoryTags';
import { normalizeNpcHighlightEntries } from '../hooks/useNpcHighlights';
import { normalizeSettingValues } from '../hooks/usePersistedSettings';
import { normalizeTileIndicatorConfig } from '../hooks/useTileIndicators';
import { DEFAULT_HIGHLIGHT_MENU_ENTRIES } from '../types/npcHighlight';
import type { TileIndicatorConfig, TileIndicatorStyle } from '../types/tileIndicators';
import { MAX_REPLAY_INVENTORY_TAGS, MAX_REPLAY_NPC_HIGHLIGHTS } from './format/limits';
import { MAX_REPLAY_MARKER_COLOR_LENGTH, ReplayPluginSettingsSchema } from './format/presentationFormat';

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function shortenIndicatorColors(config: TileIndicatorConfig): TileIndicatorConfig {
  const shorten = (style: TileIndicatorStyle) => ({
    ...style,
    color: style.color.slice(0, MAX_REPLAY_MARKER_COLOR_LENGTH),
  });
  return {
    trueTile: shorten(config.trueTile),
    hoverTile: shorten(config.hoverTile),
    destinationTile: shorten(config.destinationTile),
  };
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Plugin settings, live or from a recording, as values both the wire format and the app accept. Each
 * part goes through the same parser its stored copy does, so a recording from another build or a
 * hand edit cannot put a value on screen that the viewer's own settings could not hold. Null when
 * the source holds none, so playback falls back to the viewer's settings.
 */
export function normalizeReplayPluginSettings(raw: unknown): ReplayPluginSettings | null {
  if (raw === null || typeof raw !== 'object') return null;
  const source = record(raw);
  const npcHighlights = record(source.npcHighlights);
  const tileIndicators = record(source.tileIndicators);
  const inventoryTags = record(source.inventoryTags);
  const tags = Object.entries(normalizeInventoryTags(inventoryTags.tags))
    .filter(([itemId, color]) => /^\d{1,16}$/.test(itemId) && color.length <= MAX_REPLAY_MARKER_COLOR_LENGTH)
    .slice(0, MAX_REPLAY_INVENTORY_TAGS);
  const plugins: ReplayPluginSettings = {
    settings: normalizeSettingValues(REPLAY_PLUGIN_SETTING_KEYS, source.settings),
    npcHighlights: {
      entries: normalizeNpcHighlightEntries(npcHighlights.entries)
        .filter((entry) => Number.isInteger(entry.npcTypeId) && entry.npcTypeId >= 0)
        .map((entry) => ({
          ...entry,
          npcName: entry.npcName.slice(0, 64),
          color: entry.color.slice(0, MAX_REPLAY_MARKER_COLOR_LENGTH),
        }))
        .slice(0, MAX_REPLAY_NPC_HIGHLIGHTS),
      show: flag(npcHighlights.show, true),
      colorMenuEntries: flag(npcHighlights.colorMenuEntries, DEFAULT_HIGHLIGHT_MENU_ENTRIES),
    },
    tileIndicators: {
      enabled: flag(tileIndicators.enabled, true),
      config: shortenIndicatorColors(normalizeTileIndicatorConfig(tileIndicators.config)),
    },
    inventoryTags: { tags: Object.fromEntries(tags), show: flag(inventoryTags.show, true) },
  };
  if (import.meta.env.DEV && !ReplayPluginSettingsSchema.safeParse(plugins).success) {
    throw new Error('Normalized plugin settings do not satisfy the replay schema');
  }
  return plugins;
}
