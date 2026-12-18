// One finger: a drag or a tap, never both. Knows nothing about the game; main.js turns a drag into a line on the court.
// Distances are CSS pixels, which are about the same size on every phone.
export const GESTURE = {
  slop: 8,          // px a finger may wobble before a press becomes a drag
  tapTime: 450,     // ms; a press that never moved and lasted longer is a resting thumb, not a tap
  flick: { window: 90, speed: 0.75, longest: 230, farthest: 110 },   // a fast short upward stroke: px/ms over the last 90 ms
};

// Did this stroke ([{ x, y, t }], oldest first) end in a flick? Returns its direction or null.
export function readFlick(pts) {
  const end = pts[pts.length - 1], first = pts[0], F = GESTURE.flick;
  if (end.t - first.t > F.longest || Math.hypot(end.x - first.x, end.y - first.y) > F.farthest) return null;
  let from = first;
  for (let i = pts.length - 1; i >= 0; i--) { from = pts[i]; if (end.t - pts[i].t >= F.window) break; }
  const dx = end.x - from.x, dy = end.y - from.y, ms = Math.max(16, end.t - from.t);
  return -dy > Math.abs(dx) && Math.hypot(dx, dy) / ms > F.speed ? { dx, dy } : null;
}

// Callbacks, all optional:
//   onStart({ x, y })                 the finger moved past the slop: a drag begins (x, y = where it went down)
//   onMove({ dx, dy, x, y })          every move, dx/dy from where it went down
//   onEnd({ dx, dy, flick })          lifted; flick = { dx, dy } or null
//   onCancel()                        the system took the touch away (a call, an edge gesture)
//   onTap({ x, y, target })           a short press that did not move
//   onTouch()                         every press and lift (to unlock audio)
// Only the first finger counts until it lifts. Elements inside [data-ui] (menus, buttons) keep their normal behaviour.
export function createInput({ onStart, onMove, onEnd, onCancel, onTap, onTouch = () => {} }) {
  let f = null;                                                // { id, x, y, t, target, pts, dragging }
  const isUi = (e) => e.target instanceof Element && !!e.target.closest('[data-ui]');
  const opts = { passive: false };

  function points(e) {
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const q of list.length ? list : [e]) f.pts.push({ x: q.clientX, y: q.clientY, t: q.timeStamp || e.timeStamp });
    if (f.pts.length > 48) f.pts.splice(1, f.pts.length - 48);   // keep the first point
  }

  window.addEventListener('pointerdown', (e) => {
    onTouch();
    if (f || isUi(e) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.cancelable) e.preventDefault();
    f = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, target: e.target, pts: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }], dragging: false };
  }, opts);
  window.addEventListener('pointermove', (e) => {
    if (!f || e.pointerId !== f.id) return;
    points(e);
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    if (!f.dragging) { if (Math.hypot(dx, dy) < GESTURE.slop) return; f.dragging = true; onStart?.({ x: f.x, y: f.y }); }
    onMove?.({ dx, dy, x: e.clientX, y: e.clientY });
  }, opts);
  window.addEventListener('pointerup', (e) => {
    onTouch();
    if (!f || e.pointerId !== f.id) return;
    points(e);
    const g = f; f = null;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (g.dragging) onEnd?.({ dx, dy, flick: readFlick(g.pts) });
    else if (e.timeStamp - g.t <= GESTURE.tapTime) {
      const flick = readFlick(g.pts);                          // a flick so quick it never left the slop
      if (flick) { onStart?.({ x: g.x, y: g.y }); onEnd?.({ dx, dy, flick }); } else onTap?.({ x: g.x, y: g.y, target: g.target });
    }
  }, opts);
  const drop = (e) => { if (f && (!e || e.pointerId === f.id)) { const g = f; f = null; if (g.dragging) onCancel?.(); } };
  window.addEventListener('pointercancel', drop);
  window.addEventListener('blur', () => drop());

  // No page scroll, pinch zoom, double-tap zoom or long-press menu. touch-action covers Chrome; iOS Safari needs these.
  for (const type of ['touchstart', 'touchmove']) document.addEventListener(type, (e) => { if (!isUi(e) && e.cancelable) e.preventDefault(); }, opts);
  for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'dragstart', 'selectstart']) document.addEventListener(type, (e) => e.preventDefault(), opts);
  // iOS counts only touchend and click as a user gesture for audio
  for (const type of ['touchend', 'click', 'keydown']) document.addEventListener(type, () => onTouch(), { capture: true, passive: true });

  return { get down() { return !!f && f.dragging; } };
}
