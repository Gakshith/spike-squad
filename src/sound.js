// All sound is made in the browser, no files. createSound({ off }) -> play(name, strength), setMuted, unlock, buzz.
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
        const limit = ctx.createDynamicsCompressor();  // lets a green hit be loud without clipping
        limit.threshold.value = -10; limit.ratio.value = 8; limit.attack.value = 0.002; limit.release.value = 0.12;
        out = ctx.createGain(); out.gain.value = muted ? 0 : 0.8;
        out.connect(limit).connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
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
  function noise(dur, vol, freq, q = 0.8, at = 0, type = 'bandpass', sweep = freq) {
    const t = ctx.currentTime + at, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out); src.start(t, Math.random() * 0.4); src.stop(t + dur + 0.03);
  }

  const S = {
    // the ball off a hand: a click (skin), a body (leather), a low thump only on good hits
    green() { noise(0.05, 1, 3200, 0.7); noise(0.1, 0.55, 1100, 0.9); tone(330, 90, 0.16, 0.8, 'triangle'); tone(120, 42, 0.26, 0.9); tone(1320, 1980, 0.16, 0.12, 'sine', 0.03); },
    white() { noise(0.05, 0.6, 2400, 0.9); tone(280, 100, 0.13, 0.5, 'triangle'); tone(110, 55, 0.14, 0.35); },
    red()   { noise(0.06, 0.28, 900, 1); tone(190, 95, 0.12, 0.3, 'triangle'); },
    dig()   { noise(0.05, 0.3, 1200, 1); tone(210, 130, 0.12, 0.38, 'triangle'); },
    set()   { noise(0.035, 0.16, 2600, 1.4); tone(420, 330, 0.09, 0.2, 'triangle'); },
    dive()  { noise(0.28, 0.35, 700, 0.6, 0, 'bandpass', 250); tone(210, 130, 0.12, 0.4, 'triangle', 0.04); },
    block() { noise(0.07, 0.8, 1500, 0.8); tone(200, 60, 0.2, 0.7, 'triangle'); noise(0.05, 0.4, 2600, 1, 0.05); },
    net()   { noise(0.3, 0.32, 3400, 0.5, 0, 'bandpass', 900); tone(150, 90, 0.18, 0.2, 'triangle'); },
    bounce() { noise(0.06, 0.3, 480, 0.8); tone(150, 62, 0.16, 0.5); },
    pop()   { noise(0.07, 0.3, 3000, 1); tone(900, 260, 0.12, 0.16, 'triangle'); },
    whistle() { for (const [at, d] of [[0, 0.11], [0.16, 0.34]]) { tone(2350, 2300, d, 0.13, 'triangle', at, 0.015); tone(2410, 2370, d, 0.1, 'sine', at, 0.015); noise(d, 0.05, 2400, 3, at); } },
    select() { tone(620, 880, 0.07, 0.16, 'triangle'); },
    nope()  { tone(190, 140, 0.11, 0.2, 'triangle'); },
    slow()  { noise(0.5, 0.3, 1800, 0.7, 0, 'lowpass', 160); tone(170, 60, 0.5, 0.3); },
    freeze() { tone(1900, 2900, 0.25, 0.1, 'sine'); tone(2500, 1500, 0.35, 0.08, 'sine', 0.06); noise(0.2, 0.12, 6000, 1); },
    quake() { tone(80, 30, 0.55, 0.9); noise(0.45, 0.45, 220, 0.6); },
    fire()  { noise(0.45, 0.35, 500, 0.6, 0, 'bandpass', 1700); },
    ice()   { tone(1500, 900, 0.4, 0.12); tone(2250, 1300, 0.32, 0.06, 'sine', 0.05); },
    twin()  { tone(520, 780, 0.2, 0.12, 'triangle'); tone(784, 523, 0.2, 0.12, 'triangle', 0.07); },
    heavy() { tone(95, 45, 0.35, 0.6); },
    ghost() { tone(500, 1350, 0.4, 0.1); tone(504, 1362, 0.4, 0.08); },
    clean() { noise(0.2, 0.2, 2200, 0.8, 0, 'bandpass', 5200); },
    combo() { [523, 784, 1047].forEach((f, i) => tone(f, f, 0.24, 0.16, 'triangle', i * 0.05)); },
    point() { [659, 988].forEach((f, i) => tone(f, f, 0.2, 0.18, 'triangle', 0.35 + i * 0.1)); },
    lost()  { [440, 330].forEach((f, i) => tone(f, f * 0.97, 0.22, 0.14, 'triangle', 0.35 + i * 0.12)); },
    win()   { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.3, 0.2, 'triangle', i * 0.11)); },
    lose()  { [392, 349, 311].forEach((f, i) => tone(f, f, 0.3, 0.16, 'triangle', i * 0.14)); },
  };
  S.steam = () => { S.fire(); S.ice(); }; S.meteor = () => { S.fire(); S.heavy(); }; S.phantom = () => { S.twin(); S.ghost(); };

  return {
    unlock,
    play(name) { if (ready() && S[name]) S[name](); },
    buzz(pattern) { if (!muted && navigator.vibrate) { try { navigator.vibrate(pattern); } catch { /* not allowed yet */ } } },
    get muted() { return muted; },
    setMuted(m) {
      muted = m;
      if (out) out.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02);
      try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* storage blocked */ }
    },
  };
}
