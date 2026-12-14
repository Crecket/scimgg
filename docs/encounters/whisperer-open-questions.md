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

Use the Scim recorder (schema 8 or later), which starts by itself in her cathedral (region 10595) and keeps one file through the Shadow Realm (region 9571). Turn projectile replacers off first: they record as stand-in projectiles.

### Regular fight first

Two or three kills, so both special rotations can come up. What carries over to Awakened unchanged is an assumption until an Awakened recording agrees, so anything fitted from these says it came from the regular fight.

1. **Opening.** Walk in, wait a few seconds by the Odd Figure, then disturb her. (Question 1)
2. **Shots.** Stand still through four volleys about 8 tiles away, then a few from 5 tiles and a few from 12 or more. Let one ranged and one magic shot hit without prayer. (2, 3, 6)
3. **Tentacles.** Take two hits while standing still, then dodge normally. Keep going past the second special for the "+". (4)
4. **Melee.** Step beside her during a volley, once straight beside and once at a corner. (5)
5. **Each special once from inside.** Stay in the Shadow Realm from the pulse to the end for one screech, one Soul Siphon and one Corrupted Seeds, and do the others as usual. (7, 8)
6. **Bind.** Let it land once without freezing her, and freeze her another time. (9)
7. **Enrage and the kill.** At least one, with the few seconds after her death. (10)
8. **Bursts**, 10 seconds each, with a screenshot: her idling, a full volley with its tentacles, and one inside the Shadow Realm.

### Awakened afterwards

Only what the regular fight cannot show. Failed attempts are useful.

1. **Five-shot volleys.** Four or more full volleys before the first special: spacing, interval, and the tiles of the seven tentacles and their gap. (3, 4, 6)
2. **Past the fourth special.** The six-tentacle "+", and the volleys after the second and seventh specials. (4)
3. **Specials.** Five blasts and their columns, the four extra souls and how the sets are dealt, the 26-tick seeds and what a failure deals. (8)
4. **Bind.** The run of 2 ticks and walk of 6. (9)
5. **Enrage.** The magic opening, the swap each attack, and the two or three tentacles. (10)
6. **Damage.** Unprayed shots, melee with and without Protect from Melee, and whether her hitpoints ever rise. (5, 11)

Keep the files outside this repository; only the derived facts are committed, as fixtures.
