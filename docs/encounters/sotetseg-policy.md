# Sotetseg policy

What the simulator chooses where the [facts](./sotetseg-facts-spec.md) have no answer. The provisional choices are guesses, to be replaced as recordings settle them.

| # | Choice | Why |
| --- | --- | --- |
| 1 | The room's 4-tick clock starts anywhere in its cycle, by the run's seed, and is shown during a maze as a number beside the user's head, 0 to 3 as in the ToB QoL plugin, with the room's look on 0 | The room is older than the fight, and the recorded rooms do not show the clock |
| 2 | A runner who dies ends the maze as one who gets out does: on the last tick of the room's 4-tick cycle | The room looks on that tick (facts) |
| 3 | A run starts with two melee teammates, until the player changes that | It is a team fight, and a trio is the most common size |
| 4 | Of what an orb splits into, the magic one lands 6 ticks later and the ranged one 7, at every distance | The recorded rooms show both 6 and 7, and the maintainer has magic a tick before ranged |
| 5 | How often an orb misses comes from the usual accuracy roll against the player's defence | That orbs miss is recorded (facts), but not the players' defence bonuses the rate depends on |
| 6 | The ball's hit is worked out the tick before it lands, so food on the landing tick is a tick eat | Clicked as his head bobs, it is eaten on the landing tick (facts) |
| 7 | Orbs and a ball in the air vanish when a maze starts | They do no damage in the maze |
| 8 | Whoever acts after the player on a wrong tile is hurt one tick after the step, and everyone before them two ticks after | Both are recorded, and the order players act in would explain it (facts) |
| 9 | The tornado does 45, whatever the player's hitpoints, and nothing to those beside its 3 × 3 tiles | The sources have about 45 (facts). The size of its splash is unknown (open question 2) |
| 10 | Teammates run the maze from what they can see. A runner knows the path. The others know only the tiles that have glowed, and fill in the ones between from the maze's rule | A teammate should not know more than a player would |
| 11 | A runner waits on the third row for 4 ticks. The others follow once the runner is over it, on the last tile they had seen glow a tick earlier, which puts them 2 to 3 ticks behind | Recorded followers pass each row about 3 ticks after the runner (B2) |
| 12 | Teammates stand on his corners: 12, 38, then 13, 43, then 18, 42, and a fourth on 15, 37 in front of his head. 17, 37 is left for the user, or 18, 38 in a team of five. A teammate keeps its corner until the user stands on it, or stops beside it before the teammate arrives. It then takes the corner nobody has and keeps that one, so no two share one | The user's own positions. With five it leaves more room between players, so the bounces are easier to read |
| 13 | Orbs, the ball and melee are his attacks, so the Elysian spirit shield and recoil count. Wrong tiles, the tornado and the Shadow Realm are not | The first three come from him, the others from the room |
| 14 | The two default teammates use the Elder maul's special in spec orders 1/2 and 2/3, which leaves 1/3 for the user. Each teammate's orders can be changed. They do not make up for a miss | The maintainer's choice |
| 15 | A run opens in the Twisted bow and Elite Void of the recorded team. Teammates set off on the first tick, as the user can, shoot on tick 4 and change to the Scythe set 2 to 4 ticks later | The maintainer's own raid, where the team set off a tick later |
| 16 | He faces whoever he last attacked, and the nearest player in the arena once they are gone from it. From a maze's teleport until his first attack after it he faces the entrance and does not turn | The maintainer's account |
| 17 | The team's teleport animation starts 3 ticks before they are moved. It has no graphic of its own. The white light is full for 15 client cycles from the tick they are moved, and is gone 45 later | **Provisional.** The animation, its lack of a graphic and who sees the light are known (maintainer), not when the light starts and ends |
| 18 | With Tick eat death balls on, teammates stay on their corners, and one the ball is for eats as it lands. Off, everyone shares it | The maintainer's two ways to take a ball |
| 19 | A Phoenix necklace only heals: whatever is in the air still lands. Its heal on the tick before the ball lands works as a tick eat | The maintainer's choice |
| 20 | With a melee or maze start the teammates have melee on before the fight | The maintainer's choice of openings; a ranged start is the default |
| 21 | A maze start opens with the team around him in melee, at the hitpoints that set off the first maze. The user can choose to always run or always follow; the others are then picked from at random | Maze practice, asked for by the maintainer |
| 22 | Teammates take his melee behind Protect from Melee. At 23 hitpoints or less, when one could kill, they step out of his reach for each of his attacks and back in to swing, which costs no attack: he and the Scythe both take 5 ticks. They eat Sharks in the maze. Outside it they eat only at 10 hitpoints or less, or as a ball lands whose share would kill them. They start with a divine super combat and a divine ranging potion's levels and drink neither | The maintainer's strategy |
| 23 | He first attacks on the tick after a maze ends | The recorded first attacks are 1 to 4 ticks after the runner is back, which is the room's cycle and one more (B2) |
| 24 | Entering the portal while already standing in front of it takes a tick less than arriving there does | Unrecorded. Taken from Olm's barrier, where the recordings show it |
| 25 | If every follower dies during a maze, a tornado that comes after that is in the Shadow Realm, as for a runner alone | Not recorded. Nobody is left in the arena for it to follow |
| 26 | The runner's 7-tick damage clock starts anywhere in its cycle, by the run's seed | As the room's clock (choice 1): it is at no fixed place from the runner's arrival |
