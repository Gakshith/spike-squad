// All sound is made in the browser, no files. createSound({ off }) -> play(name, n), stretch, setMuted, unlock, buzz.
// Each sound answers one moment of the design table in docs/game-notes.md, and grows with the touch count `n` where it says so.
const KEY = 'spikesquad.muted';

export function createSound({ off = false } = {}) {
  let ctx = null, out = null, noiseBuf = null, muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked */ }

  function unlock() {                                  // call from a real touch
    if (off) return;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC({ latencyHint: 'interactive' });
        const limit = ctx.createDynamicsCompressor();  // lets a smash be loud without clipping
        limit.threshold.value = -10; limit.ratio.value = 8; limit.attack.value = 0.002; limit.release.value = 0.12;
        out = ctx.createGain(); out.gain.value = muted ? 0 : 0.8;
        out.connect(limit).connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});   // 'interrupted' on iOS after a call
    } catch { ctx = null; }
  }
  const ready = () => ctx && !muted && ctx.state === 'running';

  function tone(f0, f1, dur, vol, type = 'sine', at = 0, attack = 0.004) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dur, vol, freq, q = 0.8, at = 0, type = 'bandpass', sweep = freq, attack = 0) {
    const t = ctx.currentTime + at, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    if (attack) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); } else g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out); src.start(t, Math.random() * 1.2); src.stop(t + dur + 0.03);
  }
  // many voices a little apart: a crowd. up = roar, down = sigh
  function crowd(dur, vol, up) {
    for (let i = 0; i < 5; i++) {
      const f = 380 + i * 170 + Math.random() * 90;
      noise(dur * (0.8 + Math.random() * 0.3), vol / 4, f, 1.4, i * 0.03, 'bandpass', up ? f * 1.25 : f * 0.6, up ? 0.12 : 0.05);
    }
  }

  const PASS = [0, 520, 700, 880];                    // pass one, pass two (a higher pop), and the third touch's set
  const S = {
    // drag: see stretch() below. lock: a small click when the line snaps on a teammate
    lock()  { tone(1800, 1500, 0.035, 0.12, 'square'); noise(0.02, 0.15, 5000, 2); },
    // pass n: a light pop, a step higher on every touch
    pass(n = 1) { const f = PASS[Math.min(3, n)] || 520; noise(0.04, 0.35, 2600, 1); tone(f, f * 0.7, 0.11, 0.35, 'triangle'); tone(f * 2, f * 1.6, 0.06, 0.08, 'sine', 0.01); },
    // spike: a deep smack that grows with the charge (1 weak .. 3 smash, 4 perfect set)
    spike(n = 1) {
      const k = Math.min(4, Math.max(1, n)) / 3;
      noise(0.05, 0.6 + 0.4 * k, 3000, 0.7); noise(0.12, 0.4 + 0.3 * k, 900, 0.9);
      tone(300, 85, 0.18, 0.6 + 0.3 * k, 'triangle'); tone(115, 38, 0.2 + 0.15 * k, 0.6 + 0.4 * k);
      if (n >= 3) noise(0.35, 0.2, 700, 0.6, 0.03, 'bandpass', 2400);
    },
    // perfect set: three rising notes, then the smack of the spike follows
    perfect() { [784, 988, 1319].forEach((f, i) => tone(f, f, 0.12, 0.16, 'triangle', i * 0.07)); },
    serveGreen() { this.spike(3); }, serveWhite() { this.spike(1); }, serveRed() { noise(0.06, 0.28, 900, 1); tone(190, 95, 0.12, 0.3, 'triangle'); },
    block() { noise(0.07, 0.8, 1500, 0.8); tone(200, 55, 0.22, 0.75, 'triangle'); tone(90, 40, 0.18, 0.6); },
    dive()  { noise(0.28, 0.35, 700, 0.6, 0, 'bandpass', 250); tone(210, 130, 0.12, 0.4, 'triangle', 0.04); },
    net()   { noise(0.3, 0.32, 3400, 0.5, 0, 'bandpass', 900); tone(150, 90, 0.18, 0.2, 'triangle'); },
    bounce() { noise(0.06, 0.3, 480, 0.8); tone(150, 62, 0.16, 0.5); },
    // a ball nobody touched: a dull bounce and the crowd sighs
    drop()  { noise(0.08, 0.35, 260, 0.8); tone(110, 50, 0.22, 0.5); crowd(1.1, 0.35, false); },
    roar()  { crowd(1.6, 0.5, true); },
    whistle() { for (const [at, d] of [[0, 0.11], [0.16, 0.34]]) { tone(2350, 2300, d, 0.13, 'triangle', at, 0.015); tone(2410, 2370, d, 0.1, 'sine', at, 0.015); noise(d, 0.05, 2400, 3, at); } },
    nope()  { tone(190, 140, 0.11, 0.2, 'triangle'); },
    // a new server: a short bright double tick, lighter than a pass
    pick()  { tone(880, 1175, 0.07, 0.12, 'triangle'); tone(1175, 1175, 0.08, 0.09, 'triangle', 0.06); },
    slow()  { noise(0.5, 0.3, 1800, 0.7, 0, 'lowpass', 160); tone(170, 60, 0.5, 0.3); },
    freeze() { tone(1900, 2900, 0.25, 0.1, 'sine'); tone(2500, 1500, 0.35, 0.08, 'sine', 0.06); noise(0.2, 0.12, 6000, 1); },
    quake() { tone(80, 30, 0.55, 0.9); noise(0.45, 0.45, 220, 0.6); },
    fire()  { noise(0.45, 0.35, 500, 0.6, 0, 'bandpass', 1700); },
    ice()   { tone(1500, 900, 0.4, 0.12); tone(2250, 1300, 0.32, 0.06, 'sine', 0.05); },
    twin()  { tone(520, 780, 0.2, 0.12, 'triangle'); tone(784, 523, 0.2, 0.12, 'triangle', 0.07); },
    heavy() { tone(95, 45, 0.35, 0.6); },
    ghost() { tone(500, 1350, 0.4, 0.1); tone(504, 1362, 0.4, 0.08); },
    clean() { noise(0.2, 0.2, 2200, 0.8, 0, 'bandpass', 5200); },
    pop()   { noise(0.07, 0.3, 3000, 1); tone(900, 260, 0.12, 0.16, 'triangle'); },
    combo() { [523, 784, 1047].forEach((f, i) => tone(f, f, 0.24, 0.16, 'triangle', i * 0.05)); },
    point() { [659, 988].forEach((f, i) => tone(f, f, 0.2, 0.18, 'triangle', 0.35 + i * 0.1)); },
    lost()  { [440, 330].forEach((f, i) => tone(f, f * 0.97, 0.22, 0.14, 'triangle', 0.35 + i * 0.12)); },
    win()   { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.3, 0.2, 'triangle', i * 0.11)); },
    lose()  { [392, 349, 311].forEach((f, i) => tone(f, f, 0.3, 0.16, 'triangle', i * 0.14)); },
  };
  S.steam = () => { S.fire(); S.ice(); }; S.meteor = () => { S.fire(); S.heavy(); }; S.phantom = () => { S.twin(); S.ghost(); };

  // The drag: a soft stretch that rises as the line grows. stretch(level 0..1) while dragging, stretch(null) when it ends.
  let band = null;
  function stretch(level) {
    if (level === null || !ready()) {
      if (band) { const b = band; band = null; const t = ctx.currentTime; b.g.gain.cancelScheduledValues(t); b.g.gain.setTargetAtTime(0.0001, t, 0.03); b.o.stop(t + 0.2); b.n.stop(t + 0.2); b.wob.stop(t + 0.2); }
      return;
    }
    const t = ctx.currentTime, k = Math.max(0, Math.min(1, level));
    if (!band) {
      const o = ctx.createOscillator(), n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), wob = ctx.createOscillator(), depth = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = 180; wob.frequency.value = 7; depth.gain.value = 4;
      wob.connect(depth).connect(o.frequency);
      n.buffer = noiseBuf; n.loop = true; f.type = 'bandpass'; f.Q.value = 3; f.frequency.value = 900;
      g.gain.value = 0.0001;
      o.connect(g); n.connect(f).connect(g); g.connect(out);
      o.start(); n.start(); wob.start();
      band = { o, n, f, g, wob };
    }
    band.o.frequency.setTargetAtTime(180 + 420 * k, t, 0.04);
    band.f.frequency.setTargetAtTime(900 + 2600 * k, t, 0.04);
    band.g.gain.setTargetAtTime(0.012 + 0.05 * k, t, 0.05);
  }

  return {
    unlock, stretch,
    play(name, n) { if (ready() && S[name]) S[name](n); },
    buzz(pattern) { if (!muted && navigator.vibrate) { try { navigator.vibrate(pattern); } catch { /* not allowed yet */ } } },
    get muted() { return muted; },
    setMuted(m) {
      muted = m;
      if (m) stretch(null);
      if (out) out.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02);
      try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* storage blocked */ }
    },
  };
}
