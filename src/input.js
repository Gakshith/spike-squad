// One finger anywhere: tap or swipe, never both. Knows nothing about the game; main.js turns a tap into a character
// and a swipe into a court direction. The thresholds are in CSS pixels, which are about the same size on every phone.
export const GESTURE = {
  swipe: 24,        // travel inside `window` that makes it a swipe: a flick
  window: 90,       // ms
  slowSwipe: 48,    // travel from the first touch that makes it a swipe at any speed
  tapTime: 700,     // ms; a longer press that never moved is a resting thumb, not a tap
};

// What a finger that moved through `pts` ([{ x, y, t }], oldest first) has done so far: a swipe vector or null.
// It looks at the last 90 ms, so a thumb can rest on the glass, wait for green, then flick.
export function readSwipe(pts) {
  const now = pts[pts.length - 1], first = pts[0];
  let from = first;
  for (let i = pts.length - 1; i >= 0; i--) { from = pts[i]; if (now.t - pts[i].t >= GESTURE.window) break; }
  let dx = now.x - from.x, dy = now.y - from.y;
  if (Math.hypot(dx, dy) < GESTURE.swipe) {
    dx = now.x - first.x; dy = now.y - first.y;
    if (Math.hypot(dx, dy) < GESTURE.slowSwipe) return null;
    from = first;
  }
  return { dx, dy, ms: now.t - from.t };
}

// onTap({ x, y, target }); onSwipe({ dx, dy, x, y, ms }) while the finger still moves; onSwipeEnd({ dx, dy }) on lift, with
// the direction of the whole stroke, which is steadier than its first 24 px; onTouch() on every press and lift (audio).
// Elements inside [data-ui] (menus, mute) keep their normal behaviour.
export function createInput({ onTap, onSwipe, onSwipeEnd, onTouch }) {
  const fingers = new Map();   // a resting second finger must not block the first, so each one is read on its own
  const isUi = (e) => e.target instanceof Element && !!e.target.closest('[data-ui]');
  const opts = { passive: false };

  function feed(p, e) {
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const q of list.length ? list : [e]) p.pts.push({ x: q.clientX, y: q.clientY, t: q.timeStamp || e.timeStamp });
    if (p.pts.length > 64) p.pts.splice(1, p.pts.length - 64);   // keep the first touch
    if (p.fired) return;
    const s = readSwipe(p.pts);
    if (!s) return;
    p.fired = true;                                              // fires while the finger still moves: the bar stops now
    p.from = { x: e.clientX - s.dx, y: e.clientY - s.dy };
    onSwipe({ ...s, x: e.clientX, y: e.clientY });
  }

  window.addEventListener('pointerdown', (e) => {
    onTouch();
    if (isUi(e) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.cancelable) e.preventDefault();
    fingers.set(e.pointerId, { target: e.target, t: e.timeStamp, fired: false, pts: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] });
  }, opts);
  window.addEventListener('pointermove', (e) => {
    const p = fingers.get(e.pointerId);
    if (p) feed(p, e);
  }, opts);
  window.addEventListener('pointerup', (e) => {
    onTouch();
    const p = fingers.get(e.pointerId);
    if (!p) return;
    fingers.delete(e.pointerId);
    feed(p, e);                                                  // a very fast flick can arrive as down + up only
    if (p.fired) {
      const dx = e.clientX - p.from.x, dy = e.clientY - p.from.y;
      if (Math.hypot(dx, dy) > GESTURE.swipe * 1.5) onSwipeEnd({ dx, dy });
    } else if (e.timeStamp - p.t <= GESTURE.tapTime) onTap({ x: p.pts[0].x, y: p.pts[0].y, target: p.target });
  }, opts);
  window.addEventListener('pointercancel', (e) => fingers.delete(e.pointerId));
  window.addEventListener('blur', () => fingers.clear());

  // No page scroll, pinch zoom, double-tap zoom or long-press menu. touch-action covers Chrome; iOS Safari needs these.
  for (const type of ['touchstart', 'touchmove']) document.addEventListener(type, (e) => { if (!isUi(e) && e.cancelable) e.preventDefault(); }, opts);
  for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'dragstart', 'selectstart']) document.addEventListener(type, (e) => e.preventDefault(), opts);
  // iOS counts only touchend and click as a user gesture for audio
  for (const type of ['touchend', 'click', 'keydown']) document.addEventListener(type, () => onTouch(), { capture: true, passive: true });
}
