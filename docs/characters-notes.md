# Characters lane notes

## GLB model swap (current direction: AI-generated rigged models; procedural = fallback)

`createCharacter()` stays synchronous and returns the procedural figure at once. If
`models/<kindId>.glb` loads, it replaces the procedural body under the same `group`: synchronously
when the file is already cached, otherwise when it arrives. The path resolves relative to
`src/characters.js`, not the page. Kinds that share a URL share one load.
- **Fit:** rest-pose bounds (skinned vertices included) are computed once per model. The model is
  scaled to `1.5 × kind.scale` tall, feet on y = 0, centred on x/z, and faces +z.
  `MODEL_OPTIONS.yaw[kind]` fixes a model that faces another way.
- **Look:** shadows on (`castShadow`, not `receiveShadow`). Every material is cloned per character
  and gets the same dim / frozen-ice / hit-flash injection as the procedural figure, via
  `onBeforeCompile` on `color_fragment`, so it works on textured materials. Emissive is dimmed too.
  Rings, `hitMesh` (still invisible and raycastable), frozen shards and dim all work on the model.
- **Animation:** an `AnimationMixer` per character. Clips are matched case-insensitively, exact
  name first, then by keyword:
  - idle: idle / breath / stand / rest
  - run: run / sprint / jog / walk
  - hit: hit / spike / jump / attack / strike / smash / swing
  - cheer: cheer / victory / celebrat / win / dance / happy
  - sad: sad / defeat / lose / cry / disappoint

  Mixamo-style `Armature|…` prefixes are handled. Crossfades take 0.15 s. `hit` plays once, sped
  up so it lasts **≤ 0.4 s**, then returns to idle. `frozen` holds the current pose. Root motion on
  the root bone is flattened in x/z so run clips stay in place. A mode without its own clip plays the
  idle clip (or none) plus **whole-model procedural motion** (bob and sway, run lean and bounce, hit
  crouch-jump, cheer hops, sad slump), so a static mesh still feels alive.
- **Team read:** a team-coloured base disc under the state ring and a spinning team-coloured diamond
  over the head (both shown only with a GLB; they fade with dim). Cost: +2 draw calls per character.
- **Portraits:** `renderPortrait` uses the GLB once loaded (team markers hidden), else the procedural
  head. The preview re-renders its portraits once all loads settle.
- **Options:** `MODEL_OPTIONS` (an extra export; contract shapes unchanged):
  - `enabled` (default true; set false to skip loading)
  - `base`
  - `urls` (per-kind overrides)
  - `yaw`
  - `height`
  - `status` (per kind: `'loading' | 'ok' | 'missing'`)

  With no files present each kind logs one 404 network line in devtools. That's harmless; set
  `enabled = false` to avoid it.
- **Vendored:** `vendor/jsm/loaders/GLTFLoader.js`, `vendor/jsm/utils/{BufferGeometryUtils,SkeletonUtils}.js`.
  These are the official r187 addons (unpacked offline from the local npm cache's `three-0.187.0.tgz`;
  its `three.core.js` is byte-identical to ours), with the bare `'three'` import rewritten to the
  relative vendored path. They load lazily, only when a model is requested.
- **Preview:** `preview_characters.html?glb=1` enables loading from `models/` and shows per-kind
  status in the HUD. `glbwait=<ms>` makes `pause=` wait for the loads first.
- **Tested** with a locally generated test model (no downloads): a 16-bone skinned, textured,
  vertex-coloured figure exported by three's `GLTFExporter`. It was exported at ×37 units on purpose,
  with clips `Idle`, `Armature|Run_Fast` (carrying 1.2 units of root motion per cycle) and
  `Spike_Jump` (0.9 s), and no cheer or sad clip. Results:
  - scaled and grounded correctly;
  - fuzzy clip names matched;
  - root motion stripped (still in place at t = 4.1 s);
  - spike clip compressed to 0.4 s;
  - cheer fell back to procedural hops;
  - frozen tint and shards, dim, rings and portraits all worked;
  - no errors.

  Shots: `shots/glb_test_game.png`, `shots/glb_test_closeup_hit.png`. They show that test model on
  every kind, so they are **not** the real characters.
- **Not yet verified** against real image-to-3D output (often 50k–300k triangles and 2–4k
  textures). Decimate to about 5–10k triangles and use ≤1k textures for phones. Auto-rigs usually
  carry a Mixamo-style skeleton with no clips, so expect the procedural whole-model fallback until
  clips are added.


`src/characters.js` implements the `characters.js` section of `module-contract.md` with no API
changes. Version 2 rebuilt the characters to the raised bar (production-style stylised figures).
Ball, effects, rings and portraits keep the v1 design.

## How a character is built

**One `SkinnedMesh` per character, rigid skinning, 16 bones:**
`root, hips, chest, head, upper arm L/R, forearm L/R, thigh L/R, shin L/R, x1–x4`. The x bones are
per-kind cloth/hair bones: Ember's crest, Glace's pompom, Mirage's braids (2 bones each) and Wisp's
hood tip plus a 3-bone scarf chain. Every primitive is merged into one geometry and each vertex is
bound 100% to one bone, so shoulder, elbow, hip and knee are real pivots. A whole figure still costs
**1 draw call + 1 shadow call**.

Per-vertex data drives one patched `MeshStandardMaterial` per character:
- `color`: base colour with **ambient occlusion baked in**. At build time every part drops small
  "occluder spheres" into a spatial grid. Each vertex sums analytic sphere occlusion from the other
  parts, plus ground-contact darkening, and the result is tinted toward cool violet. This darkens
  under the chin, collar, armpits, between the legs, under hair and under pads.
- `uv`: into a 512² **canvas atlas** painted per kind and team: jersey (gradient, darker side panels
  with piping, accent shoulder yoke, V-neck trim, big back number plus small chest number, fabric
  speckle), shorts (stripes, waistband), stone (mottle and cracks), knit ribs, hair streaks, cloth weave.
- `aMat` = (glow, roughness, metalness, skin): skin gets subsurface-like warm emission; eyes and lip
  gloss are low roughness; bronze rivets and buckles are metallic; stone is rough.

**Shading (toon-PBR):** three's `RE_Direct_Physical` gets a smooth light ramp in place of
`dotNL`, which gives soft banded shading that still takes the PBR specular. On top: a strong warm
top-weighted rim light, glow, skin warmth, plus the existing dim, ice and hit-flash uniforms.
Geometry and atlas are cached per `kind|team`; materials are per character, so dimming one never
touches another.

## Anatomy and outfit (shared)

- About 3 heads tall: shaped head (per-kind jaw, crown and chin warp), neck, lathe torso with waist,
  chest, front chest bulge and shoulders.
- Short strong limbs: shoulder, upper arm, elbow, forearm, **mitten hands with a thumb** and a
  finger crease; thighs, knees and shins.
- Outfit: ribbed collar, cap sleeves with cuffs, textured jersey with numbers, shorts with leg hems,
  belt and buckle, wristbands, knee pads with straps, striped socks, **shoes with sole, toe cap,
  laces and heel tab**.
- Face: eye whites, two-tone iris, pupil, two highlights, lash line plus lid (tilt and openness set
  the attitude), brows, nose bump, blush, mouth, ears.

## The five (jersey = team colour; accent on gear)

| Kind | Expression / head | Signature gear |
| --- | --- | --- |
| Ember #9 | determined: angled brows, narrowed lids, open grin, pointed chin | layered flame crest (6 midline + 8 side tufts, dark red → orange → glowing yellow, flickers), back hair, sideburns, **scorched charcoal mitts with glowing knuckle seams**, orange cuffs |
| Glace #4 | calm, half-lidded, small smile, round head | ribbed knit beanie, thick knit cuff, fluffy pompom (bounces), icy silver locks and bangs, **fluffy fur collar**, crystal clusters on both shoulders, crystal brooch |
| Mirage #22 | smirk, one brow raised, heart-shaped face | **split domino mask** (purple/white with swept wing tips), side-swept layered bangs, twin buns with gold wraps, **twin braids** (beaded, 2-bone sway, pink tassels); two-tone sleeves, cuffs, knee pads and shoes |
| Boulder #50 | stern: heavy brows, low lids, flat mouth, square jaw; scale 1.28, wide | faceted stone helmet with bronze rim, 12 rivets, ridge, cheek guards, nose guard and nape guard; **layered stone pauldrons** with bronze edges; **chest plate** with bronze rim and buckles; stone gauntlets; **heavy boots** with stone toe caps and bronze bands |
| Wisp #7 | wide-eyed, small "o" mouth, raised curious brows | open-front knit hood with a folded rim and a droopy tip (sways), teal fringe, **long trailing knit scarf on a 3-bone chain**, mint mitts and boots, floats about 9 cm with a hover |

## Animation (jointed)

Pose targets blend with exponential smoothing. The hips drop automatically from the current knee and
hip angles so planted feet stay on the ground. Thighs are posed in world space, cancelling hip
rotation. Springs drive the x-bone chains, so braids and the scarf whip and lag.
- `idle`: per-kind body language. Ember has fists up and a bouncy tempo, Glace hands together and
  slow, Mirage a hip pop with a head tilt, Boulder a wide stance with arms out, Wisp hovers with
  dangling legs.
- `run`: lean, hip and chest counter-twist, real knee lift, bent-elbow arm swing.
- `hit` (0.4 s): knee crouch → jump with tucked legs → right arm winds up behind the head with the
  elbow folded → elbow whips straight on the strike, with a rim flash → back to idle.
- `frozen`: stiff pose, the ice tint keeps each character's hue, icy rim, shards at the feet.
- `cheer`: hops with knee landings and arms up, elbows waving.
- `sad`: slump, head down.

## Cost (preview, `renderer.info.render.calls`, shadows included)

- Full preview (10 characters, 6 balls, 6 markers, 6 blob shadows, fx, ground): **60 calls** (71 with all frozen).
- 5 characters alone in the close-up: 13 calls (18 with rings).
- Per character: **2** (mesh + shadow), +1 ring when shown, +1 shard mesh when frozen.
  Far under the ~12 per character allowed.
- **Triangles: about 16k per character per pass** (32k with the shadow pass). A 10-character match is
  roughly 330k triangles per frame. Modern phones handle this, but it is the first thing to cut on
  low-end devices (a LOD that drops face details and tufts would roughly halve it).
- Build cost: AO bake plus atlas run once per kind and team (10 builds) at load. Measured in headless
  Chrome as fast enough not to block the preview, but not profiled on a phone.

## Integration notes for the game lane

- Player characters face the net: `group.rotation.y = Math.PI`. Rivals: `0`.
- `hitMesh.userData.character` points back to the character API; `hitMesh.visible = false`
  (three.js raycasts ignore visibility).
- Characters `castShadow` but do not `receiveShadow`; that avoids acne with unknown bias, and the AO
  is baked anyway.
- `renderPortrait` renders head and shoulders into a cached 2× MSAA half-float target, converts to sRGB,
  and restores target, clear colour/alpha, `autoClear` and `shadowMap.needsUpdate`. It costs a few ms,
  so call it once per kind/team at load. Portraits are not tone-mapped.
- `fx.update(dt)` every frame; `fx.trail()` once per frame.

## Preview

`preview_characters.html?mode=…&ring=…&dim=1&cam=game|front|closeup|closeback`, plus `pause=<s>` for
deterministic screenshots and `view=portraits`. The HUD shows draw calls, triangles, and any error
or three.js warning in red.
Shots: `chars_front`, `chars_game`, `chars_hit` (game cam, mid-swing), `chars_frozen`, `portraits`,
`chars_closeup_front`, `chars_closeup_back` (all in `shots/`).

How the shots were taken: the local server I used earlier was stopped by another lane, and starting
my own server was not permitted. So screenshots come from headless Chrome loading a throwaway bundle
in my scratch folder that inlines three.js and `characters.js` as `blob:` modules. That bundle is not
in the repo. The repo preview itself is unchanged and needs any static server, as before.

## Honest gap to a top mobile arena game

This now reads as a coherent, finished-looking stylised cast: real joints, layered outfits, distinct
faces and attitudes, textured jerseys with numbers, baked AO and a warm rim, all from primitives. It
is **not** at the level of a commercial arena game's hero characters. What is still missing, and
what would need a 3D artist or imported models:

- **Sculpted forms.** Everything is merged primitives, so joins show as intersecting volumes (sleeve
  into arm, thigh into shorts, head onto neck). Shorts are a lathe "bell" and read baggy. A sculpted,
  retopologised mesh with smooth joins, real cloth folds and silhouettes designed per character is
  the biggest single gap.
- **Hand-painted textures.** The atlas is procedural (stripes, numbers, noise). Real games paint
  light, form, fabric seams, stitched trims, scuffs and gradients into the albedo. Faces especially
  need painted eyes, brows and mouth shapes instead of stacked ellipsoids.
- **Skinning.** Rigid one-bone-per-vertex skinning means elbows and knees are ball joints with no skin
  deformation. Proper weight painting (2–4 bones per vertex) on a sculpted mesh would fix creasing.
- **Facial animation.** Expressions are fixed per character. Blend shapes or swappable face textures
  are needed for cheer and sad faces, blinking and the hit grimace.
- **Animation quality.** Poses are procedural curves. Hand-keyed or mocap-cleaned clips (anticipation,
  overshoot, follow-through per character) would read far better, especially the hit.
- **Specific weak spots:**
  - Boulder's helmet still reads a bit like a pot.
  - Wisp's hood opening still frames the face like a ring, and the scarf tail is a flat strip.
  - Ember's side tufts radiate like a sunburst from the front.
  - Baked AO doesn't update when limbs move (armpits stay dark with arms up).
  - Team colour from 62° above is mostly carried by shoulders, shorts and rings, because heads cover
    the jersey.
- **Not tested on a real phone.** All numbers come from headless Chrome on a Mac (Metal).

Recommended path if the bar must match a commercial game: keep this module's API and the
shading/AO/atlas pipeline, and swap the procedural geometry for artist-made glTF characters (one
skinned mesh plus one painted texture each, about 5–8k triangles). `createCharacter` would load those
instead of calling `getCharGeometry`, and everything else (rings, modes, dim, portraits) stays.
