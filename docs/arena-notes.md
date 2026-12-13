# Arena notes (v2)

`src/arena.js` implements the arena part of `docs/module-contract.md`. The contract, the return shape and the court dimensions are unchanged. `preview_arena.html` shows the arena alone. v1 screenshots are kept as `shots/arena_v1_*.png`.

## What changed from v1

The v1 arena read as flat plastic toy blocks. v2 is reworked for real materials, real light and depth.

- **Light and shadow.**
  - The one shadow map (2048) is now `VSMShadowMap` with a blur radius of 9. r187 removed `PCFSoftShadowMap`.
  - Fill comes from a PMREM environment made from a painted equirect: blue sky above, grass-green below. Shadowed areas therefore turn cool blue and pick up green bounce rather than going black.
  - A warm key sun, a weak hemisphere light and a warm rim light from behind.
  - ACES tone mapping at exposure 1.0.
  - Ambient occlusion is baked in three places:
    - into vertex colours (darker toward the bottom of every part);
    - into the court, apron and meadow textures under the kerb, stands, pavilion, bench, planters, hedges and lamps;
    - as one merged blob-shadow mesh under far trees.
- **Grass.** One 1024×2048 canvas, no tiling.
  - Fine blade streaks lean opposite ways in alternating mowing bands, so the stripes shift value with direction.
  - Large soft colour patches and faint wear at the net and serve zones.
  - Painted lines have soft, uneven edges with grass poking through.
  - A tiling normal map (soft clumps plus a little blade direction) catches the sun.
  - About 1.2k instanced swaying grass tufts fringe the kerb, the terrace hedge, the pavilion step and the lamp bases.
- **Materials.** Static scenery is still merged, but every vertex carries a material ID. One shader patch adds world-projected detail and per-material roughness and metalness:

  | Material | Detail | Roughness / metalness |
  | --- | --- | --- |
  | Stone | grain and pits | 0.9 |
  | Wood | grain, end caps on planks | 0.72 |
  | Fabric | weave | 0.95 |
  | Leaf | mottling | 0.82 |
  | Paint | chips that expose the stone underneath | 0.5 |
  | Gloss | — | 0.3 |
  | Metal (lamps, poles, post bases) | — | 0.32 / 0.85 |

  - The kerb is now stone blocks with a chipped, team-painted cap, on a stone plinth.
  - The apron is irregular flagstones with joints, mottling, worn edges and fallen leaves.
  - The rival awning is real folded cloth: sag between posts, fold ripples, a scalloped alpha valance and a slight glow for translucency.
- **Depth and atmosphere.**
  - Distance haze (fog 42–140 m).
  - Slow cloud shadows drift across everything: a shared shader term with a scrolling noise texture.
  - A vignette with a warm light leak on the sun side.

  The contract has `main.js` own the render call, so instead of a post pass this is a transparent quad parented to the camera. It is sized to the offset frustum in `resize` and has `raycast` disabled.
- **Composition.**
  - The near pavilion is gone. In its place is a terrace that reads from above:
    - a team bench with seven substitutes;
    - stone planters with topiaries and flower rings;
    - two striped team parasols;
    - a lumpy clipped hedge;
    - flower beds and a stepping-stone path into a tree line.
  - Vertical banners were tried and dropped. Near the bottom of the screen the view ray is close to vertical, so they are seen edge-on.
  - Corner props: ball crates and a drinks cooler.
- **Life.**
  - Foliage sways in the vertex shader (trees, bushes, topiaries, flowers, tufts).
  - Flags wave on the GPU.
  - The crowd now has arms. They hang at the sides, go up overhead when the stadium wave passes, and some keen fans keep waving.
  - Butterflies flutter around the flower beds and leaves drift along the aprons (one instanced mesh).
  - Cloud shadows drift across the scene.

`createArena` no longer sets the pixel ratio; `main.js` and the preview set it, capped at 2.

## Cost (from `renderer.info`, 390×844, arena alone, `?clean=1&info=1`)

| Metric | Value |
| --- | --- |
| Draw calls per frame (incl. the VSM shadow and blur passes) | 28 |
| Triangles per frame | ≈244k |
| Textures | 17 |

Biggest meshes:
- Near static: 46k, drawn twice because VSM renders it into the shadow map.
- Far static: 44k.
- Crowd: 22k + 19k + 14k.
- Tufts: 7k.

Budget decisions:
- Rounded boxes use one-segment bevels.
- The crowd and far scenery don't cast shadows. With VSM, every receiver is also drawn into the shadow map, so far scenery neither casts nor receives.
- There's no post pass.

## Preview

```
preview_arena.html?clean=1        hide the ten capsules
                  ?pads=1         shade the HUD pads (70 top / 150 bottom)
                  ?info=1         draw calls, triangles, biggest meshes
                  ?shake=1        shake every 2 s
                  ?w=390&h=844    force the viewport (headless Chrome cannot be narrower than 500 px)
                  ?pt=200&pb=200  override pads (big pads zoom out for an overview)
```

Screenshots were made with headless Chrome. Starting a local http server was not allowed in these sessions, so they load the page from `file://` with `--allow-file-access-from-files` and are cropped to size. `--enable-logging=stderr` showed no console errors or warnings for the preview (with and without shake), or for `index.html` running the real game with this arena.

## Still weak

- **Light shafts / dapple.** There are no sun shafts and no tree dapple on the apron; the only moving light is the cloud shadows.
- **Bloom.** There is no true bloom. The warm light leak in the vignette quad stands in for it. A real bloom pass would need a contract change, because `main.js` owns the render call.
- **VSM.** It can light-bleed where shadows overlap, and soft shadows cost an extra blur pass. Low-end devices could switch to `PCFShadowMap` (harder shadows, cheaper); this is a one-line change in `createArena`.
- **Sides of the court.** At 390-wide portrait the fit is width-limited, so the side stands still only show along the far half. At 9:16 they show fully.
- **Crowd.** Spectators are blobs with arms: no faces or hair. They read as a crowd at game zoom only.
- **Background.** Hills or a painted sky beyond the scenery were not added, because the fixed 62° camera never sees the horizon at 9:16–9:21. The haze carries the depth instead.
- **Load time.** All textures are generated on the main thread at load, roughly a few hundred ms on desktop. On a slow phone that may be noticeable.
