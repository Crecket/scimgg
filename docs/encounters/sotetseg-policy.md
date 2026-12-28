# Sotetseg policy

What the simulator chooses where the [facts](./sotetseg-facts-spec.md) have no answer. This is a first version: 100 recorded rooms are being collected to replace the provisional choices.

| # | Choice | Why |
| --- | --- | --- |
| 1 | The room's 4-tick clock starts anywhere in its cycle, by the run's seed, and is shown as an instance timer | The room is older than the fight, and the recorded rooms do not show the clock |
| 2 | A maze ends for everyone when the runner steps into the portal, or dies | How long it lasts for the others afterwards is not known |
| 3 | A run starts with two melee teammates, until the player changes that | It is a team fight, and a trio is the most common size |
| 4 | Of what an orb splits into, the magic one lands 6 ticks later and the ranged one 7, at every distance | The recorded rooms show both 6 and 7, and the maintainer has magic a tick before ranged |
| 5 | An orb rolls accuracy against the player's defence, but turns prayers off whenever it is not blocked | **Provisional** |
| 6 | The ball does 80, 121, 141, 165 and 188 in all, for one to five players alive | **Provisional.** The two ends for teams are the Wiki's |
| 7 | The ball's hit is worked out the tick before it lands, so food on the landing tick is a tick eat | Clicked as his head bobs, it is eaten on the landing tick (facts) |
| 8 | Orbs and a ball in the air vanish when a maze starts | They do no damage in the maze |
| 9 | A wrong tile hurts everyone within one tile of the player on it | **Provisional.** The Wiki says nearby |
| 10 | The tornado does 40 to 60 to whoever it catches and everyone within one tile | **Provisional.** The guides only say it is huge |
| 11 | Teammates run the maze from what they can see. A runner knows the path. The others know only the tiles that have glowed, and fill in the ones between from the maze's rule | A teammate should not know more than a player would |
| 12 | A runner waits on the third row for 4 ticks. The others follow as soon as the runner is over it, on the last tile they have seen glow | Recorded followers pass each row about 3 ticks after the runner (B2) |
| 13 | He is not offered in the lobby yet. `/sotetseg` opens the fight | He is not calibrated |
| 14 | Teammates stand on his corners: 12, 38, then 13, 43, then 18, 42, and a fourth on 15, 37 in front of his head. 17, 37 is left for the user, or 18, 38 in a team of five. A teammate whose tile the user stands on or beside takes that one instead | The user's own positions. With five it leaves more room between players, so the bounces are easier to read |
| 15 | Orbs, the ball and melee are his attacks, so the Elysian spirit shield and recoil count. Wrong tiles, the tornado and the Shadow Realm are not | The first three come from him, the others from the room |
| 16 | The two default teammates use the Elder maul's special in spec orders 1/2 and 2/3, which leaves 1/3 for the user. Each teammate's orders can be changed. They do not make up for a miss | The maintainer's choice |
| 17 | A run opens in the Twisted bow and Elite Void of the recorded team. Teammates set off on the first tick, as the user can, shoot on tick 4 and change to the Scythe set 2 to 4 ticks later | The maintainer's own raid, where the team set off a tick later |
| 18 | He faces whoever he last attacked, and the nearest player in the arena once they are gone from it. From a maze's teleport until he can be attacked again he faces the entrance and does not turn | The maintainer's account |
| 19 | The white light is full for 15 client cycles from the tick the runner is moved, and gone 45 later. Only the runner sees it | **Provisional.** The Wiki has the light and the message, not when they come |
| 20 | With Tick Eat Death Balls on, teammates stay on their corners, and one the ball is for eats as it lands. Off, everyone shares it | The maintainer's two ways to take a ball |
| 21 | A Phoenix necklace does not clear his orbs in the air | Not known whether they count as pending attacks (open question 5) |
| 22 | With a melee start the teammates run in with melee on | The maintainer's choice of openings; a ranged start is the default |
| 23 | A maze start opens with the team around him in melee, at the hitpoints that set off the first maze. The user can choose to always run or always follow; the others are then picked from at random | Maze practice, asked for by the maintainer |
