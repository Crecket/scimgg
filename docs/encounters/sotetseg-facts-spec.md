# Sotetseg facts

Normal Mode, for one to five players. The simulator's own choices are in the [policy](./sotetseg-policy.md), and what is still unknown is in the [open questions](./sotetseg-open-questions.md).

## Sources

| Key | Source |
| --- | --- |
| W | OSRS Wiki, [Sotetseg](https://oldschool.runescape.wiki/w/Sotetseg?oldid=15366015) and [Theatre of Blood/Strategies](https://oldschool.runescape.wiki/w/Theatre_of_Blood/Strategies?oldid=15434605) |
| Q | [devqhp/devqhp.github.io](https://github.com/devqhp/devqhp.github.io/tree/ceb19799276bad3b7a212978984f2b5f2b58e58a) (MIT), `osrs/sotetseg/sotetseg.js` |
| P | [blert-io/plugin](https://github.com/blert-io/plugin/tree/152fa796ea45d716856f1ee9537bd3099f0bcb6f) (MIT), `SotetsegDataTracker.java` and `Maze.java` |
| T | [damencs/tob-qol](https://github.com/damencs/tob-qol/tree/1dcf317412e5ecabfc8f2f337539d5db3c153e01) (BSD-2-Clause) |
| R | RuneLite (BSD-2-Clause) at `5d515bc6bc2dc3b1d79629088858ecb48b5a3ae4`, `runelite-api/src/main/java/net/runelite/api/gameval` |
| C | The pinned game cache, 2772 |
| B1 | One recorded trio room, Blert raid `319d70ed` |
| B2 | 100 recorded rooms of one to five players, from Blert |
| E | One recorded solo Entry Mode room, by the maintainer. Its damage and hitpoints are not Normal Mode's |

B1 and E are one room each, so what rests on either alone may not hold in general. In E he also shot the ranged orb himself, 5 times of 12. In B2 no lone player ever prays against missiles, so that is taken as Entry Mode's own.

## The room

- Map square 51, 67, level 0. The floor is `x` 9–22 and `y` 18–44. He stands on 13, 38 and is 5 × 5 (C, B1).
- The maze is `x` 9–22 and `y` 22–36, 14 tiles wide and 15 deep (C, P).
- NPCs: 8388 in combat, 8389 the tornado (R). Sequences: 8137 idle, 8138 melee, 8139 orbs, 8140 death, 8143 the glowing tile (R). Graphics: 1604 the ball, 1605 its impact, 1606 the red magic orb, 1607 the black ranged orb (R). A glowing tile is object 33035 (C). Sounds are named in RuneLite's `SoundEffectID` (R).

## Stats

His levels and bonuses are the Wiki's (W). He has 3,000 hitpoints for up to three players, 3,500 for four and 4,000 for five (T, and W for five). His Defence cannot be drained below 100, and each maze gives it back (W).

## Attacks

- The first attack comes on tick 6 and the next every 5 ticks (B1).
- Each is at a random player. Beside him it was a melee hit in 1,048 of 1,996 attacks. From two tiles away or more it was always an orb, 1,711 times. With some players beside him and some not, he picked one beside him 758 times of 1,293, where an even choice gives 736 (B2).
- He is solid: players walk around his 5 by 5 tiles.
- The melee hit is at most 45, and Protect from Melee halves it (W).
- His orb is magic. As it lands it splits into a magic and a ranged orb at other players. The right prayer blocks an orb, and an orb that is not blocked hits up to 50 and turns protection prayers off for 3 seconds (W). It can miss: 28 of 69 orbs that were not blocked did no damage. A miss turns prayers off too: with Protect from Melee or Missiles up as the orb landed, no protection prayer was up a tick later after all 7 that hurt and all 6 that did not (B2).
- His orb lands 7 ticks after the shot, beside him and from 8 tiles away alike: Protect from Magic is up most on tick 6, and hitpoints go on tick 7. What it splits into lands 13 or 14 ticks after the shot, by Protect from Missiles, which is up most on tick 13, and by hitpoints lost by players he did not shoot at. Few of these hits are on record (B2). On players who stand together the magic one always lands a tick before the ranged one (maintainer).
- His orb leaves at client cycle 23 and lands at 203, from height 106 to 124 at angle 16 and progress 64. The ball is the same but lands at 480, at angle 40 (E).
- After ten orbs the next attack is the death ball. The count goes on through a maze: 102 of 112 balls with a maze since the last one came after ten. An orb shot on the tick a maze starts is mostly not counted, as 21 of the 25 balls after one came a shot later (B2). The attack after the ball comes 10 ticks later (B1), and his second attack since comes on tick 15. The ball lands on tick 16, the tick after that attack begins, so his head bobbing is the cue to tick eat (B2, 154 of 216 balls and 47 of its hits; maintainer).
- The player the ball is for gets the message "A large ball of energy is shot your way..." in red, `bf0000` (T, `SotetsegConstants.java`).
- A Guthix rest is enough to tick eat it. That leaves about 5 hitpoints, which sets off a worn [Phoenix necklace](https://oldschool.runescape.wiki/w/Phoenix_necklace?oldid=15386858) for 30% more (maintainer).
- The ball's damage is shared by everyone within a tile of its target the tick before it lands. Each takes 70 × players alive ÷ sharers², rounded down: 70 alone, and 35, 23 or 17 when all of two, three or four share it. With one of three left out it did 52 each, and with one of four 31 (B2). A team's target who takes it alone dies unless they tick eat (W).

## The start

Players come in on row 20 (`y`), most on 14 or 17. Most open with a Twisted bow from 10 tiles away on tick 5, a tick before his first attack (B2). One team of four, step by step (Blert raid 0a569554): all run straight up from row 20. Three shoot on tick 5 from row 28 without stopping, in Elite Void with Rigour and Protect from Magic up. Scythe or maul and cape go on by tick 7, body, legs, amulet and gloves by 8, the helm by 9 or 10. The first melee hits leave on ticks 10 and 11.

## The maze

- One starts at two thirds of his hitpoints and one at one third. Everyone is moved 3 ticks later: the runner two rows below the maze, the others to 10, 19 (W, B1).
- The runner goes through the Shadow Realm: map square 52, 67 on level 3, whose maze is the arena's moved by 81, 1. They arrive on 96, 21, leave by the portal on row 42, `x` 93 to 100, and come back on 11, 39, or on 10, 19 when alone (P, C, B2; in E on 11, 39). In all 78 recorded exits they ran to the row in front of it in the column they were in, stood there for 2 ticks (3 once), stepped straight in and were back in the arena a tick later, where they stood for at least 2 ticks (B2).
- The even rows, from 0, have one safe tile. The first is any column from 1 to 13, and each next one is at most five columns from the last. The odd rows are safe between the tiles before and after them (Q, B1). Going straight on is about twice as likely as any other column: 135 of 612 steps, without the mazes that go straight up column 6 (B2).
- The team teleports to a maze with sequence 1816, Tele Other's, in which the player shrinks away and stays so (maintainer, P, C; `MAZE_TELE_ANIM` in tob-qol at 1dcf3174, BSD-2-Clause). Everyone sees a bright white light as the maze begins (maintainer). Only the runner gets the message "Sotetseg chooses you..." ([Strategies](https://oldschool.runescape.wiki/w/Theatre_of_Blood/Strategies?oldid=15434605)).
- The runner sees the whole path. The others see only the tile the runner stands on (W, P).
- Standing on or running across a wrong tile does 15 plus a fifteenth of their hitpoints to whoever does it, every tick (W, B2), two ticks after the step. Others within 2 tiles take 10 plus a twentieth of theirs, one or two ticks after it, once for each player on a wrong tile. Nobody 4 or 5 tiles away was hurt, and 3 is not on record (B2).
- A wrong tile hurts the runner in the Shadow Realm by the same timing: the step, then graphic 505, sound 3970 and object 33036 on the tile a tick later, and the damage a tick after that. The two in E did 17 at 93 hitpoints and 16 at 76.
- The runner takes 1 to 3 damage every 7 ticks (W), 2 ticks after graphic 1608 on them (E). The clock runs on between mazes: it is at the same place in both in E and in all 19 rooms of B2 that show it, and at no fixed place from their arrival.
- The runner's view is darkened by interface 98, black at opacity 150 of 255, from a tick after they arrive until a tick after they are back (E, C).
- In 16 of 129 recorded team mazes and every solo one the runner goes straight up column 6, ignoring the path. That is a maze skip: they take the wrong tiles' damage and get through it with Phoenix necklaces and animation stalls (maintainer). In the Shadow Realm that did no more than the usual 1 to 3 in all 10 of those team runs with known hitpoints and 15 of 20 solo ones. The other five took hits of 10, which left the last hitpoint (B2).
- A tornado follows the path from its first tile, one tile a tick, once anyone but the runner is on the fourth row. It leaves if they step back to the third row (W). The room looks only on the last tick of its 4-tick cycle, so stepping back by the third is in time, and passing the third row right after a look gives the most time.
- The tornado is 3 × 3 (C), with its middle tile on the path. It hums with sound 4001 every tick. After a lone runner it was gone 2 ticks after they were last on the maze. The second maze had two of them, on the same tiles (E).
- The tornado does about 45 to everyone on its 3 × 3 tiles and then goes back to the start of the path ([User:Mc/Mechanics/ToB](https://oldschool.runescape.wiki/w/User:Mc/Mechanics/ToB?oldid=15285518), a Wiki user's notes). Players within 3 tiles of whoever it hit take a smaller splash, of unknown size (same page). A [guide](https://www.runescapeguides.com/sotetseg-guide-tob-osrs/) has two hits of 44 within one tile of it. One hit in the 202 mazes of B2 fits: 45 at 93 hitpoints, once, on the path about where the tornado was due.
- The maze ends for everyone on the last tick of the room's 4-tick cycle once the runner is out, wherever the others are by then (maintainer). In 98 of 100 rooms his first attacks after the two mazes are a multiple of 4 ticks apart, though the runners' returns are not (B2).
- The arena's maze floor is not on the map: its tiles are object 33033, light grey, while no maze runs and 33034, dark grey, during one. The runner's tile is 33035, red (P, C, maintainer). The Shadow Realm's 33034 are on the map (C).
