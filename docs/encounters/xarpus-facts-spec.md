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
| E1 | A recording of the game itself, a private solo Entry Mode room, `20261225-152357-manual.jsonl`: seven exhumed with 16 orbs, 11 spits, two retaliations and the screech, with every projectile's start and end cycle and every area sound. It ends before he dies |
| RSP-3285 | RSProx public archive capture 3285 (revision 234), one whole solo Normal room: seven exhumed, 34 spits with every attack tick, the stare, one retaliation and his death. It is Grid Master, an event with its own damage, so its ids, graphics and timings are used and its damage is not |
| packets | Four team recordings of the game itself: `tob-normal-mage-packet-data-1.txt` (Normal Mode) and `tob-hmt-5-packet-data-1` to `-3` (Hard Mode) |
| B81 | 81 solo Blert rooms, read separately from S103 and S246 but likely sharing rooms with them: 50 Normal from 4 players, all from November and December 2026, and 31 Hard from 5, all but one from 2026 |
| T249 | 249 Normal Blert rooms of one to five players that record which way he faces, B81's 50 among them, with 7,706 attacks on him in the stare phase |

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

Hitpoints scale to 75% of the five-player 5,000 for one to three players. He starts phase 1 at that full scaled value, about 3,750, and heals above it. The Wiki's "starts with 75% of his health" describes the health bar, whose maximum includes every heal he could receive: 3,752 / (3,752 + 7 × 8 × 20) is 77.0% of 4,870, the maximum Blert records, and the solo Normal logs read 77.4% or 77.8% once the first orbs land. All 50 Normal rooms in B81 start phase 2 at 3,750 plus 20 for each orb. (logs, B81)

## Arena

The floor is 15 × 15: x 3163 to 3177, y 4380 to 4394 (local 27 to 41, 28 to 42) on level 1 of map square 49_68. S1's pools reach all four edges. The entrance is x 3169 to 3171 on y 4380 and 4381. He sits at (3169, 4386) while feeding and at (3168, 4385) in combat, so his centre is (3170, 4387). (S1, packets, RSP-3285)

Pools never land on his 5 × 5 except its four corners. S1 has two there, (3172, 4385) and (3168, 4385). (S1)

## Phase 1: exhumed

The simulator does not include this phase ([policy 1](./xarpus-policy.md)). It is recorded here because it sets his phase 2 hitpoints.

| Fact | Solo Normal | Evidence |
| --- | --- | --- |
| Exhumed | 7, one every 12 ticks | S1: they rise at t8, 20, 32, 44, 56, 68 and 80. Logs: 16 of 17 gaps between orb streams are 12 ticks and the other is 24 |
| First rises | t8 in 48 of 63 kills, t9 in 10, t10 in 4, t11 in 1 | S103 |
| Tile | Random row, then a random tile in it, as for splatters | S103, 441 exhumed: chi-squared per row 8.8 on 14 degrees of freedom, against 18.9 for an even draw |
| Life | 11 ticks | S1: all seven. packets: 15 of 15 in Normal Mode |
| Orbs | One a tick from +3 to +10 while nobody stands on it | packets: all 32 orbs of the Normal room are +3 to +10, with every age seen. S1: every recorded heal tick is +3 or +4. Logs: no solo Normal stream is longer than 8 |
| Heal | 20 per orb | S1, and the solo Normal health-bar steps |
| Phase 2 starts | 20 ticks after the last exhumed rises | S1: t80 to t100 |

Team Normal Mode has 12 exhumed 8 ticks apart for three players and 15 four ticks apart for four or five. The counts are the Wiki's, and the logs give the spacing: 583 trio gaps of 8, and 690 four-player and 386 five-player gaps of 4. (wiki, logs, packets)

The one solo Hard Mode log supports 9 exhumed **12 ticks apart**, with 6 orbs each: its orbs run from t12 to t113, and its bar reads 80.6% early on, as 4,502 / (4,502 + 9 × 6 × 20) predicts. B81 agrees: in all 31 Hard rooms he gets up 124 to 127 ticks in, and nine exhumed 12 apart from t8 give 124.

## Phase 2: poison

### Spit timing and target

The first spit comes 9 ticks after phase 2 starts, then one every 4. S1's attack labels start at t107 and stay on that grid for all 82; Blert labels them 2 ticks before the spit. (S1, B81 50/50, packets 4/4, RSP-3285)

The spit goes to the tile the player stood on 2 ticks before the spit: all 27 new direct pools and all 80 bounce origins in S1 are that tile. No other offset explains more than 14 of the 27.

A spit lands `max(2, d - 1)` ticks after it is spat, with `d` the Chebyshev distance from his centre. S1's 27 direct pools all appear on that tick.

### Standing under him cancels the spit

When the player stands under his 5 × 5 on the tick the target is read, he does not spit. S1 has 25 such slots, and none left a direct pool or a bounce. That tick explains all 25 with no false case; reading the player's position a tick earlier or later explains 2 at most. S103 has 2,525 such slots, not counting his corner tiles, and none left a pool; on a corner he still spat in 23 of 25. The slot is spent: the next spit still comes 4 ticks later. The Wiki says his close-range attack interrupts the poison. A player under him is hit for each tick there instead (guano, graphic 1557). (S1, wiki)

That hit lands 2 ticks later and costs 7 to 13, most often 10, in the poison and stare phases alike and however many exhumed he absorbed. S103 has over 1,100 single ticks under him that show it. A spit he has already aimed does not stop the droppings: in B81 the nine players who stepped under him on the tick after a read, with that spit then landing, were hit as usual in eight cases (7 to 11), and a heal hides the ninth. His four corner tiles are free: all 35 steps onto one then cost nothing. The Wiki calls the damage light, up to 9.

### Splatters

With one player, each landing throws one or two splatters, and each goes to a random row, then a random tile **without a pool** in that row. They do not splatter again.

- S1 has 56 real spits: 82 attack labels, less the 25 cancelled slots and the last label, where he screeched instead. They leave 80 new bounce pools: 25 spits left two, 30 left one, and one (t171) left none, which is unexplained.
- Simulating S1's own spits, uncovered tiles with a 46% chance of two predict 76 to 90 new pools (95% range). Any tile, covered or not, predicts 56 to 72, with 4 to 14 spits leaving none.
- The chance of two is 49%: Blert names the tile each bounce came from, and in B81's Normal rooms 1,217 of 2,479 landings with a bounce have two. Its Hard rooms give 46% (293 of 643). Counting new pools without that link gives 45% in S1 (25 of 56), S103 and S246. RSP-3285 shows the projectiles themselves: 12 landings throw two, 21 throw one and one throws none.
- The row comes first. In 7,401 bounce pools from S103, a random row and then a random uncovered tile in it fits the count per row (chi-squared 21.2 on 14 degrees of freedom), where an even draw over the uncovered floor (347) and a random column first (594) do not. It is the likelier rule in 81 of 103 kills. The three rows through him have 10 open tiles instead of 15, so their tiles get about 1.5 times the average, and the tiles north and south of him about 0.8 times. Distance from the landing and from the player shows no clear effect. S246 agrees over 17,221 bounce pools: 20.2 for the row rule, 732 for the even draw and 1,301 for a random column.

S103 agrees over 5,059 spits. New pools per spit fall only from 1.47 on a nearly clean floor to 1.25 with 50% to 60% covered, where any tile would give about 0.66. Two new pools came from 45% of spits. S246 has 11,814 spits, with 1.46 falling to 1.31 and two new pools from 45%.

The Wiki states the uncovered rule for a lone player, and none of RSP-3285's 45 splatters is thrown at a covered tile. One is thrown at a tile another is still flying to. In B81, 16 of 3,696 are thrown at the player's own tile, about what chance gives. The screech does not stop them: a spit already in the air still splatters.

A splatter lands `d + 1` ticks after its spit lands, with `d` the Chebyshev distance from the landing tile. All 196 in the packets and RSP-3285 end their flight then.

### Late spits

The projectile always ends on time, but the acid (the splash, the pool, the damage and the splatters) can come one tick later. One rule decides it at every distance:

**The acid is on time if, between his aim and his spit one tick later, something else was put on him to resolve: the player or their thrall started an attack on him on the tick he aimed, or an earlier spit landed on that tick or on the tick he spits. Otherwise it is a tick late.**

- RSP-3285, where every attack tick is known, fits 34 of 34 spits: 24 on time and 10 late, at 4 to 7 tiles.
- B81 fits 95.5% of 2,142 Normal spits and 92.9% of 536 Hard ones, starting from the first spit of each room with no correction. The rule was found on the Normal rooms alone. Blert does not record thralls, whose attacks are inferred from small losses of his hitpoints, so a thrall that hits 0 is missed.
- With an attack on the aim tick, none of B81's 63 clean Normal cases at 3 to 5 tiles is late.
- With no attack or thrall and an earlier spit landing on the aim tick, 145 of 146 at 3 tiles are on time. One landing the tick before leaves 143 of 143 late. So a player who stands still at 3 tiles sees late and on-time spits alternate.
- It is the start of the attack that counts, not its hit: a dart landing as he spits leaves the spit late in the packets.

A likely cause is the order in which his queued actions run, but no source shows it.

In teams the splatters go to the next one or two players instead. (wiki)

### Pools

A pool stays until he dies. A player who ends a tick on one is hit about 2 ticks later: 13 of the 16 isolated steps in S1, 1,142 of 1,339 in S103. The packets show the same delay on every pool hit. Running across one costs the same on the same delay: 133 of 159 isolated crossings in S103. The base damage is 4 to 8, raised by a percentage for the exhumed he absorbed ([Mod Kieren](https://twitter.com/JagexKieren/status/1126920270479015941)). In S246, 235 of 242 isolated pool hits cost 4 to 8.

S246 settles which tiles count, using only events with no other poison nearby:

- **Landing beside the player.** The tile the player ended the previous tick on decides it, and the hit comes on the landing tick. Within one tile of the landing on that tick, 89 of 103 lost hitpoints at once, wherever they stepped next. From two tiles away none of the 76 who stepped next to it as it landed did, and neither did 488 of 490 who stayed two away. The loss is 3 to 6 beside the landing (104 of 110) and 5 to 9 on its own tile (all 28). A landing can also poison.
- **Landing on the player.** The pool counts at once: a player who steps off on the landing tick still takes one pool hit a tick later, and one who had just run across the tile is hit for it too (4 of 5).
- **Running past.** Only tiles the run touches count. A run of two tiles one way and one the other steps straight first, then diagonally: a pool on the straight tile hit 29 of 36, and one on the diagonal tile 2 of 202.
- **Running over one pool onto another.** Each pool hits: 9 to 14 in 10 of 12, against 4 to 8 for one.

## Phase 3: stare

He screeches on a target-read tick once his hitpoints, as that tick began, are at or below about **33.2%** of what he started phase 2 with, not the Wiki's 25%. That is just under one third: in B81 every one of the 81 screeches came at 33.21% or less, and no slot at 33.26% or more was one, though eight of those were already below a third. The threshold moves with the exhumed: each orb he absorbed adds 20 to his phase 2 start, and so about 7 to the threshold. In the Normal rooms of B81, the highest hitpoints that screeched and the lowest that did not are 1,284 and 1,288 with four to six orbs, 1,303 and 1,308 with nine or ten, and 1,335 and 1,338 with eleven to fourteen; no fixed number fits them. A hit that takes him past it on the read tick itself waits for the next slot, 4 ticks later. He stops spitting.

He first stares at a quadrant 8 ticks after the screech and turns every 8 ticks: S1 has 17 stares from t440 to t568, all 8 apart, as are all 1,508 in S103. So are all 2,858 in S246. He never picks the same quadrant twice in a row. (S1, S246, wiki)

The newer kills in S246 also record which way he faces. The first stare is spread over all four quadrants (24, 24, 18 and 17 of 83). The next is an even choice among the other three: each of the 12 possible turns came up 117 to 135 times, and none of the 1,519 went to the same quadrant.

His facing is 735 north-west, 1280 north-east, 1825 south-east and 256 south-west (E1, RSP-3285). Those are the angles from his centre to points 22 tiles west or 18 tiles east of it, and 18 tiles north or 22 south.

An attack made from the stared quadrant is always answered: in T249 it was in all 62 cases that show the player's hitpoints or death, and none of the 7,635 attacks from elsewhere can be shown to have drawn one. It is answered on the same tick, once for each of its hitsplats (wiki strategy guide, and the user's own raids: a scythe swing draws three hits at once and usually kills outright, a one-hit weapon draws one hit).

- **Which quadrant:** a stare counts from the tick he turns. Of attacks made on that very tick, 16 from the new quadrant were punished and none of 448 from the one he left.
- **Edges:** his centre row and column belong to both neighbours. In T249 attacks from his centre column were answered while he faced south-west, south-east and north-east, and one from his centre row while he faced south-west. RSP-3285's is from the column.
- **Flight:** 25 cycles from 3 tiles (E1), and `30 × (d - 3)` from farther: 60 from 5 tiles (RSP-3285). It hits `floor(end / 30) + 1` ticks later: 1 tick from 3 tiles, 2 from 4 (3 of 3 in T249), 3 from 5 (RSP-3285) and 5 from 7 (one in T249). No recording has one from 6. The hit still comes if the player walks away.
- **Which tile:** the one attacked from, after that tick's step. Four players in T249 ran in from 4 or 5 tiles as they attacked, and all four were hit on the next tick, as from 3 tiles.
- **Thralls** are not answered: B81 has 43 thrall hits while the player stood in the stared quadrant without attacking, and none drew one.

It is a typeless hit of 50 to 75 base damage, plus 40% of the percentage his stats gained from absorbing exhumed ([Mod Ash](https://twitter.com/JagexAsh/status/1279697326571913216), [Mod Ash](https://twitter.com/JagexAsh/status/1441720356948086784)), shown as a poison hitsplat (RSP-3285).

With a 5-tick weapon, 8 attacks fit in 40 ticks, or five stares. That gives the players' "22121" pattern of attacks per stare.

## Hard Mode

On the start tick he covers the floor's outer two rings in pools, except the six entrance tiles: 98 pools, landing 3 ticks later. In phase 3 a successful hit also turns him to the attacker's quadrant. (wiki, packets 3/3)

## Seen in the recording

E1 shows these directly, in Entry Mode:

- **Exhumed:** seven, 12 ticks apart, each gone after 11 ticks, and he gets up 20 ticks after the last one rises.
- **Heal orbs:** 10 cycles a tile to his centre, heights 0 to 270, slope 50. Each heals `floor(end / 30) + 1` ticks after it is fired (16 of 16).
- **Spits:** the first 9 ticks after he gets up, then one every 4. Each starts at cycle 30 and ends at `30 × max(2, d - 1)`, heights 400 to 0, slope 16, offset 32 (11 of 11, at 3 and 5 tiles).
- **Pools:** rotation 3 north-east of his centre, 2 north-west and 1 south-west, which leaves 0 for south-east. The packets settle the edges: due north and due east of his centre are 3, due south 0 and due west 1. That fits all 816 pool objects and end graphics, and all 70 pools of RSP-3285.
- **Retaliation:** 25 cycles from 3 tiles, heights 350 to 80, with splash 1556 on the player at height 80 as it is fired.
- **Sounds, with their ranges:** exhumed opens 3230 (7), closes 3995 (7), orb 3231 (7), heal 3956 (12), new pool 4005 (7), splash on a pool 3944 (7), screech 4007 (15), retaliation 604 (8).

## Seen in the packets

- **Splatter flight:** starts at cycle 15 and ends at `30 × (d + 1)`, heights 0 to 0, slope 45, offset 32 (196 of 196, RSP-3285 included).
- **Droppings under him:** two of graphic 1557 a tick, cycles 0 to 20 and 10 to 30, from heights 160 and 150 to 96, aimed at the tile the player ended the last tick on, with sound 2285 (range 4, delay 20). Both hit on the next tick. The two pairs of hits on the recording player are 6 and 4, and 4 and 3.
- **When they start:** not at once. In B81 a player under him as he gets up, or in the 2 ticks after, is never hit for it (27 of 27), and both players under him 6 and 7 ticks after were.
- **Death:** clip 8062 and sound 3549 (range 10) on the killing tick, his death form one tick later and gone 3 ticks after that (4 of 4).
- **Hit sound:** 4018 plays to the attacker with no position, once for each of their hitsplats, zeros included.
