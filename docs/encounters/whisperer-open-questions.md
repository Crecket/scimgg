# Awakened Whisperer: open questions

Nothing below is verified. The values in use are marked UNVERIFIED in `src/encounters/whisperer/constants.ts`. Facts are in [whisperer-facts-spec.md](./whisperer-facts-spec.md).

## For the visuals already built

1. **Positions and opening.** Her tile and the player's when the fight starts; the Odd Figure's change into her; ticks from disturbing her to the first shot. In use: her south-west tile at local 31, 32, the player at 32, 44, first shot after 7 ticks.
2. **Attack clips.** Which ranged and magic clips she plays, one a shot or one a volley. In use: the 60-cycle pair, alternating each shot.
3. **Shots.** Ticks between shots, flight time, heights and slope, and whether flight changes with distance. In use: one a tick, landing after 3 ticks.
4. **Tentacles.** The tick they rise in the volley, rise-to-lash timing, the tick and tiles that hit, how long they stay, and which splash graphics they use. The tiles of the six-tentacle "+". How the gap in the seven is chosen. In use: 4 ticks into the volley, hit 3 ticks after rising, gone after 4.
5. **Melee.** Exact reach (are corners in?), recovery, whether type 12205 is swapped in, and whether a canceled volley still raises its tentacles. In use: no corners, 5 ticks, no swap, no tentacles.
6. **Volley interval.** The Wiki gives 10 ticks. Does Awakened change it after specials?

## For the specials and the enrage

7. **Sanity and the Shadow Realm.** The drain's ticks and whether its clock runs from entering; the interface; when the fragment opens and closes in each special. In use: 4 every 4 ticks on one running clock.
8. **Specials.** For each: ticks from her teleport to the pulse, to each step and to the end, and every tile.
   - Screech: how the column hitpoints are dealt, the gaps between the five blasts, and whether cover is read on the blast or the hit. In use: blasts 12 ticks after the pulse and then every 6, cover read on the blast, the hit 2 later.
   - Soul Siphon: the four extra souls' tiles (a guess), how sets are dealt, and whether the failed chant's 75 is right.
   - Corrupted Seeds: damage when the timer runs out. The Wiki's 75 and the Awakened section's "from 15 to 20" disagree. In use: 75.
9. **The bind.** Its flight by distance, how long it holds, her first step and her pause after it, whether a spell on her always lands then, and how often she skips it. In use: lands 6 ticks after the cast, holds to 13, next volley at 16.
10. **Enrage.** Ticks from 0 hitpoints to the pull and the first shot, the spacing, and which directions the tentacles take. In use: 4, 7, every 2, at random.
11. **Regeneration.** Whether her hitpoints ever rise on their own.

## What to record

Use the Scim recorder, and start it before touching the Odd Figure. Failed attempts are useful: the first three below settle questions 1 to 6. If the recorder stops when you enter the Shadow Realm (OpenScim's did), start a new part and keep both.

1. **Opening volleys.** Stand still about 8 tiles away through four or more full volleys, with prayers switching. Take some tentacle hits, then dodge some.
2. **Distance.** A few volleys from 4 to 5 tiles away and a few from 12 or more.
3. **Melee.** Step beside her during a volley, once straight beside and once at a corner, once with Protect from Melee and once without.
4. **As deep as possible.** Any attempt that reaches specials. Both rotations, with time in the Shadow Realm.
5. **Full kill or enrage.** One is enough to start on the last phase.

Keep the files outside this repository; only the derived facts are committed, as fixtures.
