# Xarpus facts spec

Research for a solo Xarpus encounter (Theatre of Blood, room 5). The simulator's own choices are in [xarpus-policy.md](./xarpus-policy.md), and what the sources do not settle is in [xarpus-open-questions.md](./xarpus-open-questions.md).

## Sources

| Tag | Source |
| --- | --- |
| wiki | [Xarpus, oldid 15315550](https://oldschool.runescape.wiki/w/Xarpus?oldid=15315550) and [Theatre of Blood/Strategies, oldid 15434605](https://oldschool.runescape.wiki/w/Theatre_of_Blood/Strategies?oldid=15434605) |
| cache | Pinned cache 2772 |
| runelite | RuneLite `gameval` constant names (BSD-2-Clause) at `75590423cde5fbd6a7e6fe089b8a0c9a60ed68b1` |
| logs | 387 finished Xarpus rooms in one player's private Advanced Raid Tracker logs: 3 solo Normal, 8 solo Entry, 1 solo Hard, the rest teams. They hold each heal orb's launch, his health bar in thousandths each tick, and the screech and end ticks. The event meanings come from the plugin's `XarpusHandler.java` (BSD-2-Clause, `d66a7075d6d2b7d3d21f82dad6de40f73a76c7fc`) |
| S1 | One solo Normal kill on Blert, [76f6bcd5](https://blert.io/raids/tob/76f6bcd5-ff8b-4284-9f23-0d11e78dcc8f/xarpus), cited by Blert tick. It records new acid pools, not every splash, so a splash on an existing pool is not visible |
| S103 | 103 solo Normal kills on Blert from February to December 2026, S1 among them, from 26 players with at most 20 each. Kills from before 2026 carry no splats and are left out. From November 2026 Blert gives his real hitpoints, with a maximum of 4,870; before that it estimated them against 3,810 |
| S246 | S103 plus 143 more solo Normal rooms from 2026 with no limit per player, most of them from raids that later wiped. 207 reach the screech |
| E1 | A private solo Entry Mode recording, `20261225-152357-manual.jsonl`: seven exhumed with 16 orbs, 11 spits, two retaliations and the screech, with every projectile's start and end cycle and every area sound. It ends before he dies |
| Roe | `docs/bosses/xarpus.md` in [roe69/osrs-boss-simulator](https://github.com/roe69/osrs-boss-simulator) at `359ff00e297ad7dedaa10cbfa3086af4adbd55ce`, measured by its author from 44 recorded kills. The license is MIT with an added condition: a work derived from it must show a visible link to the repository. Used for facts only, [listed below](#facts-taken-from-roe-and-openscim); its recordings were not available to check |
| OpenScim | [realkadera/OpenScim#402](https://github.com/realkadera/OpenScim/pull/402) at `cf5a8aba2990b56e2db1cf09b6691e6bd8d3b43a` (MIT or Apache-2.0), data file `client/encounters/xarpus/ids.js` only. Used for facts only, [listed below](#facts-taken-from-roe-and-openscim). Most of its numbers come from Roe, so it is not independent of it |

Tiles are world tiles unless marked local. A local tile is the world tile minus (3136, 4352), the south-west corner of map square 49_68.

## Ids

| Kind | Id | Use | Source |
| --- | --- | --- | --- |
| NPC | 8338, 8339 | Before the fight, feeding (phase 1). Size 3, no Attack option | cache, runelite |
| NPC | 8340 | Phases 2 and 3. Size 5, attackable | cache, runelite |
| NPC | 8341 | Death form | cache, runelite |
| Sequence | 8060, 8061, 8058, 8059, 8062, 8063 | Feeding stance, fly up, idle, spit, death A, death B | cache, runelite |
| Sequence | 8064 to 8066, 8067 to 8069 | Exhumed and acid pool: start, loop, end | cache, runelite |
| Graphic | 1550, 1549 | Heal orb, exhumed end | cache, runelite |
| Graphic | 1555, 1556, 1551 to 1554, 1557 | Spit, splash, pool end by rotation, guano | cache, runelite |
| Object | 32743, 32744 | Exhumed, Acidic miasma (the pool). Both shape 22 | cache, runelite |
| Sound | 3230, 3995, 3231, 3956 | Exhumed opens, closes, fires an orb, orb swallowed | runelite |
| Sound | 4005, 3944, 4007, 3549, 4018 | Acid on the floor, acid burn, screech, death screech, hit | runelite |

Entry Mode uses NPCs 10766 to 10769 and Hard Mode 10770 to 10773, in the same order.

## Stats

Normal Mode: combat 960, Defence 250, Magic 220, Ranged 100, Attack and Strength 1. Defence bonuses are 0 for melee and magic and +160 for ranged. Air weakness 50%. Immune to poison and venom, not to burn. Hard Mode has Defence 200. (wiki)

Hitpoints scale to 75% of the five-player 5,000 for one to three players. He starts phase 1 at that full scaled value, about 3,750, and heals above it. The Wiki's "starts with 75% of his health" describes the health bar, whose maximum includes every heal he could receive: 3,752 / (3,752 + 7 × 8 × 20) is 77.0% of 4,870, the maximum Blert records, and the solo Normal logs read 77.4% or 77.8% once the first orbs land. (logs, Roe)

## Arena

The floor is 15 × 15: x 3163 to 3177, y 4380 to 4394 (local 27 to 41, 28 to 42) on level 1 of map square 49_68. S1's pools reach all four edges. The entrance is x 3169 to 3171 on y 4380 and 4381. He sits at (3169, 4386) while feeding and at (3168, 4385) in combat, so his centre is (3170, 4387). (S1, Roe)

Pools never land on his 5 × 5 except its four corners. S1 has two there, (3172, 4385) and (3168, 4385). (S1, Roe)

## Phase 1: exhumed

| Fact | Solo Normal | Evidence |
| --- | --- | --- |
| Exhumed | 7, one every 12 ticks | S1: they rise at t8, 20, 32, 44, 56, 68 and 80. Logs: 16 of 17 gaps between orb streams are 12 ticks and the other is 24 |
| First rises | t8 in 48 of 63 kills, t9 in 10, t10 in 4, t11 in 1 | S103 |
| Tile | Random row, then a random tile in it, as for splatters | S103, 441 exhumed: chi-squared per row 8.8 on 14 degrees of freedom, against 18.9 for an even draw |
| Life | 11 ticks | S1: all seven |
| Orbs | One a tick from +3 to +10 while nobody stands on it | Roe 903/903. S1: every recorded heal tick is +3 or +4. Logs: no solo Normal stream is longer than 8 |
| Heal | 20 per orb | S1, and the solo Normal health-bar steps |
| Phase 2 starts | 20 ticks after the last exhumed rises | S1: t80 to t100 |

Team Normal Mode has 12 exhumed 8 ticks apart for three players and 15 four ticks apart for four (Roe). The logs agree on the spacing: 583 trio gaps of 8, and 690 four-player and 386 five-player gaps of 4. The Wiki's 12 and 15 match these counts.

The one solo Hard Mode log supports 9 exhumed **12 ticks apart**, with 6 orbs each: its orbs run from t12 to t113, and its bar reads 80.6% early on, as 4,502 / (4,502 + 9 × 6 × 20) predicts. OpenScim and Roe space solo Hard Mode 4 ticks apart, without a recording.

## Phase 2: poison

### Spit timing and target

The first spit comes 9 ticks after phase 2 starts, then one every 4. S1's attack labels start at t107 and stay on that grid for all 82; Blert labels them 2 ticks before the spit. (S1, Roe 44/44)

The spit goes to the tile the player stood on 2 ticks before the spit: all 27 new direct pools and all 80 bounce origins in S1 are that tile. No other offset explains more than 14 of the 27.

A spit lands `max(2, d - 1)` ticks after it is spat, with `d` the Chebyshev distance from his centre. S1's 27 direct pools all appear on that tick.

### Standing under him cancels the spit

When the player stands under his 5 × 5 on the tick the target is read, he does not spit. S1 has 25 such slots, and none left a direct pool or a bounce. That tick explains all 25 with no false case; reading the player's position a tick earlier or later explains 2 at most. S103 has 2,525 such slots, not counting his corner tiles, and none left a pool; on a corner he still spat in 23 of 25. The slot is spent: the next spit still comes 4 ticks later. The Wiki says his close-range attack interrupts the poison. A player under him is hit for each tick there instead (guano, graphic 1557). (S1, wiki)

That hit lands 2 ticks later and costs 7 to 13, most often 10, in the poison and stare phases alike and however many exhumed he absorbed. S103 has over 1,100 single ticks under him that show it. On the tick right after he aims a spit he drops nothing: 23 of 27 steps under him then cost nothing. The Wiki calls the damage light, up to 9. S246 agrees: 46 of 56 such steps cost nothing.

### Splatters

With one player, each landing throws one or two splatters, and each goes to a random row, then a random tile **without a pool** in that row. They do not splatter again.

- S1 has 56 real spits: 82 attack labels, less the 25 cancelled slots and the last label, where he screeched instead. They leave 80 new bounce pools: 25 spits left two, 30 left one, and one (t171) left none, which is unexplained.
- Simulating S1's own spits, uncovered tiles with a 46% chance of two predict 76 to 90 new pools (95% range). Any tile, covered or not, predicts 56 to 72, with 4 to 14 spits leaving none.
- Two splatters came from 25 of 56 spits (45%). Roe counts 264 of 575 (46%) from the projectiles themselves. This count matters: S1 alone would also allow any tile if two splatters were much likelier, about 76%.
- The row comes first. In 7,401 bounce pools from S103, a random row and then a random uncovered tile in it fits the count per row (chi-squared 21.2 on 14 degrees of freedom), where an even draw over the uncovered floor (347) and a random column first (594) do not. It is the likelier rule in 81 of 103 kills. The three rows through him have 10 open tiles instead of 15, so their tiles get about 1.5 times the average, and the tiles north and south of him about 0.8 times. Distance from the landing and from the player shows no clear effect. S246 agrees over 17,221 bounce pools: 20.2 for the row rule, 732 for the even draw and 1,301 for a random column.

S103 agrees over 5,059 spits. New pools per spit fall only from 1.47 on a nearly clean floor to 1.25 with 50% to 60% covered, where any tile would give about 0.66. Two new pools came from 45% of spits. S246 has 11,814 spits, with 1.46 falling to 1.31 and two new pools from 45%.

The Wiki states the uncovered rule for a lone player. Roe and OpenScim use any random tile, which does not fit S1 at Roe's own 46%.

A splatter lands `d + 1` ticks after its spit lands, with `d` the Chebyshev distance from the landing tile. S1 fits this for 59 of 80 and S103 for 2,513 of 6,971. The rest land one tick later because their spit did: two splatters of one spit are always both on time or both late, and the spit's own pool is late as often. In S246 a spit's own pool is late in 25%, 39%, 29%, 33%, 78% and 70% of cases at 2 to 7 tiles from his centre (20, 1,492, 181, 1,028, 885 and 1,459 spits). What delays a spit is [open](./xarpus-open-questions.md).

In teams the splatters go to the next one or two players instead. (wiki, Roe)

### Pools

A pool stays until he dies. A player who ends a tick on one is hit about 2 ticks later: 13 of the 16 isolated steps in S1, 1,142 of 1,339 in S103, and 11 of 13 in Roe. Running across one costs the same on the same delay: 133 of 159 isolated crossings in S103. The base damage is 4 to 8, raised by a percentage for the exhumed he absorbed ([Mod Kieren](https://twitter.com/JagexKieren/status/1126920270479015941)). In S246, 235 of 242 isolated pool hits cost 4 to 8.

S246 settles which tiles count, using only events with no other poison nearby:

- **Landing beside the player.** The tile the player ended the previous tick on decides it, and the hit comes on the landing tick. Within one tile of the landing on that tick, 89 of 103 lost hitpoints at once, wherever they stepped next. From two tiles away none of the 76 who stepped next to it as it landed did, and neither did 488 of 490 who stayed two away. The loss is 3 to 6 beside the landing (104 of 110) and 5 to 9 on its own tile (all 28). A landing can also poison.
- **Landing on the player.** The pool counts at once: a player who steps off on the landing tick still takes one pool hit a tick later, and one who had just run across the tile is hit for it too (4 of 5).
- **Running past.** Only tiles the run touches count. A run of two tiles one way and one the other steps straight first, then diagonally: a pool on the straight tile hit 29 of 36, and one on the diagonal tile 2 of 202.
- **Running over one pool onto another.** Each pool hits: 9 to 14 in 10 of 12, against 4 to 8 for one.

## Phase 3: stare

He screeches on a target-read tick once his hitpoints are at or below **one third** of what he started phase 2 with, not the Wiki's 25%. In S1 his health is 34.1% of its phase 2 start at t428 and 32.8% on the last slot before the t432 screech. The last solo Normal log samples before the screech read 30.6% to 32.6% of the peak. Roe finds the same bracket in all 44 kills, and in S103 the last sample before the screech is 31.4% to 33.3%. He stops spitting.

He first stares at a quadrant 8 ticks after the screech and turns every 8 ticks: S1 has 17 stares from t440 to t568, all 8 apart, as are all 1,508 in S103. He never picks the same quadrant twice in a row. (S1, wiki, Roe) So are all 2,858 in S246.

The newer kills in S246 also record which way he faces. The first stare is spread over all four quadrants (24, 24, 18 and 17 of 83). The next is an even choice among the other three: each of the 12 possible turns came up 117 to 135 times, and none of the 1,519 went to the same quadrant.

A stare counts from the tick he turns. Of three attacks made from the quadrant he faced, two came on the turn tick, and all three players died. The quadrant he has just left is safe on that same tick (162 attacks, none answered), and the one he is about to face is safe the tick before (90 attacks).

An attack made from the stared quadrant is answered the same tick, once for each of its hitsplats (wiki strategy guide, and the user's own raids: a scythe swing draws three hits at once and usually kills outright, a one-hit weapon draws one hit; E1 shows two one-hit attacks each answered by one 25-cycle projectile that hits on the next tick, for 34 and 27 in Entry Mode), with a typeless hit of 50 to 75 base damage, plus 40% of the percentage his stats gained from absorbing exhumed ([Mod Ash](https://twitter.com/JagexAsh/status/1279697326571913216), [Mod Ash](https://twitter.com/JagexAsh/status/1441720356948086784)). The quadrants include his centre row and column, which belong to both neighbours. (Roe) In S246 ten players with 12 to 78 hitpoints died exactly 1 tick after a scythe attack made within 4 tiles of him in the stare phase, with no other known hit large enough. That fits a retaliation landing 1 tick after the attack. None survived one, so the kills give no upper or lower limit.

With a 5-tick weapon, 8 attacks fit in 40 ticks, or five stares. That gives the players' "22121" pattern of attacks per stare.

## Hard Mode

On the start tick he covers the floor's outer two rings in pools, except the six entrance tiles: 98 pools, landing 3 ticks later. In phase 3 a successful hit also turns him to the attacker's quadrant. (wiki, Roe)

## Facts taken from Roe and OpenScim

Every fact in the simulator or this spec that came from either source. "Confirmed by" names evidence that does not depend on them; "nothing else" means the fact rests on that source alone.

### Roe, used in the simulator

| Fact | Confirmed by |
| --- | --- |
| Floor of 15 × 15, his tiles in both forms, no pools under him except at his corners | S1 |
| Solo hitpoints of about 3,750 at the start, and 20 per orb | S1, logs |
| Seven exhumed 12 ticks apart, each lasting 11 ticks, and phase 2 starting 20 ticks after the last | S1; the spacing also in the logs and E1, the life in E1 |
| An orb a tick from +3 to +10, unless a player ended the previous tick on the exhumed | S1 and the logs fit the window |
| Orb flight: 10 cycles a tile to his centre, heights 0 to 270, slope 50 | E1, 16 of 16 |
| An orb heals `floor(end / 30) + 1` ticks after it is fired | E1, 16 of 16 |
| First spit 9 ticks into phase 2, then one every 4 | S1; the first also in E1 |
| Spit flight: starts at cycle 30, ends at `30 × max(2, d - 1)`, heights 400 to 0, slope 16, offset 32 | E1, 11 of 11 at 3 and 5 tiles; S1 for the landing ticks |
| Two splatters on 46% of landings, one on the rest | S1, S103 and S246, 45% |
| Splatter flight lasts `d + 1` ticks | S1, S103 |
| Splatter flight starts at cycle 15, at height 0, slope 45 | Nothing else |
| A landing hits within one tile, and leaves a pool unless one is there | S246 for the hits |
| A pool hits 2 ticks after a tick ended on it | S1, S103 |
| Pool rotation by quadrant around his centre | E1 for north-east, north-west and south-west; nothing else for south-east |
| Two droppings a tick under him: the cycles and heights of graphic 1557, and sound 2285 with its range and delay | Nothing else. The damage is from S103 |
| Screech on a target-read slot at one third of his phase 2 hitpoints | S1, S103, logs |
| First stare 8 ticks after the screech, then every 8, never the same quadrant twice in a row | S1, S103, S246 |
| His centre row and column belong to both neighbouring quadrants | Nothing else |
| A retaliation is judged on the tile the player started the tick on | Nothing else |
| Retaliation flight: 25 cycles up to 3 tiles, then 30, 60, 90 and 120 at 4 to 7, hitting `floor(end / 30) + 1` ticks later, heights 350 to 80 | E1 for 3 tiles and the heights; nothing else for 4 to 7 |
| Splash graphic 1556 on the player with a retaliation | Nothing else |
| Which event plays sounds 3230, 3995, 3231, 3956, 4005, 3944, 4007 and 604, and their ranges | E1 plays all eight at the same ranges |
| The death form comes one tick after the killing tick and leaves 3 ticks later, as the pools end with graphics 1551 to 1554 | Nothing else |

### Roe, in this spec only

The team exhumed counts and spacing, Hard Mode's opening pools and its turn after a hit, the 37 to 72 retaliations and the damage ranges in the [open questions](./xarpus-open-questions.md). None of these is in the simulator.

### OpenScim

| Fact | Used in | Confirmed by |
| --- | --- | --- |
| His facing at each stare: 735 north-west, 1280 north-east, 256 south-west, 1825 south-east | Simulator | E1 for all but south-west |
| A poison severity of 10, from four-player raids | Simulator | The Wiki's first hit of 2, and S246's hits of mostly 2 every 30 ticks |
| Solo Hard Mode's exhumed 4 ticks apart, splatters on any tile, and a severity of 11 in smaller teams | This spec and the open questions, as claims we do not follow | Our recordings disagree with the first two; the third is open |
