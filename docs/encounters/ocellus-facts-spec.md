# Ocellus facts spec

Ocellus, the last boss of The Fractured Archive, for one player or a duo with a simulated partner. This is a first version: no recording of ours backs it yet, so every timing is second-hand. The simulator's own choices and what a recording should settle are at the end.

## Sources

| Tag | Source |
| --- | --- |
| wiki | [Ocellus, oldid 15422202](https://oldschool.runescape.wiki/w/Ocellus?oldid=15422202), [The Fractured Archive/Strategies, oldid 15443270](https://oldschool.runescape.wiki/w/The_Fractured_Archive/Strategies?oldid=15443270) and [Void Siphon, oldid 15420155](https://oldschool.runescape.wiki/w/Void_Siphon?oldid=15420155) |
| cache | Pinned cache 2772 |
| runelite | RuneLite `gameval` constant names (BSD-2-Clause) at `5d515bc` |
| openscim | OpenScim (MIT or Apache-2.0) at `48cdb9f468ca47b27ee47ca1572c6ae0ac8b7cf4`, `client/encounters/ocellus/`: its comments, constants and id tables, consulted only. Its timings come from public team recordings that we have not read |
| guide | A public raid community's Ocellus guide, October to December 2026 |
| blert | Phase 4 mode timing and the void chain cycle from Blert rooms |

Tiles are local to map square 64_88, level 1.

## Health and stats

2,500 hitpoints behind the shield in phase 1, then 5,250 shared by phases 2 to 4, the same for one player and two. The Blade has 1,000 and never wears down. Stats are in `constants.ts` (wiki). Defence cannot be lowered past 129 in phase 1 and 150 in phase 3.

## Phase 1: the shield

- He attacks every 5 ticks with magic or ranged, up to 36, blocked by the matching prayer (guide, openscim).
- In a quadrant he sends 7 cracks, 2 ticks apart, each striking 5 ticks after it opens. In the middle he sends 8, two at a time (guide, openscim). Standing in a crack costs 3 to 5, keeps him from healing, and stores a heal that an attack on him pays out.
- After the quadrant's cracks he slams for 25 to 35 within 2 tiles. After the middle he releases the energy he gathered, 17 to 19 a hit.

## Phase 2: the portals

- Each quadrant takes 5 volleys, 5 ticks apart, after the sixth was removed on 11 November 2026. The safe spot is the 2x2 where no lane crosses (guide, openscim).
- The safe spots come in three fixed lists, by tiles from the north-south line and from the east-west line. The first is random, and each later quadrant takes the next (guide, 27 of 27 waves):

| List | Safe spots |
| --- | --- |
| A | 3·3, 3·7, 7·3, 3·3, 5·5 |
| B | 5·5, 7·5, 9·3, 5·5, 9·5 |
| C | 1·3, 7·3, 11·3, 7·7, 5·5 |

- A lane hits 20 to 25. Then 13 pools explode after 4 ticks, and an orange portal leads to the next quadrant clockwise.
- Half of the damage the Blade takes reaches him, a quarter once he is under 90%.

## Phase 3: the quadrants

- He repeats two standard attacks and a sweep. After two sweeps comes a special: Void Spin, Untether, Void Spin, Insolence (guide). The count starts over in each quadrant, and a quadrant falls at each quarter of his health.
- When the tank is out of his reach he uses a void shot instead, which Protect from Magic fully blocks (wiki).
- A sweep covers the three octants toward the tank as he aims, and hits for 22 to 28.
- Void Spin explodes three times. An overhead must be off the tick before each one and Protect from Melee on for it.
- Attacking from directly opposite the tank deals 10% more (guide).
- Void Rift, Siphon and Augmenter have 44 hitpoints and 30 ticks. A Rift hastens the next attack, a Siphon heals 22 and an Augmenter raises stats (guide).

## Phase 4: the enrage

- A 60-tick cycle: he deflects melee in one half and ranged in the other, then uses Soul Split (openscim, blert).
- Each half opens with Soul Siphon, which takes half of the player's hitpoints and leaves a Soul Fragment that gives them back.
- Void chains crash six times, 2 ticks apart, on the tile held 2 ticks before. Dodging one by a single tile, not a run, shortens the wait for the next attack, and that attack's maximum hit falls by the same share (guide).
- A Void Blast lands 5 ticks after it shows, for 5 to 10 through the matching prayer and 40 to 60 without.

## Policy

- The partner tanks the first quadrant and the two take turns after that. The guide starts with the second player in party order, the Wiki with the leader.
- The partner tanks from the corners. At each sweep it runs along a side past the middle tile, then steps around the corner before the next one, always clockwise. It skips a side with rubble on it. While the user tanks, it stands opposite.
- Quadrants are joined by rock bridges that are walked over, instead of rocks that are clicked to jump across.
- One bomb a player appears at a time in phase 3. An explosion hits everyone for the hitpoints the bomb has left.
- His hitpoints stop at 1 until phase 4.
- Void vines (Binding Void) and the four censers are left out.
- Six sounds his clips name are not in the pinned cache and do not play: 12814, 12819, 12825, 12826, 12832 and 12837.

## Open questions

Inferred values, most useful first. A normal kill recorded from start to end would settle most of them.

| # | Question | Now |
| --- | --- | --- |
| 1 | Phase 1 in solo: how much does each missed crack heal him, and how many releases follow? | 4 a crack; 1, 4 or 8 releases for up to 2, 5 or 8 missed |
| 2 | Is his phase 1 prayer checked when he attacks or when it lands? | When it lands |
| 3 | Who tanks first, and what happens when the tank dies? | The partner, then whoever is left |
| 4 | How many bombs appear in solo and in a duo, and when? | One a player |
| 5 | Defence stats of the Rift and the Augmenter | The Void Siphon's |
| 6 | How much does an Augmenter raise? | 15% plus 5 |
| 7 | What does the ground void of phase 4 hit? | 6 to 7 a tick |
| 8 | Is the Void Blast's style random? | Yes, evenly |
| 9 | Which animations do the fallen arms and broken quadrants play? | Drawn still |
