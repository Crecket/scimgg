# Dinh's bulwark

Dinh's bulwark (`21015`) and its ornament, Dinh's blazing bulwark (`28682`, which "gives no additional bonuses"). Code: `src/core/combat/player/dinhsBulwark.ts`.

## Rules from the wiki

[/w/Dinh's_bulwark](https://oldschool.runescape.wiki/w/Dinh%27s_bulwark), rev 15445034:

- **Pummel.** Crush, Accurate, 5 ticks. The Strength bonus rises by `max(0, (Stab + Slash + Crush + Ranged Defence - 800) / 12 - 38)`, over everything worn.
- **Block.** The player cannot attack, and "incoming damage is reduced by 20%", from 8 ticks after switching to the bulwark. Changing Block to Pummel holds back the next attack for 8 ticks, "even when switching to another weapon".
- **Spells.** Combat spells are refused: "Your bulwark gets in the way."
- **Shield Bash.** 50% energy, 20% more accuracy, against crush defence. In multicombat it hits up to 10 enemies in the 11x11 area around the player, the clicked one twice. Each monster hit loses 5% of its highest offensive stat; the clicked one's second hit does not drain again. Attack and Strength are both drained when tied, then Ranged, then Magic.

## Observed

- **Shield Bash's clip and graphic.** Animation 7511 (`HUMAN_DINHS_BULWARK_BASH`) with graphic 1336 (`DINHS_BULWARK_GLOW_IDLE`) at height 0 on the same cycle, on both specials in two Theatre of Blood recordings (Scim recorder, 2026-12-31).
- **Speed and hit timing.** 67 specials in Blert's Nylocas rooms: no next attack came sooner than 5 ticks, and the target's hitpoints fell on the tick after the swing.

Pummel's clip, 7507, is RuneLite's `HUMAN_DINHS_BULWARK_CRUSH`. The ornament's special graphic, 2623, is its `LEAGUE_4_DINHS_BULWARK_GLOW_IDLE`. Neither is observed.

## Simulator policy

The sources leave these open:

- The Strength bonus and the reduced damage round down.
- Block reduces every hit, typeless included, as it lands and before prayer. Poison and venom are not reduced.
- The Strength bonus also counts for Shield Bash, which is made on Pummel.
- Switching from Block straight to another weapon does not hold back its attack. The wiki names only the change of style.
- Outside multicombat Shield Bash hits its target once, since "These effects only occur in multicombat areas".
- Each hit rolls its own accuracy and damage. Other targets are taken in spawn order.
- A miss or a hit for no damage drains nothing.
- Both swings play the generic crush sound: the wiki page has no sound table, and the recordings do not carry another player's.
