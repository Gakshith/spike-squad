# Match notes (controls v2 + five players)

What `src/match.js`, `src/bot.js` and `tools/sim.mjs` do, as built. The rules are in `docs/five-players.md`, then `docs/controls-v2.md`,
which win over `docs/module-contract.md`. Every tuning number is in `T` at the top of `src/match.js`, every bot number in `LEVELS` in `src/bot.js`.

**All balance here is measured with bots playing through the same view and inputs as a person. No person has played it yet.**

## Run it

```bash
node tools/sim.mjs                         # every test, 40 matches each (persons: 80), in parallel: about 2 minutes on a quiet machine
node tools/sim.mjs 60 --only casual:casual
node tools/sim.mjs 40 --set dash=0.8,react=0.35   # try numbers without editing them
node tools/sim.mjs --only casual:casual --trace 7 # every event of one match
```

Exit code 1 on any broken rule or missed target. Checked from events, views and positions, not from the match's own counters:
at most three touches, no double touch, every pass and spike was released by a person (nothing automatic), a drop only without a release,
every spike lands exactly where it was aimed (within 5 cm), no point ever from a ball out, charge = touch (4 only with a perfect set),
choices (at most three, one per slot, never the hitter, a rival or a frozen teammate, none on touch 3), the other side never sees what was queued,
time to choose (touch 1 at least `T.minReceive` after a ball comes over, touches 2 and 3 at least 1.4 s), teammates keep the gap,
receivers are never frozen, score, no slow motion, powers off means no power, no teleporting, everybody moves in a long rally,
a bot is never offered a save, same seed = same match at 30 and 60 fps, junk input changes nothing, fair between equals, rally length and match time.
Five players: five a side in 2-1-2 with the roles asked for, no `rotate` event and no role ever changes, the serve order (the game's pick is the
first one unused; nobody serves a second turn before all five served one), `serverPick` and an accepted `tapAs` pick only while that side may pick,
`view.serve` (server, `canPick` per side, five options in a stable order, `used`, `left`), match time = pace x real time,
the serve limit is 8 real seconds at pace 0.9, 1 and 0.5, with or without a pick, and a pick after the release is refused.

## Five players (2026-12-18)

- **Shape.** `PLACES` in `src/match.js`, metres in the team's own view: front left/right (-2.4 / 2.4, 2.0 from the net), middle (0, 4.6),
  back left/right (-2.6 / 2.6, 7.0). Default `ROLES`: front `ember`, `boulder`; mid `glace`; back `mirage`, `wisp`.
  `createMatch({ roles })` takes `{ [kind]: role }` or `{ player, rival }`; two of a role stand left then right in `ROSTER` order; a wrong shape falls back
  to the default. `chars[].role`; `pos` is gone. Nobody rotates.
- **Jobs.** `T.hold` says where players without the ball stand, by role: receiving a serve (front 3, mid 4.8, back 6.6), covering while we have it
  (3.2, 4.4, 5.6), defending while they build (front at the net 1.15 to block, mid in the middle 4.3 following their hitter a little, back 6.6 deep).
  The middle player steps aside for a front teammate still running back to the net through the middle.
  Only front players block, and only from within 3.6 m of the net (`T.block.near`); a block counts only with the body within 1.5 m of it (`T.block.depth`).
- **Setter.** Pass choices are scored by `T.lean`: on touch 1 the middle player is the top choice (spot 2.6 m from the net in the middle), then the
  fronts; on touch 2 the fronts. So a normal first pass shows front left / middle / front right as `left` / `mid` / `right`. The person still picks.
- **Serving.** No rotation. A side that wins the serve back (or serves first) gets a new serve turn: the game picks the first unused character in the
  order back right, back left, middle, front right, front left (`serverPick`, `auto: true`), and `view.serve.canPick` is true for that side until the serve
  is released. `tapAs(team, charId)` on an unused teammate then picks them (`'pick'`, `serverPick` `auto: false`); anything else is `'idle'`.
  The same server keeps serving while the side wins (no event, no pick). A server is `used` from the release (or a serve fault); when all five are used
  they all become free at that side's next new turn. A new server walks to the serve place (the ball is handed over in a short arc); the bar comes back
  when they stand there. The 8 s limit runs from the first time a server stood ready and never restarts. After the serve the server runs back to their
  own place at running speed.
- **Pace.** `T.pace = 0.9` (`createMatch({ pace })` overrides, 0.25 to 2): each fixed step of `T.step` real seconds advances match time by
  `T.step x pace`. Everything inside the match (flights, running, timers, windows, the serve bar) is 10 % slower; `state.time` is match time.
  The serve limit (8 s) and the point pause (0.9 s) stay real seconds. Bots and the sim's persons react in real seconds (`api.pace`), like a person.
  All times in this file and in `T` are match seconds unless they say real.

## How it plays

- **Receiving is automatic.** When a ball comes over, the teammate with the most time to spare is sent (`receive` event) and their play starts:
  the person can aim from that moment. The receiver waits `T.react` (0.54 s), then runs at `T.dash` (0.9) times their speed.
  Nobody who cannot make it runs; the ball lands. The last toucher is never sent (no double touch, also after a block).
- **One reach rule** decides receiving and the `open` spots. Nothing draws `open` (the owner removed the glow), so no bot reads it either:
  bots aim only from where the rivals stand, as a person does.
- **`open`** is worked out the way the hit will meet the defence: each defender from where it will be standing at the hit (it walks to its place until
  then, it cannot know where the spike goes), with only the flight to reach the spot, the hitter's own power included. A spot counts only if every
  defender misses it by `T.open.margin` (0.25 s). Read a second before the hit it is right about 3 times in 4; at the hit, exactly.
- **Aim.** `resolveAim` is pure and exported. Past the net by `AIM.over`: a spike to that spot, clamped `AIM.inset` inside the lines.
  Otherwise the nearest choice, with a sticky lock. On touch 3, or with no choice, a short drag is a spike straight ahead to mid court.
  A drag shorter than `AIM.dead` returns `null` and cancels nothing that was already queued.
- **Release** as often as you like; the last one before contact counts. A spike moves the contact up to spike height (about 0.12 s earlier).
- **No release by contact:** `drop` event, the hitter plays `miss`, the ball falls, `point` with reason `drop`.
- **Choices.** Up to three teammates (never the hitter or a frozen one): front row first, then the closest to their passing spot, a combo partner
  a little higher. Sorted left to right in the team's own view: `left`, `mid`, `right` (two choices: `left`, `right`; one: `mid`).
  Their spot: front row 1.6 m from the net on their lane, back row 4 m. A spot a teammate cannot reach in time moves toward them.
  While we have the ball, the choices wait at their spots; everybody else covers. Teammates off the ball keep `T.gap` (1.6 m), also in motion: the gap rule moves them firmly but never faster than
  `T.gapPush` (4 m/s), so it never looks like a jump. They are under 1.5 m apart in about 0.03 % of moments (two runners chasing the two balls of a
  Split, a quake shove, a hitter landing among teammates). A double block is the one planned exception: the two blockers jump 0.85 m apart.
- **Charge and speed.** A spike flies `T.charge[charge]` seconds for 9 m (1.5, 1.3, 1.05, 1.0 for charge 1 to 4), longer when the net needs it,
  and never reaches its first touch sooner than `T.minReceive` (1.0 s). Powers change the speed on top.
- **Perfect set:** three touches, and the releases on touches 2 and 3 each came at least `T.perfect.early` (0.7 s) before contact. `view.play.perfect`
  says whether it is still possible. The `perfectSet` event comes just before the spike's `contact`.
- **Passes** reach the next contact 1.42 s (touch 1) and 1.4 s (touch 2) after the touch, so touches 2 and 3 always give at least 1.4 s to choose.
- **No luck.** No scatter and no net noise in play: every spike and serve lands on its spot. Block rebounds are fixed too (straight back 2.6 m
  past the net, or up on the blocker's side 4.6 m back). Only a Split fake uses the seed, for where the fake flies.
- **Serve.** The bar is the only bar left: the release stops the marker (green fast and deep, white middle, red slow and short), the drag gives the
  direction, the landing spot is clamped inside. Nobody serving 8 s after the bar starts is a fault: `drop` with `touch: 0`, point to the other side.
- **Block: tap anywhere** while the other side has a play: the front-row player closest to their hitter jumps, a neighbour joins. A tap sent
  before their spike that arrives after it still blocks if the ball has not crossed the net yet.
- **Epic save:** offered to a side with no bot when a ball will land inside, nobody was sent, someone is within 3.4 m, and 0.6 s or less is left
  (cooldown 90 s, so about four a match). No slow motion. A tap dives; the dive is touch 1 and pops the ball to the teammate nearest the middle, whose play starts.
  A save too late to make (faster than 14 m/s) is refused.
- **Split (Mirage, Phantom Twins).** A second teammate runs to the other ball. If the play's ball is the fake, when it pops the other runner takes over
  and keeps what the person chose (the same spike spot, or the pass to the same slot).
- **Lag.** `at` decides the serve marker, the block jump and whether a release was for this touch. A side's lag is learned from `at`; balls and passes
  to that side fly that much longer so the choice has the normal time on its own screen, but reach is judged as without the lag (it is time to choose,
  not to run).

## The contract's open points, as built

- `view(team).serve` while a serve waits: `{ team, charId, canPick, options: [{ charId, used }], left }`, else null; `left` is real seconds to the fault.
  `state.serve` is the player side's. `state.pace` is the pace in use.
- During a serve, `view.play` is the server with `touch: 0`, `charge: 0`, `choices: []`, `contactIn: null`. So `resolveAim(view.play, v)` gives `{ kind: 'serve' }`.
- For the other side's play, `queued` is null and `choices` and `open` are empty, and `contactIn` counts to their spike height whatever they queued.
- `status` is `'next'` only on your own side.
- `tapAs(team, charId)`: a teammate who is a choice = pass. Anything else falls through to save, then block, else `idle`.
- The tutorial rival (`'tutor'`): three touches, never blocks, no powers, its spikes go to where a character stands to receive.
  For the three lessons: `match.tutor({ to: charId })` sends its next ball to that character (where that role stands to receive: `T.tutor.home`),
  `match.tutor({ spike: true })` makes it spike straight on into a blocker's hands until `spike: false` ("Tap to block!"),
  `match.tutor({ save: true })` sends its next ball to a gap nobody reaches, with the save cooldown ignored.

## Numbers, five players (2026-12-18)

`node tools/sim.mjs 40`, 910 matches, every rule check and target passing. Match time in **real** seconds (match seconds are 0.9 of it);
the match-time target of 2 to 3 minutes is 133 to 200 real seconds at pace 0.9. Over the net per rally counts the serve.

| Test | Player side's share of points | Match (real s) | Over the net per rally: mean, median, 90th pct | Drops, blocks, saves, server picks per match |
| --- | --- | --- | --- | --- |
| script v script | 49.1 % | 182 | 3.37, 3, 6 | 0.6, 3.4, 0, 2.3 |
| script v normal (the rival on phones) | 46.5 % | 164 | 3.30, 3, 5 | 0.5, 2.3, 0, 1.8 |
| driver v normal (the play lane's test player) | 72.2 % | 134 | 3.48, 3, 6 | 0.2, 3.1, 1.3, 2.5 |
| driver v driver (shown, not a target) | 46.2 % | 134 | 2.77, 2, 4 | 0.0, 0.0, 2.0, 5.0 |
| casual v casual | 47.8 % | 168 | 3.14, 3, 5 | 0.4, 2.8, 0, 1.8 |
| good v good | 48.7 % | 158 | 3.06, 3, 5 | 0.2, 4.2, 0, 2.9 |
| two persons, no lag | 46.7 % | 181 | 3.55, 3, 6 | 0.6, 2.8, 3.8, 1.9 |
| two persons, guest 0.1 s late | 49.0 % | 189 | 3.57, 3, 6 | 0.4, 2.4, 3.9, 2.4 |
| two persons, guest 0.25 s late | 50.5 % | 189 | 3.55, 3, 6 | 0.4, 1.9, 3.9, 2.1 |
| two persons, host 0.25 s late | 49.1 % | 195 | 3.56, 3, 6 | 0.5, 2.5, 4.0, 2.3 |
| two persons, a side handed to a bot and back 19 times a match | 49.7 % | 184 | 3.55, 3, 6 | 1.1, 2.9, 3.5, 2.4 |
| casual v normal | 53.4 % | 167 | 3.26, 3, 5 | 0.5, 2.9, 0, 2.1 |
| casual v easy | 57.0 % | 154 | 2.92, 3, 4 | 1.5, 1.7, 0, 1.9 |
| good v hard | 44.8 % | 165 | 3.13, 3, 5 | 0.2, 4.6, 0, 2.7 |
| first match, powers off | 50.5 % | 202 | 3.98, 3, 7 | 0.7, 4.0, 0, 2.4 |
| other roles (Team screen) | 43.5 % (10 matches) | 162 | 3.02, 3, 5 | 0.4, 2.0, 0, 1.7 |
| v the tutorial rival | 97.2 % | 150 | 4.47, 3, 7 | |

Against six players (below), in match time: rallies are a little shorter (script v normal 3.81 to 3.30, script v script 3.63 to 3.37, good v good
3.05 to 3.06): five defenders leave more floor nobody reaches. Fairness is unchanged (equal pairs 47 to 51 %), and a new person against `normal`
keeps 46.5 % of points (46 to 49 % before). Blocks fell by about a third (two front blockers, not three). Perfect sets went up for
quick players (script 15 to 19 a match), because bots now react in real seconds and the match is slower. No `T` number was retuned for five players:
tuning stays frozen (lead, 2026-12-17). The only structural fixes: a front player far from the net cannot block, and the middle player steps aside
for a front teammate running back to the net (without it, teammates were under 1.5 m apart 3 times as often). No serve faults in any test.

## Numbers, six players, before (2026-12-17)

`node tools/sim.mjs`, 900 matches, every rule check and target passing.
- **Driver** is the play lane's in-page test player as it describes itself: it spikes at `view.play.open` in turn (a person never sees it),
  else at fixed mid-court spots, cycles the spike touch 1, 2, 3 and the pass slot per rally. It is held to rally length only: it reads hidden
  information, so it beats `normal`, and against itself both sides run the same cycle in lockstep, so the score shows which side the cycle favours.
- **Script** plays like the play lane's in-page player (`docs/game-notes.md`): reacts 0.25 to 0.5 s after a play starts, drags 150 ms,
  passes to any choice, and spikes somewhere over the net without looking for a gap. A new person, roughly.
- **Persons** are bots outside the match, acting only through `view`, `releaseAs` and `tapAs`, seeing everything that many seconds late.
  Only people are offered epic saves, so person matches run a little longer.
- Bot aim, by level: `look` = how many places it weighs up (1 = picks somewhere), `aimSd` = metres it misses by. easy 1 / 1.2, normal 1 / 0.6,
  casual 2 / 0.9, good and hard 3 / 0.6.

| Test | Player side's share of points | Match | Over the net per rally (serve counted) | Drops, blocks, saves per match |
| --- | --- | --- | --- | --- |
| script v script | 48.8 % | 169 s | 3.63 | 0.5, 4.9, 0 |
| script v normal (the rival on phones) | 49.1 % | 175 s | 3.81 | 0.3, 5.4, 0 |
| driver v normal (the play lane's test player) | 65.4 % | 129 s | 3.40 | 0.6, 4.9, 1.5 |
| driver v driver | 30.0 % | 98 s | 3.50 | 0.0, 1.0, 2.0 |
| casual v casual | 48.8 % | 151 s | 3.23 | 0.5, 4.5, 0 |
| good v good | 49.7 % | 143 s | 3.05 | 0.1, 4.8, 0 |
| two persons, no lag | 53.0 % | 176 s | 3.85 | 0.4, 3.6, 4.0 |
| two persons, guest 0.1 s late | 50.9 % | 182 s | 3.80 | 0.4, 3.9, 4.1 |
| two persons, guest 0.25 s late | 52.2 % | 192 s | 3.81 | 0.4, 3.6, 4.3 |
| two persons, host 0.25 s late | 49.0 % | 188 s | 3.81 | 0.4, 3.6, 4.1 |
| two persons, a side handed to a bot and back 17 times a match | 51.6 % | 163 s | 3.56 | 1.4, 3.6, 3.6 |
| casual v normal | 55.1 % | 165 s | 3.63 | 0.3, 4.8, 0 |
| casual v easy | 65.6 % | 138 s | 3.15 | 1.6, 2.8, 0 |
| first match, powers off | 49.6 % | 156 s | 3.41 | 0.4, 4.0, 0 |
| v the tutorial rival | 100 % | 118 s | 4.00 | |

- Time to choose: touch 1 at least 1.00 s (middle 1.37 s), touches 2 and 3 at least 1.40 s; more for a lagged side.
- Points: about 96 % a ball nobody reached, 3 to 5 % drops. None from a ball out, none from the net.
- Rally length now depends on aim: sharp aim (good) 3.05 balls over the net, rough aim (script) 3.6 to 3.8. Both inside the target of 3 to 5.
- With lag, matches run 182 to 192 s: every flight to the lagged side is longer by the lag.

### Why the play lane saw 53-touch rallies (fixed 2026-12-17)

The earlier sim had bots that hit `view.play.open` and otherwise compared 12 places for the widest gap. A person sees no open floor
(the glow was removed) and aims roughly, so the sim measured far sharper aim than people have. With rough aim the old tuning gave
5.2 balls over the net per rally and 4-minute matches, and the old `normal` rival won 2 of 3 points against it. Fixes: bots aim like people,
`normal` aims like a new person, reach is lower (`T.react` 0.42 to 0.54 s, charge 3 a little faster), passes and pauses are as short as the
contract allows, and the sim now plays the script pairing and fails if it misses the targets or if a new person wins under 42 % against `normal`.

The driver itself aims at `open`. It got long rallies because `open` was nearly always empty when it read it (10 spikes in 272): `open` let each
defender run toward the spot all the way from now to the hit, so a second before the hit everything looked reachable, and the driver fell back to
fixed mid-court spots where the back row stands. `open` now uses where defenders will stand at the hit (see above): the driver finds open floor on
most spikes and plays 3.4 balls over the net per rally. Two drivers that always hit mid court would still rally for ever; so would two people.

## Known weak points

- **Five players, from bots only.** The middle player as setter is a scoring preference in `T.lean`, not a rule: a person can still pass
  anywhere. Whether kids read "front left / middle / front right" as the three choices needs the owner's phone test.
- **The server's empty place.** A picked front player serves from the back line and runs home at running speed (about 3 s); a quick attack
  into that empty front place is the price of the pick, as the contract wants. Not measured separately.
- **`driver v driver`** (both sides hitting hidden `open` floor) rallies 2.8 times over the net, under the old target of 3: with five defenders
  open floor exists on most spikes. People never see `open`; the person-like tests stay at 3.1 to 3.6.

- **Long rallies happen.** The play lane's second script (no `open`; spikes left, middle or right, 3.5 or 6.5 m deep, in turn, fast releases)
  over 40 matches against `normal`: 45.1 % of points, 192 s a match, 4.56 balls over the net per rally (median 4, 90th percentile 8, longest 20).
  The tail is two sides hitting spots a defender covers. Lowering everyone's reach would cut it but push good players under 3. Not built,
  and not to be built unless the owner chooses it after playing on his phone (lead, 2026-12-17): "rally heat", each spike after the fourth
  crossing of a rally a little faster.
- **Tuning stops here (lead, 2026-12-17).** The next numbers should come from the owner playing on a phone, not from bots.

- Bots only. A person's thumb is slower and less steady than `casual`; drops will be the first thing to watch in the friends test.
- Rally length depends mostly on `T.react`, `T.dash`, how well people aim, and the save cooldown (person matches only). Real thumbs may aim
  better or worse than the script; the friends test decides `T.react`. The receiver standing still for 0.54 s before running is visible; if it looks lazy,
  trade some of it for a lower `dash`.
- A perfect set needs both releases in the first half of a 1.4 s pass: quick players (the script) make about 15 a match, slow ones under 1.
- The epic save is offered only to people (a bot never gets one), so person v bot results lean toward the person.
- `src/tutorial.js` still uses the old inputs; the feel lane rewrites it for the three lessons.
