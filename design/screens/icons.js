// Spike Squad screens: the one icon set. 24x24 grid, round joins.
// Two families that share one hand:
//   "item" icons (coin, gem, trophy, star, tab icons ...) are filled, coloured and outlined in ink.
//   "ui" icons (back, close, gear, sound ...) are a single currentColor stroke or fill.
// Use: icon('coin') -> '<svg ...>' string.  icon('back', { size: 20, cls: 'x' }).
const INK = '#14203d';

function starPath(cx, cy, R, r, pts = 5, rot = -90) {
  let d = '';
  for (let i = 0; i < pts * 2; i++) {
    const a = ((rot + (i * 180) / pts) * Math.PI) / 180, rr = i % 2 ? r : R;
    d += (i ? 'L' : 'M') + (cx + rr * Math.cos(a)).toFixed(2) + ' ' + (cy + rr * Math.sin(a)).toFixed(2);
  }
  return d + 'Z';
}
function gearPath(cx = 12, cy = 12, R = 9.6, r = 7.4, teeth = 8) {
  let d = '';
  const step = (Math.PI * 2) / teeth, w = step * 0.26;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const p = [[a - step / 2 + w * 0.6, r], [a - w, R], [a + w, R], [a + step / 2 - w * 0.6, r]];
    p.forEach(([ang, rad], j) => { d += (i === 0 && j === 0 ? 'M' : 'L') + (cx + rad * Math.cos(ang)).toFixed(2) + ' ' + (cy + rad * Math.sin(ang)).toFixed(2); });
  }
  return d + 'Z';
}

const o = `stroke="${INK}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"`;
const s = 'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';

const ITEM = {
  coin: `<circle cx="12" cy="12" r="9.2" fill="#ffcf33" ${o}/><circle cx="12" cy="12" r="6" fill="none" stroke="#d99a00" stroke-width="2"/><path d="${starPath(12, 12, 3.4, 1.5)}" fill="#d99a00"/><path d="M6.6 8.4a6.6 6.6 0 0 1 3-2.6" fill="none" stroke="#fff6c9" stroke-width="1.6" stroke-linecap="round"/>`,
  gem: `<path d="M7.4 3.6h9.2l4.4 5.4L12 20.8 3 9z" fill="#3fc4ff" ${o}/><path d="M3 9h18M9.6 3.6 7.8 9 12 20.8 16.2 9l-1.8-5.4" fill="none" stroke="#1688c9" stroke-width="1.2" stroke-linejoin="round"/><path d="M7.4 3.6h2.2L7.8 9H3z" fill="#bff0ff"/><path d="M7.4 3.6h9.2l4.4 5.4L12 20.8 3 9z" fill="none" ${o}/>`,
  trophy: `<path d="M7.6 5.2H4.4c0 3.4 1.4 5.2 4 5.6M16.4 5.2h3.2c0 3.4-1.4 5.2-4 5.6" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/><path d="M6.8 3.4h10.4v5a5.2 5.2 0 0 1-10.4 0z" fill="#ffcf33" ${o}/><path d="M10.6 13.4h2.8v3.2h-2.8z" fill="#d99a00" ${o}/><rect x="7.2" y="16.4" width="9.6" height="4" rx="1.4" fill="#ffcf33" ${o}/><path d="M9 5.4v3" stroke="#fff6c9" stroke-width="1.6" stroke-linecap="round"/>`,
  star: `<path d="${starPath(12, 12.6, 10, 4.7)}" fill="#ffcf33" ${o}/><path d="M9.6 9.2l1.4-2.8" stroke="#fff6c9" stroke-width="1.6" stroke-linecap="round"/>`,
  ball: `<circle cx="12" cy="12" r="9.2" fill="#fff" ${o}/><path d="M12 12C12 8 10.2 5.2 6.8 3.9A9.2 9.2 0 0 1 21 13.1C19.2 10.6 15.6 10 12 12z" fill="#2f6fe0"/><path d="M12 12c-2 3.4-1.6 6.8.6 9.2A9.2 9.2 0 0 1 3.2 9.6C5.4 12.4 8.6 13.4 12 12z" fill="#ffcf33"/><path d="M12 12C12 8 10.2 5.2 6.8 3.9M12 12c3.6-2 7.2-1.4 9 1.1M12 12c-2 3.4-1.6 6.8.6 9.2" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="12" r="9.2" fill="none" ${o}/>`,
  fire: `<path d="M12 2.6c1 3.6 5.8 5.6 5.8 10.6a5.8 5.8 0 0 1-11.6 0c0-2.5 1.3-4 2.4-5 .2 1.7 1 2.7 2 3-.5-3.6.4-6.4 1.4-8.6z" fill="#ff7a1a" ${o}/><path d="M12 12.2c.6 1.6 2.5 2.4 2.5 4.4a2.5 2.5 0 0 1-5 0c0-1.6 1.3-2.7 2.5-4.4z" fill="#ffcf33"/>`,
  crown: `<path d="M3.6 8l4.4 3.6L12 4.6l4 7L20.4 8l-1.6 10.4H5.2z" fill="#ffcf33" ${o}/><path d="M5.6 15.4h12.8" stroke="#d99a00" stroke-width="1.6"/><circle cx="12" cy="4.4" r="1.4" fill="#e5484d" ${o}/>`,
  gift: `<rect x="4.4" y="11" width="15.2" height="9.6" rx="1.6" fill="#e5484d" ${o}/><rect x="3.2" y="7.6" width="17.6" height="4.4" rx="1.4" fill="#ff7075" ${o}/><path d="M10.6 7.6h2.8v13h-2.8z" fill="#ffcf33" ${o}/><path d="M12 7.6C10 3.8 6.2 4.2 7.2 7.4zM12 7.6c2-3.8 5.8-3.4 4.8-.2z" fill="#ffcf33" ${o}/>`,
  bag: `<path d="M9 8.4V6.6a3 3 0 0 1 6 0v1.8" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><path d="M4.6 8h14.8l-1.2 12.6H5.8z" fill="#ff9f1c" ${o}/><path d="M4.6 8h14.8l-.3 3H4.9z" fill="#ffc266"/><path d="M4.6 8h14.8l-1.2 12.6H5.8z" fill="none" ${o}/><circle cx="12" cy="14.6" r="2" fill="#fff6c9" ${o}/>`,
  jersey: `<path d="M8 3.6 3.4 6.4l2 4.2 2-1V20.4h9.2V9.6l2 1 2-4.2L16 3.6c-.6 1.6-2 2.6-4 2.6s-3.4-1-4-2.6z" fill="#2f6fe0" ${o}/><path d="M10.4 11.4h3.2v5.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  friends: `<circle cx="16.4" cy="7.8" r="3" fill="#13863c" ${o}/><path d="M13.6 13.6c3-.9 7.2.3 8.4 5.4h-5.6" fill="#13863c" ${o}/><path d="M2.4 19.6c.5-3.8 3.1-6 6.8-6s6.3 2.2 6.8 6z" fill="#1fb455" ${o}/><circle cx="9.2" cy="8.6" r="3.6" fill="#1fb455" ${o}/>`,
  lock: `<path d="M8.4 10.6V8a3.6 3.6 0 0 1 7.2 0v2.6" fill="none" stroke="${INK}" stroke-width="2.2"/><rect x="5.4" y="10.4" width="13.2" height="10" rx="2.6" fill="#9aa3b5" ${o}/><circle cx="12" cy="15" r="1.5" fill="${INK}"/><path d="M12 15.6v2" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`,
  bolt: `<path d="M13.6 2.6 5 13.6h6l-1.6 7.8 9-11.4h-6z" fill="#ffcf33" ${o}/>`,
  shield: `<path d="M12 2.8l7.6 2.8v6.2c0 5-3.4 8.4-7.6 10-4.2-1.6-7.6-5-7.6-10V5.6z" fill="currentColor" ${o}/><path d="M12 5.4l5 1.8v4.6c0 3.4-2.2 5.8-5 7z" fill="#fff" opacity=".28"/>`,
  medal: `<path d="M8 2.8h3l1 4.6-2.6 1.4zM16 2.8h-3l-1 4.6 2.6 1.4z" fill="#2f6fe0" ${o}/><circle cx="12" cy="14.6" r="6.4" fill="#ffcf33" ${o}/><path d="${starPath(12, 14.8, 3.6, 1.6)}" fill="#d99a00"/>`,
  chest: `<path d="M3.6 10.4h16.8v9.2H3.6z" fill="#c97a2b" ${o}/><path d="M3.6 10.4c0-4 3.2-6 8.4-6s8.4 2 8.4 6z" fill="#e39a45" ${o}/><path d="M3.6 10.4h16.8" stroke="${INK}" stroke-width="1.7"/><rect x="10" y="9" width="4" height="4.6" rx="1" fill="#ffcf33" ${o}/><path d="M7.4 4.9v14.7M16.6 4.9v14.7" stroke="#8a4f17" stroke-width="1.6"/>`,
  pass: `<rect x="3.4" y="5.4" width="17.2" height="13.2" rx="2.6" fill="#a35cff" ${o}/><path d="${starPath(12, 12.2, 4, 1.8)}" fill="#ffcf33" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/><path d="M6.6 5.4v13.2M17.4 5.4v13.2" stroke="${INK}" stroke-width="1.2" stroke-dasharray="1.6 1.6"/>`,
  bot: `<rect x="4.6" y="7.8" width="14.8" height="11.6" rx="3.4" fill="#9fb0c8" ${o}/><path d="M12 7.8V4.6" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="3.8" r="1.4" fill="#e5484d" ${o}/><circle cx="9.2" cy="13.2" r="1.7" fill="${INK}"/><circle cx="14.8" cy="13.2" r="1.7" fill="${INK}"/><path d="M9.8 16.6h4.4" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`,
  skull: `<path d="M12 3.2c-4.6 0-7.6 3-7.6 7 0 2.4 1.2 4 2.6 5v3.4h10V15.2c1.4-1 2.6-2.6 2.6-5 0-4-3-7-7.6-7z" fill="#fffaf0" ${o}/><circle cx="9" cy="10.8" r="2" fill="${INK}"/><circle cx="15" cy="10.8" r="2" fill="${INK}"/><path d="M10.4 18.6v-2M13.6 18.6v-2" stroke="${INK}" stroke-width="1.5"/>`,
};

const UI = {
  back: `<path d="M15 4.5 7.5 12l7.5 7.5" ${s} stroke-width="3"/>`,
  close: `<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" ${s} stroke-width="3"/>`,
  plus: `<path d="M12 5.5v13M5.5 12h13" ${s} stroke-width="3.2"/>`,
  check: `<path d="M5 12.6l4.4 4.4L19 7.4" ${s} stroke-width="3"/>`,
  chevron: `<path d="M9.5 5l7 7-7 7" ${s} stroke-width="2.8"/>`,
  down: `<path d="M5 9.5l7 7 7-7" ${s} stroke-width="2.8"/>`,
  up: `<path d="M12 19V6M6 11.5 12 5.5l6 6" ${s} stroke-width="2.8"/>`,
  gear: `<path d="${gearPath()}M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z" fill="currentColor" fill-rule="evenodd"/>`,
  play: `<path d="M8 5.2v13.6l11-6.8z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`,
  sound: `<path d="M4 9.4h3.6L12.2 5.6v12.8L7.6 14.6H4z" fill="currentColor"/><path d="M15.6 9a4.4 4.4 0 0 1 0 6M18.2 6.4a8 8 0 0 1 0 11.2" ${s}/>`,
  mute: `<path d="M4 9.4h3.6L12.2 5.6v12.8L7.6 14.6H4z" fill="currentColor"/><path d="M15.6 9.4l5 5M20.6 9.4l-5 5" ${s}/>`,
  music: `<path d="M9 17.6V6.2l10-2v11.4" ${s}/><circle cx="6.6" cy="17.6" r="2.6" fill="currentColor"/><circle cx="16.6" cy="15.6" r="2.6" fill="currentColor"/>`,
  vibrate: `<rect x="8" y="4" width="8" height="16" rx="2" ${s}/><path d="M4.4 9v6M19.6 9v6" ${s}/>`,
  globe: `<circle cx="12" cy="12" r="8.8" ${s}/><path d="M3.2 12h17.6M12 3.2c3 3.2 3 14.4 0 17.6-3-3.2-3-14.4 0-17.6z" ${s} stroke-width="2"/>`,
  help: `<circle cx="12" cy="12" r="8.8" ${s}/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.7.4-1 .9-1 1.7v.4" ${s}/><circle cx="12" cy="17" r="1.3" fill="currentColor"/>`,
  info: `<circle cx="12" cy="12" r="8.8" ${s}/><path d="M12 11v5.4" ${s}/><circle cx="12" cy="7.8" r="1.3" fill="currentColor"/>`,
  link: `<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" ${s}/>`,
  copy: `<rect x="8.4" y="8.4" width="11.6" height="11.6" rx="2.2" ${s}/><path d="M15.6 8.4V6.2a2.2 2.2 0 0 0-2.2-2.2H6.2A2.2 2.2 0 0 0 4 6.2v7.2a2.2 2.2 0 0 0 2.2 2.2h2.2" ${s}/>`,
  user: `<circle cx="12" cy="8" r="4" ${s}/><path d="M4 20.4c1-4 4.2-6 8-6s7 2 8 6" ${s}/>`,
  clock: `<circle cx="12" cy="12" r="8.8" ${s}/><path d="M12 7v5.2l3.4 2" ${s}/>`,
  chat: `<path d="M4 5h16v11H9.6L5.2 19.8V16H4z" ${s}/>`,
  eye: `<path d="M2.6 12s3.4-6.4 9.4-6.4 9.4 6.4 9.4 6.4-3.4 6.4-9.4 6.4S2.6 12 2.6 12z" ${s}/><circle cx="12" cy="12" r="2.8" fill="currentColor"/>`,
  swords: `<path d="M4.4 4.4l9.8 9.8M14.2 19.6l5.4-5.4M19.6 4.4 9.8 14.2M4.4 14.2l5.4 5.4M6.6 17.4l-2.2 2.2M17.4 17.4l2.2 2.2" ${s}/>`,
  edit: `<path d="M4.4 19.6h4L19 9l-4-4L4.4 15.6z" ${s}/>`,
  calendar: `<rect x="4" y="5.6" width="16" height="14.4" rx="2.4" ${s}/><path d="M4 10.2h16M8.4 3.6v4M15.6 3.6v4" ${s}/>`,
  swap: `<path d="M5 8.4h13.2l-3-3M19 15.6H5.8l3 3" ${s}/>`,
  share: `<path d="M12 15V4M7.4 8.4 12 3.8l4.6 4.6M5 13v6.4h14V13" ${s}/>`,
  person: `<circle cx="12" cy="7.6" r="4.2" fill="currentColor"/><path d="M3.6 21c.8-4.8 4-7.4 8.4-7.4s7.6 2.6 8.4 7.4z" fill="currentColor"/>`,
  dots: `<circle cx="5.5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="18.5" cy="12" r="2" fill="currentColor"/>`,
  refresh: `<path d="M19 12a7 7 0 1 1-2-4.9M19.4 4.4v4h-4" ${s}/>`,
  bell: `<path d="M6 16.4V11a6 6 0 0 1 12 0v5.4l1.6 1.8H4.4z" ${s}/><path d="M10 20.4h4" ${s}/>`,
};

export const ICONS = { ...ITEM, ...UI };

export function icon(name, { size = 24, cls = '', label = '' } = {}) {
  const body = ICONS[name];
  if (!body) return '';
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="ic ic-${name} ${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" ${a11y}>${body}</svg>`;
}
