# Nylocas room: simulator policy

- The run opens outside the barrier. Clicking it goes in at once, without the game's start menu. The timer is over the user's own character only, and shows the tick on which a click counts, so clicking on 0 is a perfect entry.
- The run ends in victory when Nylocas Vasilias is gone. A run can also open on him: the waves count as cleared the moment the first player goes in.
- Whether his first attack in a form comes on the 2nd or the 3rd tick is rolled by the odds in the facts. What decides it in the game is not known.
- His ranged hits always land after 1 tick.
- What a player takes from their own hit in the wrong style is not lowered by prayer.
- A support has 340 hitpoints for one player, 290 for two and for three, 190 for four and 140 for five. 190 is measured, 340 and 290 are near what was counted for one and two, three having the same as two is the maintainer's word, and 140 keeps the step of the 2018 update.
- A collapse does 25 to 50 to everyone inside. The sources say up to 50, and the one recorded did 31. Protection prayers do nothing against it. The last of the four kills everyone inside, on the same delay.
- The falling rocks are graphic 60 (`ROCKFALL`), over each player from a tick before the hit. It starts 108 up, the height from which its model lands on the floor. No recording shows them: it is the game's usual rockfall, and which of its colors this room uses is not known.
- Nylocas still on their way to a fallen support go for a player once they are in the room, as do later ones bound for it. Splits go for one that stands.
- Players still outside are picked by an aggressive one only when nobody is inside. Its ranged and magic hits land a tick after it attacks.
- They walk through each other on the way and keep off each other's tiles where they stop (facts spec). In recordings a few wait beside a pillar for a tile to come free; here none does.
- The style from age 26 of five big ones never seen that old (18 west, 20 south, 24 south, 26 west, 30 east) is the one they had before.
- Four pillars of waves 4 to 7, of Nylocas no room let live long enough, follow the way they were walking.
- One glows (`TOB_NYLOCAS_SHIELDED`) each time a hit lands on it from a player who is already shut out of it, also when that hit is part of an attack on another.
- An attack that cannot hurt a Nylocas, in the wrong style or by someone shut out of it, gives no experience.
- A thrall hurts one of any style, and never shuts its owner out.

## Partners

- The room is a party of three until the user chooses otherwise. The Mage gets a Ranger and a Melee, the Ranger a Mage and a Melee, and the Melee and the Melee Freeze a Mage and a Ranger. The raid scale on Auto follows.
- The partners wait on the two tiles before the barrier, sharing them, and never start the room. Everyone standing there goes in on the tick the user does, as a team clicking the barrier does; one who is not follows.
- The room ends when the user dies. The partners go on when one of them does, and nothing gets easier.
- A partner's preset has food and restores in place of what it does not use, such as a Crystal halberd.
- Against the boss every partner takes his form's weapon, as 40 fast trios mostly did: Scythe, Twisted bow or Eye of Ayak. They switch gear and overhead on the tick he changes and never foresee his next form.
- Each opens on him with a special attack, a Bandos godsword's if it carries one and otherwise Dragon claws', goes on with the Scythe, drinks a surge potion, and fires one Zaryte crossbow special as the last shot of the first ranged form it has the energy for. That is the maintainer's order. In 40 fast trios 99 of 120 players fired one crossbow special, always at the ranged form and mostly as its last shot, and 21 opened with claws or a godsword. Many others used Zorya's tome, which does not work here yet. Each stands on one of the tiles those teams used most.
- In a party of five a Melee Freeze partner plays as a second Mage, in the Mage's gear. A user who picks that role keeps its own.
- The trio guide is the plan. `partner/duties.ts` lists, from Blert's trio guide and 40 fast trios, which of each wave a role goes for, which ones two roles go for together, which ones a role only helps with, and the big ones left alone for a while so that their splits come after a wave check. A partner puts its own before anything else. It knows the waves, so it walks to its next one before that comes in and attacks it on the first tick it can. Everything else fills the time in between. Whatever belongs to someone who has not attacked for 20 ticks, the user included, is free for the others. A split belongs to the nearest player of its style, and one that lived through a hit to whoever hit it. The others help with what is left, and stay off the one its owner is about to attack. From wave 24 on the big ones go first, so that their splits come early. Once wave 28 is in, the small ones already there are left to burst unless there is nothing newer, or the room is within three of the cap with a wave still to come. A Scythe takes two that stand side by side, from the side where one swing reaches both, and mostly the big melee ones. A barrage is only for two or more magic ones together, and counts against it whatever else it would shut the caster out of. While its next target is still coming or being walked to, a partner hits whatever else it can reach in the meantime, in any style, unless a teammate is about to; an unhurt big one it takes even then, as most need two hits. It heads for that target and otherwise stays where it is. The user counts as the role they chose.
- Two players, one of them a Ranger, have a plan of their own, from 78 fast duos: the other takes the magic and the melee ones, whatever its role, and both let the big ones of wave 17 go. Any other pair plays the trio plan.
- A Melee Freeze plays the part a team lacks. In a party of four, beside a Mage and a Melee, it has their share of the east lane. Two who play the same part share the lanes: one has the east, the other the rest. Both Mages go for the big magic ones.
- The partners see what Nylo Death Indicators shares through the Party plugin, whether or not the user has it on: none attacks one that hits on their way will kill. A scythe's hit, and a barrage or chinchompa that does not kill all it hurts, are not shared.
- What a target is worth to a partner, and how often each weapon kills one, are tuned in this engine and not taken from a source.
- A partner with a Scythe swings at two melee ones side by side whenever it can, at a pillar or as they walk in, and stands so that the swing takes both. Melee does not cross the wall at the mouth of a lane, so it waits a tile further in than the first one it could reach.
- A scythe's sweep does not show whom it shut out, so a partner takes everything of another style beside whoever swung it as shut out for them.

## Display options

The infoboxes show the wave, how many Nylocas are in the room against the cap, red while the next wave has to wait, and then when the boss came. Their tooltips count the stalls. The chat gives the room's time when it is complete. Both leave out runs that start on the boss.

Three encounter plugins are under "Nylocas" in the Plugins panel, all on by default. They change only what is drawn and what a left click takes: no rule or replayed state reads them, and a replay shows the recorder's choice.

- **Nylo Death Indicators** stops drawing a Nylocas, and offering it to a click, once the hits on their way will kill it, and never draws a small one's death or burst graphic. The user's and the partners' count, a thrall's do not. Like the plugin it follows, it leaves out scythe hits and any other melee attack that hits several, and counts a barrage or a chinchompa only when that kills all it can hurt. A hit in the wrong style, one from a player who is shut out, and one that lands as it bursts count for nothing. Policy: a Nylocas that dies without that goes when it dies, not after its death animation.
- **Nylocas Additions** hides the pillars, webs and walls.
- **Nyloer** writes each one's wave on it, `s` before a split's, in the color of its style. A split carries the number of the next wave, or of the wave that comes on its own tick.
  - **Darken older Nylos** (boss at 2:55.2) darkens all that came up to a wave and a number of ticks after it, from that tick on: wave 26 for a boss at 2:48.0, 27 for 2:50.4, 27 and 4 ticks for 2:52.8, 28 for 2:55.2. "Custom wave" takes any other. **Darken now**, a key with no default, does it by hand up to the last cycle start.
  - **Outline Nylos** (your role's) outlines the tiles of those in the role's styles, or of the big ones; **Outline aggressive** (on) outlines those in red. Policy: the plugin has the outlines off. So that only these stand out, the room does not add its Nylocas to NPC Highlights by itself.
  - **Left-click your role's first** (on) takes, of a pile, the role's own style first and a small one before a big one, in the plugin's order for each role. The Melee Freeze has the plugin's custom order: melee, then mage. The player's own Custom Menu Swaps rules win.
  - In a replay moved to a point where the chosen wave has all gone, the darkening goes by wave number, so the splits that came in the ticks after that wave stay bright.
