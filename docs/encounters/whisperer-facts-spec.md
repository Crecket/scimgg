# Awakened Whisperer: facts

A local test version, made before any recording exists: the whole fight from her opening volleys to the enrage. It is unlisted and reached at `/awakened-whisperer`. **Nothing here was recorded from an Awakened fight.** Each fact is one of:

- **Cache**: read from the pinned cache 2772, with names from RuneLite gameval at `5d515bc6bc2dc3b1d79629088858ecb48b5a3ae4`. The asset exists; how the game uses it is a separate claim.
- **Wiki**: [The Whisperer](https://oldschool.runescape.wiki/w/The_Whisperer) and [its strategies](https://oldschool.runescape.wiki/w/The_Whisperer/Strategies), read 2026-12-13.
- **Placeholder**: a guess that puts something on screen. Each one has a question in [whisperer-open-questions.md](./whisperer-open-questions.md).

## Arena and models (Cache)

| Thing | Value |
| --- | --- |
| Map square | 41, 99 (region 10595) |
| Her types | 12204, and 12205 for melee; 3×3; idle 10230, walk 10232 |
| Odd Figure (before the fight) | 12203, 3×3 |
| Tentacle | 12208; 3×3; idle 10264; no options |
| Shadow Realm and special types | Floating Column 12209 and 12210 (2×2), Lost Soul 12211 and 12212 |
| Emerge, melee, death | 10227 (120 cycles), 10234 (60), 10260 (180) |
| Ranged clips | 10235 and 10236 (90 cycles), 10237 and 10238 (60) |
| Magic clips | 10241 and 10242 (90 cycles), 10243 and 10244 (60) |
| Tentacle rise, lash, death | 10263, 10266, 10267 (60 each) |
| Projectiles | ranged 2444, magic 2445; magic impact 2446 |
| Tentacle graphics | rise 2452, lash 2454; water splashes 2447 to 2451 |

## Rules built (Wiki)

| Rule | Value |
| --- | --- |
| Hitpoints and levels | 2,700; attack and strength 378, defence 300, magic 225, ranged 243; immune to stat drains |
| Regular attack | five projectiles, every 10 ticks |
| Mix | R-R-R-M-M, then R-M-M-R-R after two specials, then R-M-R-M-R after the seventh |
| Max hits | ranged 53, magic 45; the right prayer blocks fully if it is up before the hit |
| Melee | next to or under her; cancels a volley at once; two hits in two ticks, the second equal to the first; 50 to 72, or 37 to 52 through Protect from Melee |
| Tentacles | seven for the "X", four tiles from the player, converging on the player's tile at the moment they rise; 30 damage, one hit a wave; none on blocked tiles or under her |
| Special marks | about 2,400, 2,120, 1,820, 1,600, 1,310, 1,050, 800 and 500 hitpoints |
| Elemental weakness | earth, 60% |

| Damage during a special | 30% outside the Shadow Realm, 40% inside; thralls are exempt |
| Rotations | Screech, Soul Siphon, Corrupted Seeds; or Corrupted Seeds, Screech, Soul Siphon; either repeats over the eight marks |
| Shadow Realm | 4 sanity and 4 prayer a drain; no sanity comes back outside |
| No sanity left | 5 damage every 2 ticks, doubling to 160 |
| Screech | five blasts of 70 damage and sanity; cover is the 2×2 right behind a column, which breaks; the others lose 20; columns of 100 and 80 beside the ordinary 60 and 40s |
| Soul Siphon | sixteen souls in sets of 3, 4, 4 and 5; 35 ticks; every soul must die; failing deals 75 and heals her 100 |
| Corrupted Seeds | 26 ticks; dark seeds deal 60 to 75; a clean finish restores 15 sanity |
| Bind | after every special unless the next mark is passed; a freeze on her ends it; she runs 2 ticks and walks 6 |
| Enrage | at 0 hitpoints she heals 250 and pulls the player into the Shadow Realm; a shot every 2 ticks, magic first, swapping each time; two or three tentacles every second shot |

## Second-hand data (unverified)

The specials' tiles, the ticks between their steps, the bind's flight, the enrage's opening and the message texts come from OpenScim's unmerged Whisperer, whose data was read from quest and post-quest fights. It states that no Awakened fight was recorded for it. All of it is in `src/encounters/whisperer/constants.ts` and `specials/`, under questions 7 to 10.

One independent check exists: RuneLite's "Awakened Whisperer" tile pack, made by a player for this fight, marks the same seed tiles and the cover behind the same columns.

## Stand-ins

- The Shadow Realm is a dark tint over the same arena. In game it is its own map square, region 9571.
- The sanity bar is a panel at the top of the view.
- The Blackstone fragment is in the inventory, glowing while it can be used (items 28357 and 28356, [Wiki](https://oldschool.runescape.wiki/w/Blackstone_fragment)). A loadout without it gets it in its last free slot, where the game refuses to start the fight. Its Recall option does nothing.
- Columns show their hitpoints as a number, in game a bar. Souls carry their set's color on the chant text, in game on the soul.

## Not built

The six-tentacle "+", the swap to type 12205 while she chases, the server's own sounds for the specials, and the Odd Figure before the fight.

## Plugins

- **Tile Packs**: the "Awakened Whisperer" pack (id 54), on by default, attributed in `scripts/vendoredNotices.ts`.
- **DT2 Boss Utilities** ([DT2-Boss-Failure](https://github.com/DominickCobb-rs/DT2-Boss-Failure), BSD-2-Clause, `e6792347a8f36bc3e70943f8ba10b478232c5172`) has two Whisperer features. Its projectile swap is **Whisperer Additions** here, off by default: her volley drawn as another boss's projectiles on the same flights (ranged and magic: Inferno 1378 and 1380, CoX 1343 and 1341, ToB 1607 and 1606, ToA 2241 and 2224, for 2444 and 2445). Its perfect-kill tracker, which fails on any damage taken, is not built.

## References

OpenScim's unmerged [Whisperer](https://github.com/realkadera/OpenScim/pull/204) (MIT or Apache-2.0, head `8f7324c5f557157e5ef0dcccccb3b1192d5e7c6e`) gave the second-hand data above, and the shot spacing and flight, the first volley's delay and the melee recovery. No code was taken from it.
