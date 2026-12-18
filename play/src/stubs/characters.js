// Stub characters: implements docs/module-contract.md with plain primitives so the game lane
// can run before src/characters.js exists. Loaded by main.js when the URL has ?stub=1.
import * as THREE from '../../vendor/three.module.js';

export const KINDS = [
  { id: 'ember',   name: 'Ember',   power: 'Fireball',    accent: 0xff7a1a, speed: 3.4, reach: 0.65, scale: 1.0,  desc: 'Fast and flat.' },
  { id: 'glace',   name: 'Glace',   power: 'Ice Ball',    accent: 0x7fd8ff, speed: 2.9, reach: 0.65, scale: 1.0,  desc: 'Freezes whoever receives it.' },
  { id: 'mirage',  name: 'Mirage',  power: 'Split',       accent: 0xb57bff, speed: 3.1, reach: 0.65, scale: 1.0,  desc: 'Two balls, one is fake.' },
  { id: 'boulder', name: 'Boulder', power: 'Quake Slam',  accent: 0x9aa3ad, speed: 2.3, reach: 1.15, scale: 1.2, desc: 'Shoves rivals away.' },
  { id: 'wisp',    name: 'Wisp',    power: 'Vanish',      accent: 0x5ff0c8, speed: 3.8, reach: 0.65, scale: 1.0,  desc: 'The ball disappears.' },
  { id: 'milo',    name: 'Milo',    power: 'Clean Spike', accent: 0xffc93c, speed: 3.2, reach: 0.7,  scale: 1.0,  desc: 'Strong and straight.' },
];
export const MODEL_OPTIONS = { urls: {} };

const TEAM = { player: 0x3b82f6, rival: 0xff5a5f };
const GREY = new THREE.Color(0x9ca3af);
const ICE = new THREE.Color(0xbfeaff);
const SIZE = 2 / 1.65; // the primitives are 1.65 tall, the contract asks for 2.0
const kindOf = (id) => KINDS.find((k) => k.id === id) || KINDS[0];

export function createCharacter(kindId, team) {
  const kind = kindOf(kindId);
  const group = new THREE.Group();
  const rig = new THREE.Group();
  rig.scale.setScalar(kind.scale * SIZE);
  group.add(rig);

  const teamCol = new THREE.Color(TEAM[team] ?? TEAM.player);
  const bodyMat = new THREE.MeshStandardMaterial({ color: teamCol.clone(), roughness: 0.6 });
  const accMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(kind.accent), roughness: 0.5, emissive: new THREE.Color(kind.accent), emissiveIntensity: 0.15 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffd9b8, roughness: 0.7 });
  const base = { body: teamCol.clone(), acc: new THREE.Color(kind.accent), skin: new THREE.Color(0xffd9b8) };

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.45, 4, 12), bodyMat);
  body.position.y = 0.6; body.castShadow = true; rig.add(body);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 8, 20), accMat);
  belt.rotation.x = Math.PI / 2; belt.position.y = 0.55; rig.add(belt);
  const head = new THREE.Group(); head.position.y = 1.18; rig.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.29, 18, 14), skinMat);
  skull.castShadow = true; head.add(skull);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.34, 14), accMat);
  hat.position.y = 0.3; hat.castShadow = true; head.add(hat);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
  for (const x of [-0.1, 0.1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMat);
    e.position.set(x, 0.03, 0.26); head.add(e);
  }
  const arms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.36, 0.88, 0); rig.add(pivot);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.35, 4, 8), bodyMat);
    arm.position.y = -0.22; arm.castShadow = true; pivot.add(arm);
    arms.push(pivot);
  }
  const ice = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.6, 0.95),
    new THREE.MeshStandardMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.45, roughness: 0.1 }));
  ice.position.y = 0.8; ice.visible = false; rig.add(ice);

  const badge = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 4), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  badge.rotation.x = Math.PI; badge.visible = false; group.add(badge);

  const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.2, 12),
    new THREE.MeshBasicMaterial({ visible: false }));
  hitMesh.position.y = 1.1; group.add(hitMesh);

  let mode = 'idle', modeT = 0, modeD = 0.4, dim = 0, frozen = false;

  function applyColors() {
    const d = frozen ? 0 : dim * 0.7;
    bodyMat.color.copy(base.body).lerp(frozen ? ICE : GREY, frozen ? 0.6 : d);
    accMat.color.copy(base.acc).lerp(GREY, d);
    skinMat.color.copy(base.skin).lerp(frozen ? ICE : GREY, frozen ? 0.5 : d);
  }

  return {
    kind, group, hitMesh,
    setBadge(v) { badge.visible = !!v; },
    setMode(m, dur = 0) {
      mode = m; modeT = 0; modeD = dur || 0.4;
      frozen = m === 'frozen'; ice.visible = frozen; applyColors();
    },
    setDim(v) { dim = Math.max(0, Math.min(1, v)); applyColors(); },
    update(dt, t) {
      modeT += dt;
      let y = 0, lean = 0, armA = 0, headTilt = 0, squash = 1;
      if (mode === 'idle') { y = Math.abs(Math.sin(t * 2.2)) * 0.03; armA = 0.15; }
      else if (mode === 'run') { y = Math.abs(Math.sin(t * 14)) * 0.12; lean = 0.25; armA = Math.sin(t * 14) * 0.9; }
      else if (mode === 'ready') { y = Math.abs(Math.sin(t * 5)) * 0.04; armA = -0.6; squash = 0.94; }
      else if (mode === 'serveHold') armA = -1.2;
      else if (['dig', 'set', 'spike', 'serve', 'block', 'dive'].includes(mode)) {
        const p = Math.min(1, modeT / modeD), k = p < 0.4 ? p / 0.4 : 1 - (p - 0.4) / 0.6; // peak at 40 %
        armA = (mode === 'dig' ? -1.1 : -2.9) * k; lean = mode === 'dive' ? 1.3 * k : 0; squash = mode === 'dig' ? 1 - 0.15 * k : 1;
      } else if (mode === 'cheer') { y = Math.abs(Math.sin(t * 9)) * 0.35; armA = -2.8 + Math.sin(t * 18) * 0.3; }
      else if (mode === 'sad') { headTilt = 0.5; squash = 0.92; armA = 0.05; }
      rig.position.y = y;
      rig.rotation.x = lean;
      rig.scale.set(kind.scale * SIZE, kind.scale * SIZE * squash, kind.scale * SIZE);
      head.rotation.x = headTilt;
      arms[0].rotation.x = armA; arms[1].rotation.x = mode === 'run' ? -armA : armA;
      badge.position.y = 2.5 * kind.scale + Math.sin(t * 6) * 0.08;
    },
  };
}

// Stub portrait: a 2D canvas drawing (the real module renders the 3D model).
export function renderPortrait(renderer, kindId, team, size = 160) {
  const kind = kindOf(kindId);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const s = size / 160;
  g.fillStyle = hex(TEAM[team] ?? TEAM.player);
  g.beginPath(); g.ellipse(80 * s, 168 * s, 62 * s, 50 * s, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffd9b8';
  g.beginPath(); g.arc(80 * s, 82 * s, 42 * s, 0, Math.PI * 2); g.fill();
  g.fillStyle = hex(kind.accent);
  g.beginPath(); g.moveTo(46 * s, 58 * s); g.lineTo(114 * s, 58 * s); g.lineTo(80 * s, 6 * s); g.closePath(); g.fill();
  g.fillStyle = '#111827';
  g.beginPath(); g.arc(66 * s, 86 * s, 6 * s, 0, Math.PI * 2); g.arc(94 * s, 86 * s, 6 * s, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#111827'; g.lineWidth = 4 * s; g.lineCap = 'round';
  g.beginPath(); g.arc(80 * s, 98 * s, 12 * s, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
  return c.toDataURL('image/png');
}

const BALL_STYLE = {
  plain: { color: 0xfff7d6, emissive: 0x000000 },
  fire: { color: 0xff7a1a, emissive: 0xff3d00 },
  ice: { color: 0xc9f1ff, emissive: 0x3fb7ff },
  twin: { color: 0xd9b8ff, emissive: 0x8a4dff },
  heavy: { color: 0x6b7280, emissive: 0x111111 },
  ghost: { color: 0xb8fff0, emissive: 0x2fd6aa },
  clean: { color: 0xffe08a, emissive: 0xffa800 },
  steam: { color: 0xffffff, emissive: 0xff9a6a },
  meteor: { color: 0x5b3a2e, emissive: 0xff4a00 },
  phantom: { color: 0xd0c0ff, emissive: 0x4fe0c0 },
};

export function createBall() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, transparent: true });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), mat);
  mesh.castShadow = true; group.add(mesh);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 6, 24),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, transparent: true }));
  mesh.add(stripe);
  let sq = 0;
  const api = {
    group,
    setStyle(style) {
      const s = BALL_STYLE[style] || BALL_STYLE.plain;
      mat.color.setHex(s.color); mat.emissive.setHex(s.emissive); mat.emissiveIntensity = 0.6;
    },
    setOpacity(a) { mat.opacity = a; stripe.material.opacity = a; mesh.visible = a > 0.01; },
    squash(a) { sq = a; },
    update(dt, t, vel) {
      const v = vel ? Math.hypot(vel.x, vel.z) : 3;
      mesh.rotation.x += dt * v * 2; mesh.rotation.z += dt * v; sq *= Math.exp(-dt * 12);
      group.scale.set(1 + sq * 0.4, 1 - sq * 0.4, 1 + sq * 0.4);
    },
  };
  api.setStyle('plain');
  return api;
}

const FX_COLOR = { plain: 0xffffff, fire: 0xff7a1a, ice: 0x9fe4ff, twin: 0xc49bff, heavy: 0x9aa3ad, ghost: 0x7ff5d6, clean: 0xffd76a, steam: 0xffe6dc, meteor: 0xff5a1a, phantom: 0xa7b8ff };

export function createFx(scene) {
  const parts = [];
  const sphere = new THREE.SphereGeometry(1, 8, 6);
  function spawn(pos, color, vel, life, size) {
    let p = parts.find((q) => !q.alive);
    if (!p) {
      if (parts.length > 260) return;
      const m = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      scene.add(m);
      p = { m, vel: new THREE.Vector3() };
      parts.push(p);
    }
    p.alive = true; p.t = 0; p.life = life; p.size = size; p.grav = vel.lengthSq() > 0 ? 9 : 0;
    p.m.visible = true; p.m.position.copy(pos); p.vel.copy(vel);
    p.m.material.color.setHex(color); p.m.material.opacity = 1; p.m.scale.setScalar(size);
  }
  const v = new THREE.Vector3();
  const rings = [];
  function ringMesh() {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; scene.add(m); return m;
  }
  const glow = (rgb) => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(' + rgb + ')'); gr.addColorStop(1, 'rgba(' + rgb.replace(/[^,]+$/, '0') + ')');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  };
  const blob = glow('0,0,0,0.55'), soft = glow('255,255,255,0.95');

  return {
    burst(pos, color, count = 12) {
      for (let i = 0; i < count; i++) {
        v.set(Math.random() - 0.5, Math.random() * 0.9 + 0.3, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 3);
        spawn(pos, color, v, 0.45 + Math.random() * 0.25, 0.07 + Math.random() * 0.06);
      }
    },
    trail(pos, style) {
      v.set(0, 0, 0);
      spawn(pos, FX_COLOR[style] ?? 0xffffff, v, style === 'fire' ? 0.3 : 0.22, style === 'heavy' ? 0.2 : 0.16);
    },
    shockwave(pos, color, radius) {
      const m = ringMesh(); m.position.set(pos.x, 0.15, pos.z);
      m.material.color.setHex(color);
      rings.push({ m, t: 0, r: radius });
    },
    dust(pos) { for (let i = 0; i < 6; i++) { v.set(Math.random() - 0.5, 0.35, Math.random() - 0.5).multiplyScalar(2); spawn(pos, 0xf3e3c3, v, 0.4, 0.09); } },
    createLanding() {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.13; const group = new THREE.Group(); group.add(m); scene.add(group);
      return { group, set(p, color) { m.material.color.setHex(color); m.material.opacity = 0.35 + 0.6 * p; m.scale.setScalar(1.15 - 0.45 * p); }, setVisible(vis) { group.visible = vis; } };
    },
    createShadow() {
      const group = new THREE.Group();
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9),
        new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.12; group.add(m); scene.add(group);
      return {
        group,
        set(x, z, height) {
          group.position.set(x, 0, z);
          const k = Math.max(0.35, 1 - height * 0.08);
          m.scale.setScalar(k); m.material.opacity = k;
        },
      };
    },
    update(dt) {
      for (const p of parts) {
        if (!p.alive) continue;
        p.t += dt;
        const k = 1 - p.t / p.life;
        if (k <= 0) { p.alive = false; p.m.visible = false; continue; }
        p.vel.y -= p.grav * dt;
        p.m.position.addScaledVector(p.vel, dt);
        p.m.material.opacity = k;
        p.m.scale.setScalar(p.size * (0.4 + 0.6 * k));
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]; r.t += dt;
        const p = Math.min(1, r.t / 0.4);
        r.m.scale.setScalar(Math.max(0.01, r.r * (1 - Math.pow(1 - p, 3))));
        r.m.material.opacity = 1 - Math.max(0, (r.t - 0.25) / 0.35);
        if (r.t > 0.6) { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); rings.splice(i, 1); }
      }
    },
  };
}
