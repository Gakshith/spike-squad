# Characters lane notes

`src/characters.js` implements the characters section of `module-contract.md` v2: six characters, the ball and the
effects. Preview: `preview_characters.html` (any static server).


## Controls v2 (feel)

What `docs/controls-v2.md` asks of this file. The aim is told by the characters and one small white circle.
There are no lines, beams, arrows, rings at teammates, cross-hairs or floor glows anywhere. `fx.createAimLine` and
`fx.createOpen` are gone. Preview: `preview_characters.html?view=feel&scene=pass|spike|serve|landing|charge`, on the real arena
from the game camera; add `pause=<s>` to hold a moment.

- `landing = fx.createLanding()`: **the only mark on the floor.**
  - One thin white circle (5.5 cm line, about 2 px on a phone) with a soft dark edge, so it reads on bright grass and on the white lines.
  - About 0.54 m across, tightening to 0.43 m as `progress` goes 0 to 1. Always white.
  - `{ out: true }` draws the same circle in 12 dashes.
  - It settles in over 0.14 s when it appears.
  - Calls: `landing.group.position` for the place, then `set(progress, { out, covered })` every frame, and `setVisible(v)`.
  - `covered: true` fades it out in 0.12 s. Use it once a player stands on the spot: a circle must never sit under a character.
    `main.js` does not pass it yet (see Known gaps).
  - An older `set(progress, colour, opts)` call still works; the colour is ignored.
- `character.setLit(v)`: a **thin white outline**, 1.6 CSS px at any distance, plus a faint white rim and a small size hop when it switches on.
  - The outline is a back-face copy of the body that shares its skeleton, pushed out along the normals in screen space.
    It hugs the silhouette, so nothing lands on the ground and nothing glows.
  - The procedural body and every skinned mesh of a GLB get one. It costs one draw call per skinned mesh, and only while lit.
- `character.setDim(v)`: greys and darkens the body. `main.js` dims the teammates who are not in the line by 0.6, so the
  lit, calling teammate is the only bright, outlined, moving figure on our side.
- `character.setAim(yaw | null, pull)`: `yaw` is in the same terms as `state.chars[].yaw`.
  - The body turns to the aim and winds up by `pull`: chest back, hitting arm cocked behind the head, other arm ahead.
  - This sits on top of any mode or clip, for procedural and GLB bodies alike.
- `call` (loop): both arms up and wide in a V, hands waving, bouncing on the toes. Chosen because a V still reads from the high game camera,
  where arms straight up are foreshortened to nothing. `miss` (one-shot, about 1.3 s): lunges, reaches too late, ends on one knee.
  The GLB files have no clips for them, so their bones are posed by code.
- `ball.setCharge(n)`: one idea turned up step by step.
  - The ribbon gets longer and wider and the ball a little brighter, from white (1) to warm white (3), with no sparks and no flicker.
  - 4 (perfect set) is the longest, brightest ribbon and breathes slowly. A power style keeps its colours; charge only lengthens its ribbon.
- **No T-pose:**
  - A model is posed the moment it arrives.
  - Clip changes no longer use the mixer's `crossFadeTo`. When two fades overlap (ready, run, ready within 0.16 s), its weights add up
    to less than 1, and three.js fills the gap with the bind pose, which is a T-pose.
  - Now exactly one action plays at weight 1, and every bone eases from a snapshot of the pose on screen.
  - A check for straight-out arms found none in any preview view, in WebKit, or in about 2 minutes of real play.
    The only hits were arms sweeping down through level for one frame after a cheer.
- **Hits are posed by code on every rigged body** (`MODEL_OPTIONS.hitClips = false`):
  - Set, spike, serve, block, dive, miss and cheer use the key poses in `KEYS`, so all six bodies get the same anticipation and
    follow-through, and the hands meet the ball exactly.
  - Loops (idle, ready, run, sad) still play the files' clips.
  - On top of that, an accent at the contact (`accent`): the spike and serve arch back and whip through, the set dips and pushes,
    the dig drops and lifts, the block presses over the net, and `cheer` pumps.
  - At game size each hit reads as load, contact, follow-through (see `13_hits_at_game_size.png`).
- `cheer` has three celebrations (jump with both fists up, a "yes!" fist pull, pointing to the sky); each new point picks the next one.

Screenshots: `projects/spike-squad/artifacts/controls-v2/feel/` (01 to 16 from the preview, 20 to 24 from a real match against the bot).

## How a character works

- `createCharacter(kind, team)` returns at once with a **procedural figure**. If `models/<id>.glb` (or
  `MODEL_OPTIONS.urls[id]`) loads, it replaces that figure under the same `group`. A missing file costs one 404 line.
- The module applies the size: `MODEL_OPTIONS.height` (2.0) x `kind.scale`. `main.js` must not scale the group.
- **Boulder's `scale` is 1.14** (2.28 m; it was 1.28). At 2.56 m the set and spike heights of the contract were at his
  chin. `PARAMS['scale']` in `tools/rig` has to stay equal to it.
- **One pose solver, `class Rig`, drives every skeleton.** A pose is body angles plus hand targets in metres; arms are
  solved as two-bone chains. It knows the procedural bones and Mixamo names (with or without prefix).
- What a mode plays: its own clip → posed bones → the `hit` clip → whole-body motion. The contract lists `hit` before the
  procedural pose; posed bones come first here because a dig or a block played with a spike clip looks wrong.
- Always posed on a known skeleton, even with a clip: `serveHold` (the ball is held 0.25 right of the body), `dig` (the
  platform must lie under the ball along the whole forearm) and `frozen`. Also any contact clip whose hands end more than
  8 cm too high, since the body would have to sink into the floor.
- One-shots last `dur` and then turn into `ready` until the next `setMode`.

## Contact

Contact is at 40 % of `dur`. `BALL_AT` (also `createCharacter.ballAt`) holds the ball centre per mode: height, distance in
front, side. **It copies `T.h`, `T.front`, `T.serve` and `holdBall` in `match.js`: change both together.**

- Posed modes put the hands on the ball and make the jump exactly high enough for that body.
- Clips are measured once per file at 40 %; the body is nudged by the miss around the contact.
- **The animation owns the height.** During a one-shot the module subtracts `group.position.y`, so the `y` that
  `match.js` sends in a spike or block is not added twice. Results are the same with and without it.

Gap between the nearest palm and the ball surface at the contact, in cm (negative = overlap; for `dig` the nearest point
of the forearm). Measured on the solved bones, not on the mesh:

| | serveHold | dig | set | spike | serve | block | dive |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ember (GLB) | -2 | -6 | -8 | -3 | -3 | 6 | 1 |
| Glace (GLB) | -3 | -6 | -8 | -3 | -3 | 9 | 1 |
| Mirage (GLB) | -4 | -10 | -7 | -3 | -3 | 6 | 0 |
| Boulder (GLB) | -12 | -9 | -7 | -3 | -3 | 18 | 1 |
| Wisp (procedural) | -2 | -7 | 0 | -2 | -1 | 2 | 0 |
| Milo (procedural) | -2 | -6 | 0 | -2 | -1 | 2 | 0 |

## Look

- No rings, discs or diamonds. **Team colour is in the clothes:** procedural jerseys are painted; on a GLB the shader dyes
  the vertices skinned to spine, shoulders and hips, and leaves skin tones alone (`MODEL_OPTIONS.teamTint`, 0 = off).
- `setBadge(true)`: a white tag with a star over the head. It ignores depth, so the net never hides it.
- `run` reads the group's own movement: stride follows the speed, hips turn when moving sideways, and the legs run
  backwards when backpedalling. GLB run clips only change speed.
- Procedural figure: athletic proportions (about 4 heads), soft-skinned limbs, hands with fingers, baked ambient occlusion.
  Both teams share one baked body; only vertex colours and the painted jersey differ.
- `renderPortrait` frames from the collar to the hair on any body. Portraits made before the models arrive show the
  procedural head: `await MODEL_OPTIONS.ready()` and render again.

## Ball and effects

- Styles: `plain fire ice twin heavy ghost clean steam meteor phantom`. An unknown style falls back to `plain`.
- `update(dt, t, vel)`: topspin follows `vel` (or the group's own movement), slight stretch when fast. Call `squash(0..1)`
  at a contact or bounce. The ribbon trail is part of the ball; `fx.trail(pos, style)` adds the particles for powers.
- `fx.dust(pos)`, `fx.createLanding()` (the small white circle above), `fx.createShadow()`.
  `fx.shockwave()` is now a ragged dust front with rubble.
- Glow particles are half additive, half covering: pure additive turned white on the bright court.

## Cost

| 12 characters, shadows included | draw calls | triangles |
| --- | --- | --- |
| 4 GLB kinds + procedural Wisp and Milo | 24 | 168k |
| all procedural | 24 | 205k |

A lit character adds its outline: one draw call per skinned mesh (two lit at most). In a real match against the bot at 375x812, pixel ratio 2, on this Mac: median 59.9 fps, 95th percentile frame 17.4 ms, no frame over 25 ms in about 40 s. **Not tested on a real phone.**

- 2 draw calls per character (body + shadow), +1 badge, +1 when frozen. The preview HUD says 27: it adds the ground and
  two particle layers. A ball is 2 to 4 calls (body, shadow, halo, ribbon).
- Body triangles: Ember and Boulder 12.0k, Glace 8.7k, Mirage 7.8k, Wisp 13.3k, Milo 14.2k. **The shadow pass draws a coarse
  copy of 2.0k to 3.7k**, kept in the same index buffer and picked with `drawRange` in `onBeforeShadow`.
- On this Mac, at 390x844: `update()` for all 12 takes 0.4 to 0.7 ms, and 60 fps held with the CPU slowed 4x.
  Building all 12 procedural figures takes about 0.7 s of the load time. **Not tested on a real phone.**

## Preview flags

`view=team|modes|balls|portraits|perf`, `mode=`, `u=0.4` (hold a one-shot there), `side=90`, `team=`, `who=milo,ember`,
`modes=`, `badge=1`, `dim=1`, `glb=0`, `clips=0` (pose GLB bones instead of playing clips), `pause=<s>`, `cam=game`, `zoom=`.

## Known gaps

- **Landing circle under the receiver:** `main.js` shows the circle until the ball lands, so the receiver ends up standing on it.
  It should pass `{ covered: true }` once a teammate is within about 0.5 m of the spot.
- **Ball streaks:** `main.js` adds `fx.trail(…, 'fire')` particles for charge 3 and `'clean'` gold sparks for 4. It also bursts
  gold (`0xffd23f`) at a charge-3 contact. Those are the loud orange and yellow streaks. `setCharge` alone is restrained;
  dropping those two lines would match it.

- Wisp and Milo have no GLB yet. Their procedural figures are clean but toy-like next to the generated models.
- `T.front.dive` is 0.5, shorter than a stretched body, so a diver slides back about 0.5 m while reaching.
  About 0.9 would look more natural; change `BALL_AT.dive` with it.
- A clip-driven serve toss follows the clip, while `match.js` moves the ball from the right side of the body, so the left
  hand is not exactly on the ball between the hold and the hit.
- Boulder's block hands are wide apart: a ball straight in the middle passes 18 cm from each palm.
- The team dye can spill onto trims close to the torso (Ember's top keeps an orange stripe).
- Faces do not change with the mood; procedural cloth does not fold.
