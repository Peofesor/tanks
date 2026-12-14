/*
 * Venus Tanks – top-down ricochet tank battles on the surface of Venus.
 * Plain JavaScript + Canvas 2D, no dependencies.
 *
 *   VenusTanks.create(canvas, { overlay })   -> playable game
 *   VenusTanks.create(canvas, { demo: true }) -> self-playing attract mode
 *   VenusTanks.drawIcon(canvas, typeKey)      -> small tank portrait
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------
  // Constants
  // ------------------------------------------------------------------
  const TILE = 40, COLS = 24, ROWS = 16, W = COLS * TILE, H = ROWS * TILE;
  const EMPTY = 0, WALL = 1, CRATE = 2, LAVA = 3;
  const TANK_R = 15;
  const MINE_RADIUS = 78, MINE_TRIGGER = 44, MINE_FUSE = 9;
  const TAU = Math.PI * 2;
  const CAMPAIGN_LENGTH = 20;
  const STEP = 1 / 120;
  const SAVE_KEY = 'venusTanks.v1';

  const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const angDiff = (a, b) => {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };
  const hypot = Math.hypot;

  // ------------------------------------------------------------------
  // Tank roster
  // ------------------------------------------------------------------
  const TYPES = {
    player: {
      name: 'Venus Rover', color: '#3a86ff', dark: '#1b4fa8',
      speed: 140, bodyTurn: 11, bullets: 5, bounces: 1, bulletSpeed: 280, fireCd: 0.1, mines: 2,
      // only used when the AI drives the player tank (attract mode)
      turretTurn: 5, behave: 'kite', prefer: 240, bank: 1, predict: 0.6, dodge: 0.8, think: 1.2, jitter: 0.03,
    },
    a: {
      name: 'Sentry', desc: 'Stationary turret. Slow shells, one bounce.',
      color: '#d8b47c', dark: '#8c6b3c', speed: 0, turretTurn: 1.4,
      bullets: 1, bounces: 1, bulletSpeed: 185, fireCd: 2.4, mines: 0,
      behave: 'static', bank: 0, predict: 0, dodge: 0, think: 1, jitter: 0.08,
    },
    b: {
      name: 'Drifter', desc: 'Wanders around and fires on a whim.',
      color: '#8a99a8', dark: '#56636f', speed: 55, bodyTurn: 3, turretTurn: 2,
      bullets: 1, bounces: 1, bulletSpeed: 215, fireCd: 1.8, mines: 0,
      behave: 'wander', bank: 0, predict: 0, dodge: 0.15, think: 2.5, jitter: 0.1, randomFire: 0.18,
    },
    c: {
      name: 'Lancer', desc: 'Slow, but fires fast rockets straight at you.',
      color: '#2ec4b6', dark: '#13857b', speed: 45, bodyTurn: 2.5, turretTurn: 2.2,
      bullets: 1, bounces: 0, bulletSpeed: 430, rocket: true, fireCd: 2.2, mines: 0,
      behave: 'wander', bank: 0, predict: 0.3, dodge: 0.2, think: 3, jitter: 0.04,
    },
    d: {
      name: 'Sapper', desc: 'Quick and sneaky. Prefers mines over shells.',
      color: '#f4b400', dark: '#a87b00', speed: 110, bodyTurn: 5, turretTurn: 2.5,
      bullets: 1, bounces: 1, bulletSpeed: 220, fireCd: 2.4, mines: 3, mineChance: 0.65, mineCd: 2.5,
      behave: 'approach', minRange: 3, bank: 0, predict: 0, dodge: 0.35, think: 1.6, jitter: 0.08,
    },
    e: {
      name: 'Raider', desc: 'Hunts you down and fires bursts of three shells.',
      color: '#e5383b', dark: '#9b1c1f', speed: 70, bodyTurn: 4, turretTurn: 3,
      bullets: 3, bounces: 1, bulletSpeed: 240, fireCd: 0.28, mines: 0,
      behave: 'approach', minRange: 4, bank: 0, predict: 0.4, dodge: 0.4, think: 1.8, jitter: 0.05,
    },
    f: {
      name: 'Banker', desc: 'Immobile trick-shooter. Its rockets bounce twice.',
      color: '#8ac926', dark: '#55801a', speed: 0, turretTurn: 2.6,
      bullets: 2, bounces: 2, bulletSpeed: 360, rocket: true, fireCd: 1.6, mines: 0,
      behave: 'static', bank: 2, predict: 0.7, dodge: 0, think: 1, jitter: 0.015,
    },
    g: {
      name: 'Stalker', desc: 'Fast, keeps its distance, five shells and mines.',
      color: '#9b5de5', dark: '#5e2fa0', speed: 120, bodyTurn: 6, turretTurn: 3.5,
      bullets: 5, bounces: 1, bulletSpeed: 250, fireCd: 0.45, mines: 2, mineChance: 0.25, mineCd: 4,
      behave: 'kite', prefer: 260, bank: 1, predict: 0.6, dodge: 0.75, think: 1.4, jitter: 0.04,
    },
    h: {
      name: 'Phantom', desc: 'Cloaks itself. Watch for tread marks and muzzle flashes.',
      color: '#e9ecf5', dark: '#9aa0b5', speed: 80, bodyTurn: 4, turretTurn: 3,
      bullets: 4, bounces: 1, bulletSpeed: 240, fireCd: 0.7, mines: 2, mineChance: 0.2, mineCd: 5,
      behave: 'approach', minRange: 4, cloak: true, bank: 1, predict: 0.5, dodge: 0.6, think: 1.6, jitter: 0.05,
    },
    i: {
      name: 'Warlord', desc: 'Fastest tank on Venus. Rockets, mines and dodging.',
      color: '#33354f', dark: '#14152a', accent: '#ef233c', speed: 155, bodyTurn: 8, turretTurn: 4.5,
      bullets: 3, bounces: 1, bulletSpeed: 380, rocket: true, fireCd: 0.55, mines: 2, mineChance: 0.3, mineCd: 3.5,
      behave: 'kite', prefer: 220, bank: 1, predict: 0.85, dodge: 1, think: 1.1, jitter: 0.02,
    },
  };
  const ENEMY_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];

  // ------------------------------------------------------------------
  // Campaign maps: 22 x 14 interior, the outer wall ring is added automatically.
  //   . floor   # rock wall   x sandstone (mines break it)   ~ lava (shells fly over)
  //   P player  a-i enemy tank types
  // ------------------------------------------------------------------
  const MAPS = [
    [ // 1
      '......................',
      '......................',
      '......................',
      '......#........#......',
      '......#........#......',
      '......#........#......',
      '..P...#........#...a..',
      '......#........#......',
      '......#........#......',
      '......#........#......',
      '......................',
      '......................',
      '......................',
      '......................',
    ],
    [ // 2
      '......................',
      '..................a...',
      '......................',
      '....####......####....',
      '......................',
      '......................',
      '.P........##.......b..',
      '..........##..........',
      '......................',
      '......................',
      '....####......####....',
      '......................',
      '..................a...',
      '......................',
    ],
    [ // 3
      '......................',
      '......................',
      '...xx..........xx.....',
      '...x............x.....',
      '..........##........b.',
      '..........##..........',
      '.P........##.....b....',
      '..........##..........',
      '..........##..........',
      '..........##........b.',
      '...x............x.....',
      '...xx..........xx.....',
      '......................',
      '......................',
    ],
    [ // 4
      '......................',
      '......................',
      '..#####......#####....',
      '......................',
      '......................',
      '..........x...........',
      '.P........x.......c...',
      '..........x...........',
      '..........x...........',
      '......................',
      '..#####......#####....',
      '......................',
      '...................a..',
      '......................',
    ],
    [ // 5
      '......................',
      '..........#...........',
      '..........#.......c...',
      '....xxx...#...........',
      '..........#...........',
      '......................',
      '.P...........#....b...',
      '......................',
      '..........#...........',
      '..........#...........',
      '....xxx...#...........',
      '..........#.......c...',
      '..........#...........',
      '......................',
    ],
    [ // 6
      '......................',
      '....x.....x.....x.....',
      '......................',
      '..x.....x.....x.....b.',
      '......................',
      '....x.....x.....x.....',
      '.P..................d.',
      '....x.....x.....x.....',
      '......................',
      '..x.....x.....x.....b.',
      '......................',
      '....x.....x.....x.....',
      '......................',
      '......................',
    ],
    [ // 7
      '......................',
      '..................a...',
      '......####............',
      '......#.......####....',
      '......#..........#....',
      '..........d......#....',
      '.P....................',
      '..................c...',
      '....#..........d......',
      '....#..........#......',
      '....####.......#......',
      '...........#####......',
      '......................',
      '......................',
    ],
    [ // 8
      '......................',
      '......................',
      '...######....######...',
      '......................',
      '.........x..x.....b...',
      '........xx..xx........',
      '.P..................e.',
      '........xx..xx........',
      '.........x..x.....b...',
      '......................',
      '...######....######...',
      '......................',
      '......................',
      '......................',
    ],
    [ // 9
      '......................',
      '......#.......#.......',
      '......#.......#....e..',
      '......#.......#.......',
      '......................',
      '..........xxx.........',
      '.P........x.....c.....',
      '..........x...........',
      '..........xxx.........',
      '......................',
      '......#.......#.......',
      '......#.......#....e..',
      '......#.......#.......',
      '......................',
    ],
    [ // 10
      '......................',
      '......................',
      '............xxxxx.....',
      '............x...x.....',
      '....##......x.f.x.....',
      '....##................',
      '.P.............a......',
      '....##................',
      '....##......x...x.....',
      '............x.b.x.....',
      '............xxxxx.....',
      '......................',
      '......................',
      '......................',
    ],
    [ // 11
      '......................',
      '..................f...',
      '.....#................',
      '.....#....######......',
      '.....#................',
      '.....#..........##....',
      '.P..............##.e..',
      '.....#..........##....',
      '.....#................',
      '.....#....######......',
      '.....#................',
      '..................f...',
      '......................',
      '......................',
    ],
    [ // 12
      '......................',
      '......................',
      '...#....#....#....#...',
      '......................',
      '......................',
      '...#....#....#....#...',
      '.P.................g..',
      '...#....#....#....#...',
      '......................',
      '......................',
      '...#....#....#....#...',
      '..............c.......',
      '........b.............',
      '......................',
    ],
    [ // 13
      '......................',
      '...........xx......a..',
      '....#......xx.........',
      '....#.................',
      '....#.....#####.......',
      '..............#...e...',
      '.P............#.......',
      '....xx........#....g..',
      '....xx....#####.......',
      '......................',
      '....#.............d...',
      '....#.................',
      '....#.................',
      '......................',
    ],
    [ // 14
      '......................',
      '......................',
      '.......~~~~....~~~~...',
      '.......~~~~....~~~~.c.',
      '......................',
      '..........#...........',
      '.P........#.....f.....',
      '..........#......e....',
      '..........#...........',
      '......................',
      '.......~~~~....~~~~.c.',
      '.......~~~~....~~~~...',
      '......................',
      '......................',
    ],
    [ // 15
      '......................',
      '..x...x...x...x...x...',
      '......................',
      '......####..####......',
      '......#........#...b..',
      '......#........#......',
      '.P.........h..........',
      '......#........#......',
      '......#........#...b..',
      '......####..####......',
      '......................',
      '..x...x...x...x...x...',
      '......................',
      '......................',
    ],
    [ // 16
      '......................',
      '......~~......~~......',
      '......~~......~~...e..',
      '......................',
      '...####....####.......',
      '..............#.......',
      '.P............#....h..',
      '..............#.......',
      '...####....####.......',
      '......................',
      '......~~......~~...g..',
      '......~~......~~......',
      '......................',
      '......................',
    ],
    [ // 17
      '......................',
      '...................f..',
      '....xxxx....xxxx......',
      '......................',
      '.........##...........',
      '.........##.......d...',
      '.P.......##...........',
      '.........##.......g...',
      '.........##...........',
      '......................',
      '....xxxx....xxxx......',
      '...................f..',
      '......................',
      '......................',
    ],
    [ // 18
      '......................',
      '..~~~..........~~~....',
      '..~~~...#..#...~~~.h..',
      '........#..#..........',
      '........#..#.....c....',
      '......................',
      '.P..................e.',
      '......................',
      '........#..#..........',
      '........#..#..........',
      '..~~~...#..#...~~~.h..',
      '..~~~..........~~~....',
      '......................',
      '......................',
    ],
    [ // 19
      '......................',
      '......................',
      '....#####....#####....',
      '....#............#....',
      '....#....x..x....#..f.',
      '..........xx..........',
      '.P........xx.......i..',
      '..........xx..........',
      '....#....x..x....#..b.',
      '....#............#....',
      '....#####....#####....',
      '......................',
      '......................',
      '......................',
    ],
    [ // 20
      '......................',
      '...~~....#....#....i..',
      '...~~....#....#.......',
      '.........#....#.......',
      '..xx..................',
      '..xx....####..####..h.',
      '.P....................',
      '........####..####..g.',
      '..xx..................',
      '..xx.....#....#.......',
      '.........#....#.......',
      '...~~....#....#....i..',
      '...~~.................',
      '......................',
    ],
  ];

  // Endless mode: random symmetric arenas once the campaign is beaten.
  function generateMap(n) {
    const pickType = () => {
      const tier = Math.min(1, (n - 20) / 40);
      const weights = { a: 1.2 - tier, b: 1.2 - tier, c: 1, d: 1, e: 1, f: 0.6 + tier, g: 0.5 + tier, h: 0.4 + tier, i: 0.2 + tier * 1.2 };
      let total = 0;
      for (const k in weights) total += Math.max(0.05, weights[k]);
      let r = Math.random() * total;
      for (const k in weights) { r -= Math.max(0.05, weights[k]); if (r <= 0) return k; }
      return 'e';
    };
    for (let attempt = 0; attempt < 80; attempt++) {
      const g = [];
      for (let r = 0; r < 14; r++) g.push(new Array(22).fill('.'));
      const blocks = 5 + Math.floor(Math.random() * 6);
      for (let k = 0; k < blocks; k++) {
        let w = 1 + Math.floor(Math.random() * 4), h = 1 + Math.floor(Math.random() * 4);
        if (Math.random() < 0.6) { if (w > h) h = 1; else w = 1; }
        const c0 = 2 + Math.floor(Math.random() * (9 - w));
        const r0 = Math.floor(Math.random() * (14 - h));
        const roll = Math.random();
        const ch = roll < 0.6 ? '#' : roll < 0.85 ? 'x' : '~';
        for (let r = r0; r < r0 + h; r++) {
          for (let c = c0; c < c0 + w; c++) { g[r][c] = ch; g[r][21 - c] = ch; }
        }
      }
      const clearAround = (r, c) => {
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && rr < 14 && cc >= 0 && cc < 22 && !/[a-iP]/.test(g[rr][cc])) g[rr][cc] = '.';
        }
      };
      const pr = 2 + Math.floor(Math.random() * 10);
      clearAround(pr, 1);
      g[pr][1] = 'P';
      const count = Math.min(8, 3 + Math.floor((n - 20) / 3));
      const placed = [];
      let guard = 0;
      while (placed.length < count && guard++ < 400) {
        const r = Math.floor(Math.random() * 14), c = 12 + Math.floor(Math.random() * 9);
        if (placed.some(p => Math.abs(p[0] - r) < 2 && Math.abs(p[1] - c) < 2)) continue;
        clearAround(r, c);
        const t = (n % 10 === 0 && placed.length < 2) ? 'i' : pickType();
        g[r][c] = t;
        placed.push([r, c]);
      }
      // every tank must be reachable from the player
      const seen = new Set([pr * 22 + 1]);
      const q = [[pr, 1]];
      while (q.length) {
        const [r, c] = q.shift();
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || rr >= 14 || cc < 0 || cc >= 22) continue;
          const ch = g[rr][cc];
          if (ch === '#' || ch === 'x' || ch === '~' || seen.has(rr * 22 + cc)) continue;
          seen.add(rr * 22 + cc);
          q.push([rr, cc]);
        }
      }
      if (placed.length === count && placed.every(([r, c]) => seen.has(r * 22 + c))) {
        return g.map(row => row.join(''));
      }
    }
    return MAPS[(n - 1) % MAPS.length];
  }

  // ------------------------------------------------------------------
  // Sound effects (tiny WebAudio synth)
  // ------------------------------------------------------------------
  const Sfx = {
    ctx: null,
    muted: false,
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    },
    tone(freq, dur, type = 'square', vol = 0.08, slideTo = null) {
      if (this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    },
    noise(dur, vol = 0.2, freq = 900) {
      if (this.muted || !this.ctx) return;
      const t = this.ctx.currentTime, sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, Math.floor(sr * dur), sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      s.buffer = buf;
      f.type = 'lowpass';
      f.frequency.value = freq;
      g.gain.value = vol;
      s.connect(f).connect(g).connect(this.ctx.destination);
      s.start(t);
    },
    shoot() { this.tone(520, 0.09, 'square', 0.05, 180); },
    rocket() { this.noise(0.22, 0.12, 2200); this.tone(260, 0.2, 'sawtooth', 0.03, 110); },
    bounce() { this.tone(950, 0.05, 'triangle', 0.04, 500); },
    boom(big) { this.noise(big ? 0.8 : 0.5, big ? 0.45 : 0.32, big ? 600 : 900); this.tone(110, 0.35, 'sine', 0.18, 40); },
    mine() { this.tone(660, 0.08, 'sine', 0.08); this.tone(880, 0.08, 'sine', 0.05); },
    blip() { this.tone(1300, 0.03, 'sine', 0.025); },
    fizzle() { this.tone(200, 0.06, 'square', 0.03, 120); },
    jingle(up) {
      const notes = up ? [523, 659, 784, 1047] : [392, 330, 262, 196];
      notes.forEach((n, i) => setTimeout(() => this.tone(n, 0.18, 'triangle', 0.07), i * 120));
    },
  };

  // ------------------------------------------------------------------
  // Drawing helpers shared by the game and icons
  // ------------------------------------------------------------------
  function drawTank(ctx, x, y, body, turret, def, alpha = 1, tread = 0, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;

    // shadow
    ctx.fillStyle = 'rgba(40, 10, 0, 0.32)';
    ctx.beginPath();
    ctx.ellipse(4, 6, 19, 16, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.rotate(body);
    // treads
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#26201e';
      roundRect(ctx, -17, side * 12 - 4.5, 34, 9, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.13)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const tx = -15 + (((i * 6 + tread * side) % 30) + 30) % 30;
        ctx.moveTo(tx, side * 12 - 3.5);
        ctx.lineTo(tx, side * 12 + 3.5);
      }
      ctx.stroke();
    }
    // hull
    ctx.fillStyle = def.dark;
    roundRect(ctx, -15, -10, 30, 20, 4);
    ctx.fill();
    ctx.fillStyle = def.color;
    roundRect(ctx, -13, -8, 26, 16, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, -13, -8, 26, 5, 2);
    ctx.fill();
    if (def.accent) {
      ctx.fillStyle = def.accent;
      ctx.fillRect(-13, -1.5, 26, 3);
    }
    ctx.restore();

    // turret
    ctx.rotate(turret);
    ctx.fillStyle = def.dark;
    roundRect(ctx, 2, -3.5, 22, 7, 2);
    ctx.fill();
    ctx.fillStyle = '#1a1414';
    ctx.fillRect(21, -3.5, 3, 7);
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, TAU);
    ctx.fillStyle = def.dark;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, TAU);
    ctx.fillStyle = def.color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-2, -2, 3, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fill();
    if (def.accent) {
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, TAU);
      ctx.fillStyle = def.accent;
      ctx.fill();
    }
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function makeLayer(dpr) {
    const c = document.createElement('canvas');
    c.width = W * dpr;
    c.height = H * dpr;
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { c, x };
  }

  function seeded(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  // ------------------------------------------------------------------
  // Save data
  // ------------------------------------------------------------------
  function loadSave() {
    try {
      return Object.assign({ best: 0, checkpoint: 1, muted: false }, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
    } catch (e) {
      return { best: 0, checkpoint: 1, muted: false };
    }
  }
  function writeSave(s) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* private mode */ }
  }

  // ------------------------------------------------------------------
  // The game
  // ------------------------------------------------------------------
  function create(canvas, opts = {}) {
    const demo = !!opts.demo;
    const overlay = opts.overlay || null;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const save = demo ? { best: 0, checkpoint: 1, muted: true } : loadSave();
    Sfx.muted = demo ? Sfx.muted : !!save.muted;

    let grid = new Uint8Array(COLS * ROWS);
    let tanks = [], bullets = [], mines = [], particles = [], tracks = [];
    let player = null;
    let mission = 1, lives = 3, state = 'menu', stateT = 0, time = 0;
    let spawns = [], killedSpawns = new Set(), currentMap = null;
    let shake = 0, bonusLife = false;
    let stats = { kills: {}, from: 1 };
    let running = true, visible = true, rafId = 0;

    const ground = makeLayer(dpr), decals = makeLayer(dpr), walls = makeLayer(dpr);
    let wallsDirty = true;

    const input = { up: false, down: false, left: false, right: false, mx: W / 2, my: H / 2, fire: false, mine: false, mouseIn: false };

    // ---------------- grid helpers ----------------
    const tileAt = (c, r) => (c < 0 || r < 0 || c >= COLS || r >= ROWS ? WALL : grid[r * COLS + c]);
    const tileAtPx = (x, y) => tileAt(Math.floor(x / TILE), Math.floor(y / TILE));
    const blocksShell = t => t === WALL || t === CRATE;

    // ---------------- level setup ----------------
    function loadMission(n, fresh) {
      mission = n;
      currentMap = n <= CAMPAIGN_LENGTH ? MAPS[n - 1] : generateMap(n);
      killedSpawns = new Set();
      grid = new Uint8Array(COLS * ROWS);
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (r === 0 || c === 0 || r === ROWS - 1 || c === COLS - 1) grid[r * COLS + c] = WALL;
        }
      }
      spawns = [];
      currentMap.forEach((row, r) => {
        for (let c = 0; c < 22; c++) {
          const ch = row[c] || '.';
          const idx = (r + 1) * COLS + (c + 1);
          if (ch === '#') grid[idx] = WALL;
          else if (ch === 'x') grid[idx] = CRATE;
          else if (ch === '~') grid[idx] = LAVA;
          else if (ch === 'P' || TYPES[ch]) spawns.push({ type: ch === 'P' ? 'player' : ch, c: c + 1, r: r + 1 });
        }
      });
      renderGround(n);
      decals.x.clearRect(0, 0, W, H);
      wallsDirty = true;
      if (fresh !== false) spawnTanks();
    }

    function spawnTanks() {
      tanks = [];
      bullets = [];
      mines = [];
      tracks = [];
      particles = [];
      spawns.forEach((s, i) => {
        if (s.type !== 'player' && killedSpawns.has(i)) return;
        const t = makeTank(s.type, (s.c + 0.5) * TILE, (s.r + 0.5) * TILE, s.type === 'player' ? 0 : 1);
        t.spawn = i;
        if (s.type === 'player') { t.body = 0; t.turret = 0; player = t; }
        tanks.push(t);
      });
      // face each other at the start
      for (const t of tanks) {
        const foe = nearestFoe(t);
        if (foe) { t.turret = Math.atan2(foe.y - t.y, foe.x - t.x); t.body = Math.round(t.turret / (Math.PI / 2)) * (Math.PI / 2); }
      }
    }

    function makeTank(type, x, y, team) {
      const def = TYPES[type];
      return {
        type, def, team, x, y, vx: 0, vy: 0, body: 0, turret: 0, alive: true,
        cool: rand(0.4, 1.2), bulletsOut: 0, minesOut: 0, tread: 0, trackAcc: 0,
        cloak: 0, reveal: 0, aiDriven: team === 1 || demo,
        ai: { planT: rand(0.2, 0.8), path: [], aimT: rand(0, 0.3), aim: null, mineT: rand(1, 3), fleeFrom: null, stuckT: 0, lastX: x, lastY: y, idleAim: rand(TAU) },
      };
    }

    // ---------------- static layers ----------------
    function renderGround(seed) {
      const g = ground.x, rnd = seeded(seed * 7919 + 17);
      const grad = g.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#c9773f');
      grad.addColorStop(0.5, '#bb6634');
      grad.addColorStop(1, '#a8552b');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      // dust speckles
      for (let i = 0; i < 2600; i++) {
        const v = rnd();
        g.fillStyle = v < 0.5 ? `rgba(90, 35, 10, ${0.05 + rnd() * 0.12})` : `rgba(255, 210, 150, ${0.04 + rnd() * 0.1})`;
        const s = 1 + rnd() * 2.5;
        g.fillRect(rnd() * W, rnd() * H, s, s);
      }
      // craters
      for (let i = 0; i < 9; i++) {
        const x = rnd() * W, y = rnd() * H, r = 10 + rnd() * 26;
        g.beginPath();
        g.ellipse(x, y, r, r * 0.8, 0, 0, TAU);
        g.fillStyle = 'rgba(110, 45, 15, 0.22)';
        g.fill();
        g.beginPath();
        g.ellipse(x - r * 0.15, y - r * 0.15, r * 0.75, r * 0.55, 0, 0, TAU);
        g.fillStyle = 'rgba(80, 30, 8, 0.18)';
        g.fill();
        g.beginPath();
        g.ellipse(x, y, r, r * 0.8, 0, Math.PI * 0.1, Math.PI * 0.9);
        g.strokeStyle = 'rgba(255, 200, 140, 0.18)';
        g.lineWidth = 2;
        g.stroke();
      }
      // faint grid
      g.strokeStyle = 'rgba(70, 25, 5, 0.06)';
      g.lineWidth = 1;
      g.beginPath();
      for (let c = 1; c < COLS; c++) { g.moveTo(c * TILE, 0); g.lineTo(c * TILE, H); }
      for (let r = 1; r < ROWS; r++) { g.moveTo(0, r * TILE); g.lineTo(W, r * TILE); }
      g.stroke();
      // vignette
      const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(40,5,0,0.35)');
      g.fillStyle = v;
      g.fillRect(0, 0, W, H);
    }

    function renderWalls() {
      const g = walls.x;
      g.clearRect(0, 0, W, H);
      const isWall = (c, r) => tileAt(c, r) === WALL;
      // cast shadows
      g.fillStyle = 'rgba(45, 10, 0, 0.35)';
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const t = grid[r * COLS + c];
        if (t === WALL || t === CRATE) g.fillRect(c * TILE + 6, r * TILE + 8, TILE, TILE);
      }
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const t = grid[r * COLS + c], x = c * TILE, y = r * TILE;
        if (t === WALL) {
          g.fillStyle = '#4b3530';
          g.fillRect(x, y, TILE, TILE);
          const rnd = seeded(r * 131 + c * 31 + 7);
          for (let k = 0; k < 6; k++) {
            g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,220,200,0.06)';
            g.fillRect(x + rnd() * 34, y + rnd() * 34, 3 + rnd() * 6, 2 + rnd() * 4);
          }
          if (!isWall(c, r - 1)) { g.fillStyle = '#76574d'; g.fillRect(x, y, TILE, 6); }
          if (!isWall(c, r + 1)) { g.fillStyle = '#2b1c18'; g.fillRect(x, y + TILE - 7, TILE, 7); }
          if (!isWall(c - 1, r)) { g.fillStyle = '#634840'; g.fillRect(x, y, 5, TILE); }
          if (!isWall(c + 1, r)) { g.fillStyle = '#33221d'; g.fillRect(x + TILE - 5, y, 5, TILE); }
        } else if (t === CRATE) {
          g.fillStyle = '#9c6331';
          g.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
          g.fillStyle = '#dba468';
          g.fillRect(x + 3, y + 3, TILE - 6, TILE - 8);
          g.fillStyle = '#efc58f';
          g.fillRect(x + 3, y + 3, TILE - 6, 5);
          g.strokeStyle = 'rgba(110, 60, 20, 0.7)';
          g.lineWidth = 1.5;
          const rnd = seeded(r * 97 + c * 13 + 3);
          g.beginPath();
          const sx = x + 8 + rnd() * 24, sy = y + 10;
          g.moveTo(sx, sy);
          g.lineTo(sx + (rnd() - 0.5) * 12, sy + 10);
          g.lineTo(sx + (rnd() - 0.5) * 16, sy + 22);
          g.moveTo(x + 6, y + 20 + rnd() * 8);
          g.lineTo(x + 16, y + 24 + rnd() * 6);
          g.stroke();
        }
      }
      wallsDirty = false;
    }

    function scorch(x, y, r) {
      const g = decals.x;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(30, 8, 2, 0.55)');
      grd.addColorStop(0.6, 'rgba(50, 15, 5, 0.25)');
      grd.addColorStop(1, 'rgba(50, 15, 5, 0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }

    // ---------------- queries ----------------
    function nearestFoe(t) {
      let best = null, bd = Infinity;
      for (const o of tanks) {
        if (!o.alive || o.team === t.team) continue;
        const d = hypot(o.x - t.x, o.y - t.y);
        if (d < bd) { bd = d; best = o; }
      }
      return best;
    }

    function clearLine(x0, y0, x1, y1) {
      const d = hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 8);
      for (let i = 1; i < n; i++) {
        if (blocksShell(tileAtPx(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n))) return false;
      }
      return true;
    }

    // Trace a shell path. Returns { res: 'hit' | 'friend' | 'none', len }.
    function traceShot(shooter, x, y, ang, bounces, virtualTarget) {
      let vx = Math.cos(ang), vy = Math.sin(ang), len = 0, b = bounces;
      const stepLen = 6;
      const hitR = TANK_R + 5;
      while (len < 1500) {
        const nx = x + vx * stepLen, ny = y + vy * stepLen;
        if (blocksShell(tileAtPx(nx, ny))) {
          if (b <= 0) return { res: 'none', len };
          const hx = blocksShell(tileAtPx(nx, y)), hy = blocksShell(tileAtPx(x, ny));
          if (hx) vx = -vx;
          if (hy) vy = -vy;
          if (!hx && !hy) { vx = -vx; vy = -vy; }
          b--;
          continue;
        }
        x = nx; y = ny; len += stepLen;
        if (virtualTarget && (x - virtualTarget.x) ** 2 + (y - virtualTarget.y) ** 2 < virtualTarget.r ** 2) return { res: 'hit', len };
        for (const o of tanks) {
          if (!o.alive || (o === shooter && len < 45)) continue;
          if ((x - o.x) ** 2 + (y - o.y) ** 2 < hitR * hitR) {
            return { res: o.team !== shooter.team ? 'hit' : 'friend', len };
          }
        }
      }
      return { res: 'none', len };
    }

    // ---------------- actions ----------------
    function fire(t) {
      const d = t.def;
      if (t.cool > 0 || t.bulletsOut >= d.bullets) return false;
      t.cool = d.fireCd;
      const a = t.turret, ca = Math.cos(a), sa = Math.sin(a);
      const mx = t.x + ca * 24, my = t.y + sa * 24;
      if (blocksShell(tileAtPx(mx, my)) || !clearLine(t.x, t.y, mx, my)) {
        puff(mx - ca * 6, my - sa * 6);
        if (!t.aiDriven) Sfx.fizzle();
        return false;
      }
      bullets.push({
        x: mx, y: my, vx: ca * d.bulletSpeed, vy: sa * d.bulletSpeed, speed: d.bulletSpeed,
        bounces: d.bounces, rocket: !!d.rocket, owner: t, team: t.team, r: d.rocket ? 5 : 4, age: 0, dead: false, trailT: 0,
      });
      t.bulletsOut++;
      t.reveal = 0.45;
      for (let i = 0; i < 6; i++) {
        const s = rand(40, 140), aa = a + rand(-0.5, 0.5);
        addP({ x: mx, y: my, vx: Math.cos(aa) * s, vy: Math.sin(aa) * s, life: rand(0.08, 0.18), size: rand(3, 6), kind: 'fire', drag: 6 });
      }
      addP({ x: mx, y: my, vx: 0, vy: 0, life: 0.07, size: 10, kind: 'flash' });
      if (d.rocket) Sfx.rocket(); else Sfx.shoot();
      return true;
    }

    function layMine(t) {
      if (t.minesOut >= t.def.mines) return false;
      if (mines.some(m => hypot(m.x - t.x, m.y - t.y) < 30)) return false;
      mines.push({ x: t.x, y: t.y, owner: t, team: t.team, timer: MINE_FUSE, age: 0, dead: false });
      t.minesOut++;
      Sfx.mine();
      return true;
    }

    function killTank(t) {
      if (!t.alive) return;
      t.alive = false;
      explosion(t.x, t.y, false);
      // wreck decal
      scorch(t.x, t.y, 34);
      const g = decals.x;
      g.save();
      g.globalAlpha = 0.45;
      drawTank(g, t.x, t.y, t.body, t.turret + rand(-0.6, 0.6), { color: '#3a2a24', dark: '#1d1411' }, 1, 0, 1);
      g.restore();
      if (t.team === 1) {
        stats.kills[t.type] = (stats.kills[t.type] || 0) + 1;
        killedSpawns.add(t.spawn);
      }
    }

    function explodeMine(m) {
      if (m.dead) return;
      m.dead = true;
      m.owner.minesOut = Math.max(0, m.owner.minesOut - 1);
      explosion(m.x, m.y, true);
      for (const t of tanks) {
        if (t.alive && hypot(t.x - m.x, t.y - m.y) < MINE_RADIUS + TANK_R * 0.4) killTank(t);
      }
      const c0 = Math.floor((m.x - MINE_RADIUS) / TILE), c1 = Math.floor((m.x + MINE_RADIUS) / TILE);
      const r0 = Math.floor((m.y - MINE_RADIUS) / TILE), r1 = Math.floor((m.y + MINE_RADIUS) / TILE);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        if (tileAt(c, r) !== CRATE) continue;
        const cx = (c + 0.5) * TILE, cy = (r + 0.5) * TILE;
        if (hypot(cx - m.x, cy - m.y) < MINE_RADIUS + 12) {
          grid[r * COLS + c] = EMPTY;
          wallsDirty = true;
          for (let i = 0; i < 10; i++) {
            const a = rand(TAU), s = rand(40, 180);
            addP({ x: cx + rand(-12, 12), y: cy + rand(-12, 12), vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.5, 1), size: rand(3, 6), kind: 'debris', color: '#c98c4f', drag: 3 });
          }
        }
      }
      for (const b of bullets) if (!b.dead && hypot(b.x - m.x, b.y - m.y) < MINE_RADIUS) killBullet(b, false);
      for (const o of mines) if (!o.dead && hypot(o.x - m.x, o.y - m.y) < MINE_RADIUS) o.timer = Math.min(o.timer, 0.08);
    }

    function killBullet(b, sparks = true) {
      if (b.dead) return;
      b.dead = true;
      b.owner.bulletsOut = Math.max(0, b.owner.bulletsOut - 1);
      if (sparks) puff(b.x, b.y);
    }

    // ---------------- particles ----------------
    function addP(p) {
      if (particles.length > 1200) return;
      p.t = 0;
      particles.push(p);
    }
    function puff(x, y) {
      for (let i = 0; i < 6; i++) {
        const a = rand(TAU), s = rand(30, 120);
        addP({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.12, 0.3), size: rand(1.5, 3), kind: 'spark', drag: 4 });
      }
      addP({ x, y, vx: 0, vy: -8, life: 0.5, size: 6, kind: 'smoke', grow: 14 });
    }
    function explosion(x, y, big) {
      const n = big ? 38 : 26;
      for (let i = 0; i < n; i++) {
        const a = rand(TAU), s = rand(30, big ? 240 : 170);
        addP({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.75), size: rand(6, big ? 18 : 13), kind: 'fire', drag: 3.5 });
      }
      for (let i = 0; i < 16; i++) {
        const a = rand(TAU), s = rand(10, 60);
        addP({ x: x + rand(-8, 8), y: y + rand(-8, 8), vx: Math.cos(a) * s, vy: Math.sin(a) * s - 12, life: rand(1, 1.9), size: rand(8, 16), kind: 'smoke', grow: 20, drag: 1.5 });
      }
      for (let i = 0; i < 12; i++) {
        const a = rand(TAU), s = rand(80, 260);
        addP({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.5, 1.1), size: rand(2, 4), kind: 'debris', color: '#2a1a14', drag: 2.5 });
      }
      addP({ x, y, vx: 0, vy: 0, life: 0.4, size: big ? MINE_RADIUS : 42, kind: 'ring' });
      addP({ x, y, vx: 0, vy: 0, life: 0.12, size: big ? 70 : 45, kind: 'flash' });
      shake = Math.max(shake, big ? 11 : 7);
      scorch(x, y, big ? 52 : 30);
      Sfx.boom(big);
    }

    // ---------------- physics ----------------
    function collideTankGrid(t) {
      const r = TANK_R;
      const c0 = Math.floor((t.x - r) / TILE), c1 = Math.floor((t.x + r) / TILE);
      const r0 = Math.floor((t.y - r) / TILE), r1 = Math.floor((t.y + r) / TILE);
      for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) {
        if (tileAt(cc, rr) === EMPTY) continue;
        const nx = clamp(t.x, cc * TILE, cc * TILE + TILE), ny = clamp(t.y, rr * TILE, rr * TILE + TILE);
        let dx = t.x - nx, dy = t.y - ny;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2), push = r - d;
          t.x += dx / d * push;
          t.y += dy / d * push;
        } else {
          // centre inside the tile: push out along the shallowest axis
          const cx = (cc + 0.5) * TILE, cy = (rr + 0.5) * TILE;
          dx = t.x - cx; dy = t.y - cy;
          if (Math.abs(dx) > Math.abs(dy)) t.x = cx + Math.sign(dx || 1) * (TILE / 2 + r);
          else t.y = cy + Math.sign(dy || 1) * (TILE / 2 + r);
        }
      }
    }

    function drive(t, dx, dy, dt) {
      const d = t.def;
      if (!d.speed) { t.vx = t.vy = 0; return; }
      const len = hypot(dx, dy);
      if (len < 0.01) { t.vx = t.vy = 0; return; }
      dx /= len; dy /= len;
      const target = Math.atan2(dy, dx);
      // the hull is symmetric: reversing is just turning the other way round
      if (Math.abs(angDiff(target, t.body)) > Math.PI / 2) t.body += Math.PI;
      const diff = angDiff(target, t.body), turn = d.bodyTurn * dt;
      t.body += clamp(diff, -turn, turn);
      const left = Math.abs(angDiff(target, t.body));
      const f = left < 0.3 ? 1 : left < 0.9 ? 0.45 : 0.1;
      t.vx = dx * d.speed * f;
      t.vy = dy * d.speed * f;
    }

    function moveTank(t, dt) {
      const ox = t.x, oy = t.y;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      collideTankGrid(t);
      const moved = hypot(t.x - ox, t.y - oy);
      t.tread += moved * 0.8;
      t.trackAcc += moved;
      if (t.trackAcc > 8) {
        t.trackAcc = 0;
        tracks.push({ x: t.x, y: t.y, a: t.body, age: 0 });
        if (tracks.length > 1100) tracks.splice(0, tracks.length - 1100);
      }
    }

    function separateTanks() {
      for (let i = 0; i < tanks.length; i++) {
        const a = tanks[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < tanks.length; j++) {
          const b = tanks[j];
          if (!b.alive) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = hypot(dx, dy), min = TANK_R * 2;
          if (d >= min || d < 0.001) continue;
          const push = min - d, nx = dx / d, ny = dy / d;
          const wa = a.def.speed ? 1 : 0, wb = b.def.speed ? 1 : 0, sum = wa + wb || 1;
          a.x -= nx * push * wa / sum; a.y -= ny * push * wa / sum;
          b.x += nx * push * wb / sum; b.y += ny * push * wb / sum;
          collideTankGrid(a);
          collideTankGrid(b);
        }
      }
    }

    function updateBullet(b, dt) {
      b.age += dt;
      const n = Math.max(1, Math.ceil(b.speed * dt / 4));
      for (let i = 0; i < n && !b.dead; i++) {
        const sx = b.vx * dt / n, sy = b.vy * dt / n;
        const nx = b.x + sx, ny = b.y + sy;
        if (blocksShell(tileAtPx(nx, ny))) {
          if (b.bounces <= 0) { killBullet(b); return; }
          const hx = blocksShell(tileAtPx(nx, b.y)), hy = blocksShell(tileAtPx(b.x, ny));
          if (hx) b.vx = -b.vx;
          if (hy) b.vy = -b.vy;
          if (!hx && !hy) { b.vx = -b.vx; b.vy = -b.vy; }
          b.bounces--;
          puff(b.x, b.y);
          Sfx.bounce();
          continue;
        }
        b.x = nx;
        b.y = ny;
      }
      if (b.rocket) {
        b.trailT -= dt;
        if (b.trailT <= 0) {
          b.trailT = 0.012;
          addP({ x: b.x - b.vx * 0.02, y: b.y - b.vy * 0.02, vx: rand(-10, 10), vy: rand(-10, 10), life: rand(0.25, 0.45), size: rand(3, 5), kind: 'smoke', grow: 10 });
          addP({ x: b.x - b.vx * 0.015, y: b.y - b.vy * 0.015, vx: -b.vx * 0.1, vy: -b.vy * 0.1, life: 0.08, size: 4, kind: 'fire' });
        }
      }
    }

    function updateMines(dt) {
      for (const m of mines) {
        if (m.dead) continue;
        m.age += dt;
        m.timer -= dt;
        if (m.timer < 2.5 && Math.floor(m.timer * 8) !== Math.floor((m.timer + dt) * 8) && !demo) Sfx.blip();
        if (m.timer <= 0) { explodeMine(m); continue; }
        if (m.age > 0.6) {
          for (const t of tanks) {
            if (t.alive && t.team !== m.team && hypot(t.x - m.x, t.y - m.y) < MINE_TRIGGER) { m.timer = Math.min(m.timer, 0.05); break; }
          }
        }
      }
      mines = mines.filter(m => !m.dead);
    }

    function collisions() {
      for (const b of bullets) {
        if (b.dead) continue;
        for (const t of tanks) {
          if (!t.alive || (t === b.owner && b.age < 0.12)) continue;
          if ((b.x - t.x) ** 2 + (b.y - t.y) ** 2 < (TANK_R + b.r) ** 2) {
            killBullet(b, false);
            killTank(t);
            break;
          }
        }
      }
      for (let i = 0; i < bullets.length; i++) {
        const a = bullets[i];
        if (a.dead) continue;
        for (let j = i + 1; j < bullets.length; j++) {
          const b = bullets[j];
          if (b.dead) continue;
          if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 < (a.r + b.r + 1) ** 2) {
            killBullet(a);
            killBullet(b);
            break;
          }
        }
      }
      for (const b of bullets) {
        if (b.dead) continue;
        for (const m of mines) {
          if (!m.dead && (b.x - m.x) ** 2 + (b.y - m.y) ** 2 < 14 * 14) {
            killBullet(b, false);
            m.timer = Math.min(m.timer, 0.02);
          }
        }
      }
      bullets = bullets.filter(b => !b.dead);
    }

    // ---------------- AI ----------------
    function bfs(start, blocked) {
      const dist = new Int16Array(COLS * ROWS).fill(-1);
      const prev = new Int32Array(COLS * ROWS).fill(-1);
      const q = new Int32Array(COLS * ROWS);
      let qh = 0, qt = 0;
      dist[start] = 0;
      q[qt++] = start;
      while (qh < qt) {
        const i = q[qh++], c = i % COLS, r = (i / COLS) | 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const cc = c + dc, rr = r + dr;
          if (cc < 0 || rr < 0 || cc >= COLS || rr >= ROWS) continue;
          const j = rr * COLS + cc;
          if (dist[j] >= 0 || blocked(j)) continue;
          if (dr && dc && (blocked(r * COLS + cc) || blocked(rr * COLS + c))) continue;
          dist[j] = dist[i] + 1;
          prev[j] = i;
          q[qt++] = j;
        }
      }
      return { dist, prev };
    }

    function dangerTiles() {
      const set = new Set();
      for (const m of mines) {
        const mc = Math.floor(m.x / TILE), mr = Math.floor(m.y / TILE);
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
          const cx = (mc + dc + 0.5) * TILE, cy = (mr + dr + 0.5) * TILE;
          if (hypot(cx - m.x, cy - m.y) < MINE_RADIUS + 10) set.add((mr + dr) * COLS + mc + dc);
        }
      }
      return set;
    }

    function plan(t, foe) {
      const d = t.def, ai = t.ai;
      const sc = Math.floor(t.x / TILE), sr = Math.floor(t.y / TILE), start = sr * COLS + sc;
      const danger = dangerTiles();
      const { dist, prev } = bfs(start, j => grid[j] !== EMPTY || (danger.has(j) && j !== start));
      let best = -1, bestScore = -Infinity;
      const maxSteps = ai.fleeFrom ? 6 : 7;
      for (let j = 0; j < dist.length; j++) {
        const s = dist[j];
        if (s < 1 || s > maxSteps) continue;
        const cx = (j % COLS + 0.5) * TILE, cy = (((j / COLS) | 0) + 0.5) * TILE;
        let score = Math.random() * 1.5;
        if (ai.fleeFrom) {
          score += hypot(cx - ai.fleeFrom.x, cy - ai.fleeFrom.y) / TILE * 2;
        } else if (!foe || d.behave === 'wander') {
          score += Math.random() * 8 - (s < 2 ? 4 : 0);
          if (foe) score -= Math.max(0, 3 - hypot(cx - foe.x, cy - foe.y) / TILE);
        } else if (d.behave === 'approach') {
          const dt = hypot(cx - foe.x, cy - foe.y) / TILE;
          score -= Math.max(dt, d.minRange || 3) * 1.4 + s * 0.15;
        } else if (d.behave === 'kite') {
          const dp = hypot(cx - foe.x, cy - foe.y);
          score -= Math.abs(dp - (d.prefer || 250)) / TILE;
          if (clearLine(cx, cy, foe.x, foe.y)) score += 1.5;
        }
        if (score > bestScore) { bestScore = score; best = j; }
      }
      ai.path = [];
      for (let j = best; j >= 0 && j !== start; j = prev[j]) ai.path.unshift(j);
      ai.fleeFrom = null;
    }

    function dodgeVector(t) {
      const skill = t.def.dodge || 0;
      if (skill <= 0) return null;
      const range = 110 + skill * 200, horizon = 0.35 + skill * 0.55;
      let dx = 0, dy = 0, found = false;
      for (const b of bullets) {
        const rx = t.x - b.x, ry = t.y - b.y;
        if (rx * rx + ry * ry > range * range) continue;
        const vv = b.vx * b.vx + b.vy * b.vy;
        const tt = (rx * b.vx + ry * b.vy) / vv;
        if (tt < 0 || tt > horizon) continue;
        const px = b.x + b.vx * tt - t.x, py = b.y + b.vy * tt - t.y, cd = hypot(px, py);
        if (cd > TANK_R + 18) continue;
        let nx = -px, ny = -py;
        if (cd < 1) { nx = -b.vy; ny = b.vx; }
        const l = hypot(nx, ny) || 1, w = 1 / (tt + 0.15);
        dx += nx / l * w;
        dy += ny / l * w;
        found = true;
      }
      for (const m of mines) {
        const rx = t.x - m.x, ry = t.y - m.y, d = hypot(rx, ry);
        if (d < MINE_RADIUS + 20 && (m.owner === t ? m.age > 0.2 : true)) {
          dx += rx / (d || 1) * 3;
          dy += ry / (d || 1) * 3;
          found = true;
        }
      }
      if (!found) return null;
      const l = hypot(dx, dy) || 1;
      return { x: dx / l, y: dy / l };
    }

    function findShot(t, foe) {
      const d = t.def;
      const mx = t.x + Math.cos(t.turret) * 24, my = t.y + Math.sin(t.turret) * 24;
      let px = foe.x, py = foe.y;
      if (d.predict > 0) {
        const time = hypot(foe.x - t.x, foe.y - t.y) / d.bulletSpeed;
        px += foe.vx * time * d.predict;
        py += foe.vy * time * d.predict;
      }
      const vt = { x: px, y: py, r: TANK_R + 4 };
      const direct = Math.atan2(py - t.y, px - t.x);
      if (traceShot(t, t.x + Math.cos(direct) * 24, t.y + Math.sin(direct) * 24, direct, d.bounces, vt).res === 'hit') return direct;
      if (d.bank > 0) {
        let best = null, bestLen = Infinity;
        const n = 44, off = Math.random() * TAU / n;
        for (let i = 0; i < n; i++) {
          const a = off + i * TAU / n;
          const r = traceShot(t, t.x + Math.cos(a) * 24, t.y + Math.sin(a) * 24, a, Math.min(d.bank, d.bounces), vt);
          if (r.res === 'hit' && r.len < bestLen) { bestLen = r.len; best = a; }
        }
        if (best !== null) {
          // refine around the best coarse angle
          for (let k = -3; k <= 3; k++) {
            const a = best + k * 0.02;
            const r = traceShot(t, t.x + Math.cos(a) * 24, t.y + Math.sin(a) * 24, a, Math.min(d.bank, d.bounces), vt);
            if (r.res === 'hit' && r.len < bestLen) { bestLen = r.len; best = a; }
          }
          return best;
        }
      }
      void mx; void my;
      return null;
    }

    function updateAI(t, dt) {
      const d = t.def, ai = t.ai;
      const foe = nearestFoe(t);

      // --- aiming & shooting ---
      ai.aimT -= dt;
      if (ai.aimT <= 0) {
        ai.aimT = rand(0.18, 0.32);
        ai.aim = foe ? findShot(t, foe) : null;
        if (ai.aim === null && foe) {
          // idle: drift the turret roughly towards the foe
          ai.idleAim = Math.atan2(foe.y - t.y, foe.x - t.x) + rand(-0.9, 0.9);
        }
      }
      const want = ai.aim !== null ? ai.aim : ai.idleAim;
      const tdiff = angDiff(want, t.turret), turn = d.turretTurn * dt;
      t.turret += clamp(tdiff, -turn, turn);
      if (foe && t.cool <= 0 && t.bulletsOut < d.bullets) {
        const a = t.turret + rand(-d.jitter, d.jitter);
        const ca = Math.cos(a), sa = Math.sin(a);
        if (ai.aim !== null && Math.abs(angDiff(ai.aim, t.turret)) < 0.06) {
          const r = traceShot(t, t.x + ca * 24, t.y + sa * 24, a, d.bounces, null);
          if (r.res !== 'friend') {
            const keep = t.turret;
            t.turret = a;
            fire(t);
            t.turret = keep;
          }
        } else if (d.randomFire && Math.random() < d.randomFire * dt * 4) {
          const r = traceShot(t, t.x + ca * 24, t.y + sa * 24, a, d.bounces, null);
          if (r.res === 'hit' || (r.res === 'none' && Math.random() < 0.5)) fire(t);
          else t.cool = 0.4;
        }
      }

      // --- mines ---
      if (d.mines && foe) {
        ai.mineT -= dt;
        if (ai.mineT <= 0) {
          ai.mineT = d.mineCd * rand(0.7, 1.3);
          const df = hypot(foe.x - t.x, foe.y - t.y);
          const friendNear = tanks.some(o => o !== t && o.alive && o.team === t.team && hypot(o.x - t.x, o.y - t.y) < MINE_RADIUS + 20);
          if (!friendNear && df < 420 && Math.random() < d.mineChance && layMine(t)) {
            ai.fleeFrom = { x: t.x, y: t.y };
            ai.planT = 0;
          }
        }
      }

      // --- movement ---
      if (!d.speed) return;
      ai.planT -= dt;
      ai.stuckT += dt;
      if (ai.stuckT > 0.8) {
        if (hypot(t.x - ai.lastX, t.y - ai.lastY) < 6 && ai.path.length) ai.planT = 0;
        ai.stuckT = 0;
        ai.lastX = t.x;
        ai.lastY = t.y;
      }
      if (ai.planT <= 0 || (!ai.path.length && ai.planT > 0.4)) {
        ai.planT = d.think * rand(0.7, 1.3);
        plan(t, foe);
      }
      let mx = 0, my = 0;
      if (ai.path.length) {
        const j = ai.path[0];
        const wx = (j % COLS + 0.5) * TILE, wy = (((j / COLS) | 0) + 0.5) * TILE;
        const dx = wx - t.x, dy = wy - t.y, dd = hypot(dx, dy);
        if (dd < 6) ai.path.shift();
        else { mx = dx / dd; my = dy / dd; }
      }
      const dodge = dodgeVector(t);
      if (dodge) {
        mx = mx * 0.3 + dodge.x;
        my = my * 0.3 + dodge.y;
        if (Math.random() < dt * 2) ai.planT = Math.min(ai.planT, 0.15);
      }
      drive(t, mx, my, dt);
    }

    // ---------------- player ----------------
    function updatePlayer(t, dt) {
      let mx = 0, my = 0;
      if (input.left) mx -= 1;
      if (input.right) mx += 1;
      if (input.up) my -= 1;
      if (input.down) my += 1;
      drive(t, mx, my, dt);
      t.turret = Math.atan2(input.my - t.y, input.mx - t.x);
      if (input.fire) { input.fire = false; fire(t); }
      if (input.mine) { input.mine = false; layMine(t); }
    }

    // ---------------- state machine ----------------
    function setState(s) {
      state = s;
      stateT = 0;
      if (!demo) updateOverlay();
    }

    function startGame(fromMission) {
      Sfx.unlock();
      lives = 3;
      stats = { kills: {}, from: fromMission };
      loadMission(fromMission);
      setState('intro');
    }

    function update(dt) {
      if (state === 'menu' || state === 'paused' || state === 'over' || state === 'win') return;
      time += dt;
      stateT += dt;
      shake = Math.max(0, shake - dt * 30);

      for (const tr of tracks) tr.age += dt;
      if (tracks.length && tracks[0].age > 9) tracks = tracks.filter(tr => tr.age < 9);
      updateParticles(dt);

      if (state === 'intro') {
        if (stateT > (demo ? 1.2 : 2.3)) setState('play');
        return;
      }

      for (const t of tanks) {
        if (!t.alive) continue;
        t.cool -= dt;
        t.reveal -= dt;
        if (t.def.cloak) t.cloak = clamp(t.cloak + (t.reveal > 0 ? -dt * 6 : dt * 0.8), 0, 1);
        if (t === player && !demo) {
          if (state === 'play') updatePlayer(t, dt); else drive(t, 0, 0, dt);
        } else {
          updateAI(t, dt);
        }
        moveTank(t, dt);
      }
      separateTanks();
      for (const b of bullets) updateBullet(b, dt);
      updateMines(dt);
      collisions();

      if (state === 'play') {
        const enemiesLeft = tanks.some(t => t.alive && t.team === 1);
        if (!player.alive) {
          if (!demo) { lives--; Sfx.jingle(false); }
          setState('dead');
        } else if (!enemiesLeft) {
          if (!demo) {
            bonusLife = mission % 5 === 0;
            if (bonusLife) lives++;
            Sfx.jingle(true);
          }
          setState('clear');
        }
      } else if (state === 'dead' && stateT > 2.4) {
        if (demo) { loadMission(1 + Math.floor(Math.random() * 14)); setState('intro'); }
        else if (lives <= 0) { persist(); setState('over'); }
        else { loadMission(mission, false); spawnTanks(); setState('intro'); }
      } else if (state === 'clear' && stateT > 2.6) {
        if (demo) { loadMission(1 + Math.floor(Math.random() * 14)); setState('intro'); return; }
        const next = mission + 1;
        save.best = Math.max(save.best, mission);
        if (next % 5 === 1) save.checkpoint = Math.max(save.checkpoint, next);
        persist();
        if (mission === CAMPAIGN_LENGTH) { setState('win'); return; }
        loadMission(next);
        setState('intro');
      }
    }

    function persist() {
      if (demo) return;
      save.best = Math.max(save.best, mission - (state === 'clear' ? 0 : 1));
      save.muted = Sfx.muted;
      writeSave(save);
    }

    function updateParticles(dt) {
      for (const p of particles) {
        p.t += dt;
        const drag = p.drag ? Math.exp(-p.drag * dt) : 1;
        p.vx *= drag;
        p.vy *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.grow) p.size += p.grow * dt;
      }
      particles = particles.filter(p => p.t < p.life);
    }

    // ---------------- rendering ----------------
    function render() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      if (shake > 0) ctx.translate(rand(-shake, shake) * 0.5, rand(-shake, shake) * 0.5);
      ctx.drawImage(ground.c, 0, 0, W, H);
      ctx.drawImage(decals.c, 0, 0, W, H);
      drawLava();
      drawTracks();
      drawMines();
      if (wallsDirty) renderWalls();
      ctx.drawImage(walls.c, 0, 0, W, H);
      for (const t of tanks) if (t.alive) drawTankInstance(t);
      drawBullets();
      drawParticles();
      ctx.restore();
      if (!demo) drawHud();
      if (state === 'play' && !demo && player && player.alive) drawAim();
      drawBanner();
    }

    function drawTankInstance(t) {
      let alpha = 1;
      if (t.def.cloak) alpha = 1 - t.cloak * (demo ? 0.85 : 0.97);
      drawTank(ctx, t.x, t.y, t.body, t.turret, t.def, alpha, t.tread);
      if (t.def.cloak && t.cloak > 0.9) {
        // faint heat shimmer
        ctx.save();
        ctx.globalAlpha = 0.06 + Math.sin(time * 6 + t.x) * 0.03;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 16, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawLava() {
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        if (grid[r * COLS + c] !== LAVA) continue;
        const x = c * TILE, y = r * TILE;
        ctx.fillStyle = '#4a0c04';
        ctx.fillRect(x, y, TILE, TILE);
        const rnd = seeded(r * 53 + c * 19 + 11);
        for (let k = 0; k < 3; k++) {
          const bx = x + 8 + rnd() * 24, by = y + 8 + rnd() * 24, ph = rnd() * TAU;
          const pulse = 0.5 + 0.5 * Math.sin(time * (1.5 + rnd()) + ph);
          const rad = 10 + pulse * 10;
          const g = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
          g.addColorStop(0, `rgba(255, 210, 90, ${0.55 + pulse * 0.35})`);
          g.addColorStop(0.45, `rgba(255, 90, 20, ${0.5 + pulse * 0.2})`);
          g.addColorStop(1, 'rgba(160, 20, 0, 0)');
          ctx.fillStyle = g;
          ctx.fillRect(x, y, TILE, TILE);
        }
        ctx.fillStyle = '#2a0802';
        if (tileAt(c, r - 1) !== LAVA) ctx.fillRect(x, y, TILE, 4);
        if (tileAt(c, r + 1) !== LAVA) ctx.fillRect(x, y + TILE - 3, TILE, 3);
        if (tileAt(c - 1, r) !== LAVA) ctx.fillRect(x, y, 3, TILE);
        if (tileAt(c + 1, r) !== LAVA) ctx.fillRect(x + TILE - 3, y, 3, TILE);
      }
    }

    function drawTracks() {
      ctx.save();
      for (const tr of tracks) {
        const a = 0.2 * (1 - tr.age / 9);
        if (a <= 0) continue;
        ctx.fillStyle = `rgba(70, 25, 8, ${a})`;
        const ca = Math.cos(tr.a), sa = Math.sin(tr.a);
        for (const side of [-12, 12]) {
          const x = tr.x - sa * side, y = tr.y + ca * side;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(tr.a);
          ctx.fillRect(-2.5, -3.5, 5, 7);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    function drawMines() {
      for (const m of mines) {
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.fillStyle = 'rgba(40,10,0,0.35)';
        ctx.beginPath();
        ctx.arc(2, 3, 11, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#2b2522';
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = m.owner.def.color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        const rate = m.timer < 2.5 ? 8 : 2;
        const on = Math.floor(m.timer * rate) % 2 === 0;
        ctx.fillStyle = on ? '#ff3b30' : '#5a1a14';
        ctx.beginPath();
        ctx.arc(0, 0, 3.5, 0, TAU);
        ctx.fill();
        if (on && m.timer < 2.5) {
          ctx.globalAlpha = 0.25;
          ctx.beginPath();
          ctx.arc(0, 0, MINE_RADIUS, 0, TAU);
          ctx.strokeStyle = '#ff3b30';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    function drawBullets() {
      for (const b of bullets) {
        const a = Math.atan2(b.vy, b.vx);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(a);
        if (b.rocket) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = 'rgba(255,140,40,0.35)';
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = '#3d2b26';
          ctx.beginPath();
          ctx.ellipse(0, 0, 8, 4, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#ffd166';
          ctx.beginPath();
          ctx.ellipse(1.5, 0, 5, 2.6, 0, 0, TAU);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.beginPath();
          ctx.ellipse(2, 3, 6, 3.5, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#2b2522';
          ctx.beginPath();
          ctx.ellipse(0, 0, 6.5, 4, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = b.team === 0 ? '#dbe8ff' : '#fff1dc';
          ctx.beginPath();
          ctx.ellipse(0.5, 0, 4.8, 2.6, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    function drawParticles() {
      for (const p of particles) {
        const k = p.t / p.life;
        if (p.kind === 'smoke') {
          ctx.fillStyle = `rgba(70, 45, 38, ${0.32 * (1 - k)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
        }
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of particles) {
        const k = p.t / p.life;
        if (p.kind === 'fire') {
          const hue = 50 - k * 45, light = 85 - k * 40;
          ctx.fillStyle = `hsla(${hue}, 100%, ${light}%, ${0.85 * (1 - k)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - k * 0.5), 0, TAU);
          ctx.fill();
        } else if (p.kind === 'spark') {
          ctx.strokeStyle = `rgba(255, 220, 140, ${1 - k})`;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
          ctx.stroke();
        } else if (p.kind === 'flash') {
          ctx.fillStyle = `rgba(255, 240, 200, ${0.8 * (1 - k)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
        } else if (p.kind === 'ring') {
          ctx.strokeStyle = `rgba(255, 200, 120, ${0.7 * (1 - k)})`;
          ctx.lineWidth = 3 * (1 - k) + 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - (1 - k) * (1 - k)), 0, TAU);
          ctx.stroke();
        }
      }
      ctx.restore();
      for (const p of particles) {
        if (p.kind !== 'debris') continue;
        const k = p.t / p.life;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    }

    function drawAim() {
      const t = player, a = t.turret;
      const dist = Math.min(hypot(input.mx - t.x, input.my - t.y), 150);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(t.x + Math.cos(a) * 28, t.y + Math.sin(a) * 28);
      ctx.lineTo(t.x + Math.cos(a) * Math.max(28, dist), t.y + Math.sin(a) * Math.max(28, dist));
      ctx.stroke();
      ctx.setLineDash([]);
      if (input.mouseIn) {
        const x = input.mx, y = input.my;
        for (const [col, w] of [['rgba(0,0,0,0.6)', 4], ['#ffffff', 2]]) {
          ctx.strokeStyle = col;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.arc(x, y, 10, 0, TAU);
          ctx.moveTo(x - 16, y); ctx.lineTo(x - 6, y);
          ctx.moveTo(x + 6, y); ctx.lineTo(x + 16, y);
          ctx.moveTo(x, y - 16); ctx.lineTo(x, y - 6);
          ctx.moveTo(x, y + 6); ctx.lineTo(x, y + 16);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function text(str, x, y, size, align = 'left', color = '#fff', weight = 700) {
      ctx.font = `${weight} ${size}px Montserrat, sans-serif`;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(str, x + 1.5, y + 2);
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
    }

    function drawHud() {
      if (state === 'menu') return;
      const label = mission > CAMPAIGN_LENGTH ? `MISSION ${mission}  ·  ENDLESS` : `MISSION ${mission} / ${CAMPAIGN_LENGTH}`;
      text(label, 18, 21, 16);
      // lives
      text('LIVES', W / 2 - 70, 21, 12, 'right', '#ffd9b0');
      for (let i = 0; i < Math.min(lives, 9); i++) drawTank(ctx, W / 2 - 50 + i * 26, 21, 0, 0, TYPES.player, 1, 0, 0.55);
      // enemies left
      const left = tanks.filter(t => t.alive && t.team === 1);
      let x = W - 18;
      for (let i = left.length - 1; i >= 0; i--) {
        ctx.beginPath();
        ctx.arc(x - 6, 21, 7, 0, TAU);
        ctx.fillStyle = left[i].def.dark;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x - 6, 21, 5, 0, TAU);
        ctx.fillStyle = left[i].def.color;
        ctx.fill();
        x -= 20;
      }
      text('ENEMIES', x - 4, 21, 12, 'right', '#ffd9b0');
      // ammo
      if (player) {
        text('SHELLS', 18, H - 20, 12, 'left', '#ffd9b0');
        const free = player.def.bullets - player.bulletsOut;
        for (let i = 0; i < player.def.bullets; i++) {
          ctx.fillStyle = i < free ? '#dbe8ff' : 'rgba(255,255,255,0.15)';
          roundRect(ctx, 82 + i * 14, H - 26, 8, 13, 3);
          ctx.fill();
        }
        text('MINES', 170, H - 20, 12, 'left', '#ffd9b0');
        const freeM = player.def.mines - player.minesOut;
        for (let i = 0; i < player.def.mines; i++) {
          ctx.beginPath();
          ctx.arc(228 + i * 20, H - 20, 6, 0, TAU);
          ctx.fillStyle = i < freeM ? '#ff3b30' : 'rgba(255,255,255,0.15)';
          ctx.fill();
        }
      }
      text(`P / ESC pause   ·   M sound ${Sfx.muted ? 'off' : 'on'}`, W - 18, H - 20, 11, 'right', 'rgba(255,230,210,0.75)', 600);
    }

    function drawBanner() {
      let title = null, sub = null, icons = null;
      if (state === 'intro') {
        title = `MISSION ${mission}`;
        const foes = tanks.filter(t => t.alive && t.team === 1);
        sub = `${foes.length} enem${foes.length === 1 ? 'y' : 'ies'}`;
        icons = foes;
      } else if (state === 'clear') {
        title = 'MISSION CLEAR';
        sub = !demo && bonusLife ? 'Bonus life!' : null;
      } else if (state === 'dead') {
        title = demo ? 'ROVER DOWN' : 'TANK DESTROYED';
        sub = demo ? null : (lives > 0 ? `${lives} ${lives === 1 ? 'life' : 'lives'} left` : 'No lives left');
      }
      if (!title) return;
      const t = state === 'intro' ? stateT : Math.max(0, stateT - 0.6);
      if (state !== 'intro' && stateT < 0.6) return;
      const appear = clamp(t * 4, 0, 1);
      const bandH = icons ? 150 : 110;
      ctx.save();
      ctx.globalAlpha = appear;
      ctx.fillStyle = 'rgba(25, 8, 4, 0.72)';
      ctx.fillRect(0, H / 2 - bandH / 2, W, bandH);
      ctx.fillStyle = '#ffb703';
      ctx.fillRect(0, H / 2 - bandH / 2, W, 3);
      ctx.fillRect(0, H / 2 + bandH / 2 - 3, W, 3);
      const ty = H / 2 - (icons ? 32 : 12);
      text(title, W / 2, ty, demo ? 34 : 40, 'center', '#fff', 800);
      if (sub) text(sub, W / 2, ty + 36, 16, 'center', '#ffd9b0', 600);
      if (icons) {
        const n = icons.length, gap = 44, x0 = W / 2 - (n - 1) * gap / 2;
        icons.forEach((e, i) => drawTank(ctx, x0 + i * gap, H / 2 + 46, 0, -Math.PI / 2, e.def, 1, 0, 0.8));
      }
      ctx.restore();
    }

    // ---------------- overlay (HTML menus) ----------------
    function killsHtml() {
      const parts = ENEMY_KEYS.filter(k => stats.kills[k]).map(k =>
        `<span class="vt-chip"><i style="background:${TYPES[k].color};border-color:${TYPES[k].dark}"></i>${TYPES[k].name} × ${stats.kills[k]}</span>`);
      const total = Object.values(stats.kills).reduce((a, b) => a + b, 0);
      return `<p class="vt-small">Tanks destroyed: <b>${total}</b></p><div class="vt-chips">${parts.join('') || '<span class="vt-small">none</span>'}</div>`;
    }

    function updateOverlay() {
      if (!overlay) return;
      const cp = save.checkpoint || 1;
      let html = '';
      if (state === 'menu') {
        html = `
          <h2>VENUS TANKS</h2>
          <p class="vt-sub">Ricochet tank battles on the surface of Venus</p>
          <div class="vt-btns">
            <button data-act="new">New game</button>
            ${cp > 1 ? `<button data-act="continue">Continue · Mission ${cp}</button>` : ''}
          </div>
          <div class="vt-keys">
            <span><kbd>WASD</kbd> / <kbd>Arrows</kbd> drive</span>
            <span><kbd>Mouse</kbd> aim</span>
            <span><kbd>Left click</kbd> fire</span>
            <span><kbd>Right click</kbd> / <kbd>Space</kbd> mine</span>
            <span><kbd>P</kbd> / <kbd>Esc</kbd> pause</span>
          </div>
          <p class="vt-small">Shells bounce once. Mines blow up sandstone blocks. ${save.best ? `Best: mission ${save.best}` : ''}</p>`;
      } else if (state === 'paused') {
        html = `
          <h2>PAUSED</h2>
          <div class="vt-btns">
            <button data-act="resume">Resume</button>
            <button data-act="menu">Quit to menu</button>
          </div>`;
      } else if (state === 'over') {
        html = `
          <h2>GAME OVER</h2>
          <p class="vt-sub">You made it to mission ${mission}.</p>
          ${killsHtml()}
          <div class="vt-btns">
            <button data-act="continue">Retry from mission ${cp}</button>
            <button data-act="menu">Menu</button>
          </div>`;
      } else if (state === 'win') {
        html = `
          <h2>VENUS IS YOURS</h2>
          <p class="vt-sub">All ${CAMPAIGN_LENGTH} missions cleared!</p>
          ${killsHtml()}
          <div class="vt-btns">
            <button data-act="endless">Endless mode</button>
            <button data-act="menu">Menu</button>
          </div>`;
      }
      overlay.innerHTML = html ? `<div class="vt-panel">${html}</div>` : '';
      overlay.classList.toggle('vt-hidden', !html);
      canvas.classList.toggle('vt-playing', !html);
    }

    if (overlay) {
      overlay.addEventListener('click', e => {
        const btn = e.target.closest('button[data-act]');
        if (!btn) return;
        Sfx.unlock();
        const act = btn.dataset.act;
        if (act === 'new') { save.checkpoint = 1; persist(); startGame(1); }
        else if (act === 'continue') startGame(save.checkpoint || 1);
        else if (act === 'resume') setState(prevState || 'play');
        else if (act === 'menu') { loadMission(1); setState('menu'); }
        else if (act === 'endless') { const keep = stats.kills; loadMission(CAMPAIGN_LENGTH + 1); stats.kills = keep; setState('intro'); }
      });
    }

    // ---------------- input ----------------
    let prevState = 'play';
    function pause() {
      if (state === 'play' || state === 'intro' || state === 'dead' || state === 'clear') {
        prevState = state;
        setState('paused');
      }
    }
    const engaged = () => state === 'play' || state === 'intro' || state === 'dead' || state === 'clear';

    function keyHandler(down) {
      return e => {
        if (demo) return;
        const k = e.key.toLowerCase();
        const map = { w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down', a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right' };
        if (map[k]) {
          input[map[k]] = down;
          if (engaged()) e.preventDefault();
        } else if (k === ' ' && engaged()) {
          e.preventDefault();
          if (down && !e.repeat) input.mine = true;
        } else if (down && (k === 'p' || k === 'escape')) {
          if (state === 'paused') setState(prevState);
          else if (engaged()) { e.preventDefault(); pause(); }
        } else if (down && k === 'm' && state !== 'menu') {
          Sfx.muted = !Sfx.muted;
          persist();
        }
      };
    }

    function mousePos(e) {
      const r = canvas.getBoundingClientRect();
      input.mx = (e.clientX - r.left) / r.width * W;
      input.my = (e.clientY - r.top) / r.height * H;
    }

    const listeners = [];
    function on(target, type, fn, o) { target.addEventListener(type, fn, o); listeners.push([target, type, fn, o]); }

    if (!demo) {
      on(window, 'keydown', keyHandler(true));
      on(window, 'keyup', keyHandler(false));
      on(window, 'blur', () => { input.up = input.down = input.left = input.right = false; pause(); });
      on(document, 'visibilitychange', () => { if (document.hidden) pause(); });
      on(canvas, 'mousemove', e => { mousePos(e); input.mouseIn = true; });
      on(canvas, 'mouseleave', () => { input.mouseIn = false; });
      on(canvas, 'mousedown', e => {
        mousePos(e);
        Sfx.unlock();
        if (state === 'intro' && e.button === 0) { setState('play'); return; }
        if (state !== 'play') return;
        if (e.button === 0) input.fire = true;
        if (e.button === 2) input.mine = true;
        e.preventDefault();
      });
      on(canvas, 'contextmenu', e => e.preventDefault());
    } else {
      // only animate the attract mode while it is on screen
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; });
        io.observe(canvas);
      }
    }

    // ---------------- main loop ----------------
    let last = performance.now(), acc = 0;
    function frame(now) {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!running || !visible) return;
      acc += dt;
      let steps = 0;
      while (acc >= STEP && steps < 8) { update(STEP); acc -= STEP; steps++; }
      if (steps === 8) acc = 0;
      render();
    }

    if (demo) {
      loadMission(1 + Math.floor(Math.random() * 14));
      setState('intro');
    } else {
      loadMission(1);
      setState('menu');
    }
    rafId = requestAnimationFrame(frame);

    return {
      destroy() {
        running = false;
        cancelAnimationFrame(rafId);
        for (const [t, type, fn, o] of listeners) t.removeEventListener(type, fn, o);
      },
      // debugging helpers
      get state() { return state; },
      get mission() { return mission; },
      warp(n) { lives = 3; loadMission(n); setState('intro'); },
      simulate(seconds) { for (let i = 0; i < seconds / STEP; i++) update(STEP); return { state, mission, alive: tanks.filter(t => t.alive).map(t => t.type) }; },
    };
  }

  function drawIcon(canvas, key, size = 64) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawTank(ctx, size / 2 - 2, size / 2 - 2, -Math.PI / 2, -Math.PI / 2 - 0.5, TYPES[key], 1, 0, size / 48);
  }

  window.VenusTanks = { create, drawIcon, TYPES, ENEMY_KEYS, MAPS };
})();
