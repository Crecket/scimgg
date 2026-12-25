# Awakened Whisperer: open questions

Four regular kills and one Awakened attempt, through all eight specials and into the enrage, are recorded, and three captures of the public RSProx archive add the Soul Siphon's end; their answers are in [whisperer-facts-spec.md](./whisperer-facts-spec.md). What is left below was not seen in them, or only in the regular fight. Values still in doubt are marked UNVERIFIED in `src/encounters/whisperer/constants.ts`.

## The fight

1. **Opening.** The direction of the knock-back when she is disturbed from another side than the north. In use: straight away from her.
2. **Attack clips.** Answered.
3. **Shots.** Answered, but for the flight at the far edge of the arena.
4. **Tentacles.** How often the two rows come, 10 waves of 25 so far (in use: a coin flip from the fourth special on), and what picks their sides (in use: north and south, unless she stands there).
5. **Melee.** Whether corners are in reach; in use: no. A canceled volley raises no tentacles, and the next one comes 4 ticks after the melee, or a special that is due 1 tick after it, each seen once in the regular fight. Whether Awakened matches.
6. **Volley interval.** Answered.

## The specials and the enrage

7. **Sanity.** Whether the damage at no sanity always starts at 10, 3 ticks after it runs out. Seen once; the Wiki starts at 5.
8. **Specials.**
   - Screech: whether an uncovered player is hit on the same ticks as in the regular fight. In use: the regular ones, sanity 1 tick after the blast and health 2, both a tick sooner within 6 tiles. Whether there are more column layouts than the three seen and the mirror of the third. All four regular Screeches had different ones, but five blasts leave Awakened less choice: each column that is needed next must be within reach before the next blast.
   - Soul Siphon, failed: what sets the damage. Seen: 67, 67, 62 and 63. In use: 60 to 75, the Wiki's 75 as the most.
   - Soul Siphon, sets left: in use, Vita heals her 100, Oratio takes 40 prayer points and Sanitas deals 30 more and takes 30 sanity ([policy](./whisperer-policy.md)). Vita's and Sanitas' follow from the recordings, Sanitas' from a single one (RSProx 3285). Oratio and Mors were left every time, so which of them the prayer and the large hit belong to was not seen: a chant with Oratio killed and one with Mors killed would show it.
   - Soul Siphon, full clear: which graphic it shows inside the Shadow Realm; in use: 2469. In both recorded ones (RSProx 3299) the player was outside 3 ticks after the last soul died, which fits the Wiki's advice to leave as soon as it does, so the simulator leaves the exit to the player's click.
   - Lost Souls: whether they have more than 1 hitpoint or can be missed. In use: 1, and every hit lands ([`adds.ts`](../../src/npcs/whisperer/adds.ts)). All 32 hits seen dealt 1 and killed, one player's, with a blowpipe; the Wiki has no monster entry for them.
   - Corrupted Seeds: whether several light seeds left add up, 15 each to the Wiki's 75, as in use. A dark seed's hit is 55 to 65 on one Wiki page and 60 to 75 on another; in use: 55 to 65.
   - The exact tick her damage is full again after Screech and Soul Siphon. It goes by the tick a hit is launched. In use: 2 ticks after Corrupted Seeds, 4 after the other two. Seen in Awakened: reduced up to 3 ticks after both, full 4 after the seeds and 6 after the screech. Seen in the regular fight: full 2 after the seeds (twice) and 4 after the souls (once). Nothing telling at 4 or 5 after the screech.
9. **The bind.** An unfrozen chase in Awakened: its length, the hold, and the volley after it. In use: the regular ones, 10 tiles, 13 and 17 ticks, or 15 to a special that is due. One regular chase stopped after about 5 tiles, for no reason found.
10. **Enrage.** Her second death in Awakened. In use: the regular fight's.

## Ideas

- A toggle of its own for infinite sanity. Infinite Health keeps sanity full for now, and a separate option is probably not worth it.

## What to record

Use the Scim recorder (schema 8 or later), which starts by itself in her cathedral (region 10595) and keeps one file through the Shadow Realm (region 9571). Turn projectile replacers off first: they record as stand-in projectiles.

Normal attempts are enough, failed ones included. On an attempt already lost, one of these, most useful first:

1. **Seeds.** Leave two or more light seeds. (8)
2. **Souls.** Kill only the Sanitas (cyan) and Oratio (blue) sets, and on another attempt only Sanitas and Mors (green). Sanitas goes first because its extra hit can bring the total to 105. Have more than 75 hitpoints and 50 prayer points. (8)
3. **Screech.** Take one blast without cover, with more than 70 hitpoints and sanity. (8)
4. **Melee.** Stand on a tile diagonal to her corner during a volley. (5)

Keep attacking as each special ends: a big hit there narrows the tick her damage is full again. (8)

Keep the files outside this repository; only the derived facts are committed, as fixtures.
