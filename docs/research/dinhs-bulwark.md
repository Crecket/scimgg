# Dinh's bulwark

Dinh's bulwark (`21015`) and its ornament, Dinh's blazing bulwark (`28682`, which "gives no additional bonuses"). Code: `src/core/combat/player/dinhsBulwark.ts`.

## Rules from the wiki

[/w/Dinh's_bulwark](https://oldschool.runescape.wiki/w/Dinh%27s_bulwark), rev 15445034:

- **Pummel.** Crush, Accurate, 5 ticks. The Strength bonus rises by `max(0, (Stab + Slash + Crush + Ranged Defence - 800) / 12 - 38)`, over everything worn.
- **Block.** The player cannot attack, and "incoming damage is reduced by 20%", from 8 ticks after switching to the bulwark. Changing Block to Pummel holds back the next attack for 8 ticks, "even when switching to another weapon".
- **Spells.** Combat spells are refused: "Your bulwark gets in the way."
- **Shield Bash.** 50% energy, 20% more accuracy, against crush defence. In multicombat it hits enemies in the 11x11 area around the player, the clicked one twice. The wiki says up to 10 enemies; 9 are observed. Each monster hit loses 5% of its highest offensive stat; the clicked one's second hit does not drain again. Attack and Strength are both drained when tied, then Ranged, then Magic.

- **Rounding.** The page gives none. The Strength bonus and the reduced damage round down by the game's general rule: "OSRS always rounds down" (Mod Goblin, 2025-10-30, quoted on [Maximum melee hit](https://oldschool.runescape.wiki/w/Maximum_melee_hit), rev 15427992).

Other wiki pages add or contradict:

| Page | What it says | Here |
| --- | --- | --- |
| [Special attacks](https://oldschool.runescape.wiki/w/Special_attacks), rev 15445561 | The tooltip says 10x10, and "The actual area is 11x11" | 11x11, as observed |
| The same | The special is "hitting targets twice (except in PvP)" | Only the clicked target is hit twice, and only when another enemy is hit too, as the recordings show |
| The same | The special has 20% less accuracy "when in non-PvP and using defensive" | Cannot happen: Block cannot attack |
| [Talk page](https://oldschool.runescape.wiki/w/Talk:Dinh%27s_bulwark), 2026-12-06 | A reader counts 9 enemies. An editor undid that the next day (rev 15428547): "it hits 10, feedbacker is mistaken" | 9, as observed |
| [Crush weapons](https://oldschool.runescape.wiki/w/Crush_weapons), rev 15412230 | The 20% reduction is "against Crush damage" | All damage, as the bulwark's own page says |
| [Aviansie](https://oldschool.runescape.wiki/w/Aviansie), rev 15406581 | The special can hit one when used on another target, though melee cannot target it | No such monster here |
| [Tar Monster](https://oldschool.runescape.wiki/w/Tar_Monster), rev 15364231 | Block helps its main target, not others on the tile | No such monster here |
| [Akkha](https://oldschool.runescape.wiki/w/Akkha), rev 15440299 | Counts the wearer's best defence as 50% higher when it picks a target | No such boss here |

## Observed

The player's own recording of 2027-01-01 (Scim recorder, `20270101-182857-manual`) has Dinh's blazing bulwark against Varrock guards in single combat and lizardmen on the Kourend Battlefront in multicombat. Ticks below are its own.

- **Pummel.** Clip 7511, the special's, with sound 3454 on the swing, 2 of 2 (t162, t167, 5 ticks apart). RuneLite's `HUMAN_DINHS_BULWARK_CRUSH` (7507) is never played.
- **Shield Bash.** The same clip and sound with graphic 2623 at height 0, all on the same cycle, 3 of 3. The sound is an area sound with range 5 here, and a plain one on Pummel. In single combat it hits its target once (t156).
- **Attacking on Block.** "Your bulwark gets in the way.", once for each, and the attack is dropped, 2 of 2 (t92, t144). At t144 the guard was 2 tiles away, and the player turned to it without taking a step. An attack dropped by the lock takes none either (t153).
- **Attack lock.** Leaving Block locks attacks, by changing style (left t104 and t147) or by equipping another weapon straight from Block (left t95, t100 and t123). An attack made 1, 1, 1, 2 and 6 ticks after is dropped without a message and is not made later. Attacks clicked 8 and 9 ticks after go through (t112, t132, t156). This fits the wiki's 8. Swapping from Pummel locks nothing (t117).
- **Style kept.** Putting the bulwark back on returns to the style it was last on, Block included.
- **Wielding.** Sound 2245 and graphic 2623 with no clip, 7 of 7, on either style. Changing to Block plays no graphic. The `GLOW_BLOCK` graphics, 1335 and 2622, never appear.
- **Being hit.** Clip 7512 on either style.
- **Max hit.** With nothing else worn and 99 Strength, the client marks 17 as the max hit on a Lizardman and 19 on Lizardman brutes, which have -2 flat armour. 17 is the plain formula with the bulwark's own +38: no bonus below the threshold, and no damage bonus on the special.
- **Walls.** The two multicombat specials (t336, t348), against the scene's collision map: none of the 4 lizardmen in range but out of sight was hit, and 15 of 16 in sight were. The other was at the edge, 5 tiles away. The allied Soldiers were never hit.

From other players and raids:

- **Shield Bash's clip and graphic.** Animation 7511 (`HUMAN_DINHS_BULWARK_BASH`) with graphic 1336 (`DINHS_BULWARK_GLOW_IDLE`) at height 0 and sound 3454 on the same cycle, on both specials in two Theatre of Blood recordings (Scim recorder, 2026-12-31).
- **Speed and hit timing.** 67 specials in Blert's Nylocas rooms: no next attack came sooner than 5 ticks, and the target's hitpoints fell on the tick after the swing.
- **Equip glow.** Graphic 1336 also plays at height 0 on the tick the bulwark is put on, with no animation, both times in the recordings (3 and 2 ticks before the special). The special starts it again.
- **Poses.** Stand 7508, run 7509 and walk 7510 in the same recordings.
- **Swapping away.** That player had another weapon on 3 and 4 ticks after the special and attacked with it 6 to 8 ticks after. Of the 66 Blert specials followed by another attack, 47 were at exactly 5 ticks.
- **Accuracy in practice.** With 8 or fewer other visible Nylocas in range, 110 of 118 melee ones lost hitpoints. That includes the occasional hit by a teammate.
- **Reach.** In the same Blert rooms, Nylocas other than the clicked one lost hitpoints up to 5 tiles away and none of 533 farther off did.
- **Large enemies.** They are measured to their south-west tile. In 346 specials in Nylocas rooms (community encounter recordings; see [the evidence doc](./weapon-wiki-gameval-evidence.md#community-encounter-recordings)), counting visible 2x2 melee Nylocas that no teammate had targeted, 275 of 311 with that tile within 5 lost hitpoints, and none of 50 with only their edge within 5.
- **A target alone.** In multicombat, the clicked enemy was hit once on all 4 specials with no other enemy in range, and at least twice on all 55 of the recording players' own with another in range (community encounter recordings).
- **Walls.** Only what the player can see is hit. In the recordings, with server tiles and the room's collision map, all 5 visible Nylocas in range took a splat in the less crowded special, and none of the 4 behind a pillar in the two did. None of 9 behind one in the Blert rooms lost hitpoints.
- **Nine enemies.** The crowded recorded special hit 9 of 13 visible enemies, the clicked one among them, and no Blert special damaged more than 8 others.
- **Who is hit in a crowd.** By 8x8 map area from the east and then the north, the newest arrival in an area first. Counting the clicked one, melee Nylocas among the first 9 lost hitpoints 118 of 136 times and the rest 4 of 38. By easternmost tile alone it is 106 of 127 for the first 8 others and 16 of 47 for the rest.
- **Immune enemies.** Nylocas of another style take a 0 splat and use up a place. In the Blert rooms none of 209 within reach lost hitpoints.

### Limits of this evidence

- The 9-enemy limit and the order in a crowd come from the Nylocas room alone. The Blert rooms give hitpoints only, so a miss and an enemy left out look the same there. Only the recordings show splats.
- Teammates hit the same Nylocas. Those another player had targeted in the previous 4 ticks are left out of the Blert counts, but area attacks are not.
- In 6 of the 67 specials the clicked Nylocas came after the first 9 in the order above. Whether 9 others are hit then is not settled; the simulator always takes 8.
- No damage was taken on Block in any recording, so its reduction is the wiki's alone.
- At the Battlefront 8 and 7 enemies were hit, never 9, so it does not test the limit.

## Simulator policy

The sources leave these open:

- Block reduces every hit, typeless included, as it lands and before prayer. Poison and venom are not reduced.
- The Strength bonus also counts for Shield Bash, which is made on Pummel.
- Spells and the next weapon's attacks are locked alike after Block.
- Outside multicombat Shield Bash hits its target once, since "These effects only occur in multicombat areas".
- Block's 8 ticks count from Block going up, by changing style too, where the wiki names only switching to the bulwark. Block worn into the fight is already up.
- Each hit rolls its own accuracy and damage. Other targets are taken from the easternmost tile, which approximates the observed order without map areas or arrival times.
- An enemy that melee cannot attack at all, such as TzKal-Zuk, is skipped and uses no place. Nothing observed covers this.
- A miss or a hit for no damage drains nothing. Only the clicked enemy's first hit can drain it: if that one misses and the second lands, it is not drained.
