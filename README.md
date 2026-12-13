# Spike Squad

A portrait, mobile arcade volleyball game for the browser. Each side has five characters with a
power (Fireball, Ice Ball, Split, Quake Slam, Vanish). You never move anyone by hand: when the
ball comes over, you tap which of your five goes for it. First to 7 beats the rival.

Status: playable prototype against a bot. Live player versus player is the goal and is not built.
Ember and Glace use AI-generated, rigged 3D models; Mirage, Boulder and Wisp still use
procedural stand-ins.

## Run it

```bash
python3 -m http.server 5320
```

Then open `http://localhost:5320/` in a phone-sized window. `?auto=1` lets a bot play your side,
`?stub=1` swaps in simple placeholder art.

## Layout

- `index.html`, `src/main.js`, `src/ui.css`: match rules, rival bot, HUD.
- `src/arena.js`: court, scenery, lighting, camera.
- `src/characters.js`: characters, ball, effects, GLB model loading.
- `models/`: rigged character models. `tools/rig/build.sh <id>` builds one from a raw mesh.
- `docs/`: the module contract and notes for each part.
- `vendor/`: three.js r187.
