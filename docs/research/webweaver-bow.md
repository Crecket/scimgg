# Webweaver bow

Implemented: the charged bow, its ordinary shot and Swarm. The Wilderness passive and revenant ether are not.

Covers the charged Webweaver bow (`ItemID.WILD_CAVE_WEBWEAVER_CHARGED = 27655`); the uncharged bow
(`WILD_CAVE_WEBWEAVER_UNCHARGED = 27652`) cannot fire. Gameval names are from RuneLite
(BSD-2-Clause), `runelite-api/src/main/java/net/runelite/api/gameval/`, commit
`31bc6440d20f26b0df355491bf03e6b20d78d77e`. Wiki pages were read on 2026-11-29 at the revisions
given.

## Combat

From [/w/Webweaver_bow](https://oldschool.runescape.wiki/w/Webweaver_bow) (rev 15309891):

- A bow (`bow` category): speed 4, so Accurate 4, Rapid 3 and Longrange 4 ticks, and attack range 9,
  10 on Longrange, from the pinned cache's stats (+85 ranged attack, +65 ranged strength). It
  "generates its own ammo", so it needs no arrows.
- **Revenant ether.** It "requires revenant ether to fire", 1 per shot.
- **Wilderness passive.** "When attacking any NPC in the Wilderness, an additional 50% ranged
  accuracy and damage boost is applied." The simulator has no Wilderness.

## Swarm

"Swarm, which consumes 50% of the player's special attack energy. The special attack hits an enemy
four times in succession with doubled accuracy" (/w/Webweaver_bow § Special attack), rolled
separately: "It doubles the value used for the accuracy roll on all four. Yes, they're rolled
separately" (Mod Ash, 8 April 2023, cited there): four independent hits, each with the ordinary
attack roll doubled.

- **Damage.** The page says each hit deals "up to 40%, rounded up, of the player's max hit". That is
  not followed. Observed in game (community encounter recordings), 7 specs in 5 recordings, each hit
  rolls up to the ordinary max hit. For every spec, the ordinary max hit was computed with this
  repository's formula from the recorded gear and Ranged level (Rigour, elite void):

  | Max hit | Hits    |
  |--------:|---------|
  | 35      | 17, 14, 18, 34 |
  | 34      | 29, 24, 25, 27 |
  | 34      | 9, 26, 30, 13  |
  | 28      | 28, 22, 26, 20 |
  | 35      | 35, 19, 35, 14 |
  | 37      | 30, 37, 33, 36 |
  | 37      | 10, 35, 31, 29 |

  No hit exceeds the computed max, all four max-hit splats (28, 35, 35, 37) equal it, and 23 of the
  28 are above 40% of it rounded up (12 to 15). The observations contradict the wiki's 40% cap. All
  seven were cast at the Awakened Leviathan from inside its pathfinder's area (recordings of 25 and 26
  November 2026), as were the five below, so every recorded Swarm hit had the area's perfect accuracy
  and 20% minimum (`LEVIATHAN_AREA_RANGED_HITS`).
- **At the Awakened Leviathan.** Five more specs by the recording's player, in the pathfinder's area, from the two Awakened packet logs (P1 7134 and 7138, P2 2856 and 2859) and one recording (30 November 2026, tick 495). Gear: Masori (f), Dizana's max cape, Necklace of rupture, Zaryte vambraces, Avernic treads (max), Venator ring, Rigour, Ranged 112, Rapid. This repository's ordinary max hit for that gear is 35.

  | Source | Hits |
  |---|---|
  | P1 7134 | 15, 37 (max-hit splat), 35, 16 |
  | P1 7138 | 36, 33, 25, 32 |
  | P2 2856 | 19, 28, 11, 26 |
  | P2 2859 | 25, 35, 32, 31 |
  | Recording, 30 November | 19, 33, 32, 18 |

  Every hit landed, none below 11 (the area's 20% minimum is 7), and the first hit came 2 ticks after the cast and the other three a tick later, as above. P1's 37, shown as a max hit, and 36 are above 35. The same player's Twisted bow, outside the area, showed max-hit splats of 83 (recording 1 December 2026, twice) where this repository computes 81, so the gap may be in the max-hit inputs rather than the area. Unsettled; the area adds no damage here.
- **Damage roll (a fit, unsettled).** The hits run high for one uniform roll. Their mean is 0.737 of the computed
  max for the seven specs above and 0.727 of 37 for the five at the Leviathan, where one roll from 0 lifted to the
  area's 20% minimum gives about 0.52, and one roll uniform from the minimum 0.60. Fitted to the 28 and 20 hits
  (each spec at its computed max, the five at 37, every roll lifted to 20%), the log-likelihoods are:

  | Roll per hit | Seven specs | Five at 37 | Total |
  |---|---:|---:|---:|
  | One roll | −99.7 | −72.8 | −172.4 |
  | Best of 2 | −90.8 | −66.4 | −157.2 |
  | Best of 3 | −90.0 | −65.8 | −155.8 |
  | Best of 4 | −92.5 | −67.6 | −160.1 |
  | One roll uniform from the minimum | −94.1 | −68.7 | −162.7 |

  Best of 3 fits best, with best of 2 close behind; at a max of 35 for the five (−219.4, −204.6, −203.0 and −206.8
  for one roll to best of 4) the order holds, though P1's 36 and 37 cannot occur there. No source describes a
  best-of roll, and with every hit inside the pathfinder's area the skew cannot be told apart from the area's own
  roll ([Leviathan open question 18](../encounters/leviathan-open-questions.md)). The simulator keeps one uniform
  roll. Settled by Swarm hits away from the Leviathan, or a source for its roll.
- **Poison.** "Each hit also has a chance to inflict poison, starting at four damage." Severity 20
  starts at 4, since poison damage is `floor((severity + 4) / 5)`
  ([/w/Poison](https://oldschool.runescape.wiki/w/Poison), rev 15409179). The page gives no chance;
  each hit takes /w/Poison's ranged one, "1/8 for ranged" (Mod Ash, 5 July 2017: "Damage must be
  non-zero"). Using that chance would be a simulator policy.
- **Timing.** Observed in game, on 7/7 specs at distance 4-5 from a size-7 target: the first hit lands
  with the ordinary shot's delay (2 ticks there) and the other three together a tick later. Other
  distances are assumed to keep that spacing.

## Visuals and sounds

Observed in game (community encounter recordings), 7 specs by the recording's own player:

- **Swarm.** `HUMAN_SPECIAL01_WEBWEAVER = 9964` with `FX_WEBWEAVER01_LAUNCH_SPOTANIM = 2354` on the
  player at height 0, on the cast cycle, 7/7. The 50% energy drop is visible on 7/7. No sound plays,
  local or `area_sound`, that is attributable to the spec, and no projectile attributable to it.
  `FX_WEBWEAVER01_IMPACT_SPOTANIM = 2355` was never seen, so it is not shown.
- **Ordinary shot.** Never observed: no recording has one, by its player or any other (all 122
  recordings scanned; the recordings' player used another bow for ordinary shots). No recording
  shows the cache's wild cave bow arrows (1574, 1611, 2282, 2283) or `FX_WEBWEAVER01_IMPACT_SPOTANIM`
  at all. The wiki gives no graphic: the bow "is identical in function to Craw's bow" (/w/Webweaver_bow),
  and [/w/Craw's_bow](https://oldschool.runescape.wiki/w/Craw%27s_bow) (rev 15411947) describes no
  projectile either; Craw's bow is not in the repository. Nor do the wiki's sound ID lists name a
  sound for either bow.
  - **Arrow and launch graphic (unconfirmed).** RuneLite gameval names two "wild cave" bow arrows, the
    revenant ether bows': `WILD_CAVE_BOW_ARROW_TRAVEL = 1574` / `_LAUNCH = 1611`, and
    `WILD_CAVE_BOW_ARROW_TRAVEL02 = 2282` / `_LAUNCH02 = 2283`. In the pinned cache the first pair is
    model 3473, an older model from Craw's bow's era, and the `02` pair model 47410, which sits between
    the Venator bow's arrow (46991, 46993) and Swarm's own graphics (`FX_WEBWEAVER01_*`, 47227) from
    the Webweaver's release, so it is likely the Webweaver's: 2283 on the player, 2282 in flight. Its
    launch graphic uses sequence 366, as dragon arrows' 1116 does.
  - **Animation (unconfirmed).** The uncharged bow's generated attack animation is `HUMAN_BOW = 426`.
