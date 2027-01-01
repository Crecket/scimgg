# Nylocas room: facts

Normal Mode of the Theatre of Blood's third room: the waves and Nylocas Vasilias. The simulator's own choices are in [nylocas-policy.md](./nylocas-policy.md), what is not known in [nylocas-open-questions.md](./nylocas-open-questions.md).

Unless a line names another source, it was measured in 60 trio rooms from [Blert](https://blert.io): 40 with a boss spawn by 2:57.6 and 20 at 3:24 or later. Tiles are south-west tiles in map square (51, 66), level 1. Room tick 0 is the tick the first player goes in, and a Nylocas's age is the ticks since it appeared. Three of the rooms are fixtures of `recordedRooms.test.ts`, which kills the same Nylocas on the same ticks and compares every spawn, number and removal.

## Clock

- The instance runs on a cycle of 4 ticks. Waves come only on the first tick of a cycle, and the first one on the second such tick after going in: room tick 4 from a perfect entry, 5 to 7 from a late one.
- Ticks from each wave to the next, 1 to 30: 4 4 4 4 16 4 12 4 12 8 8 8 8 8 8 4 12 8 12 16 8 12 8 8 8 4 8 4 4 4. Nyloer ([EIKOOT/nyloer](https://github.com/EIKOOT/nyloer)) and Blert's plugin have the same.
- A wave waits 4 ticks more while at least 12 Nylocas are left, or 24 once wave 20 is out. Everything not removed yet counts, dying ones included, and a big one counts once.
- The boss drops in on the fifth cycle start after the last one is gone.

## Waves

`src/encounters/nylocas/waves.ts` has every Nylocas of every wave: lane, tile, size, styles and what it goes for. All of it was the same in every room.

- Lanes: west (17, 24) and (17, 25), south (31, 9) and (32, 9), east (46, 24) and (46, 25). A big one uses (17, 24), (31, 9) or (45, 24), and wave 30's east one (46, 24).
- From wave 16 on they change style at ages 5 and 7, and again at 26. Earlier waves and splits never do.
- They walk 1 tile a tick from age 1. In the room, one bound for a pillar goes on diagonally and then straight, towards the pillar's middle.
- At a pillar a small one stops on the first tile beside it if no other stands there (97%). Otherwise it takes the free tile next to that (95%), and it stands on another only where both are taken, mostly where fewer are. A big one mostly stops on its first tile even where small ones stand. This is from some 6,500 last steps.
- While it stands there it looks at the middle of the pillar, at the exact angle (E).
- An aggressive one stands still on its first tick in the room, takes the id of its aggressive form (8348 to 8353, against 8342 to 8347) and then goes for a player.
- It picks a player anew every tick, each as likely as another: in two Normal Mode rooms of four (N) the next pick was the same one 40 of 157 times. So it turns back and forth, and attacks when one it picks is in reach: beside it for melee (31 of 31 attacks), up to 2 tiles away for ranged and magic (80 of 80) (E, N).

## Walls

- Invisible walls (object 85) run along both sides of each lane. One across its mouth, at x = 24 | 25, x = 38 | 39 and y = 17 | 18, stops only walking and melee. The four supports and the barrier are solid. All of it is in the cache's map square, and the room's collision is tested against it.
- Nothing is attacked through them: all 12,755 ranged and magic attacks on a Nylocas in the recorded rooms have a clear line on that map, and no melee attack crosses the wall at a mouth.

## Splits

Two small ones appear on the tick a big one is gone, each in any of the three styles with equal odds. From the big one's last tile they appear at (0, 0) and (1, 1). In the west lane both are a tile further east, and in the east lane a tile further west. At the two lane mouths, x = 25 and x = 37, they share the column that is inside. One born in a lane walks it to the end like any other: none of 711 in the recordings and raids stood still there.

A new one looks along its lane into the room, and a split inside the room the way it is about to step.

They are never aggressive and go for any of the four pillars. Nyloer gives them the number of the next wave, or that of a wave that spawns on the same tick.

## End of life

- One nobody kills bursts at age 52, for 15 to 18 (small) or 19 to 21 (big) on everyone who ended the tick before within 2 tiles. A small one is gone on that tick, a big one 3 ticks later.
- A killed one still takes its step on the tick after the one it reaches 0 hitpoints on. A small one is gone a tick after that step, a big one 6. With another hit behind the killing one both come a tick sooner.

- Small ones have no death or burst animation. As one goes, a graphic plays on its tile: 1562, 1563 or 1564 for a killed melee, ranged or magic one, 1565, 1566 or 1567 for one that bursts (E). A big one starts its burst animation at age 52 (E).

## Supports

N is two recordings of Normal Mode rooms with four players, `20261231-160227-region-13122.jsonl` and `20261231-162313-region-13122.jsonl`. E is a recording of a solo Entry Mode room, `20261229-143250-region-13122.jsonl`. Its room, Nylocas and timings are those of Normal Mode, its damage and the boss's 15-tick forms are not, and only what is marked E here is taken from it.

- Each of the four supports takes about 190 swings in a room of four players: the bar over the room gives 188 in both (N). Every swing takes 1, whatever the size or style, a tick after it is made, and nothing heals them. In the solo Entry Mode room it was 400 (E).
- In a solo Normal Mode room one fell after about 350 swings. Blert does not record swings, so this is counted from where the Nylocas stood, which is within 20% for a support in E and N. The most that others survived, counted the same way, was 309 solo, 290 for two and 240 for three. In 137 more duos four fell, after 278, 305, 320 and 323 swings counted with the frozen ones left out, a count that is 0% to 11% too high in the two recordings of four (N). In 40 duos that wiped six more fell, after 272 to 317. Others stood up to 340 in duos. In 40 trios that wiped in the room one fell after 256 and none stood more than 266. [The update of June 2018](https://oldschool.runescape.wiki/w/Update:Theatre_of_Blood_Changes_%26_Deadman_Summer_Finals?oldid=14858688) gave 330 solo and 130 for five, and [that of June 2021](https://oldschool.runescape.wiki/w/Update:Theatre_of_Blood:_New_Modes) added "5-10, depending on group size" in a list of Story Mode changes. No source gives the sizes between.
- When it fell, every Nylocas at it turned aggressive on one tick and set off after the player on the next. The player lost 31 hitpoints 3 ticks after they turned, with nothing else in reach.
- A collapse hurts everyone in the room, for up to 50, and everyone dies once all four are down ([Strategies](https://oldschool.runescape.wiki/w/Theatre_of_Blood/Strategies?oldid=15434605), [Support](https://oldschool.runescape.wiki/w/Support_(Theatre_of_Blood)?oldid=15201834)). Rocks fall from the roof on the players.
- The bar over the room is the four together until the boss comes (E).
- Object 32862 is one standing, 32863 one falling and 32864 one that is down. The fall is sequence 8074, 4 ticks long: `NYLOCAS_PILLAR_COLLAPSE` in RuneLite's `gameval/AnimationID.java`.
- One swings every 3 ticks, and first 3 ticks after it arrives: all 155 in three recordings.
- An Ice Barrage holds one for 12 ticks, where others are held for 32: 66 of 66 that were iced in a lane and lived. While it is frozen it does not swing. In a recording one swung at ages 7 and 10, was iced at 11, and swung again at 25 and every 3 ticks from there.

## Projectiles

From E, start and end in client cycles from the attack, 30 to a tick. Each hit landed a tick after its attack.

| Who | Style | Graphic | Start, end | Height | Slope | Offset |
| --- | --- | --- | --- | --- | --- | --- |
| Aggressive Nylocas | Ranged | 1560 | 39, 59 | 32 to 64 | 16 | 48 |
| Aggressive Nylocas | Magic | 1609 | 25, 45 | 50 to 64 | 24 | 24 |
| Vasilias | Ranged | 1561 | 39, 59 | 32 to 64 | 16 | 48 |
| Vasilias | Magic | 1610 | 25, 45 | 50 to 64 | 24 | 24 |

## Styles

- Hitting one in the wrong style does no damage, and that player can no longer hurt it. The style it had when the attack was made counts, whatever it is when the hit lands: 475 of 508 attacks made just before a change hurt it, about as many as at any other time ([Strategies](https://oldschool.runescape.wiki/w/Theatre_of_Blood/Strategies?oldid=15434605)).
- A player who attacks one they can no longer hurt makes it glow: graphic 1558 on its tile, as the hit gets there. An attack on several shows it only on the one attacked (N).
- Hitpoints, small and big: 8 and 16 for up to three players, 9 and 19 for four, 11 and 22 for five. Attack speed 3, max hit 17 and 24, levels and bonuses from [Nylocas Ischyros](https://oldschool.runescape.wiki/w/Nylocas_Ischyros?oldid=15359977).

## Nylocas Vasilias

Measured in 74 rooms from Blert: the 60 trios, 4 more that wiped on him, and 10 rooms of one, two, four or five players. Ages are ticks since he appeared.

- He appears at (30, 23), 4 tiles wide, as NPC 8354. At age 2 he becomes 8355, his melee form, and can be attacked. 8356 is his magic form and 8357 his ranged one.
- He changes form at age 11 and every 10 ticks from there, always to one of the other two, about evenly. He stops once he has no hitpoints left.
- Hitpoints: 1,875 for up to three players, 2,187 for four, 2,500 for five. Levels, bonuses, the max hit of 70 and the fire weakness are from [Nylocas Vasilias](https://oldschool.runescape.wiki/w/Nylocas_Vasilias).
- He drops from the ceiling (animation 8075) for the 2 ticks before he can be attacked.
- He attacks every 4 ticks, twice in each form: at ages 3 and 7, and after a change from the 2nd or the 3rd tick on. The 2nd was 13 of 58 times after the first form, 125 of 167 after a ranged one and 181 of 337 after the others.
- He attacks from beside his target in every form, and walks only to one he cannot reach. Each attack is on any living player: in a trio the same one again 35% of the time.
- A melee hit lands on the tick of the attack, a magic one a tick later, a ranged one 1 or sometimes 2 ticks later. The right overhead blocks melee and lets up to 17 of a ranged or magic hit through.
- A hit in the wrong style heals him by its damage and does the same to whoever made it ([Strategies](https://oldschool.runescape.wiki/w/Theatre_of_Blood/Strategies)). The form he had when the attack was made counts.
- Everyone stops attacking him when he changes.
- He is gone 5 or 6 ticks after he reaches 0 hitpoints, as a big Nylocas is, and the room is complete on the next tick that starts a cycle (3 of 3 recordings). The room's time runs from the tick the supports appear to that one.

## Room

- Players stand on level 1. The floor is made of scenery, so its 134 tiles are listed in `src/npcs/nylocas/constants.ts`, read from the cache's collision flags. The lanes are closed to players.
- The barrier is object 32755 at (31, 31), with the option Pass. Teams stand on y = 30 on tick 0.
