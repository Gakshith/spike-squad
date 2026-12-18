# Five players, fixed places, pick the server, 10% slower

Contract v1 for branch `five-players` (cut from `controls-v2`). It adds to `docs/controls-v2.md`; where the two differ, this file wins.
Only these three changes are in scope. Nothing else in the game changes.

## Owners

| Lane | Files it may edit |
|---|---|
| rules | `src/match.js`, `src/bot.js`, `tools/sim.mjs`, `docs/match-notes.md`, this file (interface section only) |
| play | `index.html`, `src/main.js`, `src/input.js`, `src/hud.js`, `src/ui.css`, `src/sound.js`, `src/net.js`, `docs/game-notes.md` |
| lead (orchestrator) | `src/characters.js` (`KINDS`), commits, merges |

No lane commits. The lead commits. Do not switch branches.

## 1. Five players

- Milo leaves. `ROSTER` and `KINDS` hold five: `ember`, `glace`, `mirage`, `boulder`, `wisp`. All three combos stay.
- Shape, the same for the whole match: two at the front, one in the middle, two at the back.
- Each character has `role`: `'front' | 'mid' | 'back'` and a fixed base place. There is no `pos` number that changes.
- Starting places (rules lane may tune the metres, not the shape): front left, front right near the net; middle player near the centre of the half; back left, back right deep.
- Default roles: front = `ember`, `boulder`; mid = `glace`; back = `mirage`, `wisp`. `createMatch({ roles })` may override per team (the future Team screen will use it).
- The middle player's job: goes to second touches to set for a front player, and covers balls that land in the middle of the court. Front players block; mid and back do not.
- Three pass choices (left / middle / right) and the gap rule stay as they are.

## 2. No rotation, the player picks who serves

- Nobody ever rotates. `rotate` events are gone.
- The same player keeps serving while that team keeps winning points.
- When a team wins the serve back (and at that team's first serve of the match) it may pick the server.
- Everyone serves once before anyone serves twice: a character that has served is `used` until all five of that team have served, then all become free again.
- The game picks first: the next unused character in a fixed order is already the server. If the person does nothing, the game works as before.
- To change the pick the person taps a teammate before starting the serve drag. Any unused character of the five may be picked.
- Picking is inside the existing 8 second serve limit. No extra time, no extra screen. Once the drag starts, or the serve is released, the pick is locked.
- The server walks to the serve place and runs back to their fixed place after the serve. Their place is empty until they arrive. That is the cost of the pick.
- Both sides see the pick (it is ordinary match state).
- All serves follow the same rules whoever serves. The green / red bar is unchanged.

### Interface

- `match.tapAs(team, charId, { at })` during that team's serve phase, while picking is open, with the id of an unused teammate: picks that character. Returns `'pick'`. An invalid or used id returns `'idle'` and changes nothing. (No new input function: a tap on a teammate already exists.)
- `match.view(team).serve`: `{ team, charId, canPick, options: [{ charId, used }] }` while a serve is waiting, else `null`. `canPick` is true only for the serving team while picking is open. `options` lists all five of the serving team in a stable order.
- Event `serverPick { team, charId, auto }` each time the server is set (auto = chosen by the game).
- `view.play` during a serve is still the server with `touch: 0`.
- Bots pick with the same call and the same rules.
- Added by the rules lane (additive, nothing above changes):
  - `view(team).serve.left`: real seconds left before the 8 s fault (8 until a server first stands ready; a new pick never resets it). Use it for the HUD clock.
  - `match.state.serve` = `view('player').serve`, like `state.play`. `match.state.pace` = the pace in use. `state.time` is match time (it runs at `pace` x real time).
  - `state.chars[].role` is `'front' | 'mid' | 'back'`; `pos` is gone. `createMatch({ roles })`: `{ [kind]: role }` for both teams, or `{ player: {...}, rival: {...} }`. Two of a role stand left then right in `ROSTER` order. Anything but two front, one mid, two back falls back to the default.
  - Order of `options` and of the game's own pick: back right, back left, middle, front right, front left.
  - `serverPick` comes once at the start of each new serve turn (`auto: true`) and on every accepted pick (`auto: false`); none while the same server keeps serving. A server counts as `used` from the serve's release (or a serve fault).
  - After a new pick the ball is handed to the new server in a short arc (`balls[0]` moves, it never teleports); the bar and `ask: 'serve'` come back once the new server stands at the serve place.

## 3. 10% slower

- One number: `T.pace = 0.9`. The whole match simulation runs at 0.9 of its present speed: ball flight, running, timers and timing windows all stretch by the same factor, so the feel and the balance stay the same, only calmer.
- The serve limit stays 8 real seconds. The point pause may stay as it is in real seconds.
- Menus, sounds' pitch and animations' own clips are not slowed by hand; they follow match time where they already do.
- `createMatch({ pace })` may override it (tests, later tuning).

## Done means

- `node tools/sim.mjs 6` prints rules ok and fair, with five per side, no rotation, and the serve order rule checked.
- A full match against the bot at 375x812 in the browser: five players per side in the 2-1-2 shape, tap a teammate to change the server, used servers shown dimmed, no errors in the console.
- Live play (two tabs) still ends with the same score on both sides, including a changed server pick.
