# Characters lane notes

`src/characters.js` implements the characters section of `module-contract.md` v2: six characters, the ball and the
effects. Preview: `preview_characters.html` (any static server).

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
- `fx.dust(pos)`, `fx.createLanding()` (soft glow, tightens with progress, no outline), `fx.createShadow()`.
  `fx.shockwave()` is now a ragged dust front with rubble.
- Glow particles are half additive, half covering: pure additive turned white on the bright court.

## Cost

| 12 characters, shadows included | draw calls | triangles |
| --- | --- | --- |
| 4 GLB kinds + procedural Wisp and Milo | 24 | 168k |
| all procedural | 24 | 205k |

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

- Wisp and Milo have no GLB yet. Their procedural figures are clean but toy-like next to the generated models.
- `T.front.dive` is 0.5, shorter than a stretched body, so a diver slides back about 0.5 m while reaching.
  About 0.9 would look more natural; change `BALL_AT.dive` with it.
- A clip-driven serve toss follows the clip, while `match.js` moves the ball from the right side of the body, so the left
  hand is not exactly on the ball between the hold and the hit.
- Boulder's block hands are wide apart: a ball straight in the middle passes 18 cm from each palm.
- The team dye can spill onto trims close to the torso (Ember's top keeps an orange stripe).
- Faces do not change with the mood; procedural cloth does not fold.
