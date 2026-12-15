# Match notes

What `src/match.js`, `src/bot.js` and `tools/sim.mjs` do, as built. The rules themselves are in
`docs/module-contract.md`. Every tuning number is in `T` at the top of `src/match.js`; every bot number is in `LEVELS`
at the top of `src/bot.js`.

**All balance here is measured with bots only. No person has been timed yet.** The bots' reaction times and mistakes are guesses.

## Run it

```bash
node tools/sim.mjs                       # 60 matches for each of 6 pairings, two players, random input: a few minutes
node tools/sim.mjs 200 --only casual:normal
node tools/sim.mjs 200 --strategies      # one fixed habit all match long: is each choice worth it?
node tools/sim.mjs 60 --only casual:normal --set dash=1.2,fly.green=1.1   # try a number without editing it
node tools/sim.mjs 100 --two             # only the two player part
node tools/sim.mjs --only casual:normal --trace 7                         # print every event of one match
```

It exits with code 1 if a rule breaks. Rules are checked from events and positions, not from the match's own counters:
at most 3 touches, no double touch, server in position 1, rotation order, score, one real ball, contact distance and height,
power and combo events only with their attack, everybody moves in every rally over 5 s (nobody still for 3 s, frozen
characters excepted), no teleporting, matches end, same seed = same match at 30 and 60 fps.

## How it works

- **Clock.** Fixed steps of 1/120 s inside `step(dt)`. Slow motion scales the simulation, so `state.time` runs slower than real time then.
- **Flight.** Every flight is a parabola with its arrival time chosen first. Passes use real gravity. Attacks use as little arc as they
  can while clearing the net, and gravity is solved for each shot (5 to 22 m/s²). A shot that would need more takes longer instead.
- **Contacts.** Dig 0.8, set 2.15, spike 2.9, serve 2.5. On touch 2 and 3 a swipe moves the contact up to 2.9, about 0.12 s earlier than a set.
- **Reach.** A pick is accepted if the character can get within `reach` of the ball in time. An accepted pick always makes the contact.
  The risk is in the pass: a dig of a green attack lands up to a metre or two off target.
- **Passes** are always reachable: the spot moves toward a teammate who is too far away.
- **Landing.** The swipe gives the line. Depth comes from the bar: green 7.5 m past the net, white 6.8, red 4.8, shorter if the line would leave the court.
  Scatter then moves it, so aiming near a line with a poor bar goes out. Nothing warns the player that a rival ball is going out, except its landing spot.
- **Net.** Low shots hit the net and the point is over. A few clip the tape and drop over.
- **Out of position** = defenders 1.5 m from their places on average, or one of them frozen. It adds 0.07 to the green part.
- **Block.** Hands are at the top 0.32 s after the tap. Within 0.13 s of the ball crossing (less for green and Milo) it goes straight back;
  within 0.29 s it is slowed and stays playable. High balls (Ice, lobs) go over the block. Serves and soft balls cannot be blocked.
- **Epic save.** Starts 0.42 s before landing. Cooldown 40 s for each side. People only: a bot rival has none. It needs a character within 3.4 m.
- **Start order** puts combo partners two places apart, so three of the six rotations have one combo pair in front and three have none.

### Choices the contract leaves open

- Attack on touch 1 is a low bump at 0.8 in mode `dig`, not a jump.
- Touch 3 without a swipe: event kind `attack`, `power: null`, mode `set`, no power.
- After your attack is blocked back, the attacker may not touch next (strict "never twice in a row"). `tap` gives `far`, event reason `twice`.
- A second swipe changes the aim only. A tap after a swipe makes it a pass and frees the bar.
- Player who never serves: a plain serve goes after 8 s.
- `balls[].landing` is null for passes and while a Vanish ball is hidden.
- `point.reason` is never `touches`: the third touch always goes over.

## Bots

They use the same `tap` and `swipe` as a person. They react late, sometimes not at all, pick a worse character, mistime the bar
and the jump, and misjudge balls going out. They do not read the other side's queued action. They do know the exact landing spot,
also of a hidden ball (with a small delay), and do not know which Split ball is real. `normal` and `hard` learn how often you attack on touch 2
and block it more (`read`).

Rival: `easy`, `normal`, `hard`. Player side: `casual`, `good`, `taps` (never swipes in a rally). Any object shaped like a level works too.

## Two players

`view`, `tapAs`, `swipeAs` and `setBot` are in the contract. How lag is handled:

- **`at`** (the `state.time` on the sender's screen) decides where the bar marker was, when a block jump started and whether a pick was still in reach. At most 0.35 s back.
- **What the input was for.** A block tap that arrives after the hit still blocks if the ball has not crossed the net. An input meant for a touch that is over
  gives `idle`; it never becomes a red on the next touch. An epic save swiped in time counts even if it arrives just after the window.
- **Lead.** Judging inputs in the past is not enough: many arrive after the contact. So the match learns each side's lag from its `at` values
  and gives that side that much longer: balls and passes to it fly longer, its bar ends earlier, its save window is longer. On its own late screen
  the timing looks normal. Without `at` the lead is 0, so single player and the host are untouched.
- **`view(team)`** hides what the other side has queued. `state.play` does not (unchanged from v2).
- **`createMatch({ score: { player, rival }, serving })`** goes on from a score (kept below `firstTo`) and sets who serves first. Both are optional.
- **`setBot`** keeps what was queued and resets the learned lag of that side.

Single player is unchanged: events and full state of 60 matches (five pairings, two of them with scripted input) give the same hash as the published version.

Scripted people, equal skill, acting only through `tapAs` and `swipeAs` on what they see `delay` seconds late. 200 matches each, give or take 7 points on wins:

| Delay host / guest | Host wins | Host's share of points | Green, host / guest | Match |
| --- | --- | --- | --- | --- |
| 0 / 0 s | 46 % | 49.3 % | 59 / 59 % | 263 s |
| 0 / 0.1 s | 42 % | 47.3 % | 59 / 59 % | 258 s |
| 0 / 0.25 s | 53 % | 51.9 % | 58 / 60 % | 273 s |
| 0.25 / 0 s | 48 % | 48.5 % | 60 / 59 % | 279 s |
| 0 / 0 s, sides handed to a bot and back 24 times a match | 56 % | 51.1 % | 60 / 58 % | 234 s |

Before the lead was added, a guest with 0.25 s won 14 % of matches. The sim fails if a share of points leaves 44 to 56 %.

Limits: the two people are scripts with the same average skill, with a constant delay and no lost or jittery messages.
Real networks were not tested here. With 0.25 s of delay about one in six chosen passes on touch 1 comes too late and goes to the suggested teammate instead.
Two equal players have long matches, over 4 minutes.

## Tutorial rival

`rivalBot: 'tutor'` uses three touches and sends soft balls (about 2.2 s) to where a character stands. It never blocks, uses no powers, and never hits the net or out.
It cannot return everything: a hard spike into a gap still wins the point. Numbers are in `T.tutor`.

`match.tutor({ ... })` returns `true` if the rival is a tutor, `false` otherwise:

- `spike: true` makes it spike on touch 3: slow (1.6 s), straight on, no power. **It stays on until `spike: false`.** The swipe comes about 0.35 s before the hit,
  so `state.play.queued` is `'attack'` in time. A block tapped 0.16 s before the hit touched the ball 431 of 433 times; tapped 0.30 s before, 184 of 236.
- `to: charId` sends its next ball over the net (serve or attack) to that character. Once.
- `save: true` sends its next ball to the widest gap, about 2.4 m from anyone, and no character can be picked for it. The save cooldown is ignored. Once.

## Numbers (2026-12-15)

100 matches per pairing, 623 in all with the input tests, no broken rule.

| Player v rival | Player wins | Match | Rally | Over the net per rally | Touches 1 / 2 / 3 | Blocks | Saves offered |
| --- | --- | --- | --- | --- | --- | --- | --- |
| casual v easy | 99 % | 123 s | 8.7 s | 3.0 | 9 / 19 / 72 % | 2.2 | 1.5 |
| casual v normal | 58 % | 185 s | 11.9 s | 3.9 | 10 / 24 / 66 % | 6.0 | 2.8 |
| casual v hard | 9 % | 171 s | 13.9 s | 4.6 | 11 / 25 / 64 % | 7.4 | 3.0 |
| good v normal | 100 % | 147 s | 13.0 s | 4.3 | 12 / 24 / 64 % | 6.7 | 1.6 |
| good v hard | 73 % | 258 s | 19.6 s | 6.4 | 12 / 28 / 60 % | 14.8 | 3.2 |
| taps only v easy | 36 % | 200 s | 13.8 s | 4.0 | 4 / 9 / 87 % | 1.4 | 2.5 |

Blocks and saves are per match. Points, casual v normal: 96 % landed in, 3 % net, 1 % out. Bar: 58 % green, 39 % white, 4 % red.

Fixed habits, casual skill v normal, 200 matches each (give or take 7 points):

| Habit | Wins |
| --- | --- |
| mixes everything | 53 % |
| always attacks on touch 1 | 33 % |
| always on touch 2 | 50 % |
| always on touch 3 | 56 % |
| attacks early only when the rival is open | 58 % |
| touch 3, combos only | 59 % |
| never plays a combo | 57 % |
| never blocks | 44 % |
| never uses the epic save | 29 % |

Share of rallies won after each attack, casual v normal: phantom 67 %, meteor 62, steam 61, clean 60, twin 57, fire 54, heavy 52, ghost 52, ice 51.
These shares are biased (bots choose when to attack); the habits table is the fair test.

Time to decide, with contact as the deadline: about 1.3 s on touches 2 and 3. Rival ball over the net to first touch: 1.5 s typical, 0.85 s for the fastest 5 %.

## Known weak points

- Touch 1 attacks are a surprise weapon only. As a plan they lose.
- Combos are worth little: the gain in the table is inside the noise.
- The epic save is strong (29 % without it) and a bot rival has none, so it carries the casual win rate.
- The steps between levels are steep: `good` never lost to `normal`, `casual` wins 99 % against `easy`. Real players will fall in between;
  one more level may be needed.
- A player who only taps wins 36 % against `easy`.
- Only 1 to 3 % of points are out balls, so letting one go is a rare decision. Bots aim safely; people may not.
- A fire or steam ball gives a slow thumb too little time. That is meant as the reward for green, but it is the first thing to check with a person
  (`T.fly.green`, `T.power.ember.fly`).
