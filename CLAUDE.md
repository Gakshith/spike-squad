# spike-squad

Browser game, plain ES modules, three.js r187 vendored, no build step.

## Commands

```bash
python3 -m http.server 5320          # serve, then open http://localhost:5320/
node tools/sim.mjs                   # hundreds of bot matches: checks the rules, prints balance
tools/rig/build.sh ember glace       # raw mesh -> rigged, animated models/<id>.glb (needs Blender)
```

## Architecture

Fixed interfaces in `docs/module-contract.md`; change the contract before a module's exports.

- `src/match.js` + `src/bot.js`: all rules and bots. No DOM and no three.js, so they also run in Node.
- `src/main.js`: reads `match.state`, plays its events, sends `tap` and `swipe`. `src/input.js`, `src/hud.js`, `src/sound.js` support it.
- `src/arena.js`: court and scenery. `src/characters.js`: characters, ball, effects.

Rules and balance numbers live in `T` in `src/match.js`. Run `node tools/sim.mjs` after changing them.
Ball contact heights exist in both `src/match.js` and `src/characters.js`; change them together.

## Conventions

- Character and arena designs are original. Reference images from other games are never committed.
- A hosted copy can serve models from other URLs by setting `window.SPIKE_MODEL_URLS` before `src/main.js` loads.
