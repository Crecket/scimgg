# Xarpus open questions

What the sources in the [facts spec](./xarpus-facts-spec.md) do not settle for a solo fight. Splat behavior rests on 103 solo Normal kills from Blert (S103), which record new pools but not projectiles. The packet captures cited in the [Verzik facts spec](./verzik-facts-spec.md) as `tob-hmt-*` and `tob-normal-mage-*` are whole raids and may cover his room.

| # | Question | Evidence so far | What would settle it |
| --- | --- | --- | --- |
| 1 | Can a splatter pick a tile that another splatter is already flying to, the player's tile, or the tile the spit just hit? | None of S1's 80 bounce pools is on the player's tile at landing. A random draw would rarely choose it, so this proves little | Projectile targets from a packet capture |
| 2 | Why do many spits land a tick late? | 64% in S103. The delay is the spit's own: both of its splatters share it in all 2,271 pairs. It varies most by kill, from 7% to 98%, and is likelier at 6 and 7 tiles than at 4 and 5. The player's tiles and attacks around the spit do not explain it. Roe's projectiles land on time | Projectile start and end cycles next to the pool's spawn tick |
| 3 | Why do some spits leave no new bounce pool? | 378 of 5,059 in S103, from 2% on a clean floor to 13% at 40% to 50% covered. In 293 the spit landed on an old pool, where the source of a bounce can be hard to match | Projectiles for every landing in a solo kill |
| 4 | How much do pools, landings and guano hit in solo, and how do absorbed exhumed scale them? | Base 4 to 8 (Mod Kieren). Splats seen: pools 3 to 9, landings 3 to 8, guano 2 (Roe). In S103, 116 of 119 isolated pool hits cost 4 to 8, and guano costs 7 to 13 a tick whatever he absorbed. These are net hitpoints, so the splat count is unknown | Solo hitsplats at a known number of absorbed orbs |
| 5 | How strong is the poison? | The Wiki says it starts at 2. OpenScim's notes give a starting severity of 10 in four-player raids and 11 inferred for a trio | A solo poison timer and its hits |
| 6 | What is the retaliation range? | Mod Ash: 50 to 75 base. Roe saw 37 to 72 in Normal Mode, below that minimum. The cause is unknown | Solo retaliation hits with food and armour known |
| 7 | Is the next stare an even choice among the other three quadrants? | OpenScim counts 33 stares with no repeats. The strategy guide's "never look in the same corner twice" can only mean twice in a row, as S1 has 17 stares | Facing across several long third phases |
| 8 | Are solo Hard Mode's exhumed 12 ticks apart? | One solo log says 12. OpenScim and Roe use 4 without a recording | A second solo Hard Mode kill |
| 9 | Where do exhumed rise? | Random free tiles in Roe, with no pattern found. S103 favors a random row first, on 441 exhumed | More solo openings |
