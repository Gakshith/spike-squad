// The backup route: the same game messages through a public MQTT broker, for two phones that cannot reach each other.
// Used by src/net.js. Public brokers can be read by anyone, so everything is encrypted with a key made from the secret in
// the invite link, and even the topic names say nothing. Behaviour and numbers: docs/game-notes.md "Backup route".
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const R = {
  perSecond: 9,                // packets a phone may send: emqx.io silently drops everything above 10 a second
  lazy: 130,                   // ms a ping or a confirmation may wait for a packet that goes out anyway
   resendMin: 260, resendMax: 1200,
  choose: 700,                 // ms the guest waits for a second broker to answer before it takes the fastest
  hello: 1200,                 // ms between knocks until the other phone answers
  connectTime: 8000, again: 2000, keepAlive: 60, pingEvery: 25000,
  packetMax: 16000, batch: 12, waitingMax: 400, strangers: 6,
};
const now = () => performance.now();
const utf8 = new TextEncoder(), text = new TextDecoder();
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
export const randomText = (n, letters = LETTERS) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (v) => letters[v % letters.length]).join('');
export const newSecret = () => randomText(26);                                   // about 150 bits
export const isSecret = (v) => typeof v === 'string' && /^[A-Za-z0-9]{22,40}$/.test(v);
export const relayPossible = () => !!(globalThis.crypto?.subtle && globalThis.WebSocket);   // Web Crypto needs https

// ================================================================ MQTT 3.1.1, the five messages we need
function mqtt(url, { onReady, onMessage, onDown }) {
  let ws, ready = false, dead = false, buffer = new Uint8Array(0), pinged = 0, packetId = 0;
  const field = (s) => { const b = utf8.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  function packet(type, head, body = new Uint8Array(0)) {
    const length = [], size = head.length + body.length;
    for (let n = size; ;) { const d = n % 128; n = Math.floor(n / 128); length.push(n ? d | 128 : d); if (!n) break; }
    const out = new Uint8Array(1 + length.length + size);
    out[0] = type; out.set(length, 1); out.set(head, 1 + length.length); out.set(body, 1 + length.length + head.length);
    return out;
  }
  const write = (p) => { if (ws.readyState === 1) ws.send(p); };
  function down() {
    if (dead) return;
    dead = true; ready = false; clearTimeout(opening); clearInterval(pinger);
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    try { ws.close(); } catch { /* already closed */ }
    onDown();
  }
  function read(p, bodyAt) {
    const type = p[0] >> 4;
    if (type === 2) { if (p[bodyAt + 1] !== 0) return down(); ready = true; clearTimeout(opening); onReady(); }   // connected, or refused
    else if (type === 3 && (p[0] & 6) === 0) {                                                                  // a message, QoS 0
      const n = (p[bodyAt] << 8) | p[bodyAt + 1];
      if (bodyAt + 2 + n <= p.length) onMessage(text.decode(p.subarray(bodyAt + 2, bodyAt + 2 + n)), p.slice(bodyAt + 2 + n));
    } else if (type === 13) pinged = 0;
  }
  const opening = setTimeout(down, R.connectTime);
  const pinger = setInterval(() => { if (pinged && now() - pinged > R.pingEvery - 2000) return down(); if (ready) { pinged = pinged || now(); write(packet(0xc0, [])); } }, R.pingEvery);
  ws = new WebSocket(url, 'mqtt');
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => write(packet(0x10, [...field('MQTT'), 4, 2, R.keepAlive >> 8, R.keepAlive & 255, ...field('ss' + randomText(18))]));
  ws.onclose = ws.onerror = down;
  ws.onmessage = (e) => {                          // messages can be split over frames, or share one
    if (!(e.data instanceof ArrayBuffer)) return;
    const more = new Uint8Array(e.data), all = new Uint8Array(buffer.length + more.length);
    all.set(buffer); all.set(more, buffer.length); buffer = all;
    while (!dead && buffer.length >= 2) {
      let i = 1, size = 0, unit = 1, whole = false;
      while (i < buffer.length && i < 5) { size += (buffer[i] & 127) * unit; unit *= 128; if (!(buffer[i++] & 128)) { whole = true; break; } }
      if (size > R.packetMax || (!whole && i >= 5)) return down();
      if (!whole || buffer.length < i + size) return;
      const one = buffer.slice(0, i + size); buffer = buffer.slice(i + size);
      read(one, i);
    }
  };
  return {
    get ready() { return ready; }, get busy() { return ws.bufferedAmount > 16000; },
    subscribe(topic) { packetId = (packetId % 60000) + 1; write(packet(0x82, [packetId >> 8, packetId & 255, ...field(topic), 0])); },
    publish(topic, bytes) { write(packet(0x30, field(topic), bytes)); },
    close() { onDown = () => {}; if (ready) write(packet(0xe0, [])); down(); },
  };
}

// ================================================================ a secret becomes a key and two topics
async function makeLane(secret, role) {
  const base = await crypto.subtle.importKey('raw', utf8.encode(secret), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const how = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: utf8.encode('spike-squad-relay-1'), info: utf8.encode(info) });
  const key = await crypto.subtle.deriveKey(how('key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const name = Array.from(new Uint8Array(await crypto.subtle.deriveBits(how('topic'), base, 128)), (b) => b.toString(16).padStart(2, '0')).join('');
  const toHost = `spike-squad/${name}/h`, toGuest = `spike-squad/${name}/g`, host = role === 'host';
  return {
    secret, hear: host ? toHost : toGuest, speak: host ? toGuest : toHost,
    async seal(o) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(this.speak) }, key, utf8.encode(JSON.stringify(o))));
      const out = new Uint8Array(12 + data.length); out.set(iv); out.set(data, 12); return out;
    },
    async open(bytes) {                            // throws for anything not made with our secret, or sent back to its sender
      return JSON.parse(text.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: utf8.encode(this.hear) }, key, bytes.subarray(12))));
    },
  };
}

// ================================================================ the hub: both brokers, every secret, and the lines on them
// A line is one conversation with one other page. It looks the same to net.js as a direct connection:
// { kind, open, send(m) ordered and repeated until confirmed, sendFast(m) newest only, close(), onmessage, onclose }
//
// packet: { s: my session, d: yours, n: packet number, a: your last message I have in order, r: [[number, message]...], f: snapshot }
// knock:  { s, y: 1 } guest -> host, answered { s, d, y: 1 }. The host believes a line only when a packet names its fresh session,
// so a recorded conversation played back by a stranger opens nothing.
export function createRelay(role, { onLine }) {
  const host = role === 'host';
  const lanes = [], lines = [];
  let offers = [];                                 // guest: the host's answers so far
  let want = 'off', closed = false;                // 'off' | 'all' | a broker
  const brokers = BROKERS.map((url) => ({ url, link: null, tryAt: -1e9, me: randomText(12), knockedAt: -1e9, sent: [], chain: Promise.resolve(), subscribed: new Set(), blockedUntil: 0 }));
  const wanted = (b) => !closed && (want === 'all' || want === b);

  function connect(b) {
    b.tryAt = now(); b.subscribed.clear();
    b.link = mqtt(b.url, {
      onReady: () => { b.knockedAt = -1e9; tick(); },
      onMessage: (topic, bytes) => {
        const lane = lanes.find((l) => l.hear === topic);
        if (!lane || bytes.length < 30) return;
        b.chain = b.chain.then(async () => { let p; try { p = await lane.open(bytes); } catch { return; } if (p && typeof p === 'object') take(b, lane, p); }).catch(() => {});
      },
      onDown: () => { b.link = null; b.tryAt = now(); },
    });
  }
  const room = (b) => { const t = now(); while (b.sent.length && t - b.sent[0] > 1000) b.sent.shift(); return R.perSecond - b.sent.length; };
  function post(b, lane, o) {
    if (!b.link || !b.link.ready || now() < b.blockedUntil) return;
    b.sent.push(now());
    const link = b.link;
    b.out = (b.out || Promise.resolve()).then(() => lane.seal(o)).then((bytes) => link.publish(lane.speak, bytes)).catch(() => {});   // one after the other, to keep the order
  }

  function makeLine(b, lane, me, peer) {
    const L = {
      kind: 'relay', broker: new URL(b.url).hostname, b, lane, me, peer, open: false, dead: false, born: now(),
      out: [], nextOut: 1, heardTo: 0, early: new Map(), n: 0, lastN: 0, ackDue: 0, fast: null, rtt: 300,
      onmessage: null, onclose: null,
      send(m) { if (L.dead) return; L.out.push({ q: L.nextOut++, m, at: -1e9, first: 0, born: now(), lazy: m.k === 'ping' || m.k === 'pong' });
        if (L.out.length > R.waitingMax) return L.close();
        if (!host) flush(L);                       // the host's events wait a moment for the picture that belongs to them
      },
      sendFast(m) { if (!L.dead) { L.fast = m; flush(L); } },
      close() { if (L.dead) return; flush(L, true); L.dead = true; L.open = false; lines.splice(lines.indexOf(L), 1); L.onclose?.(); },
    };
    lines.push(L);
    return L;
  }
  function flush(L, last = false) {
    if (L.dead || !L.open || !L.b.link?.ready || L.b.link.busy || room(L.b) < 1) return;
    const t = now(), patience = Math.max(R.resendMin, Math.min(R.resendMax, L.rtt * 1.6 + 80));
    const due = L.out.filter((o) => last || t - o.at > patience).slice(0, R.batch);
    const picture = !!L.fast;                      // made just now, so it goes just now; net.js times them
    if (!last && !picture && !due.some((o) => !o.lazy || t - o.born > R.lazy) && !(L.ackDue && t - L.ackDue > R.lazy)) return;
    const p = { s: L.me, d: L.peer, n: ++L.n, a: L.heardTo };
    if (due.length) { p.r = due.map((o) => [o.q, o.m]); for (const o of due) { o.first ||= t; o.resent = o.at > 0; o.at = t; } }
    if (picture) { p.f = L.fast; L.fast = null; }
    L.ackDue = 0;
    post(L.b, L.lane, p);
  }

  const word = (v) => typeof v === 'string' && v.length >= 8 && v.length <= 24;
  const count = (v) => Number.isInteger(v) && v >= 0 && v < 1e9;
  function take(b, lane, p) {
    if (!word(p.s) || closed) return;
    if (p.y === 1) {
      if (host && p.d === undefined) {             // somebody with the link knocks
        let L = lines.find((l) => l.b === b && l.lane === lane && l.peer === p.s);
        if (L && L.open) return;
        const waiting = lines.filter((l) => !l.open);
        if (!L && waiting.length >= R.strangers) { const old = waiting[0]; old.dead = true; lines.splice(lines.indexOf(old), 1); }
        L ||= makeLine(b, lane, randomText(12), p.s);
        if (room(b) > 0) post(b, lane, { s: L.me, d: L.peer, y: 1 });
      } else if (!host && p.d === b.me && want === 'all' && !lines.length && !offers.some((o) => o.b === b)) {
        offers.push({ b, lane, peer: p.s, took: now() - b.knockedAt, at: now() });   // tick() takes the fastest
      }
      return;
    }
    const L = lines.find((l) => l.b === b && l.me === p.d && l.peer === p.s);
    if (!L || !count(p.n) || p.n <= L.lastN || !count(p.a)) return;
    L.lastN = p.n;
    if (!L.open) { L.open = true; onLine(L); }
    if (L.dead) return;
    const t = now();
    while (L.out.length && L.out[0].q <= p.a) { const o = L.out.shift(); if (!o.resent && o.first) L.rtt += (t - o.first - L.rtt) * 0.2; }
    if (Array.isArray(p.r)) {
      for (const r of p.r.slice(0, R.batch)) if (Array.isArray(r) && count(r[0]) && r[0] > L.heardTo && L.early.size < 200) L.early.set(r[0], r[1]);
      L.ackDue ||= t;
      while (!L.dead && L.early.has(L.heardTo + 1)) { const m = L.early.get(++L.heardTo); L.early.delete(L.heardTo); L.onmessage?.(m); }
    }
    if (!L.dead && p.f !== undefined) L.onmessage?.(p.f);
  }

  function tick() {
    const t = now();
    if (offers.length && (offers.length === brokers.length || t - offers[0].at > R.choose)) {
      const o = offers.sort((x, y) => x.took - y.took)[0];
      offers = [];
      if (want === 'all' && !lines.length) {
        const L = makeLine(o.b, o.lane, o.b.me, o.peer);
        L.open = true; o.b.me = randomText(12);    // the next search starts a new session
        onLine(L);
      }
    }
    for (const b of brokers) {
      if (!wanted(b)) { if (b.link) { const l = b.link; b.link = null; l.close(); } continue; }
      if (!b.link) { if (t - b.tryAt > R.again && t > b.blockedUntil && lanes.length) { try { connect(b); } catch { b.tryAt = t; } } continue; }
      if (!b.link.ready) continue;
      for (const l of lanes) if (l.hear && !b.subscribed.has(l.hear)) { b.subscribed.add(l.hear); b.link.subscribe(l.hear); }
      if (!host && want === 'all' && !lines.length && t - b.knockedAt > R.hello) { b.knockedAt = t; for (const l of lanes) if (l.hear) post(b, l, { s: b.me, y: 1 }); }
    }
    for (const L of [...lines]) { if (!L.open && t - L.born > 15000) { L.dead = true; lines.splice(lines.indexOf(L), 1); } else flush(L); }
  }
  const timer = setInterval(tick, 20);

  return {
    get ready() { return brokers.some((b) => b.link?.ready && b.subscribed.size); },
    addSecret(secret) {
      if (!isSecret(secret) || lanes.some((l) => l.secret === secret)) return;
      const spot = { secret, hear: null };           // taken at once, so a repeated offer does not add it twice
      lanes.push(spot);
      makeLane(secret, role).then((l) => {
        const i = lanes.indexOf(spot); if (i < 0) return;
        lanes[i] = l;
        while (lanes.length > 4) { const k = lanes.findIndex((x, j) => j > 0 && !lines.some((q) => q.lane === x)); if (k < 0) break; lanes.splice(k, 1); }   // the link's own secret stays
      }).catch(() => lanes.splice(lanes.indexOf(spot), 1));
    },
    // 'off', 'all' (search), or a line: keep only the broker it lives on
    use(w) { want = w && w.b ? w.b : w; if (want !== 'all') offers = [];
      if (want === 'off') for (const L of [...lines]) L.close(); },
    // sockets from before a sleep look open but are not. The numbering lives above them, so a conversation goes on.
    renew(silentFor = 0) { for (const b of brokers) { if (silentFor) b.blockedUntil = now() + silentFor; const l = b.link; b.link = null; b.tryAt = -1e9; b.knockedAt = -1e9; l?.close(); } },
    close() { for (const L of [...lines]) L.close(); setTimeout(() => { closed = true; clearInterval(timer); for (const b of brokers) { b.link?.close(); b.link = null; } }, 250); },
  };
}
