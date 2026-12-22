# Xarpus open questions

What the sources in the [facts spec](./xarpus-facts-spec.md) do not settle for a solo fight. Splat behavior rests mainly on one solo Normal kill (S1), so more solo recordings are the most useful evidence. The packet captures cited in the [Verzik facts spec](./verzik-facts-spec.md) as `tob-hmt-*` and `tob-normal-mage-*` are whole raids and may cover his room.

| # | Question | Evidence so far | What would settle it |
| --- | --- | --- | --- |
| 1 | Does the uncovered-tile rule hold beyond S1? | S1 fits it, and any random tile does not fit at Roe's 46% chance of two splatters. It is one kill, with about 27% of the floor covered on average | More solo kills, above all long ones where most of the floor is covered |
| 2 | Can a splatter pick a tile that another splatter is already flying to, the player's tile, or the tile the spit just hit? | None of S1's 80 bounce pools is on the player's tile at landing. An even draw would rarely choose it, so this proves little | Projectile targets from a packet capture |
| 3 | What is the chance of two splatters? | 45% in S1 (25 of 56), 46% in Roe. S1 alone allows 33% to 58% | More solo landings |
| 4 | Why do splatters from a spit landing 3 tiles from his centre arrive a tick late? | 21 of 22 in S1; no other distance does it | Projectile start and end cycles for spits at 3 and 4 tiles. S1 has none at 4 |
| 5 | Why did one spit in S1 leave no new bounce pool? | The spit at t171 hit a fresh tile and left a direct pool, but no bounce pool is recorded. The uncovered rule predicts at least one every time. It may be a gap in the recording or a splatter onto a tile already covered | Projectiles for every landing in a solo kill |
| 6 | How much do pools, landings and guano hit in solo, and how do absorbed exhumed scale them? | Base 4 to 8 (Mod Kieren). Splats seen: pools 3 to 9, landings 3 to 8, guano 2 (Roe). S1 gives only net hitpoint changes | Solo hitsplats at a known number of absorbed orbs |
| 7 | How strong is the poison? | The Wiki says it starts at 2. OpenScim's notes give a starting severity of 10 in four-player raids and 11 inferred for a trio | A solo poison timer and its hits |
| 8 | How does running over a pool hit? | The Wiki says a skipped tile still hits, later. Roe treats a two-tile run as crossing its first step | A run over one isolated pool in each direction |
| 9 | What is the retaliation range? | Mod Ash: 50 to 75 base. Roe saw 37 to 72 in Normal Mode, below that minimum. The cause is unknown | Solo retaliation hits with food and armour known |
| 10 | Is the next stare an even choice among the other three quadrants? | OpenScim counts 33 stares with no repeats. The strategy guide's "never look in the same corner twice" can only mean twice in a row, as S1 has 17 stares | Facing across several long third phases |
| 11 | Are solo Hard Mode's exhumed 12 ticks apart? | One solo log says 12. OpenScim and Roe use 4 without a recording | A second solo Hard Mode kill |
| 12 | Where do exhumed rise? | Random free tiles in Roe, with no pattern found. S1 has seven | More solo openings |
