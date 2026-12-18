# Spike Squad screens: the design prototype

A clickable, animated picture of every page of the game outside the match. Design only: mock data, no server, not wired to the real game yet. It will later be published as one artifact and, later still, connected to the game, so it is built with the game's own look and plain ES modules, no build step.

The bar: a premium mobile game from a top studio. No compromise on visual design or motion. If a page looks like a generic web app, it is not done.

Open it: `http://localhost:5320/design/screens/` (preview server `spike-squad`), at 390x844. Any page directly: `#/<id>`.

## Owners

| Lane | Owns |
|---|---|
| shell | `index.html`, `app.js`, `ui.css`, `data.js`, `fx.js`, `STYLE.md`, screens `home`, `play`, `matchfound`, `result` |
| collect | `assets/chars/*`, `assets/balls/*`, screens `team`, `character`, `balls` |
| social | screens `friends`, `leaderboard`, `profile`, `settings` |
| season | screens `shop`, `season`, `pass`, `trophyroad`, `rewards` |

A screen is two files: `screens/<id>.js` and `screens/<id>.css`. Edit only what you own. Need something from another lane's file? Message the lead (the orchestrator session), do not edit it. No lane commits; the lead commits. Do not switch branches.

## Shell first

The shell lane lands, before anything else and within its first step: `ui.css` (tokens and components), `app.js` (router, top bar, bottom bar, transitions), `fx.js`, `data.js`, and `STYLE.md` (the look, the motion rules, every component with its class names). Other lanes start at once with research, layout and their own screen files written against the contract below, then match `STYLE.md` and the real components as soon as they exist. Nobody invents a second button, card or tab style.

## Screen contract

```js
// screens/<id>.js
export default {
  id: 'team',
  title: 'Team',              // shown in the top bar when bar is 'back'
  tab: 'team',                // which bottom tab is lit: 'shop' | 'team' | 'home' | 'friends' | 'rewards' | null
  bar: 'full',                // 'full' = name, trophies, coins, diamonds, settings + bottom bar
                              // 'back' = back arrow, title, coins, diamonds; no bottom bar
                              // 'none' = nothing (match found, result)
  mount(el, app) {            // build the page once inside el (el has class "screen s-<id>")
    return { enter(params) {}, leave() {} };   // enter: every time the page is shown; start its entrance motion here
  },
};
```

- `app.go(id, params)`, `app.back()`: change page. The shell animates: bottom tabs slide sideways in tab order, deeper pages push in from the right, `none` pages rise or zoom.
- `app.state`: the mock player and world from `data.js` (name, level, trophies, league, coins, diamonds, team with roles, characters, balls, friends, season, shop, daily). Change it with `app.set(patch)`; the top bar and every listening page update. `app.on('change', fn)`.
- `app.fx.fly(fromEl, kind, amount)`: coins, diamonds, trophies or stars fly from an element into the top bar, and the number counts up. `app.fx.count(el, to)`, `app.fx.burst(el)`, `app.fx.shake(el)`.
- `app.toast(text)`, `app.sheet(node)` (a panel that rises from the bottom; returns `{ close }`).
- `app.js` loads all sixteen ids itself with `import()`; a missing screen shows a plain placeholder, so no shared list needs editing.
- Scope every rule in `screens/<id>.css` under `.s-<id>`.
- Data a screen needs that `data.js` lacks: keep it in the screen file and tell the lead.

## The pages and how they connect

Bottom bar on `full` pages: Shop, Team, Play (home, biggest, in the middle), Friends, Rewards.

| id | Page | Must show | Leads to |
|---|---|---|---|
| `home` | Home | Your five players on the court behind the buttons, alive. Name, level, league, trophies, coins, diamonds, settings. One big Play button. Small cards: daily reward, season pass progress, a friend online. "On fire" state when on a win streak. | everything |
| `play` | Ways to play | Trophy match (real player, wins trophies), Friend match (no trophies), Training (bot). | `matchfound`, `friends` |
| `matchfound` | Match found | Searching, then your team and the rival's slide in from both sides with names, leagues, trophies. Rival badge if it is your rival. | `result` (the match itself is the real game, not here) |
| `result` | Result | Win or loss, score (first to 7), trophies, coins and season stars flying in, best moment line, rematch, add friend, home. | `play`, `home` |
| `team` | Team | Your five on a small court: two front, one middle, two back; move players between places. All characters as cards below, locked ones dark. Link to Balls. | `character`, `balls` |
| `character` | Character | Big character, power, speed and reach, combos with partners, outfits, put in team or unlock. | `team`, `shop` |
| `balls` | Balls | Shelf of volleyball skins (Classic, Beach, Watermelon, Fire, Ice, Galaxy, Gold): look, trail, how to get it; equip. | `shop`, `pass`, `trophyroad` |
| `friends` | Friends | List with online (green), in a match (yellow), offline (grey), trophies; challenge, watch; add by code or link; requests; your score against each friend; daily gift. | `leaderboard`, `play`, `profile` |
| `leaderboard` | Leaderboard | Friends ranked by trophies, your row lit; tabs: Friends, Season, World. Top three on a podium. | `profile` |
| `profile` | Profile | Picture, name, title, league, stats, favourite character, badges, best win streak, rival. | `settings` |
| `settings` | Settings | Sound, music, vibration, name, how to play, save your progress, language, help, version. | back |
| `shop` | Shop | Few items, not crowded: starter pack, subscription ("Squad Club", placeholder), diamond packs, coins for diamonds, today's offers (outfit, ball). Placeholder prices. | `pass` |
| `season` | Season hub | The season's theme, days left, pass progress, season leaderboard, events (court of the day, weekend cup), the season's special ball, outfit and court. | `pass`, `leaderboard` |
| `pass` | Season pass | A road of 30 steps, free row and paid row, your place marked, prizes you can collect glow and burst open. Buy pass. | `shop` |
| `trophyroad` | Trophy road | The road of trophies with leagues (Sand, Bronze, Silver, Gold, Champion), prizes, and the courts ahead that get bigger with a bigger crowd. | back |
| `rewards` | Rewards | Daily reward (7 days, streak with one free save a week), three daily tasks, four prize drops, links to trophy road and season. | `trophyroad`, `season` |

Rules of the game world the pages must respect: one against one with real people; friend matches give no trophies; money buys looks and time, never power; five characters now (Ember, Glace, Mirage, Boulder, Wisp), more later as locked placeholders; names and prices are placeholders; first to 7 points.

## Look (the shell lane's `STYLE.md` has the detail)

- The game's own colours and letters, from `src/ui.css`: cream plates `#fffaf0`, ink `#14203d`, blue `#2f6fe0` = you, coral `#e5484d` = rival, green `#1fb455` = good, sun `#ffcf33` = the one thing to press next. `Lilita One` for display, `Nunito` 700 to 900 for text.
- One bright (sun) button per page. Everything else is calm.
- Chunky, friendly, pressable. Characters are the art: big character pictures, not icons in boxes.
- Icons are inline SVG in one style. No emoji. No gradient washes, no glass, no stock web-app cards.
- Text at least 4.5:1 contrast; touch targets at least 44px.

## Motion

- Every tap answers: the button presses down and springs back.
- Pages move as one place (see `app.go`). Content enters in a short stagger, once.
- Prizes fly to the top bar and numbers count up. Collecting bursts.
- Characters react: picked ones jump, winners celebrate, losers slump.
- 60 frames a second on a mid-range phone: animate `transform` and `opacity` only. Honour `prefers-reduced-motion`.

## Art

- `assets/chars/<id>_bust.png` and `assets/chars/<id>_full.png` for `ember`, `glace`, `mirage`, `boulder`, `wisp` (the collect lane replaces the first rough files with clean cut-outs on a clear background; keep the paths).
- `assets/balls/<id>.svg` or drawn in CSS/canvas by the collect lane.
- Original art only. Reference images from other games are a quality bar, never copied, and never saved in this repo: keep them in `projects/spike-squad/artifacts/screens-refs/`.

## Rules for the files

- Plain ES modules, no build, no framework, no CDN. The only outside request allowed is the Google Fonts stylesheet for the two fonts. Everything else is local and under `design/screens/`, because the folder is published as it is.
- Works by touch and by mouse. Works at 360 to 430 wide; on a desktop the phone is centred in a frame.
- No errors in the console.

## Done means, for every page

1. Looked at in the browser at 390x844, at least two rounds of look, criticise, improve. Screenshots in `projects/spike-squad/artifacts/screens/<lane>/`.
2. Every button goes somewhere real or answers with a toast. No dead taps.
3. Entrance motion, press feedback and at least one moment that makes a player smile.
4. Honest check against the bar: would this page sit next to the best mobile games? If not, keep going.
