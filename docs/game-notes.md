# Game lane notes

What `index.html`, `src/main.js`, `src/ui.css` and `src/stubs/*` do, as built. Every tuning
number lives in the `T` object at the top of `src/main.js`; the values below are copied from it.

## Running

Serve the folder over http (ES modules), for example `python3 -m http.server 5313`, then open:

| URL | What it does |
| --- | --- |
| `index.html` | Real `src/arena.js` + `src/characters.js`. If either fails to import, falls back to the stubs with a `console.warn`. |
| `index.html?stub=1` | Stub modules from `src/stubs/` (plain primitives). |
| `&auto=1` | A bot plays your side too. Starts by itself and restarts 2.4 s after each match. |
| `&skill=good\|pro\|bad` | Which bot profile plays your side in auto mode (default `good`). |
| `&speed=N` | Test only: N fixed 1/60 s simulation steps per frame (1–120). |
| `&matches=N` | Auto mode: stop on the end screen after N matches. |
| `&mute=1` | Never create audio. |

Auto mode writes one line per match into `<pre id="debuglog">` (score, touches, longest rally,
and why each point ended). `window.__spike` exposes state for headless checks.

## Rules as built

- **Teams.** Player `z > 0`, rival `z < 0`, one of each kind. Player homes: Boulder (-2.5, 2.4),
  Ember (2.5, 2.4), Mirage (0, 4.4), Glace (-3, 6.3), Wisp (3, 6.3). Rival mirrors z.
- **Shot.** From the hitter to a landing spot in the other half. Horizontal motion is linear in
  time. Height is `y0 + (0.28 - y0)·u + 4H·u(1-u)` with `u = t/flight`. H is the larger of the
  power's own arc and the arc needed for the ball centre to pass 2.58 over the net (net top 2.0 +
  ball radius 0.28 + 0.3 clearance). The landing marker fills with `u`.
- **One touch per side.** The chosen hero runs to a point at 0.9 × reach from the landing spot
  and strikes when the ball is 0.14 s (`contactLead`) from landing and they are within reach + 0.06.
  A point is scored only when a real ball lands. Nobody hits out.
- **Can reach** = not resting, not frozen, and `max(0, distance to spot - reach) <= speed × (flight - t - contactLead)`.
- **Picking.** While a ball is coming to your half, tap a hero on the court (raycast against
  `hitMesh`, with a forgiving fallback to the nearest hero within 1.4 of the tapped ground point)
  or their card. Unreachable shows "Too far", resting shows "Resting" or "Frozen", and nothing is
  sent, so you can pick again while the clock runs. Tapping another reachable hero re-assigns the
  ball and the first one walks home. With two Split balls: a tap sends the hero to the open ball
  they reach most easily; tapping the same hero again switches them to the other ball.
- **Rest.** A hit sets the hitter's rest to their `cd` (Boulder 2, others 1). Each later touch by
  the same team takes one off every resting teammate. The serve counts as a touch. Rest and
  freezing clear when a point ends. After hitting, heroes walk home at 0.75 × speed. Running to a
  ball is at full speed.
- **Powers** (every hit and serve uses the hitter's power):

| Hero | Power | Flight | Arc H | Effect |
| --- | --- | --- | --- | --- |
| Ember | Fireball | 1.0 s | 0.25 (net clearance decides) | low, flat |
| Glace | Ice Ball | 2.4 s | 5.0 | whoever returns it is frozen: rest 3 touches, stays where they hit |
| Mirage | Split | 1.9 s | 2.6 | two balls, spots ≥ 3.5 apart, real one random; fake pops at 70 % |
| Boulder | Quake Slam | 1.35 s | 3.2 | at the hit: shockwave at the landing spot, every rival within 3.2 is shoved out to 3.2 in 0.28 s (clamped to their half) |
| Wisp | Vanish | 1.75 s | 2.4 | ball, shadow and marker hidden from 15 % to 60 % of the flight |

- **Aim (automatic).** 13 × 10 grid over x ∈ [-3.9, 3.9], |z| ∈ [1.0, 7.3], jittered ±0.15. For
  each spot: *window* = flight − contactLead − time the fastest free receiver needs (for Boulder,
  measured from the shoved positions). A minimum window wMin is drawn per shot, and the aimer
  takes the spot with the smallest window ≥ wMin, plus Gaussian-ish noise (0.16 s). If no spot
  qualifies it takes the easiest one. With a small chance it goes for the hardest spot (an ace
  attempt). Aimed at you: wMin 0.62–1.15 s, ace 4 %. Your shots at the rival: wMin 0.5–1.05 s, ace 5 %.
  Split picks its second spot the same way among spots ≥ 3.5 from the first.
- **Serve.** The winner of the last point serves; you serve first. You serve by tapping any hero.
  The bot serves after 0.9–1.4 s with a random hero. Serve height 2.3.
- **Match.** First to 7. Point pause 1.9 s (heroes cheer or look sad for 1.5 s), then the next serve
  with everyone snapped home.

## Bot

Per incoming shot: rolls a no-react chance (4 %, or 14 % against Fireball and Vanish). If it
fails, the ball lands. Otherwise it taps after 0.37–0.64 s (+0.15 s against Vanish). It picks the
reachable hero with the most slack 75 % of the time, otherwise a random reachable one. Against
Split it guesses one ball at random, and if that one pops it re-picks for the real ball after
0.25–0.45 s if anyone can still reach. It never covers both Split balls; a human can.

Test profiles for your side in auto mode:

| Profile | React | No-react (fast) | Picks | Split |
| --- | --- | --- | --- | --- |
| `good` | 0.6–0.95 s | 3 % (8 %) | best slack | covers both |
| `pro` | 0.3–0.45 s | 0 % (2 %) | best slack | covers both |
| `bad` | 0.8–1.3 s | 10 % (25 %) | random hero, retries 0.5 s after "Too far" | one |

Measured with stubs at `speed=120`, 8 matches each: `good` won 5/8 (49–42 points, about 4.8
touches per point) before a last small nerf to the rival's reaction (0.34–0.60 → 0.37–0.64 s).
`bad` won 0/8 (9–56). The final real-time check (speed 1, `good`): **7–6, 7–1, 7–3**, no console
errors or warnings. One match against the real modules: 2–7, no errors.

Where points come from (good vs rival): the rival loses mostly on Split (wrong guess, no time to
re-pick); you lose mostly on Vanish and Fireball.

## Feel

- Hit-stop 0.07 s on every hit, 0.13 s on Quake Slam. `arena.shake` 0.55 on a slam, 0.35 on a
  landing, 0.45 on the point.
- `fx.burst` on every hit (hitter's accent, 16), every landing (scorer's colour, 22), fake pops
  (14) and ice returns (20). `fx.trail(pos, style)` every simulation step while the ball is visible.
- Toast names the power and who hit it, or the point. A small tip above the cards gives tap feedback.
- WebAudio: hit, one sound per power, pop, pick, nope, landing, point, win or lose, all synthesized.
  The context is created on the first pointerdown. Mute button top right, stored in `localStorage`
  under `spikesquad.muted` (errors ignored).
- HUD pads: `top` = bottom edge of the score bar, `bottom` = window height − top of the card tray,
  measured with `getBoundingClientRect` at boot and on every `resize` / `visualViewport` resize.

## Exact contract calls main.js makes

```
arena:      createArena(renderer) → { scene, camera, resize, update, shake }
            arena.resize(innerWidth, innerHeight, { top, bottom })   boot + every resize
            arena.update(dt, t)                                      every step
            arena.shake(0.55 | 0.35 | 0.45)
characters: KINDS (id, name, power, accent, speed, reach, cd, desc)
            createCharacter(kindId, team) × 10
              group.position.set(x, 0, z), group.rotation.y          only these are written
              hitMesh                                                raycast with intersectObjects(list, false)
              setRing('none'|'ready'|'blocked'|'rest'|'chosen')      only on change
              setMode('idle'|'run'|'hit'|'frozen'|'cheer'|'sad')     only on change
              setDim(0 | 1)                                          only on change
              update(dt, t)                                          every step
            renderPortrait(renderer, kindId, 'player', 160)          once per kind, cached; cards + start roster
            createBall() × 3 (pool): group.position.copy, group.visible, setStyle(style), setOpacity(0|1), update(dt, t)
            createFx(scene): burst(Vector3, color, n), trail(Vector3, style), shockwave(Vector3, accent, 3.2),
              createMarker() × 3: group.position.set(x, 0, z), set(progress, teamColour), setVisible(bool)
              createShadow() × 3: group.visible, set(x, z, ballY)
              update(dt, t)                                          every step
```

main.js sets `renderer.setPixelRatio(min(devicePixelRatio, 2))` itself; everything else about the
renderer is left to `createArena`.

## Known issues

- Balance is measured against bot profiles, not people. A real thumb is probably slower than the
  `good` profile, so the rival may feel strong; the knobs are `T.aim.atPlayer.wMin` and `T.bots.rival`.
- Split decides too many of the rival's lost points, because the rival can't cover both balls by design.
- During Vanish the rings go blank, but "Too far" feedback on a tap still leaks whether a hero can reach.
- The return starts from the ball's position at contact (about 1 m up), so low returns can look
  like they leave from the hero's knees.
- The serve tag in the score bar still shows the last serve on the end screen.
- The pulsing Play button never stops moving, which makes Playwright's click wait forever (call
  `.click()` from script instead). Real taps are fine.
- The headless Chrome CLI command from the brief is unreliable here: in `--headless=new` the page
  lays out wider than the 390 px capture, and `--virtual-time-budget` does not advance
  `requestAnimationFrame`, so the game stays on the first serve. The shots in `shots/` were taken
  with Playwright's headless Chromium at 390 × 844.
- `?speed=N` runs N trail and particle steps per frame; this is for tests only.
