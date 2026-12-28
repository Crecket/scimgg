# Sotetseg policy

What the simulator chooses where the [facts](./sotetseg-facts-spec.md) have no answer. This is a first version: 100 recorded rooms are being collected to replace the provisional choices.

| # | Choice | Why |
| --- | --- | --- |
| 1 | The room's 4-tick clock starts anywhere in its cycle, by the run's seed, and is shown as an instance timer | The room is older than the fight, and the recorded rooms do not show the clock |
| 2 | A maze ends for everyone when the runner steps into the portal, or dies | How long it lasts for the others afterwards is not known |
| 3 | A run starts with two melee teammates, until the player changes that | It is a team fight, and a trio is the most common size |
| 4 | What an orb splits into lands 6 ticks later at every distance | **Provisional.** The recorded rooms put it at 6 or 7 |
| 5 | An orb rolls accuracy against the player's defence, but turns prayers off whenever it is not blocked | **Provisional** |
| 6 | The ball does 80, 121, 141, 165 and 188 in all, for one to five players alive | **Provisional.** The two ends for teams are the Wiki's |
| 7 | The ball's hit is worked out the tick before it lands, so food on the landing tick is a tick eat | The Wiki says it can be tick eaten. The exact tick is not known |
| 8 | Orbs and a ball in the air vanish when a maze starts | They do no damage in the maze |
| 9 | A wrong tile hurts everyone within one tile of the player on it | **Provisional.** The Wiki says nearby |
| 10 | The tornado does 40 to 60 to whoever it catches and everyone within one tile | **Provisional.** The guides only say it is huge |
| 11 | Teammates run the maze from what they can see. A runner knows the path. The others know only the tiles that have glowed, and fill in the ones between from the maze's rule | A teammate should not know more than a player would |
| 12 | A runner waits on the third row for 4 ticks. The others leave the third row once the runner is four rows ahead, on the tick right after the room looked for the tornado | It is how teams run it, and it keeps them ahead of the tornado |
| 13 | He is not offered in the lobby yet. `/sotetseg` opens the fight | He is not calibrated |
| 14 | Teammates stand on his corners: 12, 38, then 13, 43, then 18, 42, and a fourth on 15, 37 in front of his head. 17, 37 is left for the user, or 18, 38 in a team of five. A teammate whose tile the user stands on or beside takes that one instead | The user's own positions. With five it leaves more room between players, so the bounces are easier to read |
| 15 | Orbs, the ball and melee are his attacks, so the Elysian spirit shield and recoil count. Wrong tiles, the tornado and the Shadow Realm are not | The first three come from him, the others from the room |
| 16 | Teammates do not use special attacks, so there are no 12, 13 and 23 roles | Left out of the first version |
