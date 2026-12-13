# spike-squad

Browser game, plain ES modules, three.js r187 vendored, no build step.

## Commands

```bash
python3 -m http.server 5320          # serve, then open http://localhost:5320/
tools/rig/build.sh ember glace       # raw mesh -> rigged, animated models/<id>.glb (needs Blender)
```

## Architecture

Three modules with a fixed interface in `docs/module-contract.md`: `src/arena.js`,
`src/characters.js`, `src/main.js`. Change the contract before changing a module's exports.
All tuning numbers for the match live in the `T` object at the top of `src/main.js`.

## Conventions

- Character and arena designs are original. Reference images from other games are never committed.
- A hosted copy can serve models from other URLs by setting `window.SPIKE_MODEL_URLS` before `src/main.js` loads.
