# Awakened Whisperer: open questions

One regular kill is recorded and its answers are in [whisperer-facts-spec.md](./whisperer-facts-spec.md). What is left below is either Awakened only or was not seen in that kill. Values still in doubt are marked UNVERIFIED in `src/encounters/whisperer/constants.ts`.

## The fight

1. **Opening.** Answered by the regular kill, but for the direction of the knock-back when she is disturbed from another side than the north. In use: straight away from her.
2. **Attack clips.** Answered by the regular kill.
3. **Shots.** Whether five shots keep one a tick in Awakened, and the flight at the far edge of the arena.
4. **Tentacles.** When they rise after five shots. In use: 2 ticks after the last one, as after the regular three, so that they lash as it lands (Gregory's call, to confirm on the first Awakened recording). Also the tiles of the six-tentacle "+", and how the gap in the seven is chosen.
5. **Melee.** Exact reach (are corners in?), recovery, and whether a canceled volley still raises its tentacles. In use: no corners, 5 ticks, no tentacles. None was taken in the recording.
6. **Volley interval.** Regular volleys quicken from 10 to 8 ticks after two specials, seen three times. The Wiki gives 10 for Awakened. In use: 8 there too. Whether the third special changes it again was not seen.

## The specials and the enrage

7. **Sanity.** Awakened's loss of 4 and its lack of regeneration are the Wiki's.
8. **Specials.**
   - Screech: the tick an uncovered player is hit. In use: 1 after the blast, as cover is read. Also how the column hitpoints are dealt with 100 and 80 among them (in use: 100, 80, 60, 40 and 20 side by side, either way along the arc, as the recorded regular ones were 60, 40, 40 and five 20s from the west), and the gaps between five blasts.
   - Soul Siphon: the four extra souls' tiles (a guess), how sets are dealt, whether the 35 ticks run from the message as the regular 20 do, whether the last soul's death ends the chant at once, and whether the failed chant's 75 is right.
   - Corrupted Seeds: whether the 26 ticks run from the pulse (in use: the regular charge bar counts 40 from there) or the message, and the damage when they run out. The Wiki has both 75 and, for Awakened, "from 15 to 20". In use: 20 a leech, one from each light seed left, up to 75 together. A dark seed's hit is 55 to 65 on one Wiki page and 60 to 75 on another; in use: 55 to 65. Also the tick of that hit: in use 3 after the timer runs out, the first once a leech's recorded 70 cycles of flight are over.
   - **The exact tick her damage is full again. Needs a recording, per special.** Known: it goes by the tick a hit is launched, and the tick before her teleport is still full. In use: full for hits launched from the tick a special ends on: the tick the last light seed is stepped on or the time runs out, 8 ticks after the last blast, and the souls' payout 3 ticks after the chant (the player leaves the Shadow Realm 3, 1 and 4 ticks after those). The regular kill only shows it full for hits launched 11 ticks after the seeds' end and 6 after the souls'; nothing after the screech.
9. **The bind.** Its flight by distance, whether a spell on her always lands then, and how often she skips it. In use: the regular chase, ten tiles at a walk. The Wiki has her run 2 ticks and walk 6 in Awakened.
10. **Enrage.** Which directions the Awakened tentacles take.
11. **Regeneration.** Whether her hitpoints ever rise on their own.

## Ideas

- A toggle of its own for infinite sanity. Infinite Health keeps sanity full for now, and a separate option is probably not worth it.

## What to record

Use the Scim recorder (schema 8 or later), which starts by itself in her cathedral (region 10595) and keeps one file through the Shadow Realm (region 9571). Turn projectile replacers off first: they record as stand-in projectiles.

### Regular fight first

One full kill is recorded. Another one or two would add the other rotation and what that kill did not show: a melee, an unprayed shot, failed specials, and time inside the Shadow Realm for a whole special. What carries over to Awakened unchanged is an assumption until an Awakened recording agrees, so anything fitted from these says it came from the regular fight.

1. **Opening.** Walk in, wait a few seconds by the Odd Figure, then disturb her. (Question 1)
2. **Shots.** Stand still through four volleys about 8 tiles away, then a few from 5 tiles and a few from 12 or more. Let one ranged and one magic shot hit without prayer. (2, 3, 6)
3. **Tentacles.** Take two hits while standing still, then dodge normally. Keep going past the second special for the "+". (4)
4. **Melee.** Step beside her during a volley, once straight beside and once at a corner. (5)
5. **Each special once from inside.** Stay in the Shadow Realm from the pulse to the end for one screech, one Soul Siphon and one Corrupted Seeds, and do the others as usual. (7, 8)
6. **Full damage after a special.** Attack her through the end of every special, with attacks launched from 5 ticks before it to 10 after it. Only a hit above the reduced maximum (30% of your max hit outside the Shadow Realm, 40% inside) proves anything, so a weapon whose hits start high is best: a Voidwaker special deals 50% to 150% of the max hit, so reduced from outside it is always below 50% and full never is. Note the weapon and its max hit, and aim for a different tick each time. (8)
7. **Bind.** Let it land once without freezing her, and freeze her another time. (9)
8. **Enrage and the kill.** At least one, with the few seconds after her death. (10)
9. **Bursts**, 10 seconds each, with a screenshot: her idling, a full volley with its tentacles, and one inside the Shadow Realm.

### Awakened afterwards

Only what the regular fight cannot show. Failed attempts are useful.

1. **Five-shot volleys.** Four or more full volleys before the first special: spacing, interval, the rise of the tentacles after the fifth shot, and the tiles of the seven tentacles and their gap. (3, 4, 6)
2. **Past the fourth special.** The six-tentacle "+", and the volleys after the second and seventh specials. (4)
3. **Specials.** Five blasts and their columns, one of them taken without cover, the four extra souls and how the sets are dealt, the 26-tick seeds and what a failure deals. (8)
4. **Full damage after a special**, as in the regular fight, in case Awakened differs. (8)
5. **Bind.** Whether she runs the first 2 ticks before walking. (9)
6. **Enrage.** The magic opening, the swap each attack, and the two or three tentacles. (10)
7. **Damage.** Unprayed shots, melee with and without Protect from Melee, and whether her hitpoints ever rise. (5, 11)

Keep the files outside this repository; only the derived facts are committed, as fixtures.
