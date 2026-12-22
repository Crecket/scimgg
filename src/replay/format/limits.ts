// The most frames a clip's opening context may hold (`createReplayEffectContext`). A context keeps a
// frame for each earlier tick with something to show, so only a clip cut over an hour into a run
// with continuous movement or effects reaches it.
export const MAX_REPLAY_FRAMES = 6_000;
export const MAX_REPLAY_FILTER_ENTRIES = 256;
export const MAX_REPLAY_SPELLBOOKS = 8;
export const MAX_REPLAY_OVERLAY_MARKERS = 2_048;
export const MAX_REPLAY_NPC_HIGHLIGHTS = 1_024;
export const MAX_REPLAY_INVENTORY_TAGS = 1_024;
// Room for every plugin setting a replay carries (`REPLAY_PLUGIN_SETTING_KEYS`), with margin for new ones.
export const MAX_REPLAY_PLUGIN_SETTINGS = 64;
// Ceiling on a recorded slow-frame duration; the recorder clamps to it.
export const MAX_REPLAY_FRAME_TIMING_MS = 3_600_000;
