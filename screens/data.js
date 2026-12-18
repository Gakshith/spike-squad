// Spike Squad screens: one mock world for every page. Names and prices are placeholders.
// Real numbers come from the game: characters from src/characters.js (KINDS), powers and combos from src/match.js (T).
// Read it through app.state; change it with app.set(patch). Never import and mutate `world` directly.

export const LEAGUES = [
  { id: 'sand',     name: 'Sand',     min: 0,    color: '#e9c98f', deep: '#b98d45' },
  { id: 'bronze',   name: 'Bronze',   min: 400,  color: '#e0915a', deep: '#9c5526' },
  { id: 'silver',   name: 'Silver',   min: 1000, color: '#c3d0df', deep: '#7c8ba1' },
  { id: 'gold',     name: 'Gold',     min: 2000, color: '#ffcf33', deep: '#d99a00' },
  { id: 'champion', name: 'Champion', min: 3500, color: '#b07bff', deep: '#6e35d0' },
];
export function leagueOf(trophies) {
  let l = LEAGUES[0];
  for (const x of LEAGUES) if (trophies >= x.min) l = x;
  return l;
}
export function nextLeague(trophies) {
  return LEAGUES.find((x) => x.min > trophies) || null;
}

// The five real characters (numbers equal KINDS in src/characters.js) and locked placeholders.
// stats are 0..1 for bars: speed 2.3..3.8 m/s, reach 0.65..1.15 m.
export const CHARACTERS = [
  { id: 'ember',   name: 'Ember',   power: 'Fireball',   accent: '#ff7a1a', speed: 3.4, reach: 0.65, cd: 1, rarity: 'rare',   role: 'Spiker',
    desc: 'A fast, flat shot. Only someone close can stop it.', owned: true, level: 7, cards: 46, cardsNext: 80, line: 'Burns hot, hits flat.' },
  { id: 'glace',   name: 'Glace',   power: 'Ice Ball',   accent: '#7fd8ff', speed: 2.9, reach: 0.65, cd: 1, rarity: 'rare',   role: 'Setter',
    desc: 'A slow lob. Whoever returns it is frozen for 3 turns.', owned: true, level: 6, cards: 30, cardsNext: 60, line: 'Cool head, cold ball.' },
  { id: 'mirage',  name: 'Mirage',  power: 'Split',      accent: '#b57bff', speed: 3.1, reach: 0.65, cd: 1, rarity: 'epic',   role: 'Trickster',
    desc: 'Two balls fly over. Only one is real.', owned: true, level: 5, cards: 12, cardsNext: 40, line: 'Now you see two.' },
  { id: 'boulder', name: 'Boulder', power: 'Quake Slam', accent: '#9aa3ad', speed: 2.3, reach: 1.15, cd: 2, rarity: 'epic',   role: 'Blocker',
    desc: 'The shockwave shoves rivals away from the landing spot.', owned: true, level: 6, cards: 22, cardsNext: 60, line: 'The wall at the net.' },
  { id: 'wisp',    name: 'Wisp',    power: 'Vanish',     accent: '#5ff0c8', speed: 3.8, reach: 0.65, cd: 1, rarity: 'legend', role: 'Libero',
    desc: 'The ball disappears in flight and shows up late.', owned: true, level: 4, cards: 6, cardsNext: 20, line: 'Fastest feet on the sand.' },
  // locked placeholders: art, names and powers to come
  { id: 'tide',  name: 'Tide',  power: 'Wave Serve', accent: '#2a9fd8', speed: 3.0, reach: 0.8, cd: 1, rarity: 'rare',   role: '?', desc: 'Coming soon.', owned: false, placeholder: true, unlock: 'Trophy road, 1,500' },
  { id: 'volt',  name: 'Volt',  power: 'Chain Spike', accent: '#ffd23f', speed: 3.6, reach: 0.7, cd: 2, rarity: 'epic',   role: '?', desc: 'Coming soon.', owned: false, placeholder: true, unlock: 'Season 4 pass' },
  { id: 'bloom', name: 'Bloom', power: 'Petal Drift', accent: '#ff86b7', speed: 3.2, reach: 0.75, cd: 1, rarity: 'legend', role: '?', desc: 'Coming soon.', owned: false, placeholder: true, unlock: 'Shop, 900 diamonds' },
];
export const charById = (id) => CHARACTERS.find((c) => c.id === id);
export const SPEED = [2.3, 3.8];
export const REACH = [0.65, 1.15];
export const statOf = (c) => ({
  speed: (c.speed - SPEED[0]) / (SPEED[1] - SPEED[0]) * 0.8 + 0.2,
  reach: (c.reach - REACH[0]) / (REACH[1] - REACH[0]) * 0.8 + 0.2,
});
export const art = {
  bust: (id) => `assets/chars/${id}_bust.png`,
  full: (id) => `assets/chars/${id}_full.png`,
};

// Combos from T.combo in src/match.js: two partners on the same side, one passes, the other spikes.
export const COMBOS = [
  { id: 'steam',   name: 'Steam Blast',   kinds: ['glace', 'ember'],   desc: 'A fast scald that freezes for 2 turns.' },
  { id: 'meteor',  name: 'Meteor',        kinds: ['boulder', 'ember'], desc: 'A falling fireball that shoves on landing.' },
  { id: 'phantom', name: 'Phantom Twins', kinds: ['mirage', 'wisp'],   desc: 'Two balls, both vanish, one is real.' },
];

export const RARITY = {
  common: { name: 'Common', color: '#9fb0c8' },
  rare:   { name: 'Rare',   color: '#3fa2ff' },
  epic:   { name: 'Epic',   color: '#a35cff' },
  legend: { name: 'Legend', color: '#ffb21a' },
};

// Ball skins. how = how to get it, shown on the Balls page.
export const BALLS = [
  { id: 'classic',    name: 'Classic',    rarity: 'common', owned: true,  how: 'Starter',             colors: ['#ffffff', '#2f6fe0', '#ffcf33'], trail: 'None' },
  { id: 'beach',      name: 'Beach',      rarity: 'common', owned: true,  how: 'Trophy road, 400',    colors: ['#ffffff', '#ff5a5f', '#2a9fd8'], trail: 'Sand puff' },
  { id: 'watermelon', name: 'Watermelon', rarity: 'rare',   owned: true,  how: 'Shop, 600 coins',     colors: ['#3fae4a', '#1d7a2c', '#ff5d6c'], trail: 'Seeds' },
  { id: 'fire',       name: 'Fire',       rarity: 'epic',   owned: false, how: 'Season pass, step 18', colors: ['#ff7a1a', '#ffcf33', '#e5383b'], trail: 'Flames' },
  { id: 'ice',        name: 'Ice',        rarity: 'epic',   owned: false, how: 'Trophy road, 2,000',  colors: ['#dff6ff', '#7fd8ff', '#2a9fd8'], trail: 'Frost' },
  { id: 'galaxy',     name: 'Galaxy',     rarity: 'legend', owned: false, how: 'Shop, 450 diamonds',  colors: ['#2b1d5c', '#a35cff', '#5ff0c8'], trail: 'Stardust' },
  { id: 'gold',       name: 'Gold',       rarity: 'legend', owned: false, how: 'Champion league',     colors: ['#ffcf33', '#d99a00', '#fff1b8'], trail: 'Glitter' },
];

export const world = {
  player: {
    name: 'Player_7', tag: '#SPK7Q2', title: 'Net Boss', avatar: 'ember',
    level: 12, xp: 340, xpNext: 500,
    wins: 214, losses: 151, bestStreak: 9, matches: 365, favourite: 'ember',
    badges: ['first-win', 'streak-5', 'combo-master', 'silver'],
  },
  trophies: 1240,
  coins: 2450,
  diamonds: 85,
  // "on fire": 3+ wins in a row. Beating someone on fire pays their bounty.
  streak: 4,
  bounty: 40,

  // two front, one middle, two back. slot ids are fixed; values are character ids.
  team: { fl: 'ember', fr: 'boulder', mid: 'mirage', bl: 'glace', br: 'wisp' },
  slots: [
    { id: 'fl',  role: 'front',  label: 'Front left' },
    { id: 'fr',  role: 'front',  label: 'Front right' },
    { id: 'mid', role: 'middle', label: 'Middle' },
    { id: 'bl',  role: 'back',   label: 'Back left' },
    { id: 'br',  role: 'back',   label: 'Back right' },
  ],
  ball: 'classic',

  rival: { id: 'f3', name: 'SandShark', record: { w: 6, l: 7 } },

  friends: [
    { id: 'f1', name: 'Nova_K',     status: 'online',  trophies: 1415, avatar: 'glace',   record: { w: 4, l: 3 }, seen: 'now' },
    { id: 'f2', name: 'blockparty', status: 'match',   trophies: 1302, avatar: 'boulder', record: { w: 2, l: 5 }, seen: 'in a match' },
    { id: 'f3', name: 'SandShark',  status: 'online',  trophies: 1288, avatar: 'wisp',    record: { w: 6, l: 7 }, seen: 'now', rival: true },
    { id: 'f4', name: 'Miko',       status: 'offline', trophies: 1190, avatar: 'mirage',  record: { w: 8, l: 2 }, seen: '2h ago' },
    { id: 'f5', name: 'Dig_Deep',   status: 'match',   trophies: 980,  avatar: 'ember',   record: { w: 3, l: 1 }, seen: 'in a match' },
    { id: 'f6', name: 'Tomo',       status: 'offline', trophies: 860,  avatar: 'glace',   record: { w: 1, l: 1 }, seen: 'yesterday' },
    { id: 'f7', name: 'ace_of_sand',status: 'offline', trophies: 2105, avatar: 'boulder', record: { w: 0, l: 2 }, seen: '3d ago' },
    { id: 'f8', name: 'Pip',        status: 'online',  trophies: 512,  avatar: 'wisp',    record: { w: 5, l: 0 }, seen: 'now' },
  ],
  requests: [
    { id: 'r1', name: 'LuckyLob', trophies: 1120, avatar: 'mirage' },
    { id: 'r2', name: 'Spikezilla', trophies: 1380, avatar: 'ember' },
  ],
  friendCode: 'SPK-7Q2-WAVE',

  season: {
    n: 3, name: 'Sunset Cup', theme: 'Sunset beach: warm sky, lanterns on the net.',
    daysLeft: 12, step: 9, steps: 30, stars: 14, starsPerStep: 20, premium: false,
    ball: 'fire', outfit: 'Lantern Ember', court: 'Sunset Pier',
    events: [
      { id: 'court', name: 'Court of the day', detail: 'Sunset Pier: double stars', ends: '6h' },
      { id: 'cup',   name: 'Weekend Cup',     detail: '8 wins before you lose 3', ends: '2d' },
    ],
  },

  daily: {
    day: 4, claimedToday: false, saves: 1, // one free streak save a week
    rewards: [
      { day: 1, kind: 'coins', amount: 100 }, { day: 2, kind: 'coins', amount: 150 }, { day: 3, kind: 'diamonds', amount: 5 },
      { day: 4, kind: 'coins', amount: 250 }, { day: 5, kind: 'stars', amount: 10 }, { day: 6, kind: 'diamonds', amount: 10 },
      { day: 7, kind: 'chest', amount: 1 },
    ],
    tasks: [
      { id: 't1', text: 'Win 2 trophy matches', done: 1, of: 2, reward: { kind: 'coins', amount: 120 } },
      { id: 't2', text: 'Score with a combo',   done: 1, of: 1, reward: { kind: 'stars', amount: 5 }, ready: true },
      { id: 't3', text: 'Play a friend match',  done: 0, of: 1, reward: { kind: 'diamonds', amount: 3 } },
    ],
    drops: [
      { id: 'd1', state: 'ready',  kind: 'chest' },
      { id: 'd2', state: 'timer',  left: '1h 20m' },
      { id: 'd3', state: 'timer',  left: '3h 05m' },
      { id: 'd4', state: 'empty' },
    ],
  },

  shop: {
    starter: { name: 'Starter Pack', price: '$1.99', was: '$9.99', items: [{ kind: 'diamonds', amount: 120 }, { kind: 'coins', amount: 2000 }, { kind: 'outfit', name: 'Beach Glace' }], endsIn: '2d 4h' },
    club: { name: 'Squad Club', price: '$4.99 / month', perks: ['Season pass included', '+10% coins after every win', 'Club ball and name colour'] },
    diamonds: [
      { amount: 80, price: '$0.99' }, { amount: 500, price: '$4.99', tag: 'Popular' },
      { amount: 1200, price: '$9.99', tag: '+20%' }, { amount: 2600, price: '$19.99', tag: 'Best value' },
    ],
    coins: [
      { amount: 1000, cost: 60 }, { amount: 5500, cost: 300 }, { amount: 12000, cost: 600 },
    ],
    offers: [
      { id: 'o1', kind: 'outfit', name: 'Lantern Ember', char: 'ember', cost: { kind: 'diamonds', amount: 250 }, left: '9h' },
      { id: 'o2', kind: 'ball', name: 'Watermelon', ball: 'watermelon', cost: { kind: 'coins', amount: 600 }, left: '9h', owned: true },
      { id: 'o3', kind: 'ball', name: 'Galaxy', ball: 'galaxy', cost: { kind: 'diamonds', amount: 450 }, left: '9h' },
    ],
  },

  settings: { sound: true, music: true, vibration: true, language: 'English', version: '0.9.0 (design)' },

  // The last match, for the Result page. Pages that start a match pass their own params instead.
  lastMatch: {
    mode: 'trophy', win: true, you: 7, rival: 5,
    rivalName: 'SandShark', rivalTrophies: 1288, rivalTeam: ['wisp', 'glace', 'boulder', 'mirage', 'ember'],
    trophies: 31, coins: 60, stars: 4, bountyWon: 0,
    best: { who: 'mirage', text: 'Mirage split the ball on match point. They dived for the fake one.' },
  },
};

// Bots and rivals for Match found: placeholder names.
export const RIVALS = [
  { name: 'SandShark', trophies: 1288, team: ['wisp', 'glace', 'boulder', 'mirage', 'ember'], rival: true, title: 'Your rival' },
  { name: 'KaiWaves', trophies: 1262, team: ['ember', 'boulder', 'wisp', 'glace', 'mirage'] },
  { name: 'net_ninja', trophies: 1219, team: ['mirage', 'wisp', 'ember', 'boulder', 'glace'] },
];

export const fmt = (n) => Math.round(n).toLocaleString('en-US');
