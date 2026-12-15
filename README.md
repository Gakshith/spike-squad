# Spike Squad

Portrait, one-finger volleyball for the phone browser. **Play: https://gakshith.github.io/spike-squad/**

Six against six on a real court. Tap who receives, tap a teammate to pass, swipe to attack, with one, two
or three touches. Swipe when the power bar is green for the hardest hit. Serves start behind the back line,
teams rotate, the front row can block, and every character has a power that fires on an attack: Fireball,
Ice Ball, Split, Quake Slam, Vanish, Clean Spike. Some pairs combine into a stronger shot. First to 7.

Status: playable against a bot. Live player versus player is not built. Wisp and Milo still use
procedural figures; the other four use AI-generated, rigged 3D models.

## Run it

```bash
python3 -m http.server 5320
```

Open `http://localhost:5320/` in a phone-sized window. `?auto=1` lets a bot play your side.

```bash
node tools/sim.mjs
```

Plays hundreds of bot matches, checks the rules and prints the balance numbers.

## Layout

- `src/match.js`, `src/bot.js`: rules and bots, plain JavaScript without a browser.
- `src/main.js`, `src/input.js`, `src/hud.js`, `src/sound.js`, `src/ui.css`: the game screen and controls.
- `src/arena.js`: court, scenery, light, camera. `src/characters.js`: characters, ball, effects.
- `models/`, `tools/rig/`: character models and the script that rigs them.
- `docs/`: the module contract and notes for each part. `vendor/`: three.js r187.
