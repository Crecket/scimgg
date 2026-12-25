# Xarpus open questions

What the sources in the [facts spec](./xarpus-facts-spec.md) do not settle for a solo fight. Most splat behavior rests on Blert, which records new pools but not projectiles. RSP-3285 shows the projectiles of one solo room.

| # | Question | Evidence so far | What would settle it |
| --- | --- | --- | --- |
| 1 | Can a splatter pick the tile the spit just hit? | It is covered by then, so the uncovered rule already leaves it out, and none of B81's 3,696 is thrown at it | The game's own rule |
| 2 | Does the [late spit rule](./xarpus-facts-spec.md#late-spits) miss a case? | It fits every spit where the attacks are known (34 of 34), but 4% to 8% of the spits in B81 do not follow it. Most of those have a thrall out, whose attacks Blert does not record; in the Hard rooms most do not | Another packet capture of a solo kill, with a thrall and a scythe |
| 3 | Why do some spits leave no new bounce pool? | 378 of 5,059 in S103, from 2% on a clean floor to 13% at 40% to 50% covered. In 293 the spit landed on an old pool, where the source of a bounce can be hard to match. RSP-3285 shows it does happen: one of its 34 landings, on clear floor, throws nothing | More solo packet captures |
| 4 | How much do pools, landings and guano hit in solo, and how do absorbed exhumed scale them? | Base 4 to 8 (Mod Kieren). In S103, 116 of 119 isolated pool hits cost 4 to 8, and guano costs 7 to 13 a tick whatever he absorbed. In S246 a landing costs 5 to 9 on the player's tile and 3 to 6 beside it. These are net hitpoints, so the splat count is unknown | Solo hitsplats at a known number of absorbed orbs |
| 5 | How strong is the poison? | The Wiki says it starts at 2. In RSP-3285 the first acid set the poison to 11 after about 17 absorbed orbs. In S246 the hits with no pool or landing to explain them come 30 ticks apart and are 2 in 182 cases, 3 in 13 and 1 in 13. A severity of 10 gives 2, falling to 1. The 3s would fit 11, but how absorbed exhumed raise it is unclear | A solo poison timer and its hits |
| 6 | What is the retaliation range? | Mod Ash: 50 to 75 base. Two players in T249 survived one, for 62 and 69. All ten likely retaliations in S246 killed the player, so they show only the hitpoints left | Solo retaliation hits with food and armour known |
| 8 | Where do exhumed rise? | S103 favors a random row first, on 441 exhumed | More solo openings |
| 9 | From which tick does he drop guano on a player under him? | Not in his first 3 ticks up (27 of 27), and by the seventh (2 of 2) | A player who waits under him as he gets up |
| 10 | Exactly where is the screech threshold, and why? | Between 33.21% and 33.26% of his phase 2 start in 81 solo rooms, so not a third | More rooms with real hitpoints |
