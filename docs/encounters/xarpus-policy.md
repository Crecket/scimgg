# Xarpus policy

What the simulator chooses where the [facts spec](./xarpus-facts-spec.md) has no answer, or where practice comes first. The fight is solo Normal Mode.

| # | Choice | Why |
| --- | --- | --- |
| 1 | The exhumed are not simulated. A run starts at Base, the default, or Enrage, and practice can jump to either mid-run | They are mostly a team mechanic, and the later phases are what players practice |
| 2 | Base opens 8 ticks before he gets up, and Enrage 8 ticks before he screeches | Time to get into position. Practice cannot change his hitpoints until he is up |
| 3 | He has 3,750 hitpoints and no damage uplift, as if every orb was stopped | 103 solo Normal kills from Blert absorbed four to 18 orbs, with a median of eight. Each adds 20 hitpoints and so raises the screech by about 7 |
| 4 | Enrage opens at the screech threshold, 1,246 hitpoints, with his Defence undrained | 33.25% of his 3,750; recorded rooms put the share between 33.21% and 33.26%. The Defence left at the screech depends on the player's specials |
| 5 | His four corner tiles do not count as under him | Pools land there, and in 103 solo Normal kills from Blert he still spat in 23 of the 25 slots with the player on a corner |
| 6 | Being under him hits twice a tick, for 4 to 7 and then 3 to 6, from the fourth tick after he gets up | S103 gives only the total, 7 to 13. Two hits, one per dropping, fit how often each total comes up, and the two recorded pairs. The start is as his fly-up clip ends; recordings put it 4 to 7 ticks after |
| 7 | A pool hits 2 ticks after each tick that ended on it or ran across it, and two pools touched in one tick hit separately | 13 of 16 isolated steps in S1. S103 shows the same delay for running across, and S246 the double hit |
| 8 | Acid poisons at severity 10, a first hit of 2 | The Wiki's starting damage |
| 9 | Pool and retaliation damage take their base ranges | With no exhumed absorbed there is no uplift |
| 10 | Two splatters from one landing never pick the same tile, but one can pick a tile another is already flying to | The first is not recorded. RSP-3285 shows the second |
| 11 | With the bounces off, a spit's landing still counts for the [late spit rule](./xarpus-facts-spec.md#late-spits) | The timing then matches a fight with them on |
| 12 | A retaliation is judged on the tile the player attacks from, the same one its flight is measured from | The flight is recorded. No recorded attack crossed into or out of the stared quadrant on its own tick |
| 13 | Acid and hits in flight vanish when he dies | Not recorded |
| 14 | A retaliation from 6 tiles flies for 90 cycles | Not recorded; it lies on the line through the recorded 4, 5 and 7 |
| 15 | All pools end together 4 ticks after the killing tick | They end over several ticks in the game, which would delay the victory screen |
| 16 | The Annoyance Mute plugin is on by default and silences his wing flaps (3541, 3975, 3964) and hit sound (4018) | Players mute them to hear the spit (3290), the cue to step back |
| 17 | Practice can turn the random bounces off, and they are on by default. The spit still lands and leaves its own pool, and a bounce already in the air still lands | Practice without the floor filling up at random |
| 18 | The retaliations to one attack count its misses | The user confirms that a scythe swing draws three hits at once. The sources say every hitsplat, and a miss shows one |
