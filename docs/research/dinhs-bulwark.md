# Dinh's bulwark

Dinh's bulwark (`21015`) and its ornament, Dinh's blazing bulwark (`28682`, which "gives no additional bonuses"). Code: `src/core/combat/player/dinhsBulwark.ts`.

## Rules from the wiki

[/w/Dinh's_bulwark](https://oldschool.runescape.wiki/w/Dinh%27s_bulwark), rev 15445034:

- **Pummel.** Crush, Accurate, 5 ticks. The Strength bonus rises by `max(0, (Stab + Slash + Crush + Ranged Defence - 800) / 12 - 38)`, over everything worn.
- **Block.** The player cannot attack, and "incoming damage is reduced by 20%", from 8 ticks after switching to the bulwark. Changing Block to Pummel holds back the next attack for 8 ticks, "even when switching to another weapon".
- **Spells.** Combat spells are refused: "Your bulwark gets in the way."
- **Shield Bash.** 50% energy, 20% more accuracy, against crush defence. In multicombat it hits enemies in the 11x11 area around the player, the clicked one twice. The wiki says up to 10; 9 are observed. Each monster hit loses 5% of its highest offensive stat; the clicked one's second hit does not drain again. Attack and Strength are both drained when tied, then Ranged, then Magic.

## Observed

- **Shield Bash's clip and graphic.** Animation 7511 (`HUMAN_DINHS_BULWARK_BASH`) with graphic 1336 (`DINHS_BULWARK_GLOW_IDLE`) at height 0 on the same cycle, on both specials in two Theatre of Blood recordings (Scim recorder, 2026-12-31).
- **Speed and hit timing.** 67 specials in Blert's Nylocas rooms: no next attack came sooner than 5 ticks, and the target's hitpoints fell on the tick after the swing.
- **Reach.** In the same Blert rooms, Nylocas other than the clicked one lost hitpoints up to 5 tiles away and none of 533 farther off did.
- **Walls.** Only what the player can see is hit. In the recordings, with server tiles and the room's collision map, all 5 visible Nylocas in range took a splat in the less crowded special, and none of the 4 behind a pillar in the two did. None of 9 behind one in the Blert rooms lost hitpoints.
- **Nine enemies.** The crowded recorded special hit 9 of 13 visible enemies, the clicked one among them, and no Blert special damaged more than 8 others.
- **Who is hit in a crowd.** By 8x8 map area from the east and then the north, the newest arrival in an area first. Counting the clicked one, melee Nylocas among the first 9 lost hitpoints 118 of 136 times and the rest 4 of 38. By easternmost tile alone it is 106 of 127 for the first 8 others and 16 of 47 for the rest.
- **Immune enemies.** Nylocas of another style take a 0 splat and use up a place.

Pummel's clip, 7507, is RuneLite's `HUMAN_DINHS_BULWARK_CRUSH`. The ornament's special graphic, 2623, is its `LEAGUE_4_DINHS_BULWARK_GLOW_IDLE`. Neither is observed.

## Simulator policy

The sources leave these open:

- The Strength bonus and the reduced damage round down.
- Block reduces every hit, typeless included, as it lands and before prayer. Poison and venom are not reduced.
- The Strength bonus also counts for Shield Bash, which is made on Pummel.
- Switching from Block straight to another weapon does not hold back its attack. The wiki names only the change of style.
- Outside multicombat Shield Bash hits its target once, since "These effects only occur in multicombat areas".
- Each hit rolls its own accuracy and damage. Other targets are taken from the easternmost tile, which approximates the observed order without map areas or arrival times.
- A miss or a hit for no damage drains nothing.
- Both swings play the generic crush sound: the wiki page has no sound table, and the recordings do not carry another player's.
