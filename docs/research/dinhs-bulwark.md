# Dinh's bulwark

Dinh's bulwark (`21015`) and its ornament, Dinh's blazing bulwark (`28682`, which "gives no additional bonuses"). Code: `src/core/combat/player/dinhsBulwark.ts`.

## Rules from the wiki

[/w/Dinh's_bulwark](https://oldschool.runescape.wiki/w/Dinh%27s_bulwark), rev 15445034:

- **Pummel.** Crush, Accurate, 5 ticks. The Strength bonus rises by `max(0, (Stab + Slash + Crush + Ranged Defence - 800) / 12 - 38)`, over everything worn.
- **Block.** The player cannot attack, and "incoming damage is reduced by 20%", from 8 ticks after switching to the bulwark. Changing Block to Pummel holds back the next attack for 8 ticks, "even when switching to another weapon".
- **Spells.** Combat spells are refused: "Your bulwark gets in the way."
- **Shield Bash.** 50% energy, 20% more accuracy, against crush defence. In multicombat it hits enemies in the 11x11 area around the player, the clicked one twice. The wiki says up to 10 enemies; 9 are observed. Each monster hit loses 5% of its highest offensive stat; the clicked one's second hit does not drain again. Attack and Strength are both drained when tied, then Ranged, then Magic.

Other wiki pages add or contradict:

| Page | What it says | Here |
| --- | --- | --- |
| [Special attacks](https://oldschool.runescape.wiki/w/Special_attacks), rev 15445561 | The tooltip says 10x10, and "The actual area is 11x11" | 11x11, as observed |
| The same | The special is "hitting targets twice (except in PvP)" | Only the clicked target is hit twice, as the bulwark's own page says and the recordings show |
| The same | The special has 20% less accuracy "when in non-PvP and using defensive" | Cannot happen: Block cannot attack |
| [Talk page](https://oldschool.runescape.wiki/w/Talk:Dinh%27s_bulwark), 2026-12-06 | A reader counts 9 enemies. An editor undid that the next day (rev 15428547): "it hits 10, feedbacker is mistaken" | 9, as observed |
| [Crush weapons](https://oldschool.runescape.wiki/w/Crush_weapons), rev 15412230 | The 20% reduction is "against Crush damage" | All damage, as the bulwark's own page says |
| [Aviansie](https://oldschool.runescape.wiki/w/Aviansie), rev 15406581 | The special can hit one when used on another target, though melee cannot target it | No such monster here |
| [Tar Monster](https://oldschool.runescape.wiki/w/Tar_Monster), rev 15364231 | Block helps its main target, not others on the tile | No such monster here |
| [Akkha](https://oldschool.runescape.wiki/w/Akkha), rev 15440299 | Counts the wearer's best defence as 50% higher when it picks a target | No such boss here |

## Observed

- **Shield Bash's clip and graphic.** Animation 7511 (`HUMAN_DINHS_BULWARK_BASH`) with graphic 1336 (`DINHS_BULWARK_GLOW_IDLE`) at height 0 on the same cycle, on both specials in two Theatre of Blood recordings (Scim recorder, 2026-12-31).
- **Speed and hit timing.** 67 specials in Blert's Nylocas rooms: no next attack came sooner than 5 ticks, and the target's hitpoints fell on the tick after the swing.
- **Equip glow.** Graphic 1336 also plays at height 0 on the tick the bulwark is put on, with no animation, both times in the recordings (3 and 2 ticks before the special). The special starts it again.
- **Poses.** Stand 7508, run 7509 and walk 7510 in the same recordings.
- **Swapping away.** That player had another weapon on 3 and 4 ticks after the special and attacked with it 6 to 8 ticks after. Of the 66 Blert specials followed by another attack, 47 were at exactly 5 ticks.
- **Accuracy in practice.** With 8 or fewer other visible Nylocas in range, 110 of 118 melee ones lost hitpoints. That includes the occasional hit by a teammate.
- **Reach.** In the same Blert rooms, Nylocas other than the clicked one lost hitpoints up to 5 tiles away and none of 533 farther off did.
- **Walls.** Only what the player can see is hit. In the recordings, with server tiles and the room's collision map, all 5 visible Nylocas in range took a splat in the less crowded special, and none of the 4 behind a pillar in the two did. None of 9 behind one in the Blert rooms lost hitpoints.
- **Nine enemies.** The crowded recorded special hit 9 of 13 visible enemies, the clicked one among them, and no Blert special damaged more than 8 others.
- **Who is hit in a crowd.** By 8x8 map area from the east and then the north, the newest arrival in an area first. Counting the clicked one, melee Nylocas among the first 9 lost hitpoints 118 of 136 times and the rest 4 of 38. By easternmost tile alone it is 106 of 127 for the first 8 others and 16 of 47 for the rest.
- **Immune enemies.** Nylocas of another style take a 0 splat and use up a place. In the Blert rooms none of 209 within reach lost hitpoints.

### Limits of this evidence

- Every observed special is in the Nylocas room, which has one wall layout. The Blert rooms give hitpoints only, so a miss and an enemy left out look the same there. Only the two recordings show splats.
- Teammates hit the same Nylocas. Those another player had targeted in the previous 4 ticks are left out of the Blert counts, but area attacks are not.
- In 6 of the 67 specials the clicked Nylocas came after the first 9 in the order above. Whether 9 others are hit then is not settled; the simulator always takes 8.
- No downloaded raid or recording shows Pummel, Block or an 8-tick delay.

### Still to record

One recording of the wearer's own bulwark would settle most of it: a few Pummel hits, a Shield Bash, hits taken on Block before and after 8 ticks, a swap from Block to another weapon, and equipping it on Block. That gives Pummel's clip, both sounds, the rounding, whether the swap is delayed, and which glow Block plays (RuneLite names 1335 `DINHS_BULWARK_GLOW_BLOCK`).


Pummel's clip, 7507, is RuneLite's `HUMAN_DINHS_BULWARK_CRUSH`. The ornament's special graphic, 2623, is its `LEAGUE_4_DINHS_BULWARK_GLOW_IDLE`. Neither is observed.

## Simulator policy

The sources leave these open:

- The Strength bonus and the reduced damage round down.
- Block reduces every hit, typeless included, as it lands and before prayer. Poison and venom are not reduced.
- The Strength bonus also counts for Shield Bash, which is made on Pummel.
- Switching from Block straight to another weapon does not hold back its attack. The wiki names only the change of style.
- Outside multicombat Shield Bash hits its target once, since "These effects only occur in multicombat areas".
- Each hit rolls its own accuracy and damage. Other targets are taken from the easternmost tile, which approximates the observed order without map areas or arrival times.
- An enemy that melee cannot attack at all, such as TzKal-Zuk, is skipped and uses no place. Nothing observed covers this.
- The equip glow is 1336 on either style, and the ornament's is 2623.
- A miss or a hit for no damage drains nothing.
- Both swings play the generic crush sound: the wiki page has no sound table, and the recordings do not carry another player's.
