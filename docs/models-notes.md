# Character models (rigged GLB)

`models/<id>.glb` holds a rigged, skinned, animated character that `src/characters.js` swaps in for the
procedural figure. Each file is built by script from a raw image-to-3D mesh. There are no downloaded
assets or mocap; everything is generated.

## Build a character

```
tools/rig/build.sh <id> [<id> ...]        # e.g. tools/rig/build.sh mirage boulder wisp
```

`build.sh` reads `../../artifacts/models-raw/<id>.glb` (project folder, outside the repo) and writes
`models/<id>.glb`. It renders check sheets to `../../artifacts/rig-check/<id>_*.png` and then loads
every file with the vendored three.js r187 `GLTFLoader` in Node. A missing raw file is skipped.
Override the paths with `BLENDER=`, `RAW=` or `CHK=`. For a new id, run the same command. Add a
`PARAMS` entry in `tools/rig/rig_character.py` only if the check sheets show a problem.

### New character, start to finish

1. Front image in `../../artifacts/char-images/<id>_front.jpeg`: full body, T-pose, white background, nothing floating.
2. Raw mesh, on a free public Hugging Face space:
   `uv run --python 3.12 --with gradio_client tools/rig/gen_mesh.py <id> [hunyuan|trellis]`
3. `tools/rig/build.sh <id>`, then look at `<id>_rest.png`, `<id>_contact.png` and the `<id>_beats_*.png` sheets.

The free allowance is per day and small, and it is shared by everything on this machine's network address. On 2026-12-17
both spaces refused with 0 s left before any mesh was made, so the reset is not a fixed time: Hunyuan asks for 270 s of GPU, Trellis for 120 s. In practice that is one
Hunyuan mesh plus one Trellis mesh a day. Use Hunyuan when possible: it paints the back and gives finer faces.

| script | what it does |
| --- | --- |
| `tools/rig/gen_mesh.py` | Front image to raw textured mesh. One attempt, never retries. |
| `tools/rig/rig_character.py` | Clean, decimate, texture, fit the skeleton, skin, key the clips, export. Per-character knobs are in `PARAMS`. |
| `tools/rig/check_render.py` | Re-imports the GLB into a fresh Blender, checks bones, clips and frame ranges, and renders contact sheets. |
| `tools/rig/verify_three.mjs` | Loads each GLB with three.js r187 in Node and checks skin, bones, clip names and durations, feet at y=0, facing +z, and finite samples. |

## What every file contains

- **Mesh:** one skinned mesh with smooth normals and at most 4 influences per vertex. The raw mesh is
  decimated to about 12k triangles; a mesh that is already smaller is left alone.
- **Packing:** `pack_glb` stores skin weights as normalized bytes and rotation keys as normalized shorts, and drops
  scale tracks and all translation tracks but the Hips. Core glTF only, no extension; it saves about 27 %.
- **Texture:** one material (metallic 0, roughness 0.62) with the baked base colour resized to
  1024 px and embedded as JPEG (quality 82). The raw metal/rough map is dropped.
- **Axes:** +Y up, front faces +Z, feet at y = 0, origin between the feet. The native height is kept
  (Ember ≈ 2.0, Glace ≈ 1.0) because the game normalises height itself.
- **Skeleton:** 22 bones with Mixamo names and no prefix, and no fingers: Hips, Spine, Spine1,
  Spine2, Neck, Head, and Left/Right Shoulder, Arm, ForeArm, Hand, UpLeg, Leg, Foot, ToeBase. Hips is
  the root bone, so the game's `stripRootMotion` keeps clips in place.
- **Clips (30 fps):**

| clip | length | loop | content |
| --- | --- | --- | --- |
| `idle` | 1.6 s | yes | Ready stance: knees bent, torso a little forward, forearms forward. Breathing bob and weight shift. |
| `run` | 0.5 s | yes | Two steps in place: forward lean, knee drive, heel kick, opposite arm swing, chest counter-twist. |
| `hit` | 0.4 s | no | Crouch with arms back (f3), takeoff, right arm cocked behind the head (f7), whip through (f8), land and absorb (f11). Root moves up only. |
| `cheer` | 1.0 s | yes | Arms up in a V, one hop with two arm pumps. |
| `sad` | 2.0 s | yes | Slumped shoulders, head down, arms hanging, slow sway and a sigh. |
| `ready` | 1.2 s | yes | Receiving stance: low, wide, hands in front, small bounce. |
| `dig` | 0.67 s | no | Drop, arms lock into a platform, legs lift through the ball. |
| `set` | 0.67 s | no | Hands above the forehead, knees and arms extend. Short bodies hop. |
| `spike` | 1.0 s | no | Crouch with arms back, jump, bow and cock, hit at the top, land and absorb. |
| `serve` | 1.0 s | no | Starts in the `serveHold` pose: toss with the left, small jump, hit with the right. |
| `serveHold` | 1.6 s | yes | Upright, ball in front on the left hand, right hand on it. |
| `block` | 1.0 s | no | Hands up, crouch, straight jump, arms over the net, hang, land. |
| `dive` | 1.0 s | no | Lunge, flat flight, right hand slides under the ball, chest slide, back up to a crouch. |
| `call` | 1.0 s | yes | "Give it to me": tall, on the toes, both arms up and pumping, head up. |
| `miss` | 1.0 s | no | Late lunge to the right, platform reaching low (f9 to f14); the ball is gone, a beat of slumped shoulders (f19), back to ready. |

**Contact** is at 40 % of every one-shot: frame 8 of `dig` and `set`, frame 12 of the other four.

| clip | dig | set | spike | serve | block | dive |
| --- | --- | --- | --- | --- | --- | --- |
| hand centre at contact, metres | 0.60 | 2.00 | 2.90 | 2.50 | 2.90 | 0.10 |
| ball centre in the contract | 0.80 | 2.15 | 2.90 | 2.50 | 2.90 | 0.25 |

Spike, serve and block put the hand level with the ball. Set, dig and dive put it under the ball, which has a radius of
0.28. The heights hold at the in-game size, so `PARAMS['scale']` must equal the character's `scale` in `KINDS`.

**The jump is inside the clip** (Hips translation up, feet follow). `match.js` also lifts `state.y` in a spike and a
block, and `characters.js` takes that lift off again; whoever changes one of the two must keep it that way. The dive
stays in place around the hips, with the hand about one arm length in front: the game moves the character.

## How it works (so the other three can be fitted without hand work)

1. **Clean:** the importer merges duplicate vertices at UV seams first. Without that, the raw meshes
   look like hundreds of islands. Islands that are tiny both in vertex count and in size are
   deleted. The mesh is moved so the feet sit at 0 and the origin is between them.
2. **Landmarks**, all measured on the dense mesh as fractions of its own height:
   - *arms:* the tip is the X extreme. The torso edge is where the vertical extent of X-slices
     jumps. The wrist is the thinnest slice in the outer arm.
   - *neck:* the narrowest front-half slice above the shoulders.
   - *crotch:* the top of the run of slices whose centre column is empty.
   - *ankle:* where a leg slice gets shorter front to back than the foot.
3. **Skinning** is geometric, not bone-heat. Each vertex gets a soft membership:
   - *head:* everything above the neck plane, blended over ±2% H. It is rigid, so hair and hats
     follow it.
   - *arm:* inside a capsule around the T-pose arm, or outside the torso silhouette above the hips.
     Membership is ramped in at the shoulder joint.
   - *leg:* below the crotch, ramped into the hips; left and right are split by side.
   - *torso:* the rest, spread over the spine bones by height, plus a clavicle cap.

   Inside a limb, the weights blend between bones with smoothsteps at the elbow, wrist, knee, ankle
   and ball. Two masked smoothing passes run over the mesh graph. Weights for one side never cross
   to the other, and the torso never carries arm weights. This needs no closed surface, so it works
   on non-manifold AI meshes.
4. **Volleyball clips** (`volley_clips`) are tables of keys per channel: hips, spine, head, clavicles, feet, and for each
   arm an offset, a swing angle, a reach and an elbow angle. Arms are placed by IK from the shoulder, so one table fits
   all bodies. One number per clip is then solved per character so the hand meets the height above: the jump for spike,
   serve and block; the arm swing for dig and dive; jump or elbow bend for set. A body tall enough to serve or set
   without jumping bends its elbow instead. A pitched foot rolls over its ball so soles stay out of the floor.
5. **The other clips** are keyed procedurally on every frame. Poses are written as rotations in T-pose
   axes and composed parent to child. Legs use two-bone IK with the knee aimed forward and a little
   out, so feet stay planted and the hips can drop, bob and jump. The curves are Hermite through the
   keys, which overshoots a little; hold keys give eased stops.

### Per-character knobs (`PARAMS` in `rig_character.py`)

- `scale`: the character's size in the game (Boulder 1.14).
- `hair`: long hair that hangs behind the arms, found by position and colour. It rides the head rigidly and is ignored
  when the shoulders and neck are measured. Mirage's ponytails.
- `back_fix`: for Trellis meshes with a nearly black back. Copies the front colours straight through the body and lifts
  the back hair to the brightness of the front hair. The player's own team is seen from behind, so this matters.
- `edge`, `wrist`: shoulder position and wrist position by hand, when sleeves or bracelets fool the fit.
- `pads`: a box of rigid add-on geometry pinned to bones. Glace's ice shoulder piece is pinned to
  LeftShoulder 0.75 and Spine2 0.25.
  `cool=True` takes only bluish vertices, so bare skin inside the box stays on the arm.
- `tex_lift`: a gamma/gain lift for a dull bake. Glace uses (0.88, 1.06).
- `back_hair_to`: whether hair or cloth below the neck at the back follows the head or the spine.
- `drape`: boxes of geometry forced onto the spine chain, for scarves or tails that hang below the
  crotch.
- `crotch_front_only`: use only the front half when searching for the gap between the legs.
- `arm_down` / `arm_fwd`: how far the arms hang in relaxed poses. Use a smaller `arm_down` for very
  wide bodies.

The `wisp` entry is still a **first guess**: there is no raw mesh yet. Check `drape` boxes for the scarf ends that hang
between the legs, and add `back_fix=True` if the mesh comes from Trellis. `milo` has no entry and probably needs none.

## Per character

| id | source | tris | file size | state |
| --- | --- | --- | --- | --- |
| ember | Hunyuan3D 2.1, 40k tris | 12,000 | 786 KB | done, 15 clips |
| glace | Trellis, 8.65k tris | 8,652 | 638 KB | done, 15 clips |
| boulder | Hunyuan3D 2.1, 40k tris | 12,000 | 770 KB | done, 15 clips |
| mirage | Trellis, 7.8k tris | 7,812 | 646 KB | done, 15 clips |
| wisp | front image only | – | – | no mesh: the free GPU spaces refused on 2026-12-15 and twice on 2026-12-17 |
| milo | front image only | – | – | no mesh: Hunyuan refused on 2026-12-17 ("runs limit") |

All files have 22 bones and a 1024 px texture. Limits checked by `verify_three.mjs`: 900 KB and 12.4k triangles.

### Known flaws

**All characters**
- The mesh is linear-blend skinned with no corrective shapes. Elbows and knees bent past about 90°
  lose some volume, and shoulders raised overhead pinch at the armpit. These are fine at game
  scale, but visible in close-ups.
- The head is rigid by design. With these big heads, the sad clip's head-down hides the face and
  the jaw dips into the collar a little.
- The hand is one rigid block with no fingers. Gloves and fists read fine; open hands stay open in
  every clip.
- Arms swinging across the body can graze the torso in `run` (no collision).
- The clips are hand-keyed by script, not mocap: readable at 60–90 px, but simpler than real
  motion. Hair, cloth and tails have no secondary motion; they ride their bone rigidly.

**Ember**
- The hair spikes are rigid with the head, by design.
- Decimation from 40k to 12k is clean: the face, gloves and hair hold up, and shading is smoother
  than the raw mesh. See `ember_face_raw_vs_12k.png`.

**Glace**
- TRELLIS gives lower texture and mesh detail than Ember. The shoes and hands are soft, and the
  face is small.
- The ice shoulder piece is pinned rigidly to the clavicle and chest. When the left arm goes
  forward or overhead, the arm passes into it a little.
- The texture is lifted slightly (`tex_lift`) to sit closer to Ember's brightness under the same
  light.

**Boulder**
- In `miss` the right hand dips about 3 cm into the floor at the lowest point.
- A few jagged edges show on the left shoulder plate in `serveHold`, where plate and arm skin meet.
- He sets and serves with bent arms and without a jump: at scale 1.14 he is taller than the contact needs.

**Mirage**
- The back is repainted from the front (`back_fix`), so the gold collar appears on the back too, and the back of the hair
  is a little more saturated than the front.
- The ponytails are rigid. Their tips go up to 0.1 into the floor during the dive slide.
- Trellis lost the face paint and the diamond pattern of the front image.

Check renders in `../../artifacts/rig-check/` (project folder, outside the repo):

| file | shows |
| --- | --- |
| `<id>_rest.png` | Front, back, side and 3/4 in the rest pose. |
| `<id>_stress.png` | Arms overhead with elbows at 90° and knees at 90°; then arms forward, elbows bent, spine twisted. |
| `<id>_contact.png` | The 40 % frame of each volleyball clip, front and back. |
| `<id>_clips.png` | The middle frame of each clip. |
| `<id>_beats_*.png` | Key frames of each clip. |
| `<id>_gamecam.png` | Phone scale from 62° above. |
