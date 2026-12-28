# Vengeance and the Lunar spellbook

What the simulator does, what each rule rests on, and what is still unsettled. Labels: **Wiki** = stated by the OSRS Wiki; **Maintainer** = the maintainer's account of the game; **Policy** = our choice, with no source. Wiki pages were read on 2026-12-28 unless noted. No recording we have shows Vengeance being triggered.

## The spell

| Rule | Basis | Code |
|---|---|---|
| Level 94; Earth, Astral and Death runes. Rune quantities are not modelled, as for every spell | Wiki, [Vengeance](https://oldschool.runescape.wiki/w/Vengeance) | `src/data/spellRunes.ts` |
| Casting takes no attack time, and the spell can be recast after 50 ticks | Wiki, same page | `src/core/timers.ts` `castVengeance`, `src/core/SimulationEngine.ts` |
| Recasting while it is still up only restarts the cooldown; two casts never stack | Policy | `castVengeance` |
| It stays up until a hit uses it, with no time limit | Policy: the Wiki gives no limit within a fight | `src/types/playerState.ts` `vengeanceActive` |

## The returned hit

| Rule | Basis |
|---|---|
| 75% of the damage taken, rounded down, at least 1 | Wiki |
| A separate hit beside a recoil ring's | Wiki says the two stack |
| Poison, venom and disease do not trigger it | Wiki |
| It lands one tick after the hit, as a ring's recoil does | Policy; the ring's timing is captured, Vengeance's is not |
| A hit of 0 does not use it up, nor does a hit from an attacker already dead | Policy |
| The player says "Taste vengeance!" as the hit lands, not when the damage is returned | Policy for the tick; the words are the Wiki's |
| The boss's own damage rules and hit cap still apply, so Doom's shield turns it into 0 and Zulrah's dive delays it | Policy, the same as for a ring |

Code: `src/core/combat/recoil.ts` and `CombatSystem.queueRecoil`.

Each character has its own cast: a [simulated partner](simulated-partners.md) can cast Vengeance as the player can, and only a hit on that partner uses it. No partner role casts it today.

## Which hits can be returned

Recoil rings, Echo boots and Vengeance share one rule: only a hit an NPC dealt can be returned. Anything else leaves Vengeance up and does not touch the boss.

- An `NpcAttackRequest` always has an attacker, so it is returned unless it sets `notReturnable`.
- `EnvironmentalDamage` is a hazard, and is not returned, unless it names its NPC in `dealtById`. A new hazard is therefore safe by default.
- An NPC with `immuneToRecoil` takes nothing from any of the three.

| Case | Choice | Basis |
|---|---|---|
| Yama's fire across the floor, and his other hazards (`Fireball`, `VoidFlare`, `Waves`) | Not returned | Maintainer, for the floor fire. The others follow the same rule |
| Leviathan's bite | Returned | Wiki, [Leviathan Speed-Runner](https://oldschool.runescape.wiki/w/Leviathan_Speed-Runner): only its melee attack causes recoil |
| Leviathan's orbs, melee-style ones included | Not returned | Same page. That Vengeance follows the ring here, and stays up, is Policy |
| Duke Sucellus's slam and magic bolt | Returned | Wiki, [Duke Sucellus Speed-Runner](https://oldschool.runescape.wiki/w/Duke_Sucellus_Speed-Runner). The slam was a hazard before |
| Zulrah's tail | Returned | Recordings show a ring returning it. The Wiki's [Snake Rebound](https://oldschool.runescape.wiki/w/Snake_Rebound) task suggests the tail for a Vengeance kill |
| Verzik's Phase 2 bounce and blood spell | Returned | Policy: she aims both at the player and rolls to hit. Both were hazards before, so rings now return them too |
| Bee Swarm | Immune | Wiki, [Vengeance](https://oldschool.runescape.wiki/w/Vengeance#Exceptions) and the [immune list](https://oldschool.runescape.wiki/w/Category:Monsters_immune_to_recoil). That its sting leaves Vengeance up is Policy |
| Wardens' phantoms | Immune | Policy: the player cannot attack them |

## Not sure yet

The Wiki's boss and strategy pages do not say whether these can be returned. All count as hazards until someone records one.

| Boss | Attacks | Listed in |
|---|---|---|
| Sol Heredit | Spear, shield, triple attack, grapple | [Sol register](../encounters/sol-heredit-unverified.md) |
| Vardorvis | Axes, head | [Vardorvis 43](../encounters/vardorvis-open-questions.md) |
| Verzik | Phase 2 urnbombs, lightning, purple projectile | [Verzik questions](../encounters/verzik-open-questions.md) |
| Doom of Mokhaiotl | Car slam, trample | [Doom 39](../encounters/doom-open-questions.md) |
| Javelin Colossus | Artillery | [Colosseum C22](../encounters/fortis-colosseum-open-questions.md) |

To settle one, take the hit with Vengeance up and record whether "Taste vengeance!" appears and whether the boss takes a hit. The same recording would settle the timing and the 0-damage policies above.

## The spellbook

- The Lunar book lists every spell in level order with Geomancy last, from the Wiki's [Lunar spellbook](https://oldschool.runescape.wiki/w/Lunar_spellbook) page (`LUNAR_GRID` in `src/components/GamePanel/spellbookFilterUtils.ts`). Only Vengeance and Lunar Home Teleport can be clicked. Vengeance Other and the rest are drawn disabled.
- Humidify cannot be cast from the book, but the Great Olm's `Douse` uses it from level 68. Its unrecorded details are in [Great Olm questions](../encounters/great-olm-open-questions.md).
- Astral runes can go in the rune pouch.

## Replays

Vengeance raised `ENGINE_RUN_BOOTSTRAP_VERSION` to 40. Recordings from version 39 play back but cannot be continued.
