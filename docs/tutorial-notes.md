# Tutorial notes

`src/tutorial.js` + `src/tutorial.css`: a coach teaches the game inside a real match. Interface: `module-contract.md` (v4).

## Wiring (main.js)

```js
import { createTutorial, tutorialSeen } from './tutorial.js';

begin(localMatch({ rivalBot: 'tutor', firstTo: 99, playerBot: null }));
coach = createTutorial({ match, place, courtDirection, sound, onDone(reason) { coach = null; startMatch(); } });

// every frame, before advance():   const k = coach ? coach.step(real) : 1; advance(real * k); dt *= k;
// every match event, after on[..]:  coach?.event(e);
// in tapChar, before match.tap:     if (coach && !coach.allowTap(id)) return;   ...after: coach?.acted('tap', result);
// in onSwipe, before match.swipe:   if (coach && !coach.allowSwipe(dir)) return; ...after: coach?.acted('swipe', result);
```

- Call `step` every frame, also when it returned 0. It can return more than 1: walks to the serve line and the pause after a
  point run at 1.7, which keeps the whole lesson short.
- `onDone('finished' | 'skipped')` comes once, after the layer closed itself and `localStorage['spikesquad.tutorial']` was
  written. Start the real match there. `close()` removes the layer without calling `onDone`.
- `tutorialSeen()` is true after a finish or a skip. A second `createTutorial` closes the first one.
- `sound` is optional: an object with `play(name)`. Used names: `select`, `nope`, `win`.
- While it runs, `body` has the class `tutoring`: the HUD hint line and the "Swipe!" save banner are hidden, and match
  banners move down, because the coach talks instead.

## How a lesson works

A live match cannot be rewound, so nothing is scripted. Every lesson waits for its situation, stops time there, and waits for the
next one if it passed. In between, `assist()` plays along: it stops time before a ball is lost, so no rally dies of inexperience.

| # | Lesson | Time stops when | Done when |
| --- | --- | --- | --- |
| 0 | hello, 3 s, a touch moves on | - | both lines were said |
| 1 | Serve | on green, after 2 sweeps or 2 mistakes | the serve is hit |
| 2 | Receive | the ball has flown a third of its way | a player is picked |
| 3 | Pass | at once, on the teammate with the star | the pass is chosen |
| 4 | Spike | the marker is in the green on touch 3 | the ball is hit |
| 5 | On your own | never (from the third try: on green) | green or white, or 3 tries |
| 6 | Surprise | on green on touch 2 | hit on touch 1 or 2 |
| 7 | Block | 0.16 s before the rival's hit | the block touches the ball, or 2 tries |
| 8 | Save | `saveStart` | the dive, or 2 balls on the floor |
| 9 | Big finish | on the combo partner, then on green | the hit: confetti, 3 s, real match |

- A wrong input is **refused before the rules see it** (`allowTap`, `allowSwipe`), so the ball is still there and the player
  tries again at once. Lesson 5 is the exception: there the swipe counts, as in a match.
- A pick that is too far would lock picking for 0.25 s of match time, and a stopped clock never ends that. So far picks are caught
  here, and any input that changed nothing lets time run for 0.3 s (`thaw`).
- The save needs a ball nobody can reach: `match.tutor({ save: true })` asks the rival for one. If that is not available, the
  lesson compares every landing spot with all positions and refuses picks only when everybody is more than 1.35 m away.
- Before the finish, the first pass is steered (`match.tap`) to somebody who has a combo partner.

## The `tutor` bot (docs/match-notes.md)

`spike: true` is on during the block lesson, `save: true` is asked for in the save lesson. The stop before the block reads
`state.play.queued === 'attack'` and `contactIn`. With an ordinary bot everything still finishes; only the save is less certain.

## Layer

z-index 7, under the pause and menu screens. Only "Skip" takes touches (`data-ui`). Coach art: `assets/coach/*.webp`; a drawn stand-in
shows until a picture has loaded or if it is missing. `point` points left and is mirrored by CSS. With `prefers-reduced-motion`
there is no bounce, confetti or moving hand: the hand stands still with its ring or trail visible.

## Tests

`createTutorial({ layer })` takes a fake layer, so the lessons run in Node against the real `match.js`.
