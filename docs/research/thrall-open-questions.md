# Arceuus thralls: what is still unsettled

What the evidence does not settle about thralls ([`src/core/thralls/`](../../src/core/thralls/)),
what the simulator does meanwhile, and what would settle each question. Thralls are a player
mechanic shared by every encounter, so this lives here rather than under `docs/encounters/`.

Capture counts below cover the 61 Resurrect casts in 18 captures (every
`arceuus_resurrection_cooldown (12290)` 0→1 transition). The captures log only `opnpc*` and `oploc*`
client ops, not spellbook, item or prayer clicks.

## What is settled

| Behavior | Authority |
|---|---|
| Spell levels 38 / 57 / 76, runes, prayer cost 2 / 4 / 6, max hit 1 / 2 / 3, always a successful hit for 0 to max, attack speed 4, range 6 for ghost and skeleton | [/w/Thrall](https://oldschool.runescape.wiki/w/Thrall) |
| Duration 1 tick per current Magic level, doubled with the Master Combat Achievement rewards | /w/Thrall |
| A recast removes the old thrall and spawns the new one on the cast tick: cooldown varbit 0→1, grave message, old `del`, new `add`, spawn seq 13683, spotanim 1903, sounds 5063 and 5054, and the prayer drop, all in one tick | `colosseum-no-sol-packet-data.txt` tick 2162 |
| The first attack comes 4 ticks after the cast at the earliest (the first thrall projectile is at cast + 4 in 34 of 61 casts, later when the player was not yet attacking), matching `THRALL_SPAWN_SEQ_TICKS` | all 61 casts |
| Thrall sound attenuation is 1 tile, down from 12, since 3 November 2026 | [Update: Quest Month Kick Off, TFA Tweaks & More](https://oldschool.runescape.wiki/w/Update:Quest_Month_Kick_Off,_TFA_Tweaks_%26_More) |
| Thralls route around obstacles (13 July 2022, improved 31 January 2024) | /w/Thrall § Changes |
| An NPC's projectile at another NPC gets no blanket extra tick when its target is processed first | `npcProjectileHitDelay` in [`npcAttackRequest.ts`](../../src/core/combat/npcAttackRequest.ts) (glyph endtimes 140 / 108 / 84 landing at +4 / +3 / +2) |

## 1. Cast ordering against the tick's other inputs

**Now:** `applyAction` runs `castThrall` on the click, outside the ordered input band
(`processInputBand`). Prayer cost, cooldown, despawn and spawn happen before any input queued
earlier in the same tick. Mark of Darkness and Death Charge work the same way.

**Why uncertain:** the engine applies a tick's other inputs in click order, and an encounter's
action lock clears that queue (Inferno's wave-69 intro), which a cast made on the click escapes.
No capture shows how the game orders a cast after a same-tick drink: there are no click packets,
and same-tick co-occurrences only show the server's output order (prayer toggles and a cast at
`yama-packet-data.txt` tick 568 and `colosseum-no-sol-packet-data.txt` tick 2364; a potion drink
and a cast at `colosseum-no-sol-packet-data.txt` tick 2167). No cast falls inside a known action
lock.

**Record:** a capture that logs interface and item client ops. In one tick, drink a restore and
then cast a Resurrect with too little prayer for it, then the reverse order; cast during a busy
lock.

## 2. Resurrect cooldown: 16 or 17 ticks

**Now:** 16 ticks (`THRALL_RESURRECT_COOLDOWN_TICKS`), so the next cast is legal at cast + 16.

**Why uncertain:** every Resurrect spell infobox says 16 ticks
([Resurrect Greater Ghost, rev 15300140](https://oldschool.runescape.wiki/w/Resurrect_Greater_Ghost?oldid=15300140));
the article's "ten second cooldown" is that rounded. But `arceuus_resurrection_cooldown (12290)`
stays at 1 for **17 ticks** in 60 of 61 casts (set on cast tick C, cleared in tick C + 17). The
61st is 23 ticks, `colosseum-no-sol-packet-data.txt` 1770→1793, across a wave completion. Whether a
cast is accepted on C + 16 or C + 17 depends on where the varbit clears relative to input
processing, and no capture has a recast near the cooldown: the closest casts are 202 ticks apart.
A recording with a recast at + 19 is only an upper bound.

**Record:** recast as soon as possible, clicking the spell every tick from cast + 14, a few times.

## 3. Ghost projectile timing and the adjacent-ghost hit delay

**Now:** the ghost projectile is `{ delay: 15, lengthAdjustment: 0, stepMultiplier: 10 }`
(`THRALL_KIND_VISUALS.ghost`), so endtimes are 25, 35, 45 and so on at whole-tile distances. At
distance 1 the hit is due on the launch tick (`floor(25 / 30) = 0`).

**Why uncertain:** the captures hold 2,888 `thrall_magic_travel (1907)` launches with endtimes in
**5-cycle** steps from 25 to 85:

| endtime | 25 | 30 | 35 | 40 | 45 | 50 | 55 | 60 | 65 | 70 | 75 | 80 | 85 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| launches | 26 | 342 | 344 | 282 | 515 | 582 | 209 | 205 | 121 | 93 | 95 | 73 | 1 |

A 10-cycle step at whole-tile distances cannot produce 30, 40, 50 and so on, and 85 is beyond
range 6 under that model, so the distance measure or the step is probably wrong. The 26 launches
at endtime 25 are adjacent ghosts whose splat tick has not been read yet.

**Measure:** for each endtime, the thrall's and target's tiles and sizes and the tick of the
thrall's splat on the target, kept apart from the player's own splats. Fit the projectile model
from those and pin it in a fixture.

## 4. Cast confirmation message and the active flag

**Observed:** "You resurrect a … thrall." and `arceuus_resurrection_active (12413)` 0→1 come exactly
5 ticks after the cast tick in all 61 casts. The simulator sends no confirmation message.

**Open:** whether anything else waits for that tick. The first attack can come a tick earlier
(above).

## 5. Ghost impact graphic and sound; zombie sound range

**Now:** the ghost plays 211 at launch and 212 at the target, both range 12, with impact spotanim
1908, from an older Vardorvis recording; the skeleton plays 2700 at range 1 and the zombie 918 at
range 11.

**Why uncertain:** the 3 November 2026 update settles the range at 1. Whether 212 and 1908 still
occur does not follow: a newer recording lacks them, but its recorder logs no delayed spotanims,
and a range-1 sound at the target is not sent to a player further away. The zombie's range 11
needs its recording dated against that update.

**Record:** stand next to a ghost thrall's target with delayed spotanims logged.

## 6. Fitted values

| Value | Simulator | Evidence |
|---|---|---|
| Combat window after the player's last attack | 10 ticks | recordings allow 10 to 12 |
| Idle wander radius and start chance | 2 tiles, 1 in 5 a tick | fitted |
| Spawn tile order | S, W, then N, E, SW, SE, NW, NE | only S and W seen; the spawn tile relative to the player is not yet measured from the captures' 126 thrall `add`s (`spawnangle` is facing, not position) |
| Range 5 from the target's south or west side | the axis that sets the distance decides | the article gives only the two numbers |
| A thrall hit wakes an idle NPC against the player; backstab treats the target as damaged by the player | follows "counts as the player's damage" | not observed |
| Lesser and superior NPC type ids | 10878/10879, 10881/10882, 10884/10885 | unnamed in the cache; captures name only the greater ids |

Each needs a recording or a policy entry the maintainers approve.

## 7. Routing

**Now:** pursuit uses hostile NPCs' greedy step (`standardNpcCombatMove`), which can stall
behind a pillar; idle wander checks steps with `canMoveInDirection`, which allows corner cuts that
NPC collision does not.

**Open:** the article says thralls route around obstacles, but not the tie-break or the goal tile.
The candidate is a breadth-first search through `npcRouteFinding.ts` to any tile from which the
thrall can attack (`hasNpcAttackReach` with `thrallAttackRange`), with `canNpcTakeStep` for idle
wander. A capture of a thrall routing around an obstacle would settle the tie-break.

## 8. Policy questions for the maintainers

- The Master Combat Achievements setting is on by default (`DEFAULT_MECHANICS_CONFIG`).
- Whether a thrall honors an encounter's `validateAttack` with its own attack kind. Without it, a
  thrall can kill Sol Heredit's beam crystals and solarflares (1 HP, not untargetable) when an
  attack input names one. Inferno's pillars are already untargetable, and a melee thrall cannot
  reach Zuk on the normal floor.
- Whether Mark of Darkness and Death Charge also move into the input band (question 1).
