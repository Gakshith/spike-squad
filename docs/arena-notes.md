# Arena notes (v3)

`src/arena.js` implements the World and arena parts of `docs/module-contract.md` (v2). `preview_arena.html` shows the arena alone. v1 and v2 screenshots are in `shots/`; v3 ones are in the project's `artifacts/real-volleyball/arena/`.

## The court

`COURT = { halfW: 4.5, halfL: 9, netTop: 2.4, attackZ: 3 }`.

- **Lines** are 0.13 wide (real ones are 0.05), about 4 CSS px on a 375-wide phone. They lie inside the court, as in the rules: the outer edge is the boundary, and the far edge of each attack line is at exactly 3.
- **Marks:** five dashes past each side line at both attack lines (15 cm long, 20 cm apart), two service marks behind each end line (15 cm long, 20 cm back, in line with the side lines).
- **Free zone:** 3.3 behind each end line, 1.95 beside the side lines. It is the same grass as the court.
- **Net:** 1 m deep, from 1.4 to 2.4. White head band, foot band, side bands, 10 cm knotted mesh, head cable and tension lines. Antennae are 1.8 long and stand 0.8 above the net at the side lines. Padded posts stand at x = ±5.5.
- **Net shadow:** the cords are too thin for the shadow map, so their shadow is painted into the court texture along the fixed sun direction (`SUN`). Move the sun and it follows.
- **Turf:** see below.

## Grass colour

One green (`GRASS`) for the court, the free zone and the lawn. Soft variation and a faint 1.5 m mowing pattern stay close to it. To change the grass, change that one constant.

The first v3 court had light and dark stripes, a much darker free zone, a navy vignette, a warm light leak at the top left and cloud shadows that moved over it. All five are now removed or reduced. Average colours at eleven grass points, 375×812:

| | Hue | Brightness (HSV value) | One near-court spot over 75 s |
| --- | --- | --- | --- |
| Before | 93–114 | 0.39–0.63 | red channel 100–115 |
| After | 100–105 | 0.56–0.61 | red channel 78–81 |

Checked for a shift between devices:

- Pixel ratio 1 and 2 agree within 2 levels of 255, and so do Chrome and macOS WebKit (a `WKWebView`, not an iPhone).
- The blade grain is linear in its texture samples and divided by the texture's own mean (last mip level). Distance, mip level and pixel ratio therefore cannot change the average colour. `main.js` lowers the pixel ratio on slow phones, so this matters.
- The grain no longer uses `getImageData`, which some privacy modes answer with altered pixels.
- The sky light needs a half-float render target. Without one, the old grass turned olive (84, 127, 35). `createArena` now detects that and uses a stronger hemisphere light (`HEMI_ONLY`), which gives 74, 139, 43 against the normal 78, 146, 55.
- The largest texture is 2048 px, within the WebGL 2 minimum. Every canvas colour texture is tagged sRGB. Tone mapping is the same on every device.

## Camera

`resize` fits the court lines, the net posts and a 2 m server at both ends (z = ±10.4) between the pads. FOV is 40. The camera starts at 47° and tilts up (54° at most) only while that costs no zoom, i.e. when the width is the limit and there is height to spare.

Height on screen of a 2 m character, CSS px, 375×812, pads 70 / 150:

| z | -6.8 | -2 | 2 | 6.8 |
| --- | --- | --- | --- | --- |
| v2 (62°, 16 m court) | 32 | 29 | 26 | 20 |
| v3 (51°, 18 m court) | 42 | 41 | 40 | 37 |

Near characters come out a little shorter because the camera looks down on them more steeply.

At 375 and 390 wide, all five dashes show on the rival side and three of five on the player side. Showing all ten would mean zooming out and shrinking everyone.

The preview pads are assumptions. `main.js` passes the real ones.

## Surroundings

Same style as v2, moved out: kerb, side stands, rival pavilion, player terrace, hedges, lamps and trees. New is a three-row grandstand behind the rival kerb: on a portrait phone the side stands are off screen, so this is the crowd a player sees. The fans themselves look the same.

Nothing but ground and scenery is behind the HUD: the top ray always hits the stand or the lawn, never the sky.

## Cost

Arena alone, 375×812, device pixel ratio 2, `renderer.info`:

| | v2 | v3 |
| --- | --- | --- |
| Draw calls per frame, shadow pass included | 28 | 20 |
| Triangles per frame | 243,728 | 126,690 |
| Textures | 17 | 16 |
| Full frame on an M1 Mac (synchronous, two runs) | 6.4–6.9 ms | 3.7–4.1 ms |
| `createArena` on an M1 Mac (two runs) | 286–311 ms | 316–455 ms |

Not measured on a real phone.

The grass change added no draw calls or triangles. Old and new measured the same within noise on a busy M1: median 6.0–10.8 ms before, 6.2–6.5 ms after.

Where the savings come from:

- **PCF instead of VSM shadows.** No blur passes, and meshes that only receive shadows are no longer drawn into the map. This also halves the shadow cost of anything the other lanes add.
- **Only kerb, net and posts cast static shadows.** The shadow box is fitted to the playing area (`fitShadow`), so the 2048 map's resolution lands around the characters. Nothing outside the kerb gets real shadows; it uses baked occlusion.
- **The crowd animates on the GPU.** One instanced mesh per stand, no per-frame CPU work.
- **Side stands are four batches.** `resize` hides those that are off screen.

For the other lanes: let only the main body meshes of a character cast shadows. Each caster is drawn twice.

## Preview

```
preview_arena.html?clean=1        hide the twelve capsules (2 m tall, contract base positions)
                  ?serve=1        both position-1 players stand at z = ±10.4
                  ?pads=1         shade the HUD pads (70 top / 150 bottom)
                  ?info=1         draw calls, triangles, biggest meshes
                  ?shake=1        shake every 2 s
                  ?w=390&h=844    force the viewport
                  ?pt=200&pb=200  override pads
```

## Still weak

- The stands and pavilion have no real shadows, which shows only in a wide desktop window.
- Very high balls can leave the top of the screen: the fit covers a standing server, not a lob.
- The net does not move when the ball hits it. `arena` has no call for that in the contract.
- All textures are generated on the main thread at load. A slow phone will take noticeably longer than the figures above.
- Spectators are still simple blobs with arms.
