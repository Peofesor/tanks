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
  const VS_TARGET = 2, VS_TARGET_ONLINE = 3;   // round wins needed in versus: best of three, online best of five
  const CLEAR_TIME = 5.5;              // seconds the mission-clear screen stays up
  const MUSIC_VOL = 0.45;              // music level relative to the effects
  const SNAP_RATE = 1 / 30;            // online snapshots per second (host -> guest)
  const INTERP_MS = 50;                // the guest shows the world this far behind the host, to absorb jitter
  const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const PEER_PREFIX = 'venus-tanks-';
  const JOIN_TIMEOUT = 20;                 // seconds a guest waits for the direct connection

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
      name: 'Player 1', color: '#3a86ff', dark: '#1b4fa8',
      speed: 140, bodyTurn: 11, bullets: 5, bounces: 1, bulletSpeed: 280, fireCd: 0.1, mines: 2,
      // only used when the AI drives the player tank (attract mode)
      turretTurn: 5, behave: 'kite', prefer: 240, bank: 1, predict: 0.6, dodge: 0.8, think: 1.2, jitter: 0.03,
    },
    player2: {
      name: 'Player 2', color: '#ff4fa3', dark: '#a3175f',
      speed: 140, bodyTurn: 11, bullets: 5, bounces: 1, bulletSpeed: 280, fireCd: 0.1, mines: 2,
      turretTurn: 5, behave: 'kite', prefer: 240, bank: 1, predict: 0.6, dodge: 0.8, think: 1.2, jitter: 0.03,
    },
    player3: {
      name: 'Player 3', color: '#ff8c1a', dark: '#a85200',
      speed: 140, bodyTurn: 11, bullets: 5, bounces: 1, bulletSpeed: 280, fireCd: 0.1, mines: 2,
      turretTurn: 5, behave: 'kite', prefer: 240, bank: 1, predict: 0.6, dodge: 0.8, think: 1.2, jitter: 0.03,
    },
    player4: {
      name: 'Player 4', color: '#00d9ff', dark: '#00809a',
      speed: 140, bodyTurn: 11, bullets: 5, bounces: 1, bulletSpeed: 280, fireCd: 0.1, mines: 2,
      turretTurn: 5, behave: 'kite', prefer: 240, bank: 1, predict: 0.6, dodge: 0.8, think: 1.2, jitter: 0.03,
    },
    // the buddy-turret power-up: a friendly gun that can't move, one per player colour
    buddy: {
      name: 'Buddy', color: '#7fb8ff', dark: '#2a5fae', speed: 0, turretTurn: 3,
      bullets: 2, bounces: 1, bulletSpeed: 300, fireCd: 1.1, mines: 0,
      behave: 'static', bank: 1, predict: 0.5, dodge: 0, think: 1, jitter: 0.03,
    },
    buddy2: {
      name: 'Buddy', color: '#ff9fcf', dark: '#a3175f', speed: 0, turretTurn: 3,
      bullets: 2, bounces: 1, bulletSpeed: 300, fireCd: 1.1, mines: 0,
      behave: 'static', bank: 1, predict: 0.5, dodge: 0, think: 1, jitter: 0.03,
    },
    buddy3: {
      name: 'Buddy', color: '#ffb366', dark: '#a85200', speed: 0, turretTurn: 3,
      bullets: 2, bounces: 1, bulletSpeed: 300, fireCd: 1.1, mines: 0,
      behave: 'static', bank: 1, predict: 0.5, dodge: 0, think: 1, jitter: 0.03,
    },
    buddy4: {
      name: 'Buddy', color: '#7febff', dark: '#00809a', speed: 0, turretTurn: 3,
      bullets: 2, bounces: 1, bulletSpeed: 300, fireCd: 1.1, mines: 0,
      behave: 'static', bank: 1, predict: 0.5, dodge: 0, think: 1, jitter: 0.03,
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
  const MAX_PLAYERS = 4;                // online; local play is one or two
  const PLAYER_TYPES = ['player', 'player2', 'player3', 'player4'];
  const BUDDY_TYPES = ['buddy', 'buddy2', 'buddy3', 'buddy4'];
  const TYPE_KEYS = ['player', 'player2', ...ENEMY_KEYS, 'buddy', 'buddy2', 'player3', 'player4', 'buddy3', 'buddy4'];   // index <-> key for network snapshots
  const TYPE_INDEX = Object.fromEntries(TYPE_KEYS.map((k, i) => [k, i]));
  const KILL_POINTS = { a: 100, b: 150, c: 200, d: 250, e: 300, f: 400, g: 500, h: 600, i: 1000 };

  // ------------------------------------------------------------------
  // Power-ups: one at a time appears near the middle of the map
  // ------------------------------------------------------------------
  const POWERUPS = {
    rocket: { name: 'ROCKET', color: '#ff9f1c', shots: 6 },
    bounce: { name: 'BOUNCE ROCKET', color: '#8ac926', shots: 3 },
    triple: { name: 'TRIPLE SHOT', color: '#4cc9f0', shots: 5 },
    homing: { name: 'HOMING ROCKET', color: '#ef233c', shots: 4 },
    drill: { name: 'DRILL', color: '#d4a373', shots: 6 },
    ammo: { name: 'AMMO PACK', color: '#dbe8ff', time: 15 },
    shield: { name: 'SHIELD', color: '#7bdff2' },
    turbo: { name: 'TURBO', color: '#ffd166', time: 10 },
    buddy: { name: 'BUDDY TURRET', color: '#9be564' },
  };
  const POWERUP_KEYS = Object.keys(POWERUPS);
  const WEAPONS = ['rocket', 'bounce', 'triple', 'homing', 'drill'];
  // Playground: every power-up on a pedestal, a ring of sandstone and dummy targets that never fight back
  const PLAYGROUND_MAP = [
    '......................',
    '......................',
    '.......xxx..xxx.......',
    '.....xxx......xxx.....',
    '....xx..........xx....',
    '....x............x....',
    '......................',
    '......................',
    '....x............x....',
    '....xx..........xx....',
    '.....xxx......xxx.....',
    '.......xxx..xxx.......',
    '......................',
    '......................',
  ];
  const PG_CENTER = { x: 480, y: 320 };
  const PG_DUMMIES = [['a', 480, 80], ['b', 790, 120], ['c', 850, 320], ['d', 790, 520], ['e', 480, 560], ['f', 170, 520], ['g', 110, 320], ['i', 170, 120]];
  const PG_ITEM_R = 85, PG_ITEM_BACK = 2.5, PG_DUMMY_BACK = 2, PG_CRATE_BACK = 7;
  const ITEM_FIRST = 6, ITEM_NEXT = 12;    // seconds until the first item / the next one after a pickup
  const AMMO_BONUS = 3, TURBO_FACTOR = 1.6;
  // shell kinds, also used in network snapshots
  const HOMING_RANGE = 230;            // px: homing rockets only feel enemies this close
  const SHELL = { normal: 0, rocket: 1, bounce: 2, homing: 3, drill: 4 };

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

  // Versus arenas: only the top half is drawn, the bottom half is the top half
  // rotated by 180 degrees, so both players get exactly the same arena. P = player 1.
  const VS_HALVES = [
    [
      '......................',
      '.P....................',
      '......................',
      '.....##........##.....',
      '.....#..........#.....',
      '..........xx..........',
      '.........x............',
    ],
    [
      '......................',
      '.P........##..........',
      '..........##..........',
      '..........##..........',
      '....~~~~.......~~~....',
      '....~~~~..............',
      '.......#......#.......',
    ],
    [
      '......................',
      '.P....................',
      '..#....#....#....#....',
      '......................',
      '....x....x....x....x..',
      '......................',
      '..#....#....#....#....',
    ],
    [
      '......................',
      '.P..#.................',
      '....#.....xxxx........',
      '....#.....x...........',
      '..........x.....###...',
      '................#.....',
      '...######.......#.....',
    ],
    [
      '......................',
      '.P....................',
      '.........x....x.......',
      '...xx.................',
      '...xx.....~~..........',
      '..........~~.....xx...',
      '.....x...........xx...',
    ],
  ];
  // point-symmetric (2 players): the bottom half is the top half rotated by 180 degrees
  const halfMap = top => top.concat(top.slice().reverse().map(row => row.split('').reverse().join('').replace('P', 'Q')));
  // mirrored both ways (up to 4 players, every corner the same): only the top-left quarter is drawn.
  // P = player 1 top left, Q = player 2 bottom right, R = player 3 top right, S = player 4 bottom left.
  const quadMap = q => {
    const top = q.map(row => row + row.split('').reverse().join('').replace('P', 'R'));
    return top.concat(top.slice().reverse().map(row => row.replace('P', 'S').replace('R', 'Q')));
  };
  const VS_MAPS = VS_HALVES.map(halfMap);
  // n: the player counts an arena is made for. Small arenas are shown larger, big ones smaller.
  const ARENAS = [
    ...['Twin Bunkers', 'Lava Gate', 'Pillars', 'Trenches', 'Crate Yard'].map((name, i) => ({ name, cols: 24, rows: 16, n: [2], map: VS_MAPS[i] })),
    { name: 'Knife Fight', cols: 18, rows: 12, n: [2], map: halfMap([
      '................',
      '.P..............',
      '.....#.....x....',
      '.....#..........',
      '..x.....##......',
    ]) },
    { name: 'Lava Ring', cols: 18, rows: 12, n: [2], map: halfMap([
      '................',
      '.P..............',
      '....~~~~..~~~...',
      '....~...........',
      '....~....xx.....',
    ]) },
    { name: 'Crate Grid', cols: 18, rows: 12, n: [2], map: halfMap([
      '................',
      '.P..............',
      '...xx..xx..xx...',
      '...xx..xx..xx...',
      '................',
    ]) },
    { name: 'Long Walls', cols: 18, rows: 12, n: [2], map: halfMap([
      '................',
      '.P..............',
      '................',
      '...#########....',
      '................',
    ]) },
    { name: 'Crossroads', cols: 24, rows: 16, n: [2, 3], map: quadMap([
      '...........',
      '.P.........',
      '...........',
      '...##...#..',
      '...#.......',
      '.......x...',
      '.....x.....',
    ]) },
    { name: 'Lava Cross', cols: 24, rows: 16, n: [2, 3], map: quadMap([
      '...........',
      '.P.........',
      '..........~',
      '...#......~',
      '..........~',
      '...........',
      '....~~~~...',
    ]) },
    { name: 'Fortress', cols: 30, rows: 20, n: [3, 4], map: quadMap([
      '..............',
      '.P............',
      '..............',
      '....#.........',
      '....#.....###.',
      '....#.....#...',
      '..........#...',
      '.......x..#...',
      '..............',
    ]) },
    { name: 'Mirror Maze', cols: 30, rows: 20, n: [3, 4], map: quadMap([
      '..............',
      '.P............',
      '...#....#.....',
      '...#....#..x..',
      '......#.......',
      '..x...#...#...',
      '..........#...',
      '....#.........',
      '....#....x....',
    ]) },
    { name: 'Lava Islands', cols: 30, rows: 20, n: [3, 4], map: quadMap([
      '..............',
      '.P............',
      '.......~~.....',
      '...xx..~~.....',
      '...xx.........',
      '..........~~~.',
      '.~~.......~...',
      '.~~...#.......',
      '......#.......',
    ]) },
    { name: 'Battlefield', cols: 36, rows: 24, n: [4], map: quadMap([
      '.................',
      '.P...............',
      '.................',
      '....##.....#.....',
      '....#......#.....',
      '...........#.....',
      '.......xx........',
      '.......xx.....~~~',
      '..............~..',
      '...#..........~..',
      '...#.............',
    ]) },
    { name: 'Pillar Hall', cols: 36, rows: 24, n: [4], map: quadMap([
      '.................',
      '.P...............',
      '.................',
      '...#...#...#...#.',
      '.................',
      '.....x...x...x...',
      '.................',
      '...#...#...#...#.',
      '.................',
      '.....x...x...x...',
      '.................',
    ]) },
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
  // Loop window of tanks-music.mp3 in seconds: skips the MP3 encoder's lead-in so the loop is seamless.
  const MUSIC_LOOP = [1105 / 44100, (1105 + 6992896) / 44100];
  const Sfx = {
    ctx: null,
    muted: false,
    volume: 0.8,
    out: null,
    tracks: {},
    loading: null,
    musicSrc: null,
    musicGain: null,
    musicPos: 0,
    musicWhen: 0,
    musicWanted: false,
    startupEnd: 0,
    bus() {
      if (!this.out) {
        this.out = this.ctx.createGain();
        this.out.connect(this.ctx.destination);
        this.applyVolume();
      }
      return this.out;
    },
    applyVolume() {
      if (!this.out) return;
      const v = this.muted ? 0 : this.volume * this.volume;   // squared: feels more even on a slider
      this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
    },
    loadTracks(base) {
      if (this.loading || !this.ctx) return this.loading;
      const files = { startup: 'tanks-startup.mp3', music: 'tanks-music.mp3', finish: 'tanks-level-finish.mp3' };
      this.loading = Promise.all(Object.entries(files).map(([key, f]) =>
        fetch(base + f)
          .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
          .then(b => new Promise((res, rej) => this.ctx.decodeAudioData(b, res, rej)))
          .then(buf => {
            this.tracks[key] = buf;
            if (key === 'music' && this.musicWanted) this.musicOn();
          })
          .catch(() => { /* the game works without its music */ })));
      return this.loading;
    },
    track(name, vol = 0.9) {
      const buf = this.tracks[name];
      if (!buf || !this.ctx) return;
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      src.buffer = buf;
      g.gain.value = vol;
      src.connect(g).connect(this.bus());
      src.start();
      if (name === 'startup') this.startupEnd = this.ctx.currentTime + buf.duration;
    },
    musicOn() {
      this.musicWanted = true;
      const buf = this.tracks.music;
      if (!buf || !this.ctx || this.musicSrc) return;
      const now = this.ctx.currentTime, when = Math.max(now, this.startupEnd - 0.2);
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = MUSIC_LOOP[0];
      src.loopEnd = MUSIC_LOOP[1] || buf.duration;
      g.gain.setValueAtTime(0, now);
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(MUSIC_VOL, when + 0.5);
      src.connect(g).connect(this.bus());
      const offset = Math.max(this.musicPos, MUSIC_LOOP[0]);
      src.start(when, offset);
      this.musicSrc = src;
      this.musicGain = g;
      this.musicWhen = when;
      this.musicPos = offset;
    },
    musicOff(reset) {
      this.musicWanted = false;
      if (this.musicSrc) {
        const now = this.ctx.currentTime, src = this.musicSrc;
        if (now > this.musicWhen) {
          // remember where we are (wrapped into the loop) so the track resumes there
          let pos = this.musicPos + (now - this.musicWhen);
          const ls = src.loopStart, le = src.loopEnd;
          if (pos > le) pos = ls + (pos - ls) % (le - ls);
          this.musicPos = pos;
        }
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setTargetAtTime(0, now, 0.08);
        src.stop(now + 0.4);
        this.musicSrc = null;
      }
      if (reset) this.musicPos = 0;
    },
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
      o.connect(g).connect(this.bus());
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
      s.connect(f).connect(g).connect(this.bus());
      s.start(t);
    },
    shoot() { this.tone(520, 0.09, 'square', 0.05, 180); },
    rocket() { this.noise(0.22, 0.12, 2200); this.tone(260, 0.2, 'sawtooth', 0.03, 110); },
    bounce() { this.tone(950, 0.05, 'triangle', 0.04, 500); },
    boom(big) { this.noise(big ? 0.8 : 0.5, big ? 0.45 : 0.32, big ? 600 : 900); this.tone(110, 0.35, 'sine', 0.18, 40); },
    mine() { this.tone(660, 0.08, 'sine', 0.08); this.tone(880, 0.08, 'sine', 0.05); },
    blip() { this.tone(1300, 0.03, 'sine', 0.025); },
    fizzle() { this.tone(200, 0.06, 'square', 0.03, 120); },
    pickup() { [660, 880, 1175].forEach((n, i) => setTimeout(() => this.tone(n, 0.1, 'triangle', 0.06), i * 60)); },
    shieldBreak() { this.tone(1400, 0.15, 'triangle', 0.06, 400); this.noise(0.15, 0.08, 3000); },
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

  function makeLayer(dpr, w = W, h = H) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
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
  const DEFAULT_SAVE = { best: 0, checkpoint: 1, coopCheckpoint: 1, muted: false, volume: 0.8, name: '' };
  function loadSave() {
    try {
      return Object.assign({}, DEFAULT_SAVE, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
    } catch (e) {
      return Object.assign({}, DEFAULT_SAVE);
    }
  }
  function writeSave(s) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* private mode */ }
  }

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('en-US');

  // ------------------------------------------------------------------
  // Leaderboard: Firebase Firestore (REST, no SDK) when configured, localStorage otherwise
  //   options.leaderboard = { projectId: 'my-project' }
  // No API key is needed: the Firestore security rules alone decide what a visitor may do.
  // Each mode has its own collection (venus_tanks_solo, venus_tanks_coop), so
  // "top 10 by score" only needs Firestore's automatic single-field index.
  // ------------------------------------------------------------------
  function makeBoard(cfg) {
    const projectId = cfg && cfg.projectId ? cfg.projectId : '';
    const online = !!projectId;
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
    const collection = mode => 'venus_tanks_' + mode;
    const localKey = mode => 'venusTanks.board.' + mode;

    function localTop(mode) {
      try { return JSON.parse(localStorage.getItem(localKey(mode)) || '[]'); } catch (e) { return []; }
    }
    function localAdd(mode, entry) {
      const list = localTop(mode);
      list.push(entry);
      list.sort((a, b) => b.score - a.score);
      list.length = Math.min(list.length, 10);
      try { localStorage.setItem(localKey(mode), JSON.stringify(list)); } catch (e) { /* ignore */ }
    }
    const intOf = v => (v && v.integerValue !== undefined ? parseInt(v.integerValue, 10) : 0);

    return {
      online,
      async top(mode) {
        if (!online) return { rows: localTop(mode), source: 'local' };
        try {
          const r = await fetch(`${base}:runQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              structuredQuery: {
                from: [{ collectionId: collection(mode) }],
                orderBy: [{ field: { fieldPath: 'score' }, direction: 'DESCENDING' }],
                limit: 10,
              },
            }),
          });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const rows = (await r.json())
            .filter(x => x.document)
            .map(x => {
              const f = x.document.fields || {};
              return { name: f.name ? f.name.stringValue : '?', score: intOf(f.score), mission: intOf(f.mission) };
            });
          return { rows, source: 'global' };
        } catch (e) {
          return { rows: localTop(mode), source: 'fallback' };
        }
      },
      async submit(entry) {
        localAdd(entry.mode, { name: entry.name, score: entry.score, mission: entry.mission });
        if (!online) return true;
        const int = v => ({ integerValue: String(Math.max(0, Math.round(v))) });
        try {
          const r = await fetch(`${base}/${collection(entry.mode)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                name: { stringValue: entry.name },
                score: int(entry.score),
                mission: int(entry.mission),
                kills: int(entry.kills),
                duration_s: int(entry.duration_s),
              },
            }),
          });
          return r.ok;
        } catch (e) {
          return false;
        }
      },
    };
  }

  // ------------------------------------------------------------------
  // Online transport: WebRTC data channel via PeerJS (loaded on demand).
  // PeerJS' free cloud server is only used to introduce the two browsers;
  // the game data then flows peer-to-peer.
  // ------------------------------------------------------------------
  const Net = {
    peer: null,
    conn: null,           // guest: the connection to the host
    conns: new Map(),     // host: pid -> connection to that guest
    onJoin: null,         // host: () => free pid for a new guest, or -1 to turn it away
    seen: new Map(),      // host: pid -> when we last heard from that guest
    ping: new Map(),      // host: pid -> that guest's round trip time in ms
    rtt: -1,              // guest: our round trip time to the host in ms
    watch: 0, alive: 0,
    onData: null,
    onStatus: null,
    stats: null,          // set to [] in tests to record traffic: [dir, Date.now(), bytes, type]
    _loading: null,
    load() {
      if (window.Peer) return Promise.resolve();
      if (!this._loading) {
        this._loading = new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = PEERJS_URL;
          s.onload = resolve;
          s.onerror = () => { this._loading = null; reject(new Error('Could not load the networking library.')); };
          document.head.appendChild(s);
        });
      }
      return this._loading;
    },
    status(s, info) { if (this.onStatus) this.onStatus(s, info); },
    makeCode() {
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let s = '';
      for (let i = 0; i < 5; i++) s += abc[Math.floor(Math.random() * abc.length)];
      return s;
    },
    // Wires up an open connection. Only one is ever "the" connection; attempts
    // that never open are dropped quietly so they can't take the room down.
    attach(c) {
      this.conn = c;
      c.on('data', d => {
        if (d.t === 'ko') {
          const ms = performance.now() - d.c;
          this.rtt = this.rtt < 0 ? ms : this.rtt * 0.7 + ms * 0.3;
          return;
        }
        if (this.stats) this.stats.push(['in', Date.now(), JSON.stringify(d).length, d.t]);
        if (this.conn === c && this.onData) this.onData(d);
      });
      c.on('close', () => { if (this.conn === c) { this.conn = null; this.status('closed'); } });
      c.on('error', () => { /* close follows */ });
    },
    // Host: a guest's connection opened. It gets a player slot or is turned away.
    admit(c) {
      const pid = this.onJoin ? this.onJoin() : -1;
      if (pid >= 0) this.ping.delete(pid);
      if (pid < 0) {
        try { c.send({ t: 'full' }); } catch (e) { /* ignore */ }
        setTimeout(() => { try { c.close(); } catch (e) { /* ignore */ } }, 400);
        return;
      }
      this.conns.set(pid, c);
      this.seen.set(pid, Date.now());
      c.on('data', d => {
        if (this.conns.get(pid) !== c) return;
        this.seen.set(pid, Date.now());
        if (d.t === 'bye') { this.drop(pid); return; }
        if (d.t === 'ka') {
          // echo the guest's clock so it can time the round trip; it reports the result back
          if (d.c !== undefined && c.open) c.send({ t: 'ko', c: d.c });
          if (d.r >= 0) this.ping.set(pid, d.r);
          return;
        }
        if (this.stats) this.stats.push(['in', Date.now(), JSON.stringify(d).length, d.t, pid]);
        if (this.onData) this.onData(d, pid);
      });
      c.on('close', () => { if (this.conns.get(pid) === c) this.drop(pid); });
      c.on('iceStateChanged', st => { if ((st === 'failed' || st === 'closed') && this.conns.get(pid) === c) this.drop(pid); });
      c.on('error', () => { /* close follows */ });
      // a closed tab does not always close the WebRTC channel: guests send a sign of life
      // every second, and one that stays quiet for 10 s is let go
      if (!this.watch) {
        this.watch = setInterval(() => {
          for (const [p, t] of this.seen) if (Date.now() - t > 10000) this.drop(p);
        }, 2000);
      }
      this.status('joined', pid);
    },
    drop(pid) {
      const c = this.conns.get(pid);
      this.seen.delete(pid);
      if (!c) return;
      this.conns.delete(pid);
      try { c.close(); } catch (e) { /* ignore */ }
      this.status('left', pid);
    },
    // Keeps the connection to the PeerJS server alive (sleeping laptops, Wi-Fi hiccups).
    keepAlive(peer) {
      peer.on('disconnected', () => {
        if (this.peer !== peer || peer.destroyed) return;
        setTimeout(() => { if (this.peer === peer && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 1000);
      });
    },
    async host() {
      await this.load();
      this.close();
      const code = this.makeCode();
      const peer = new window.Peer(PEER_PREFIX + code, { debug: 0 });
      this.peer = peer;
      this.keepAlive(peer);
      peer.on('open', () => { if (this.peer === peer && !this.conns.size) this.status('waiting', code); });
      peer.on('connection', c => {
        if (this.peer !== peer) return;
        c.on('open', () => {
          if (this.peer !== peer) { c.close(); return; }
          this.admit(c);
        });
      });
      peer.on('error', e => {
        if (this.peer !== peer) return;
        if (e.type === 'unavailable-id') { this.host(); return; }
        // These concern a single join attempt (the friend left mid-way or their
        // network blocked it). The room stays open for the next attempt.
        if (e.type === 'peer-unavailable' || e.type === 'negotiation-failed' || e.type === 'webrtc') return;
        if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'socket-closed' || e.type === 'disconnected') {
          if (this.conns.size) return;   // the game itself runs peer-to-peer and keeps going
          this.status('error', 'Lost the connection to the matchmaking server. Check your internet and host again.');
          return;
        }
        this.status('error', 'Connection error (' + e.type + ').');
      });
    },
    async join(code) {
      await this.load();
      this.close();
      const peer = new window.Peer({ debug: 0 });
      this.peer = peer;
      this.keepAlive(peer);
      let timer = 0;
      const fail = msg => {
        clearTimeout(timer);
        if (this.peer !== peer) return;
        this.close();
        this.status('error', msg);
      };
      const blocked = 'Could not connect to the host. Your two networks seem to block direct connections ' +
        '(common on mobile data and some company or school networks). Try another network, for example both on home Wi-Fi.';
      peer.on('open', () => {
        if (this.peer !== peer) return;
        // "reliable: false" in PeerJS only means unordered: messages still arrive, but a lost
        // packet no longer holds up everything behind it. Sequence numbers sort out the order.
        const c = peer.connect(PEER_PREFIX + code, { reliable: false, serialization: 'json' });
        timer = setTimeout(() => { if (!c.open) fail(blocked); }, JOIN_TIMEOUT * 1000);
        c.on('iceStateChanged', s => { if (s === 'failed' && !c.open) fail(blocked); });
        c.on('open', () => {
          clearTimeout(timer);
          if (this.peer !== peer) { c.close(); return; }
          this.attach(c);
          clearInterval(this.alive);
          this.rtt = -1;
          this.alive = setInterval(() => {
            if (this.conn && this.conn.open) this.conn.send({ t: 'ka', c: performance.now(), r: Math.round(this.rtt) });
          }, 1000);
          this.status('connected');
        });
        c.on('close', () => { if (this.conn !== c && this.peer === peer) fail('The host closed the game.'); });
      });
      peer.on('error', e => {
        if (this.peer !== peer) return;
        if (e.type === 'peer-unavailable') fail('No game found with this code. Check the code and that the host is still waiting.');
        else if (e.type === 'negotiation-failed' || e.type === 'webrtc') fail(blocked);
        else if (this.conn) return;
        else fail('Connection error (' + e.type + ').');
      });
    },
    // guest: to the host; host: to every guest
    send(d) {
      if (this.stats) this.stats.push(['out', Date.now(), JSON.stringify(d).length, d.t]);
      if (this.conn && this.conn.open) this.conn.send(d);
      for (const c of this.conns.values()) if (c.open) c.send(d);
    },
    sendTo(pid, d) {
      const c = this.conns.get(pid);
      if (c && c.open) c.send(d);
    },
    close() {
      const c = this.conn, p = this.peer, guests = [...this.conns.values()];
      try { if (c && c.open) c.send({ t: 'bye' }); } catch (e) { /* ignore */ }
      clearInterval(this.watch);
      clearInterval(this.alive);
      this.watch = this.alive = 0;
      this.seen.clear();
      this.conn = null;
      this.peer = null;
      this.conns.clear();
      for (const g of guests) { try { g.close(); } catch (e) { /* ignore */ } }
      try { if (c) c.close(); } catch (e) { /* ignore */ }
      try { if (p) p.destroy(); } catch (e) { /* ignore */ }
    },
  };

  // ------------------------------------------------------------------
  // The game
  // ------------------------------------------------------------------
  function create(canvas, opts = {}) {
    // The view is always 960x640; the world (in tiles of 40) may be smaller or larger and is
    // zoomed to fill it. Versus arenas come in 18x12, 24x16, 30x20 and 36x24.
    const VW = 960, VH = 640;
    let COLS = 24, ROWS = 16, W = VW, H = VH, zoom = 1;
    const demo = !!opts.demo;
    const overlay = opts.overlay || null;
    const board = makeBoard(opts.leaderboard);
    const ctx = canvas.getContext('2d');
    // pixels per game unit: follows how large the canvas is shown (see fitResolution)
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = VW * dpr;
    canvas.height = VH * dpr;

    const save = demo ? Object.assign({}, DEFAULT_SAVE) : loadSave();
    if (!demo) {
      Sfx.muted = !!save.muted;
      Sfx.volume = typeof save.volume === 'number' ? clamp(save.volume, 0, 1) : 0.8;
    }
    const AUDIO_BASE = opts.audioBase ?? 'audio/';
    function unlockAudio() {
      Sfx.unlock();
      if (!demo) Sfx.loadTracks(AUDIO_BASE);
    }
    // startup jingle on every level start, music while playing, fanfare on mission clear
    function stateAudio(s, prev) {
      if (demo) return;
      if (s === 'play') { Sfx.musicOn(); return; }
      Sfx.musicOff(['menu', 'lobby', 'over', 'win', 'vsover'].includes(s));
      if (prev === 'paused' || s === prev) return;
      if (s === 'intro') Sfx.track('startup');
      else if (s === 'clear' || (s === 'roundEnd' && vs.roundWinner >= 0)) Sfx.track('finish');
    }

    let grid = new Uint8Array(COLS * ROWS);
    let tanks = [], bullets = [], mines = [], particles = [], tracks = [];
    let players = [];                       // players[pid] -> tank
    let mode = 'solo';                      // solo | coop | versus
    let role = 'local';                     // local | host | guest
    let mission = 1, lives = 3, score = 0, state = 'menu', stateT = 0, time = 0;
    let spawns = [], killedSpawns = new Set(), levelId = 0, gridVer = 0, sentGridVer = -1;
    let shake = 0, lastGain = 0, attempts = 0, missionTime = 0;
    let stats = { kills: {}, from: 1, runTime: 0 };
    let vs = { round: 1, wins: [0, 0, 0, 0], roundWinner: -1, order: 0, endT: 0 };
    let activePids = [0];                    // the players taking part in this game
    // per player this game: kills, deaths, shots, items
    const newPStats = () => [0, 1, 2, 3].map(() => ({ k: 0, d: 0, s: 0, i: 0 }));
    let pstats = newPStats();
    let pings = [-1, -1, -1, -1];            // guest: everyone's ping, as the host reports it
    let showBoard = false;                   // Tab held: the stats table
    let arenaName = '';                      // versus: the current arena
    let myPid = 0;                           // guest: our slot, as the host assigned it
    // host: who sits in which slot of the online lobby; slot 0 is the host
    const lobby = { slots: [true, false, false, false], ready: [true, false, false, false], mode: 'coop' };
    let lastInputQs = [-1, -1, -1, -1], readyQs = [-1, -1, -1, -1], readySeq = 0;
    let running = true, visible = true, rafId = 0, nextTankId = 1, prevState = 'play';
    let netEvents = [], snapT = 0, inputSendT = 0, guestRecvT = 0;
    let item = null, itemT = ITEM_FIRST;     // the power-up waiting on the map
    let netUrgent = false;                   // host: a fire/mine press from the guest wants an answer now
    let snapSeq = 0, inputSeq = 0, lastSnapQ = -1, guestGridVer = -1, clockOff = null;
    let ghostMines = [];                     // guest: own mines shown before the host confirms them
    let carry = {};                          // pid -> power-ups a player takes into the next mission
    let pads = [], pgDummies = [], pgCrates = [];   // playground: item pedestals, dummies and crates waiting to come back
    const testMode = !demo && typeof location !== 'undefined' && new URLSearchParams(location.search).has('test');
    const guestTanks = new Map();
    const ui = { view: 'main', code: '', net: '', error: '', notice: '', boardMode: 'solo', board: null, name: save.name || '', submitted: false, submitting: false, finished: false };

    const ground = makeLayer(dpr * zoom, W, H), decals = makeLayer(dpr * zoom, W, H), walls = makeLayer(dpr * zoom, W, H);
    let wallsDirty = true;

    const makeInput = () => ({
      up: false, down: false, left: false, right: false, mx: W / 2, my: H / 2, mouseIn: false,
      aimMode: 'mouse', turnL: false, turnR: false, padX: 0, padY: 0, padAim: null,
      fire: false, mine: false, fireN: 0, mineN: 0, remoteF: 0, remoteM: 0,
    });
    const inputs = [makeInput(), makeInput(), makeInput(), makeInput()];
    const padPrev = [{}, {}];

    const vsTarget = () => (role === 'local' ? VS_TARGET : VS_TARGET_ONLINE);
    const localPid = () => (role === 'guest' ? Math.max(0, myPid) : 0);   // -1 until the host assigns a slot
    const local2P = () => role === 'local' && !demo && (mode === 'coop' || mode === 'versus');
    const humans = () => players.filter(Boolean);

    // ---------------- grid helpers ----------------
    const tileAt = (c, r) => (c < 0 || r < 0 || c >= COLS || r >= ROWS ? WALL : grid[r * COLS + c]);
    const tileAtPx = (x, y) => tileAt(Math.floor(x / TILE), Math.floor(y / TILE));
    const blocksShell = t => t === WALL || t === CRATE;

    // ---------------- level setup ----------------
    // a new world size: fresh grid and layers at the new zoom
    function setWorld(cols, rows) {
      if (cols === COLS && rows === ROWS) return false;
      COLS = cols; ROWS = rows; W = cols * TILE; H = rows * TILE; zoom = VW / W;
      grid = new Uint8Array(COLS * ROWS);
      for (const L of [ground, decals, walls]) {
        const n = makeLayer(dpr * zoom, W, H);
        L.c = n.c;
        L.x = n.x;
      }
      wallsDirty = true;
      return true;
    }

    function parseMap(rows, cols = 24, nrows = 16) {
      setWorld(cols, nrows);
      grid = new Uint8Array(COLS * ROWS);
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (r === 0 || c === 0 || r === ROWS - 1 || c === COLS - 1) grid[r * COLS + c] = WALL;
        }
      }
      spawns = [];
      rows.forEach((row, r) => {
        for (let c = 0; c < COLS - 2; c++) {
          const ch = row[c] || '.';
          const idx = (r + 1) * COLS + (c + 1);
          if (ch === '#') grid[idx] = WALL;
          else if (ch === 'x') grid[idx] = CRATE;
          else if (ch === '~') grid[idx] = LAVA;
          else if (ch === 'P') spawns.push({ type: 'player', pid: 0, c: c + 1, r: r + 1 });
          else if (ch === 'Q') spawns.push({ type: 'player2', pid: 1, c: c + 1, r: r + 1 });
          else if (ch === 'R') spawns.push({ type: 'player3', pid: 2, c: c + 1, r: r + 1 });
          else if (ch === 'S') spawns.push({ type: 'player4', pid: 3, c: c + 1, r: r + 1 });
          else if (TYPES[ch]) spawns.push({ type: ch, c: c + 1, r: r + 1 });
        }
      });
      gridVer++;
    }

    const freeSpawnTile = (c, r) => c >= 1 && r >= 1 && c < COLS - 1 && r < ROWS - 1 && grid[r * COLS + c] === EMPTY &&
      !spawns.some(s => Math.abs(s.c - c) + Math.abs(s.r - r) < 2);

    // Co-op: the other players line up next to player 1.
    function addCoopSpawn(pid) {
      const p = spawns.find(s => s.pid === 0);
      if (!p) return;
      const offsets = [[0, 2], [0, -2], [2, 0], [2, 2], [2, -2], [0, 3], [0, -3], [3, 0], [1, 2], [1, -2], [0, 4], [0, -4], [2, 3], [2, -3], [4, 0]];
      for (const [dc, dr] of offsets) {
        const c = p.c + dc, r = p.r + dr;
        if (!freeSpawnTile(c, r)) continue;
        spawns.push({ type: PLAYER_TYPES[pid], pid, c, r });
        return;
      }
    }

    // Versus arenas are point-symmetric with P and Q in opposite corners; players 3 and 4
    // take the two other corners (the free tile nearest to the mirrored spot).
    function addVersusSpawn(pid) {
      const p = spawns.find(s => s.pid === 0);
      if (!p) return;
      const tc = pid === 2 ? COLS - 1 - p.c : p.c, tr = pid === 2 ? p.r : ROWS - 1 - p.r;
      for (let d = 0; d < 8; d++) {
        for (let dr = -d; dr <= d; dr++) for (let dc = -d; dc <= d; dc++) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== d || !freeSpawnTile(tc + dc, tr + dr)) continue;
          spawns.push({ type: PLAYER_TYPES[pid], pid, c: tc + dc, r: tr + dr });
          return;
        }
      }
    }

    function addPlayerSpawns() {
      for (const pid of activePids) {
        if (spawns.some(s => s.pid === pid)) continue;
        if (mode === 'versus') addVersusSpawn(pid); else addCoopSpawn(pid);
      }
    }

    function newLevelVisuals(seed) {
      levelId++;
      renderGround(seed);
      decals.x.clearRect(0, 0, W, H);
      wallsDirty = true;
      tracks = [];
      particles = [];
    }

    function loadMission(n) {
      mission = n;
      parseMap(n <= CAMPAIGN_LENGTH ? MAPS[n - 1] : generateMap(n));
      if (mode === 'coop') addPlayerSpawns();
      killedSpawns = new Set();
      attempts = 0;
      newLevelVisuals(n);
      spawnTanks();
    }

    // the arenas made for this many players, in a random order that the rounds walk through
    const arenaPool = () => ARENAS.filter(a => a.n.includes(clamp(activePids.length, 2, 4)));
    function loadArena() {
      const pool = arenaPool(), a = pool[(vs.order + vs.round) % pool.length];
      arenaName = a.name;
      parseMap(a.map, a.cols, a.rows);
      addPlayerSpawns();
      newLevelVisuals(100 + vs.round);
      spawnTanks();
    }

    function spawnTanks() {
      tanks = [];
      bullets = [];
      mines = [];
      players = [];
      missionTime = 0;
      item = null;
      itemT = testMode ? 2 : ITEM_FIRST;
      spawns.forEach((s, i) => {
        const x = (s.c + 0.5) * TILE, y = (s.r + 0.5) * TILE;
        if (s.pid !== undefined) {
          if (!activePids.includes(s.pid)) return;
          // versus: everyone on their own team (1 is the enemy bots)
          const t = makeTank(PLAYER_TYPES[s.pid], x, y, mode === 'versus' && s.pid > 0 ? s.pid + 1 : 0);
          t.pid = s.pid;
          t.cool = 0;
          players[s.pid] = t;
          tanks.push(t);
        } else {
          if (killedSpawns.has(i) || mode === 'versus') return;
          const t = makeTank(s.type, x, y, 1);
          t.spawn = i;
          tanks.push(t);
        }
      });
      for (const t of tanks) {
        const foe = nearestFoe(t);
        if (foe) {
          t.turret = Math.atan2(foe.y - t.y, foe.x - t.x);
          t.body = Math.round(t.turret / (Math.PI / 2)) * (Math.PI / 2);
        }
      }
      if (!demo && role !== 'guest') applyCarry();
    }

    function makeTank(type, x, y, team) {
      const def = TYPES[type];
      return {
        id: nextTankId++, type, def, team, x, y, vx: 0, vy: 0, body: 0, turret: 0, alive: true, pid: undefined,
        cool: rand(0.4, 1.2), bulletsOut: 0, minesOut: 0, tread: 0, trackAcc: 0, cloak: 0, reveal: 0,
        weapon: null, shots: 0, shield: false, turboT: 0, ammoT: 0,
        aiDriven: team === 1 || demo,
        ai: { planT: rand(0.2, 0.8), path: [], aimT: rand(0, 0.3), aim: null, mineT: rand(1, 3), fleeFrom: null, stuckT: 0, lastX: x, lastY: y, idleAim: rand(TAU) },
      };
    }

    // ---------------- static layers ----------------
    let groundSeed = 1;
    function renderGround(seed) {
      groundSeed = seed;
      const g = ground.x, rnd = seeded(seed * 7919 + 17);
      const grad = g.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#c9773f');
      grad.addColorStop(0.5, '#bb6634');
      grad.addColorStop(1, '#a8552b');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 2600; i++) {
        const v = rnd();
        g.fillStyle = v < 0.5 ? `rgba(90, 35, 10, ${0.05 + rnd() * 0.12})` : `rgba(255, 210, 150, ${0.04 + rnd() * 0.1})`;
        const s = 1 + rnd() * 2.5;
        g.fillRect(rnd() * W, rnd() * H, s, s);
      }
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
      g.strokeStyle = 'rgba(70, 25, 5, 0.06)';
      g.lineWidth = 1;
      g.beginPath();
      for (let c = 1; c < COLS; c++) { g.moveTo(c * TILE, 0); g.lineTo(c * TILE, H); }
      for (let r = 1; r < ROWS; r++) { g.moveTo(0, r * TILE); g.lineTo(W, r * TILE); }
      g.stroke();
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

    // ---------------- visual / audio effects ----------------
    // Everything the simulation does that only affects looks and sound goes
    // through emit(), so the host can replay it on the guest's screen.
    function emit(...ev) {
      if (role === 'host') netEvents.push(ev);
      playEvent(ev);
    }
    function playEvent(ev) {
      switch (ev[0]) {
        case 'x': explosionFx(ev[1], ev[2], !!ev[3]); break;
        case 'p': puff(ev[1], ev[2]); break;
        case 'm': muzzleFx(ev[1], ev[2], ev[3], !!ev[4]); break;
        case 'w': wreckFx(ev[1], ev[2], ev[3], ev[4]); break;
        case 'c': crateFx(ev[1], ev[2]); break;
        case 'b': Sfx.bounce(); break;
        case 'n': if (!(role === 'guest' && ev[1] === myPid)) Sfx.mine(); break;
        case 'j': if (!(ev[1] && Sfx.tracks.finish)) Sfx.jingle(!!ev[1]); break;   // the recorded fanfare replaces the synth one
        case 'u': pickupFx(ev[1], ev[2], POWERUP_KEYS[ev[3]]); break;
        case 's': shieldFx(ev[1], ev[2]); break;
      }
    }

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
    function muzzleFx(x, y, a, rocket) {
      for (let i = 0; i < 6; i++) {
        const s = rand(40, 140), aa = a + rand(-0.5, 0.5);
        addP({ x, y, vx: Math.cos(aa) * s, vy: Math.sin(aa) * s, life: rand(0.08, 0.18), size: rand(3, 6), kind: 'fire', drag: 6 });
      }
      addP({ x, y, vx: 0, vy: 0, life: 0.07, size: 10, kind: 'flash' });
      if (rocket) Sfx.rocket(); else Sfx.shoot();
    }
    function explosionFx(x, y, big) {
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
    function wreckFx(x, y, body, turret) {
      scorch(x, y, 34);
      const g = decals.x;
      g.save();
      g.globalAlpha = 0.45;
      drawTank(g, x, y, body, turret, { color: '#3a2a24', dark: '#1d1411' }, 1, 0, 1);
      g.restore();
    }
    function pickupFx(x, y, key) {
      const pu = POWERUPS[key];
      for (let i = 0; i < 18; i++) {
        const a = rand(TAU), s = rand(40, 160);
        addP({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.25, 0.5), size: rand(2, 4), kind: 'spark', drag: 4 });
      }
      addP({ x, y, vx: 0, vy: 0, life: 0.35, size: 34, kind: 'ring' });
      // stack labels when several power-ups are picked up in quick succession
      const stacked = particles.filter(p => p.kind === 'label' && p.t < 0.8 && Math.abs(p.x - x) < 80).length;
      addP({ x, y: y - 30 - stacked * 16, vx: 0, vy: -28, life: 1.4, size: 13, kind: 'label', text: pu.name, color: pu.color });
      Sfx.pickup();
    }
    function shieldFx(x, y) {
      for (let i = 0; i < 16; i++) {
        const a = rand(TAU), s = rand(60, 180);
        addP({ x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 20, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.2, 0.45), size: rand(2, 3.5), kind: 'spark', drag: 4 });
      }
      addP({ x, y, vx: 0, vy: 0, life: 0.3, size: 30, kind: 'ring' });
      Sfx.shieldBreak();
    }
    function crateFx(cx, cy) {
      for (let i = 0; i < 10; i++) {
        const a = rand(TAU), s = rand(40, 180);
        addP({ x: cx + rand(-12, 12), y: cy + rand(-12, 12), vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.5, 1), size: rand(3, 6), kind: 'debris', color: '#c98c4f', drag: 3 });
      }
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
      const stepLen = 6, hitR = TANK_R + 5;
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
          if ((x - o.x) ** 2 + (y - o.y) ** 2 < hitR * hitR) return { res: o.team !== shooter.team ? 'hit' : 'friend', len };
        }
      }
      return { res: 'none', len };
    }

    // ---------------- actions ----------------
    const maxShells = t => t.def.bullets + (t.ammoT > 0 ? AMMO_BONUS : 0);

    // What the next shot looks like: the tank's own shell, or the power-up weapon.
    function shotSpec(t) {
      const d = t.def;
      switch (t.weapon) {
        case 'rocket': return { kind: SHELL.rocket, speed: 560, bounces: 1, rocket: true };
        case 'bounce': return { kind: SHELL.bounce, speed: 500, bounces: 2, rocket: true };
        case 'homing': return { kind: SHELL.homing, speed: 210, bounces: 0, rocket: true };
        case 'drill': return { kind: SHELL.drill, speed: 150, bounces: 0, rocket: false };
        default: return { kind: d.rocket ? SHELL.rocket : SHELL.normal, speed: d.bulletSpeed, bounces: d.bounces, rocket: !!d.rocket };
      }
    }

    function fire(t) {
      const d = t.def;
      if (t.cool > 0 || t.bulletsOut >= maxShells(t)) return false;
      t.cool = d.fireCd;
      const a = t.turret, ca = Math.cos(a), sa = Math.sin(a);
      const mx = t.x + ca * 24, my = t.y + sa * 24;
      if (blocksShell(tileAtPx(mx, my)) || !clearLine(t.x, t.y, mx, my)) {
        emit('p', mx - ca * 6, my - sa * 6);
        if (!t.aiDriven && !(role === 'host' && t.pid > 0)) Sfx.fizzle();
        return false;
      }
      const spec = shotSpec(t);
      if (t.pid !== undefined) pstats[t.pid].s++;
      const angles = t.weapon === 'triple' ? [a - 0.22, a, a + 0.22] : [a];
      for (const aa of angles) {
        bullets.push({
          x: mx, y: my, vx: Math.cos(aa) * spec.speed, vy: Math.sin(aa) * spec.speed, speed: spec.speed,
          bounces: spec.bounces, rocket: spec.rocket, kind: spec.kind, owner: t, team: t.team,
          r: spec.rocket ? 5 : 4, age: 0, dead: false, trailT: 0,
        });
        t.bulletsOut++;
      }
      if (t.weapon && --t.shots <= 0) { t.weapon = null; t.shots = 0; }
      t.reveal = 0.45;
      emit('m', mx, my, a, spec.rocket ? 1 : 0);
      return true;
    }

    function layMine(t) {
      if (t.minesOut >= t.def.mines) return false;
      if (mines.some(m => hypot(m.x - t.x, m.y - t.y) < 30)) return false;
      mines.push({ x: t.x, y: t.y, owner: t, team: t.team, timer: MINE_FUSE, age: 0, dead: false });
      t.minesOut++;
      emit('n', t.pid === undefined ? -1 : t.pid);
      return true;
    }

    // the player behind a shell or mine: its owner, or the owner of the buddy turret that fired it
    function creditOf(o) {
      if (!o) return null;
      if (o.pid !== undefined) return o;
      if (o.buddyOf) return humans().find(p => p.id === o.buddyOf) || null;
      return null;
    }

    function killTank(t, by) {
      if (!t.alive) return;
      if (t.shield) {
        t.shield = false;
        t.shieldT = 0.6;                  // brief grace so one blast can't hit twice
        emit('s', t.x, t.y);
        return;
      }
      if (t.shieldT > 0) return;
      t.alive = false;
      const killer = creditOf(by);
      if (t.pid !== undefined) pstats[t.pid].d++;
      if (killer && killer !== t && killer.team !== t.team && !t.buddyOf) pstats[killer.pid].k++;
      emit('x', t.x, t.y, 0);
      emit('w', t.x, t.y, t.body, t.turret + rand(-0.6, 0.6));
      if (t.team === 1) {
        stats.kills[t.type] = (stats.kills[t.type] || 0) + 1;
        killedSpawns.add(t.spawn);
        if (t.dummy) pgDummies.push({ type: t.type, x: t.home.x, y: t.home.y, t: PG_DUMMY_BACK });
        else if (!demo) score += KILL_POINTS[t.type] || 100;
      }
    }

    function explodeMine(m) {
      if (m.dead) return;
      m.dead = true;
      m.owner.minesOut = Math.max(0, m.owner.minesOut - 1);
      emit('x', m.x, m.y, 1);
      for (const t of tanks) {
        if (t.alive && hypot(t.x - m.x, t.y - m.y) < MINE_RADIUS + TANK_R * 0.4) killTank(t, m.owner);
      }
      const c0 = Math.floor((m.x - MINE_RADIUS) / TILE), c1 = Math.floor((m.x + MINE_RADIUS) / TILE);
      const r0 = Math.floor((m.y - MINE_RADIUS) / TILE), r1 = Math.floor((m.y + MINE_RADIUS) / TILE);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        if (tileAt(c, r) !== CRATE) continue;
        const cx = (c + 0.5) * TILE, cy = (r + 0.5) * TILE;
        if (hypot(cx - m.x, cy - m.y) < MINE_RADIUS + 12) {
          grid[r * COLS + c] = EMPTY;
          gridVer++;
          wallsDirty = true;
          crateGone(c, r);
          emit('c', cx, cy);
        }
      }
      for (const b of bullets) if (!b.dead && hypot(b.x - m.x, b.y - m.y) < MINE_RADIUS) killBullet(b, false);
      for (const o of mines) if (!o.dead && hypot(o.x - m.x, o.y - m.y) < MINE_RADIUS) o.timer = Math.min(o.timer, 0.08);
    }

    function killBullet(b, sparks = true) {
      if (b.dead) return;
      b.dead = true;
      b.owner.bulletsOut = Math.max(0, b.owner.bulletsOut - 1);
      if (sparks) emit('p', b.x, b.y);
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
      const speed = d.speed * (t.turboT > 0 ? TURBO_FACTOR : 1);
      t.vx = dx * speed * f;
      t.vy = dy * speed * f;
    }

    function addTrack(t, moved) {
      t.tread += moved * 0.8;
      t.trackAcc += moved;
      if (t.trackAcc > 8) {
        t.trackAcc = 0;
        tracks.push({ x: t.x, y: t.y, a: t.body, age: 0 });
        if (tracks.length > 1100) tracks.splice(0, tracks.length - 1100);
      }
    }

    function moveTank(t, dt) {
      const ox = t.x, oy = t.y;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      collideTankGrid(t);
      addTrack(t, hypot(t.x - ox, t.y - oy));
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
      if (b.kind === SHELL.homing) {
        if (b.age > 12) { killBullet(b); return; }   // safety net against endless circling
        if (b.age > 0.35) steerHoming(b, dt);
      }
      const n = Math.max(1, Math.ceil(b.speed * dt / 4));
      for (let i = 0; i < n && !b.dead; i++) {
        const sx = b.vx * dt / n, sy = b.vy * dt / n;
        const nx = b.x + sx, ny = b.y + sy;
        if (blocksShell(tileAtPx(nx, ny))) {
          // the drill digs through sandstone and keeps going; it dies on solid walls
          if (b.kind === SHELL.drill && tileAtPx(nx, ny) === CRATE) { drillCrate(nx, ny); continue; }
          if (b.bounces <= 0) { killBullet(b); return; }
          const hx = blocksShell(tileAtPx(nx, b.y)), hy = blocksShell(tileAtPx(b.x, ny));
          if (hx) b.vx = -b.vx;
          if (hy) b.vy = -b.vy;
          if (!hx && !hy) { b.vx = -b.vx; b.vy = -b.vy; }
          b.bounces--;
          b.bounceAge = b.age;
          emit('p', b.x, b.y);
          emit('b');
          continue;
        }
        b.x = nx;
        b.y = ny;
      }
      rocketTrail(b, dt);
    }

    // Homing rockets fly straight until an enemy comes within HOMING_RANGE and in sight. They lock
    // on to it and keep it while it stays in range; the turn rate builds up slowly, so they fly one
    // calm arc instead of weaving between targets. Out of range or out of sight, they fly straight on.
    function steerHoming(b, dt) {
      const near = o => o && o.alive && hypot(o.x - b.x, o.y - b.y) < HOMING_RANGE && clearLine(b.x, b.y, o.x, o.y);
      if (!near(b.target)) {
        let bd = Infinity;
        b.target = null;
        for (const o of tanks) {
          if (o.team === b.team || !near(o)) continue;
          const d = hypot(o.x - b.x, o.y - b.y);
          if (d < bd) { bd = d; b.target = o; }
        }
      }
      const cur = Math.atan2(b.vy, b.vx), tg = b.target;
      let want = 0;   // nothing in range: ease back to flying straight
      if (tg) want = clamp(angDiff(Math.atan2(tg.y - b.y, tg.x - b.x), cur) * 4, -1.8, 1.8);
      b.turn = (b.turn || 0) + (want - (b.turn || 0)) * Math.min(1, 3 * dt);
      const na = cur + b.turn * dt;
      b.vx = Math.cos(na) * b.speed;
      b.vy = Math.sin(na) * b.speed;
    }

    function drillCrate(x, y) {
      const c = Math.floor(x / TILE), r = Math.floor(y / TILE);
      grid[r * COLS + c] = EMPTY;
      gridVer++;
      wallsDirty = true;
      crateGone(c, r);
      emit('c', (c + 0.5) * TILE, (r + 0.5) * TILE);
      emit('p', x, y);
    }

    function rocketTrail(b, dt) {
      if (!b.rocket) return;
      b.trailT = (b.trailT || 0) - dt;
      if (b.trailT <= 0) {
        b.trailT = 0.012;
        addP({ x: b.x - b.vx * 0.02, y: b.y - b.vy * 0.02, vx: rand(-10, 10), vy: rand(-10, 10), life: rand(0.25, 0.45), size: rand(3, 5), kind: 'smoke', grow: 10 });
        addP({ x: b.x - b.vx * 0.015, y: b.y - b.vy * 0.015, vx: -b.vx * 0.1, vy: -b.vy * 0.1, life: 0.08, size: 4, kind: 'fire' });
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
          // a buddy turret's shells never hurt the player who placed it (or the turret itself)
          if (b.owner && b.owner.buddyOf && (t.id === b.owner.buddyOf || t === b.owner)) continue;
          if ((b.x - t.x) ** 2 + (b.y - t.y) ** 2 < (TANK_R + b.r) ** 2) {
            killBullet(b, false);
            killTank(t, b.owner);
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
          if (a.owner === b.owner && a.age < 0.3 && b.age < 0.3) continue;   // a fresh triple shot
          if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 < (a.r + b.r + 1) ** 2) {
            // a drill shell grinds through other shells
            const ad = a.kind === SHELL.drill, bd = b.kind === SHELL.drill;
            if (ad !== bd) {
              killBullet(ad ? b : a);
              if (ad) continue;
              break;
            }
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

    // ---------------- power-ups ----------------
    // The free tile closest to the middle that no tank or mine is sitting on.
    function itemSpot() {
      const cx = COLS / 2, cy = ROWS / 2, spots = [];
      for (let r = 1; r < ROWS - 1; r++) for (let c = 1; c < COLS - 1; c++) {
        if (grid[r * COLS + c] !== EMPTY) continue;
        const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
        if (tanks.some(t => t.alive && hypot(t.x - x, t.y - y) < 70)) continue;
        if (mines.some(m => hypot(m.x - x, m.y - y) < 50)) continue;
        spots.push({ x, y, d: hypot(c + 0.5 - cx, r + 0.5 - cy) });
      }
      spots.sort((p, q) => p.d - q.d);
      return spots.length ? spots[Math.floor(Math.random() * Math.min(3, spots.length))] : null;
    }

    function spawnItem(key) {
      const spot = itemSpot();
      if (!spot) return false;
      item = { key: key || POWERUP_KEYS[Math.floor(Math.random() * POWERUP_KEYS.length)], x: spot.x, y: spot.y, age: 0 };
      return true;
    }

    // `after`: picked up once the round is decided, just for fun: no buddy that could still shoot, no stat
    function givePowerup(t, key, after) {
      const pu = POWERUPS[key];
      if (WEAPONS.includes(key)) { t.weapon = key; t.shots = pu.shots; }
      else if (key === 'shield') t.shield = true;
      else if (key === 'turbo') t.turboT = pu.time;
      else if (key === 'ammo') t.ammoT = pu.time;
      else if (key === 'buddy' && !after) spawnBuddy(t);
      if (t.pid !== undefined && !after) pstats[t.pid].i++;
      emit('u', t.x, t.y, POWERUP_KEYS.indexOf(key));
    }

    // A friendly turret next to its owner: it can't move, but aims and fires at the owner's foes.
    function spawnBuddy(owner) {
      for (const o of tanks) if (o.alive && o.buddyOf === owner.id) { o.alive = false; emit('p', o.x, o.y); }
      // It stands on the line from its owner to the nearest foe, as a shield.
      const corners = [[0, 0], [-14, -14], [14, -14], [-14, 14], [14, 14]];
      const foe0 = tanks.filter(o => o.alive && o.team !== owner.team)
        .sort((p, q) => hypot(p.x - owner.x, p.y - owner.y) - hypot(q.x - owner.x, q.y - owner.y))[0];
      const base = foe0 ? Math.atan2(foe0.y - owner.y, foe0.x - owner.x) : owner.turret;
      let spot = null;
      search: for (const off of [0, 0.15, -0.15, 0.3, -0.3, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.2, -2.2, Math.PI]) {
        for (const dist of [40, 54, 68]) {
          const a = base + off, x = owner.x + Math.cos(a) * dist, y = owner.y + Math.sin(a) * dist;
          if (!corners.every(([dx, dy]) => tileAtPx(x + dx, y + dy) === EMPTY)) continue;
          if (!clearLine(owner.x, owner.y, x, y)) continue;
          if (tanks.some(o => o.alive && hypot(o.x - x, o.y - y) < TANK_R * 2 + 2)) continue;
          spot = [x, y];
          break search;
        }
      }
      if (!spot) return null;
      const b = makeTank(BUDDY_TYPES[owner.pid] || 'buddy', spot[0], spot[1], owner.team);
      b.buddyOf = owner.id;
      b.aiDriven = true;
      b.cool = 0.6;
      const foe = nearestFoe(b);
      b.turret = foe ? Math.atan2(foe.y - b.y, foe.x - b.x) : owner.turret;
      b.body = owner.body;
      tanks.push(b);
      emit('p', b.x, b.y);
      return b;
    }

    function updateItem(dt) {
      if (demo || mode === 'playground') return;
      // after a cleared mission or a versus round the item still on the map can be picked up, but no new one comes
      const after = state === 'clear' || state === 'roundEnd';
      if (state !== 'play' && !after) return;
      if (!item) {
        if (after) return;
        itemT -= dt;
        if (itemT <= 0 && !spawnItem()) itemT = 1;
        return;
      }
      item.age += dt;
      for (const p of humans()) {
        if (!p.alive || hypot(p.x - item.x, p.y - item.y) > TANK_R + 16) continue;
        givePowerup(p, item.key, after);
        item = null;
        itemT = testMode ? 3 : ITEM_NEXT;
        return;
      }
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
        let sc2 = Math.random() * 1.5;
        if (ai.fleeFrom) {
          sc2 += hypot(cx - ai.fleeFrom.x, cy - ai.fleeFrom.y) / TILE * 2;
        } else if (!foe || d.behave === 'wander') {
          sc2 += Math.random() * 8 - (s < 2 ? 4 : 0);
          if (foe) sc2 -= Math.max(0, 3 - hypot(cx - foe.x, cy - foe.y) / TILE);
        } else if (d.behave === 'approach') {
          const dtl = hypot(cx - foe.x, cy - foe.y) / TILE;
          sc2 -= Math.max(dtl, d.minRange || 3) * 1.4 + s * 0.15;
        } else if (d.behave === 'kite') {
          const dp = hypot(cx - foe.x, cy - foe.y);
          sc2 -= Math.abs(dp - (d.prefer || 250)) / TILE;
          if (clearLine(cx, cy, foe.x, foe.y)) sc2 += 1.5;
        }
        if (sc2 > bestScore) { bestScore = sc2; best = j; }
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
      let px = foe.x, py = foe.y;
      if (d.predict > 0) {
        const tm = hypot(foe.x - t.x, foe.y - t.y) / d.bulletSpeed;
        px += foe.vx * tm * d.predict;
        py += foe.vy * tm * d.predict;
      }
      const vt = { x: px, y: py, r: TANK_R + 4 };
      const direct = Math.atan2(py - t.y, px - t.x);
      if (traceShot(t, t.x + Math.cos(direct) * 24, t.y + Math.sin(direct) * 24, direct, d.bounces, vt).res === 'hit') return direct;
      if (d.bank > 0) {
        let best = null, bestLen = Infinity;
        const n = 44, off = Math.random() * TAU / n;
        const tryAngle = a => {
          const r = traceShot(t, t.x + Math.cos(a) * 24, t.y + Math.sin(a) * 24, a, Math.min(d.bank, d.bounces), vt);
          if (r.res === 'hit' && r.len < bestLen) { bestLen = r.len; best = a; }
        };
        for (let i = 0; i < n; i++) tryAngle(off + i * TAU / n);
        if (best !== null) {
          const coarse = best;
          for (let k = -3; k <= 3; k++) tryAngle(coarse + k * 0.02);
          return best;
        }
      }
      return null;
    }

    function updateAI(t, dt) {
      const d = t.def, ai = t.ai;
      const foe = nearestFoe(t);

      ai.aimT -= dt;
      if (ai.aimT <= 0) {
        ai.aimT = rand(0.18, 0.32);
        ai.aim = foe ? findShot(t, foe) : null;
        if (t.buddyOf && ai.aim === null) {
          // a buddy turret looks for any foe it can hit, nearest first
          const foes = tanks.filter(o => o.alive && o.team !== t.team).sort((p, q) => hypot(p.x - t.x, p.y - t.y) - hypot(q.x - t.x, q.y - t.y));
          for (const o of foes.slice(1)) { const a = findShot(t, o); if (a !== null) { ai.aim = a; break; } }
        }
        if (ai.aim === null && foe) ai.idleAim = Math.atan2(foe.y - t.y, foe.x - t.x) + rand(-0.9, 0.9);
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

    // ---------------- human players ----------------
    function updatePlayerTank(t, inp, dt, armed = true) {
      const mx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0) + inp.padX;
      const my = (inp.down ? 1 : 0) - (inp.up ? 1 : 0) + inp.padY;
      drive(t, mx, my, dt);
      if (inp.aimMode === 'mouse') {
        t.turret = Math.atan2(inp.my - t.y, inp.mx - t.x);
      } else {
        if (inp.padAim !== null) t.turret += clamp(angDiff(inp.padAim, t.turret), -14 * dt, 14 * dt);
        t.turret += ((inp.turnR ? 1 : 0) - (inp.turnL ? 1 : 0)) * 3.4 * dt;
      }
      if (inp.fire) { inp.fire = false; if (armed) fire(t); }
      if (inp.mine) { inp.mine = false; if (armed) layMine(t); }
    }

    function pressFire(pid) {
      if (role === 'guest') { inputs[localPid()].fireN++; sendInputNow(); }
      else inputs[pid].fire = true;
    }
    function pressMine(pid) {
      if (role === 'guest') {
        inputs[localPid()].mineN++;
        sendInputNow();
        predictMine();
      } else inputs[pid].mine = true;
    }
    function sendInputNow() {
      sendInput();
      inputSendT = SNAP_RATE;
    }
    // Guest-side preview of a mine, using the same rules the host will apply.
    function predictMine() {
      const me = players[myPid];
      if (!me || !me.alive || me.minesOut + ghostMines.length >= me.def.mines) return;
      if ([...mines, ...ghostMines].some(m => hypot(m.x - me.x, m.y - me.y) < 30)) return;
      ghostMines.push({ x: me.x, y: me.y, timer: MINE_FUSE, age: 0, owner: me });
      Sfx.mine();
    }

    // ---------------- game flow ----------------
    function setState(s) {
      const prev = state;
      state = s;
      stateT = 0;
      stateAudio(s, prev);
      if (s === 'over') { ui.submitted = false; ui.submitting = false; ui.error = ''; }
      if (s === 'lobby' && role === 'host') lobby.ready = lobby.slots.map((_, pid) => pid === 0);
      if (!demo) updateOverlay();
    }

    function resetInputs() {
      for (const i of inputs) Object.assign(i, { up: false, down: false, left: false, right: false, turnL: false, turnR: false, fire: false, mine: false, padX: 0, padY: 0, padAim: null });
      inputs.forEach((i, pid) => { i.aimMode = touchMode || (role === 'local' && pid === 1) ? 'angle' : 'mouse'; });
    }

    // Called when a mission is cleared: whoever is still alive keeps what they have.
    function saveCarry() {
      carry = {};
      for (const p of humans()) {
        if (!p.alive) continue;
        carry[p.pid] = {
          weapon: p.weapon, shots: p.shots, shield: p.shield, turboT: p.turboT, ammoT: p.ammoT,
          buddy: tanks.some(o => o.alive && o.buddyOf === p.id),
        };
      }
    }

    // Applied once, at the start of the next mission; dying loses it.
    function applyCarry() {
      if (mode !== 'solo' && mode !== 'coop') { carry = {}; return; }
      for (const p of humans()) {
        const c = carry[p.pid];
        if (!c) continue;
        Object.assign(p, { weapon: c.weapon, shots: c.shots, shield: c.shield, turboT: c.turboT, ammoT: c.ammoT });
        if (c.buddy) spawnBuddy(p);
      }
      carry = {};
    }

    // who plays: everyone in the online lobby, else one or two players at this keyboard
    function pickPlayers(m) {
      if (role === 'host') activePids = lobby.slots.map((on, pid) => (on ? pid : -1)).filter(pid => pid >= 0);
      else activePids = m === 'solo' || m === 'playground' ? [0] : [0, 1];
    }

    function startCampaign(m, from) {
      carry = {};
      unlockAudio();
      mode = m;
      pickPlayers(m);
      pstats = newPStats();
      lives = 3;
      score = 0;
      stats = { kills: {}, from, runTime: 0 };
      ui.finished = false;
      resetInputs();
      loadMission(from);
      setState('intro');
    }

    function startVersus() {
      unlockAudio();
      mode = 'versus';
      pickPlayers('versus');
      pstats = newPStats();
      vs = { round: 1, wins: [0, 0, 0, 0], roundWinner: -1, order: Math.floor(Math.random() * 1000), endT: 0 };
      stats = { kills: {}, from: 1, runTime: 0 };
      resetInputs();
      loadArena();
      setState('intro');
    }

    function loadPlayground() {
      mission = 1;
      parseMap(PLAYGROUND_MAP);
      spawns = [];
      killedSpawns = new Set();
      attempts = 0;
      newLevelVisuals(4242);
      spawnTanks();
      const p = makeTank('player', PG_CENTER.x, PG_CENTER.y, 0);
      p.pid = 0;
      p.cool = 0;
      p.turret = -Math.PI / 2;
      p.body = -Math.PI / 2;
      players[0] = p;
      tanks.push(p);
      for (const [type, x, y] of PG_DUMMIES) spawnDummy(type, x, y);
      pads = POWERUP_KEYS.map((key, i) => {
        const a = -Math.PI / 2 + i / POWERUP_KEYS.length * TAU;
        return { key, x: PG_CENTER.x + Math.cos(a) * PG_ITEM_R, y: PG_CENTER.y + Math.sin(a) * PG_ITEM_R, on: true, t: 0, age: 1 };
      });
      pgDummies = [];
      pgCrates = [];
    }

    function spawnDummy(type, x, y) {
      const t = makeTank(type, x, y, 1);
      t.dummy = true;
      t.aiDriven = false;
      t.home = { x, y };
      t.turret = t.body = Math.atan2(PG_CENTER.y - y, PG_CENTER.x - x);
      tanks.push(t);
      return t;
    }

    function startPlayground() {
      unlockAudio();
      mode = 'playground';
      activePids = [0];
      lives = 3;
      score = 0;
      stats = { kills: {}, from: 1, runTime: 0 };
      resetInputs();
      loadPlayground();
      setState('intro');
    }

    // pedestals refill, dummies and sandstone come back after a moment
    function updatePlayground(dt) {
      for (const pad of pads) {
        if (!pad.on) {
          pad.t -= dt;
          if (pad.t <= 0) { pad.on = true; pad.age = 0; }
          continue;
        }
        pad.age += dt;
        const p = players[0];
        if (p && p.alive && hypot(p.x - pad.x, p.y - pad.y) < TANK_R + 16) {
          givePowerup(p, pad.key);
          pad.on = false;
          pad.t = PG_ITEM_BACK;
        }
      }
      const free = (x, y, r) => !tanks.some(t => t.alive && hypot(t.x - x, t.y - y) < r);
      pgDummies = pgDummies.filter(d => {
        d.t -= dt;
        if (d.t > 0 || !free(d.x, d.y, TANK_R * 2 + 4)) return true;
        spawnDummy(d.type, d.x, d.y);
        emit('p', d.x, d.y);
        return false;
      });
      pgCrates = pgCrates.filter(k => {
        k.t -= dt;
        const x = (k.c + 0.5) * TILE, y = (k.r + 0.5) * TILE;
        if (k.t > 0 || !free(x, y, TANK_R + 24) || bullets.some(b => !b.dead && hypot(b.x - x, b.y - y) < 30)) return true;
        grid[k.r * COLS + k.c] = CRATE;
        gridVer++;
        wallsDirty = true;
        return false;
      });
    }

    function crateGone(c, r) {
      if (mode === 'playground') pgCrates.push({ c, r, t: PG_CRATE_BACK });
    }

    function toMenu() {
      mode = 'solo';
      ui.orphan = false;
      ui.view = 'main';
      loadMission(1);
      setState('menu');
    }

    const checkpointFor = m => (m === 'coop' ? save.coopCheckpoint : save.checkpoint) || 1;

    function update(dt) {
      if (state === 'menu' || state === 'paused' || state === 'over' || state === 'win' || state === 'vsover' || state === 'lobby') return;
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
      if (state === 'play') { missionTime += dt; stats.runTime += dt; }

      for (const t of tanks) {
        if (!t.alive) continue;
        t.cool -= dt;
        t.reveal -= dt;
        if (t.turboT > 0) t.turboT = Math.max(0, t.turboT - dt);
        if (t.ammoT > 0) t.ammoT = Math.max(0, t.ammoT - dt);
        if (t.shieldT > 0) t.shieldT -= dt;
        if (t.def.cloak) t.cloak = clamp(t.cloak + (t.reveal > 0 ? -dt * 6 : dt * 0.8), 0, 1);
        if (t.pid !== undefined && !demo) {
          // after a cleared mission or a versus round you can still drive around (but not shoot)
          if (state === 'play' || state === 'clear' || state === 'roundEnd') updatePlayerTank(t, inputs[t.pid], dt, state === 'play');
          else drive(t, 0, 0, dt);
        } else if (t.dummy) {
          drive(t, 0, 0, dt);
        } else {
          updateAI(t, dt);
        }
        moveTank(t, dt);
      }
      separateTanks();
      updateItem(dt);
      if (mode === 'playground' && state === 'play') updatePlayground(dt);
      for (const b of bullets) updateBullet(b, dt);
      updateMines(dt);
      collisions();

      const alive = humans().filter(p => p.alive);
      if (state === 'play' && mode === 'versus') {
        if (alive.length <= 1) {
          vs.endT += dt;
          if (vs.endT > 1) {
            vs.roundWinner = alive.length === 1 ? alive[0].pid : -1;
            if (vs.roundWinner >= 0) vs.wins[vs.roundWinner]++;
            emit('j', vs.roundWinner >= 0 ? 1 : 0);   // a draw gets the sad jingle
            setState('roundEnd');
          }
        } else {
          vs.endT = 0;
        }
      } else if (state === 'play' && mode === 'playground') {
        if (!alive.length) setState('dead');
      } else if (state === 'play') {
        const enemiesLeft = tanks.some(t => t.alive && t.team === 1);
        if (!alive.length) {
          if (!demo) { lives--; emit('j', 0); }
          attempts++;
          setState('dead');
        } else if (!enemiesLeft) {
          if (!demo) {
            lastGain = 200 + mission * 50 + (attempts === 0 ? 500 : 0) + Math.max(0, Math.round((90 - missionTime) * 5));
            score += lastGain;
            emit('j', 1);
          }
          setState('clear');
        }
      } else if (state === 'roundEnd' && stateT > 2.6) {
        if (vs.wins.some(w => w >= vsTarget())) { setState('vsover'); return; }
        vs.round++;
        vs.endT = 0;
        loadArena();
        setState('intro');
      } else if (state === 'dead' && stateT > (mode === 'playground' ? 1.4 : 2.4)) {
        if (mode === 'playground') { loadPlayground(); setState('play'); }
        else if (demo) { loadMission(1 + Math.floor(Math.random() * 14)); setState('intro'); }
        else if (lives <= 0) { ui.finished = false; persist(); setState('over'); }
        else { spawnTanks(); tracks = []; setState('intro'); }
      } else if (state === 'clear' && stateT > (demo ? 2.6 : CLEAR_TIME)) {
        if (demo) { loadMission(1 + Math.floor(Math.random() * 14)); setState('intro'); return; }
        const next = mission + 1;
        if (mode === 'solo') save.best = Math.max(save.best, mission);
        if (next % 5 === 1 && next <= CAMPAIGN_LENGTH) {
          if (mode === 'coop') save.coopCheckpoint = Math.max(save.coopCheckpoint || 1, next);
          else save.checkpoint = Math.max(save.checkpoint || 1, next);
        }
        persist();
        saveCarry();
        if (mission === CAMPAIGN_LENGTH) { setState('win'); return; }
        loadMission(next);
        setState('intro');
      }
    }

    function persist() {
      if (demo) return;
      save.muted = Sfx.muted;
      save.volume = Sfx.volume;
      save.name = ui.name;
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

    // ---------------- online: host side ----------------
    const r1 = v => Math.round(v * 10) / 10;
    const r3 = v => Math.round(v * 1000) / 1000;

    function snapshot() {
      const s = {
        t: 's', q: ++snapSeq, ht: Math.round(performance.now()), lv: levelId, m: mission, mode, st: state, stT: r3(stateT), l: lives, sc: score,
        g2: lastGain, vs: [vs.round, vs.roundWinner, ...vs.wins],
        lb: role === 'host' ? [lobby.mode, ...lobby.slots.map((on, pid) => (on ? (lobby.ready[pid] ? 2 : 1) : 0))] : null,
        k: tanks.map(t => [t.id, TYPE_INDEX[t.type], t.team, r1(t.x), r1(t.y), r3(t.body), r3(t.turret), t.alive ? 1 : 0,
          r3(t.cloak), t.bulletsOut, t.minesOut, t.pid === undefined ? -1 : t.pid,
          t.weapon ? POWERUP_KEYS.indexOf(t.weapon) : -1, t.shots, t.shield ? 1 : 0, r1(t.turboT), r1(t.ammoT)]),
        b: bullets.map(b => [r1(b.x), r1(b.y), r1(b.vx), r1(b.vy), b.rocket ? 1 : 0, b.team, b.kind || 0, r3(b.age - (b.bounceAge || 0))]),
        it: item ? [POWERUP_KEYS.indexOf(item.key), r1(item.x), r1(item.y)] : null,
        mi: mines.map(m => [r1(m.x), r1(m.y), r3(m.timer), TYPE_INDEX[m.owner.type]]),
        ev: netEvents,
      };
      if (gridVer !== sentGridVer) { s.g = Array.from(grid).join(''); s.gv = gridVer; sentGridVer = gridVer; }
      // the run so far, so a guest can save it too (even if the host leaves)
      s.wc = COLS;
      s.wr = ROWS;
      if (mode === 'versus') s.an = arenaName;
      s.kl = stats.kills;
      s.rt = Math.round(stats.runTime);
      s.ps = pstats.map(p => [p.k, p.d, p.s, p.i]);
      s.pg = [0, 1, 2, 3].map(pid => (pid === 0 ? 0 : Net.ping.has(pid) ? Math.round(Net.ping.get(pid)) : -1));
      if (testMode) s.tm = 1;
      if (state === 'over' || state === 'win' || state === 'vsover') s.fin = ui.finished ? 1 : 0;
      netEvents = [];
      return s;
    }

    function onRemoteInput(d, pid) {
      if (d.q !== undefined) {
        if (d.q <= lastInputQs[pid]) return;    // arrived after a newer one
        lastInputQs[pid] = d.q;
      }
      const i = inputs[pid];
      i.up = !!d.u; i.down = !!d.d; i.left = !!d.l; i.right = !!d.r;
      i.mx = d.mx; i.my = d.my;
      i.aimMode = d.am ? 'mouse' : 'angle';
      i.padX = d.px || 0; i.padY = d.py || 0;
      i.padAim = d.pa === null || d.pa === undefined ? null : d.pa;
      if (d.f > i.remoteF) { i.fire = true; netUrgent = true; }
      if (d.m > i.remoteM) { i.mine = true; netUrgent = true; }
      i.remoteF = d.f;
      i.remoteM = d.m;
    }

    // ---------------- online: guest side ----------------
    function sendInput() {
      if (myPid < 0) return;           // the host hasn't told us our slot yet
      const i = inputs[myPid];
      Net.send({
        t: 'i', q: ++inputSeq, u: i.up ? 1 : 0, d: i.down ? 1 : 0, l: i.left ? 1 : 0, r: i.right ? 1 : 0,
        mx: r1(i.mx), my: r1(i.my), am: i.aimMode === 'mouse' ? 1 : 0,
        px: r3(i.padX), py: r3(i.padY), pa: i.padAim === null ? null : r3(i.padAim), f: i.fireN, m: i.mineN,
      });
    }

    function applyGrid(s) {
      if (s.g.length !== grid.length) return;   // from an arena of another size
      for (let i = 0; i < grid.length; i++) grid[i] = s.g.charCodeAt(i) - 48;
      guestGridVer = s.gv ?? guestGridVer;
      wallsDirty = true;
    }

    function applySnapshot(s) {
      if (s.q !== undefined) {
        if (s.q <= lastSnapQ) {
          // overtaken by a newer snapshot: keep only its effects and a newer map
          if (s.g && (s.gv ?? 0) > guestGridVer) applyGrid(s);
          for (const ev of s.ev) playEvent(ev);
          return;
        }
        lastSnapQ = s.q;
      }
      // host clock -> local clock: the smallest delay seen, drifting up slowly if the link gets slower
      if (s.ht !== undefined) {
        const off = performance.now() - s.ht;
        clockOff = clockOff === null || off < clockOff ? off : clockOff + (off - clockOff) * 0.01;
      }
      if (s.wc && setWorld(s.wc, s.wr)) { guestGridVer = -1; renderGround(groundSeed); }
      if (s.an !== undefined) arenaName = s.an;
      if (s.lv !== levelId) {
        levelId = s.lv;
        renderGround(s.mode === 'versus' ? 100 + s.vs[0] : s.m);
        decals.x.clearRect(0, 0, W, H);
        tracks = [];
        particles = [];
        ghostMines = [];
        guestTanks.clear();
      }
      mode = s.mode;
      mission = s.m;
      lives = s.l;
      score = s.sc;
      lastGain = s.g2;
      vs.round = s.vs[0]; vs.roundWinner = s.vs[1]; vs.wins = s.vs.slice(2);
      if (s.lb && JSON.stringify(s.lb) !== JSON.stringify(ui.lb)) { ui.lb = s.lb; if (s.st === 'lobby' && state === 'lobby') updateOverlay(); }
      if (s.g && (s.gv === undefined || s.gv > guestGridVer)) applyGrid(s);
      if (s.kl) stats.kills = s.kl;
      if (s.rt !== undefined) stats.runTime = s.rt;
      if (s.ps) pstats = s.ps.map(([k, d, sh, i]) => ({ k, d, s: sh, i }));
      if (s.pg) { pings = s.pg; if (myPid > 0 && Net.rtt >= 0) pings[myPid] = Math.round(Net.rtt); }
      if (s.fin !== undefined) ui.finished = !!s.fin;
      ui.hostTest = !!s.tm;
      if (s.st !== state) {
        const prev = state;
        state = s.st;
        stateT = s.stT;
        if (state === 'over') { ui.submitted = false; ui.submitting = false; ui.error = ''; }
        stateAudio(state, prev);
        updateOverlay();
      } else stateT = s.stT;

      const seen = new Set();
      for (const e of s.k) {
        let t = guestTanks.get(e[0]);
        if (!t) {
          t = makeTank(TYPE_KEYS[e[1]], e[3], e[4], e[2]);
          t.id = e[0];
          t.body = e[5];
          t.turret = e[6];
          guestTanks.set(e[0], t);
        }
        // position history in host time; guestUpdate draws the tank a little in the past
        const ht = s.ht ?? performance.now();
        if (!t.hist) t.hist = [];
        t.hist.push([ht, e[3], e[4], e[5], e[6]]);
        if (t.hist.length > 10) t.hist.shift();
        t.alive = !!e[7];
        t.cloak = e[8];
        t.bulletsOut = e[9];
        t.minesOut = e[10];
        t.pid = e[11] < 0 ? undefined : e[11];
        t.weapon = e[12] >= 0 ? POWERUP_KEYS[e[12]] : null;
        t.shots = e[13] || 0;
        t.shield = !!e[14];
        t.turboT = e[15] || 0;
        t.ammoT = e[16] || 0;
        seen.add(e[0]);
      }
      for (const id of [...guestTanks.keys()]) if (!seen.has(id)) guestTanks.delete(id);
      tanks = [...guestTanks.values()];
      players = [];
      for (const t of tanks) if (t.pid !== undefined) players[t.pid] = t;
      const bht = s.ht ?? performance.now();
      bullets = s.b.map(b => ({ x: b[0], y: b[1], x0: b[0], y0: b[1], ht: bht, since: b[7] ?? 0, vx: b[2], vy: b[3], rocket: !!b[4], team: b[5], kind: b[6] || 0, r: b[4] ? 5 : 4 }));
      if (s.it) {
        if (!item || item.key !== POWERUP_KEYS[s.it[0]] || item.x !== s.it[1] || item.y !== s.it[2]) item = { key: POWERUP_KEYS[s.it[0]], x: s.it[1], y: s.it[2], age: 0 };
      } else item = null;
      mines = s.mi.map(m => ({ x: m[0], y: m[1], timer: m[2], owner: { def: TYPES[TYPE_KEYS[m[3]]] } }));
      ghostMines = ghostMines.filter(gm => gm.age < 0.6 && !mines.some(m => hypot(m.x - gm.x, m.y - gm.y) < 40));
      guestRecvT = performance.now();
      for (const ev of s.ev) playEvent(ev);
    }

    function guestUpdate(dt) {
      time += dt;
      stateT += dt;
      shake = Math.max(0, shake - dt * 30);
      for (const tr of tracks) tr.age += dt;
      if (tracks.length && tracks[0].age > 9) tracks = tracks.filter(tr => tr.age < 9);
      updateParticles(dt);
      // the moment (in host time) the guest is showing
      const rt = performance.now() - (clockOff ?? 0) - INTERP_MS;
      for (const t of tanks) {
        const h = t.hist;
        if (!h || !h.length) continue;
        const ox = t.x, oy = t.y;
        let p;
        if (rt <= h[0][0] || h.length === 1) p = h[0];
        else if (rt >= h[h.length - 1][0]) {
          // a late snapshot: carry on along the last movement for a moment, then hold
          const A = h[h.length - 2], B = h[h.length - 1], span = B[0] - A[0];
          const k = span > 0 ? Math.min(rt - B[0], 80) / span : 0;
          p = [rt, B[1] + (B[1] - A[1]) * k, B[2] + (B[2] - A[2]) * k, B[3] + angDiff(B[3], A[3]) * k, B[4] + angDiff(B[4], A[4]) * k];
        } else {
          let i = h.length - 2;
          while (i > 0 && h[i][0] > rt) i--;
          const A = h[i], B = h[i + 1], k = (rt - A[0]) / (B[0] - A[0] || 1);
          p = [rt, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k, A[3] + angDiff(B[3], A[3]) * k, A[4] + angDiff(B[4], A[4]) * k];
        }
        t.x = p[1];
        t.y = p[2];
        t.body = p[3];
        t.turret = p[4];
        if (t.alive) addTrack(t, hypot(t.x - ox, t.y - oy));
      }
      const me = players[myPid], mi = inputs[myPid];
      if (me && me.alive && mi.aimMode === 'mouse') me.turret = Math.atan2(mi.my - me.y, mi.mx - me.x);
      for (const b of bullets) {
        const back = Math.max((rt - b.ht) / 1000, -b.since);
        b.x = b.x0 + b.vx * back;
        b.y = b.y0 + b.vy * back;
        rocketTrail(b, dt);
      }
      for (const m of mines) m.timer -= dt;
      for (const gm of ghostMines) { gm.age += dt; gm.timer -= dt; }
      if (item) item.age += dt;
    }

    // ---------------- online: session handling ----------------
    function onNetStatus(s, info) {
      if (s === 'waiting') {
        // the room exists: the host waits in the lobby while friends join
        ui.code = info;
        ui.net = 'waiting';
        ui.error = '';
        role = 'host';
        lobby.slots = [true, false, false, false];
        lobby.mode = lobby.mode || 'coop';
        snapSeq = 0;
        netEvents = [];
        resetInputs();
        setState('lobby');
        startTicker();
      } else if (s === 'joined') {
        lobby.slots[info] = true;
        lobby.ready[info] = false;
        lastInputQs[info] = readyQs[info] = -1;
        Object.assign(inputs[info], makeInput());
        sentGridVer = -1;            // the newcomer needs the map
        Net.sendTo(info, { t: 'hi', pid: info });
        updateOverlay();
      } else if (s === 'left') {
        lobby.slots[info] = false;
        lobby.ready[info] = false;
        const t = players[info];
        if (t && state !== 'lobby') {
          // the game goes on without them
          tanks = tanks.filter(o => o !== t && o.buddyOf !== t.id);
          players[info] = undefined;
          activePids = activePids.filter(pid => pid !== info);
        }
        updateOverlay();
      } else if (s === 'connected') {
        role = 'guest';
        myPid = -1;                  // until the host says which slot is ours
        ui.lb = null;
        inputSeq = readySeq = 0;
        lastSnapQ = guestGridVer = -1;
        clockOff = null;
        for (const i of inputs) Object.assign(i, makeInput());
        guestTanks.clear();
        levelId = -1;
        resetInputs();
        startTicker();
        setState('lobby');
      } else if (s === 'closed') {
        // the host left: a co-op run that has points can still be saved
        if (role === 'guest' && mode === 'coop' && score > 0 && !['lobby', 'menu', 'vsover'].includes(state)) {
          Net.close();
          stopTicker();
          role = 'local';
          myPid = 0;
          ui.orphan = true;
          if (state === 'win') ui.finished = true;
          if (state !== 'over') setState('over'); else updateOverlay();
        } else leaveOnline('The host left the game.');
      } else if (s === 'error') {
        ui.error = info;
        ui.net = 'error';
        updateOverlay();
      }
    }

    function leaveOnline(notice) {
      Net.close();
      stopTicker();
      role = 'local';
      myPid = 0;
      ui.code = '';
      ui.net = '';
      ui.error = '';
      ui.notice = notice || '';
      toMenu();
    }

    function onNetData(d, pid) {
      if (role === 'host') {
        if (d.t === 'i') onRemoteInput(d, pid);
        else if (d.t === 'rdy' && d.q > readyQs[pid]) { readyQs[pid] = d.q; lobby.ready[pid] = !!d.v; updateOverlay(); }
        else if (d.t === 'cmd' && d.c === 'pause') pause();
        else if (d.t === 'cmd' && d.c === 'resume' && state === 'paused') setState(prevState);
      } else if (role === 'guest' && d.t === 's') {
        applySnapshot(d);
      } else if (role === 'guest' && d.t === 'hi') {
        myPid = d.pid;
        resetInputs();
        updateOverlay();
      } else if (role === 'guest' && d.t === 'full') {
        leaveOnline('That game is full or has already started.');
      }
    }

    // ---------------- rendering ----------------
    function render() {
      ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, 0, 0);
      ctx.save();
      if (shake > 0) ctx.translate(rand(-shake, shake) * 0.5, rand(-shake, shake) * 0.5);
      ctx.drawImage(ground.c, 0, 0, W, H);
      ctx.drawImage(decals.c, 0, 0, W, H);
      drawLava();
      drawTracks();
      drawMines();
      if (wallsDirty) renderWalls();
      ctx.drawImage(walls.c, 0, 0, W, H);
      drawItem();
      for (const t of tanks) if (t.alive) drawTankInstance(t);
      drawBullets();
      drawParticles();
      if (state === 'play' && !demo) drawAim();
      ctx.restore();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!demo) drawHud();
      drawBanner();
      if (!demo && state !== 'menu' && state !== 'lobby') drawStatsBoard();
    }

    function drawTankInstance(t) {
      let alpha = 1;
      if (t.def.cloak) alpha = 1 - t.cloak * (demo ? 0.85 : 0.97);
      if (t.turboT > 0) drawExhaust(t);
      drawTank(ctx, t.x, t.y, t.body, t.turret, t.def, alpha, t.tread);
      if (t.shield) {
        ctx.save();
        ctx.globalAlpha = 0.5 + Math.sin(time * 5) * 0.15;
        ctx.strokeStyle = POWERUPS.shield.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 23, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = POWERUPS.shield.color;
        ctx.fill();
        ctx.restore();
      }
      if (t.def.cloak && t.cloak > 0.9) {
        ctx.save();
        ctx.globalAlpha = 0.06 + Math.sin(time * 6 + t.x) * 0.03;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 16, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      if (t.pid !== undefined && (mode === 'coop' || mode === 'versus') && !demo) {
        text(`P${t.pid + 1}`, t.x, t.y - 27, 11, 'center', t.def.color, 800);
      }
    }

    // Two flickering jets behind the tank, pointing away from where it is heading.
    function drawExhaust(t) {
      const mx = t.x - (t.exX ?? t.x), my = t.y - (t.exY ?? t.y);
      t.exX = t.x;
      t.exY = t.y;
      const moving = hypot(mx, my) > 0.2;
      if (moving) t.exA = Math.atan2(my, mx);
      const a = t.exA ?? t.body;
      const len = (moving ? 11 : 4) + Math.random() * 6;
      const cx = Math.cos(a), sy = Math.sin(a);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const side of [-1, 1]) {
        const bx = t.x - cx * 15 - sy * 7 * side, by = t.y - sy * 15 + cx * 7 * side;
        for (const [l, w, col] of [[len, 4.5, 'rgba(255,120,30,0.75)'], [len * 0.55, 2.2, 'rgba(255,240,170,0.9)']]) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(bx - sy * w, by + cx * w);
          ctx.lineTo(bx - cx * l, by - sy * l);
          ctx.lineTo(bx + sy * w, by - cx * w);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Item icons, drawn in a 20×20 box centred on the origin.
    function cartridge(x, w, top, bottom) {
      const h = w / 2;
      ctx.beginPath();
      ctx.moveTo(x - h, top + w * 1.3);
      ctx.bezierCurveTo(x - h, top + w * 0.4, x - h * 0.4, top, x, top);
      ctx.bezierCurveTo(x + h * 0.4, top, x + h, top + w * 0.4, x + h, top + w * 1.3);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x - h, top + w * 1.3 + 1.2, w, bottom - top - w * 1.3 - 1.2);
    }
    function drawIcon(key, color) {
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const dark = '#20110c';
      switch (key) {
        case 'rocket':
          ctx.rotate(Math.PI / 4);
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.quadraticCurveTo(4.5, -5, 3.6, 4);
          ctx.lineTo(-3.6, 4);
          ctx.quadraticCurveTo(-4.5, -5, 0, -10);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-3.4, -0.5); ctx.lineTo(-7, 6); ctx.lineTo(-3.4, 4);
          ctx.moveTo(3.4, -0.5); ctx.lineTo(7, 6); ctx.lineTo(3.4, 4);
          ctx.fill();
          ctx.fillStyle = '#ffd166';
          ctx.beginPath();
          ctx.moveTo(-2.2, 5); ctx.lineTo(0, 10.5); ctx.lineTo(2.2, 5);
          ctx.fill();
          ctx.fillStyle = dark;
          ctx.beginPath();
          ctx.arc(0, -3.5, 1.6, 0, TAU);
          ctx.fill();
          break;
        case 'bounce':
          // a shot ricocheting off a wall
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-10, 8.5); ctx.lineTo(10, 8.5);
          ctx.stroke();
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(-8, -7); ctx.lineTo(0, 5.5); ctx.lineTo(6.5, -4.5);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(9, -9); ctx.lineTo(2.6, -6.4); ctx.lineTo(8.2, -2.6);
          ctx.closePath();
          ctx.fill();
          break;
        case 'triple':
          cartridge(-4.5, 7, -10, 10);
          ctx.fillStyle = dark;
          ctx.fillRect(-8, 0.4, 7, 1.2);
          ctx.fillStyle = color;
          ctx.font = '800 15px Montserrat, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('3', 5.5, 1.5);
          break;
        case 'homing':
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.stroke();
          ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, TAU); ctx.stroke();
          ctx.beginPath(); ctx.arc(0, 0, 1.5, 0, TAU); ctx.fill();
          ctx.beginPath();
          ctx.moveTo(0, -11); ctx.lineTo(0, -5.5); ctx.moveTo(0, 11); ctx.lineTo(0, 5.5);
          ctx.moveTo(-11, 0); ctx.lineTo(-5.5, 0); ctx.moveTo(11, 0); ctx.lineTo(5.5, 0);
          ctx.stroke();
          break;
        case 'drill':
          ctx.rotate(-Math.PI / 4);
          ctx.translate(0, -0.5);
          ctx.fillRect(-3.2, -9, 6.4, 4);
          ctx.beginPath();
          ctx.moveTo(-5.5, -4); ctx.lineTo(5.5, -4); ctx.lineTo(0, 10);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = dark;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(-4.6, -1); ctx.lineTo(3.8, -3);
          ctx.moveTo(-3.3, 3); ctx.lineTo(2.7, 1.2);
          ctx.moveTo(-2, 6.8); ctx.lineTo(1.5, 5.4);
          ctx.stroke();
          break;
        case 'ammo':
          for (const x of [-6.5, 0, 6.5]) cartridge(x, 4.6, -9.5, 9.5);
          break;
        case 'shield':
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.lineTo(8.5, -6.5);
          ctx.lineTo(8.5, 0);
          ctx.quadraticCurveTo(7.5, 7, 0, 10.5);
          ctx.quadraticCurveTo(-7.5, 7, -8.5, 0);
          ctx.lineTo(-8.5, -6.5);
          ctx.closePath();
          ctx.fill();
          // shaded right half, like a heraldic shield
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.lineTo(8.5, -6.5);
          ctx.lineTo(8.5, 0);
          ctx.quadraticCurveTo(7.5, 7, 0, 10.5);
          ctx.closePath();
          ctx.fill();
          break;
        case 'buddy':
          // a little turret: base, dome and barrel
          roundRect(ctx, -9, -1, 18, 10, 3);
          ctx.fill();
          ctx.fillRect(-1.8, -11, 3.6, 9);
          ctx.beginPath();
          ctx.arc(0, -1, 5, 0, TAU);
          ctx.fill();
          ctx.fillStyle = dark;
          ctx.beginPath();
          ctx.arc(0, -1, 2.2, 0, TAU);
          ctx.fill();
          break;
        case 'turbo':
          ctx.beginPath();
          ctx.moveTo(2.5, -10.5); ctx.lineTo(-6.5, 1.5); ctx.lineTo(-0.5, 1.5);
          ctx.lineTo(-2.5, 10.5); ctx.lineTo(6.5, -2); ctx.lineTo(0.5, -2);
          ctx.closePath();
          ctx.fill();
          break;
      }
    }

    function drawPowerupBadge(key, x, y, r, bob) {
      const pu = POWERUPS[key];
      ctx.save();
      ctx.translate(x, y + bob);
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.9);
      g.addColorStop(0, pu.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#20110c';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = pu.color;
      ctx.lineWidth = r < 10 ? 1.5 : 2.5;
      ctx.stroke();
      ctx.scale(r * 0.066, r * 0.066);
      drawIcon(key, pu.color);
      ctx.restore();
    }

    function drawItem() {
      if (item) drawItemAt(item, 1);
      for (const pad of pads) {
        if (mode !== 'playground') break;
        if (pad.on) drawItemAt(pad, 1);
        else {
          // empty pedestal with a refill ring
          ctx.save();
          ctx.strokeStyle = POWERUPS[pad.key].color;
          ctx.globalAlpha = 0.35;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pad.x, pad.y, 13, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - pad.t / PG_ITEM_BACK));
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    function drawItemAt(it) {
      const pop = Math.min(1, it.age * 4);
      ctx.save();
      ctx.strokeStyle = POWERUPS[it.key].color;
      ctx.globalAlpha = 0.35 * pop;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.lineDashOffset = -time * 20;
      ctx.beginPath();
      ctx.arc(it.x, it.y, 22, 0, TAU);
      ctx.stroke();
      ctx.restore();
      drawPowerupBadge(it.key, it.x, it.y, 14 * pop, Math.sin(time * 3 + it.x * 0.05) * 2.5);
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
          ctx.save();
          ctx.translate(tr.x - sa * side, tr.y + ca * side);
          ctx.rotate(tr.a);
          ctx.fillRect(-2.5, -3.5, 5, 7);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    function drawMines() {
      for (const m of ghostMines.length ? [...mines, ...ghostMines] : mines) {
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
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(Math.atan2(b.vy, b.vx));
        if (b.kind === SHELL.drill) {
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.beginPath();
          ctx.ellipse(2, 3, 7, 4, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#5c4033';
          ctx.beginPath();
          ctx.ellipse(-1, 0, 6, 4, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = POWERUPS.drill.color;
          ctx.beginPath();
          ctx.moveTo(3, -4); ctx.lineTo(10, 0); ctx.lineTo(3, 4);
          ctx.closePath();
          ctx.fill();
        } else if (b.rocket) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = b.kind === SHELL.bounce ? 'rgba(138,201,38,0.45)' : b.kind === SHELL.homing ? 'rgba(239,35,60,0.45)' : 'rgba(255,140,40,0.35)';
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
          ctx.fillStyle = b.team === 1 ? '#fff1dc' : '#dbe8ff';
          ctx.beginPath();
          ctx.ellipse(0.5, 0, 4.8, 2.6, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    function drawParticles() {
      for (const p of particles) {
        if (p.kind !== 'smoke') continue;
        const k = p.t / p.life;
        ctx.fillStyle = `rgba(70, 45, 38, ${0.32 * (1 - k)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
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
        } else if (p.kind === 'label') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = Math.min(1, 2.5 * (1 - k));
          text(p.text, p.x, p.y, p.size, 'center', p.color, 800);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'lighter';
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
        ctx.globalAlpha = 1 - p.t / p.life;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    }

    function drawAim() {
      const list = local2P() ? humans() : [players[localPid()]];
      ctx.save();
      for (const t of list) {
        if (!t || !t.alive) continue;
        const inp = inputs[t.pid], a = t.turret;
        const dist = inp.aimMode === 'mouse' ? Math.min(hypot(inp.mx - t.x, inp.my - t.y), 150) : 120;
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 8]);
        ctx.beginPath();
        ctx.moveTo(t.x + Math.cos(a) * 28, t.y + Math.sin(a) * 28);
        ctx.lineTo(t.x + Math.cos(a) * Math.max(28, dist), t.y + Math.sin(a) * Math.max(28, dist));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      const inp = inputs[localPid()];
      if (inp.mouseIn && inp.aimMode === 'mouse') {
        const x = inp.mx, y = inp.my;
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
      if (state === 'menu' || state === 'lobby') return;
      if (mode === 'versus') {
        text(`ROUND ${vs.round}`, 18, 21, 16);
        const hs = humans();
        if (hs.length === 2) {
          drawTank(ctx, VW / 2 - 70, 21, 0, 0, hs[0].def, 1, 0, 0.55);
          text(`${vs.wins[hs[0].pid]}  :  ${vs.wins[hs[1].pid]}`, VW / 2, 21, 18, 'center', '#fff', 800);
          drawTank(ctx, VW / 2 + 70, 21, 0, Math.PI, hs[1].def, 1, 0, 0.55);
        } else {
          hs.forEach((p, i) => {
            const x = VW / 2 + (i - (hs.length - 1) / 2) * 90;
            drawTank(ctx, x - 14, 21, 0, 0, p.def, 1, 0, 0.55);
            text(String(vs.wins[p.pid]), x + 10, 21, 18, 'left', '#fff', 800);
          });
        }
        text(`BEST OF ${vsTarget() * 2 - 1}`, VW - 18, 21, 12, 'right', '#ffd9b0');
      } else if (mode === 'playground') {
        text('PLAYGROUND', 18, 21, 15);
        text('Drive over the items to try them · the targets come back', VW / 2, 21, 12, 'center', '#ffd9b0', 600);
      } else {
        const label = mission > CAMPAIGN_LENGTH ? `MISSION ${mission} · ENDLESS` : `MISSION ${mission} / ${CAMPAIGN_LENGTH}`;
        text(label, 18, 21, 15);
        text(`SCORE ${fmt(score)}`, 260, 21, 15, 'left', '#ffb703');
        text('LIVES', VW / 2 + 60, 21, 12, 'right', '#ffd9b0');
        for (let i = 0; i < Math.min(lives, 5); i++) drawTank(ctx, VW / 2 + 80 + i * 26, 21, 0, 0, TYPES.player, 1, 0, 0.55);
        if (lives > 5) text(`+${lives - 5}`, VW / 2 + 80 + 5 * 26, 21, 12, 'left');
        const left = tanks.filter(t => t.alive && t.team === 1);
        let x = VW - (touchMode ? 64 : 18);   // leave room for the pause button on touch screens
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
      }
      // ammo per human player
      let ax = 18;
      // three or four players online: only your own ammo fits next to the hints
      const bars = humans().length > 2 && players[localPid()] ? [players[localPid()]] : humans();
      for (const p of bars) {
        const multi = humans().length > 1;
        text(multi ? `P${p.pid + 1}` : 'SHELLS', ax, VH - 20, 12, 'left', multi ? p.def.color : '#ffd9b0', 800);
        const bx = ax + (multi ? 30 : 64);
        const cap = maxShells(p), free = cap - p.bulletsOut;
        for (let i = 0; i < cap; i++) {
          ctx.fillStyle = i < free ? (i >= p.def.bullets ? POWERUPS.ammo.color : '#dbe8ff') : 'rgba(255,255,255,0.15)';
          roundRect(ctx, bx + i * 14, VH - 26, 8, 13, 3);
          ctx.fill();
        }
        const mx0 = bx + cap * 14 + 14;
        const freeM = p.def.mines - p.minesOut;
        for (let i = 0; i < p.def.mines; i++) {
          ctx.beginPath();
          ctx.arc(mx0 + i * 18, VH - 20, 6, 0, TAU);
          ctx.fillStyle = i < freeM ? '#ff3b30' : 'rgba(255,255,255,0.15)';
          ctx.fill();
        }
        // active power-ups above the ammo bar
        const act = [];
        if (p.weapon) act.push([p.weapon, `${POWERUPS[p.weapon].name} ×${p.shots}`]);
        if (p.shield) act.push(['shield', 'SHIELD']);
        if (p.turboT > 0) act.push(['turbo', `TURBO ${Math.ceil(p.turboT)}s`]);
        if (p.ammoT > 0) act.push(['ammo', `AMMO ${Math.ceil(p.ammoT)}s`]);
        act.forEach(([key, label], i) => {
          const y = VH - 46 - i * 20;
          drawPowerupBadge(key, ax + 8, y, 8, 0);
          text(label, ax + 22, y, 11, 'left', POWERUPS[key].color, 800);
        });
        ax += 230;
      }
      if (mode === 'playground') text('1–9 power-ups · R refill items · 0 clear', VW / 2, VH - 20, 11, 'center', '#ffd166', 800);
      else if (testMode) text('TEST MODE · 1–9 power-ups · R spawn item · 0 clear', VW / 2, VH - 20, 11, 'center', '#ffd166', 800);
      const ms = myPing();
      const net = role === 'host' ? 'ONLINE · HOST   ·   ' : role === 'guest' ? 'ONLINE · GUEST   ·   ' : '';
      const tab = !touchMode ? 'TAB stats   ·   ' : '';
      const hint = touchMode ? net.replace(/ {3}· {3}$/, '') : `${net}${tab}P / ESC pause`;
      const hx = VW - (touchMode ? 18 : 58);
      if (hint) text(hint, hx, VH - 20, 11, 'right', 'rgba(255,230,210,0.75)', 600);
      // the ping sits above the hint, coloured by how good it is
      if (ms >= 0) text(`PING ${ms} ms`, hx, VH - 40, 11, 'right', pingColor(ms), 800);
    }

    // guest: our own round trip; host: the slowest guest's
    function myPing() {
      if (role === 'guest') return Net.rtt >= 0 ? Math.round(Net.rtt) : -1;
      if (role === 'host') return Math.max(-1, ...[1, 2, 3].map(pid => (lobby.slots[pid] && Net.ping.has(pid) ? Math.round(Net.ping.get(pid)) : -1)));
      return -1;
    }
    const pingColor = ms => (ms < 80 ? '#8ac926' : ms < 150 ? '#ffd166' : '#ff5a5f');
    function pingOf(pid) {
      if (role === 'host') return pid === 0 ? 0 : Net.ping.has(pid) ? Math.round(Net.ping.get(pid)) : -1;
      if (role === 'guest') return pid === myPid && Net.rtt >= 0 ? Math.round(Net.rtt) : pings[pid];
      return -1;
    }

    // Tab: everyone's stats for this game
    function drawStatsBoard() {
      const hs = humans();
      if (!showBoard || !hs.length) return;
      const online = role !== 'local';
      const cols = ['KILLS', 'DEATHS', 'SHOTS', 'ITEMS', ...(online ? ['PING'] : [])];
      // the enemy tanks destroyed so far this run (not in versus: no bots there)
      const foes = mode === 'versus' ? null : ENEMY_KEYS.filter(k => stats.kills[k]).map(k => [k, stats.kills[k]]);
      const w = 150 + cols.length * 74, h = 62 + hs.length * 30 + (foes ? 74 : 0), x0 = (VW - w) / 2, y0 = (VH - h) / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(25, 8, 4, 0.88)';
      roundRect(ctx, x0, y0, w, h, 12);
      ctx.fill();
      ctx.strokeStyle = '#ffb703';
      ctx.lineWidth = 2;
      ctx.stroke();
      text('STATS', x0 + 20, y0 + 24, 14, 'left', '#ffb703', 800);
      cols.forEach((c, i) => text(c, x0 + 186 + i * 74, y0 + 24, 11, 'center', '#ffd9b0', 700));
      hs.forEach((p, r) => {
        const y = y0 + 56 + r * 30, st = pstats[p.pid];
        ctx.beginPath();
        ctx.arc(x0 + 26, y, 6, 0, TAU);
        ctx.fillStyle = p.def.color;
        ctx.fill();
        text(`Player ${p.pid + 1}${p.pid === localPid() && online ? ' (you)' : ''}`, x0 + 40, y, 13, 'left', '#fff', 700);
        const vals = [st.k, st.d, st.s, st.i];
        vals.forEach((v, i) => text(String(v), x0 + 186 + i * 74, y, 14, 'center', '#fff', 800));
        if (online) {
          const ms = pingOf(p.pid);
          text(p.pid === 0 ? 'host' : ms >= 0 ? `${ms} ms` : '–', x0 + 186 + 4 * 74, y, 13, 'center', p.pid === 0 ? '#ffd9b0' : ms >= 0 ? pingColor(ms) : '#ffd9b0', 700);
        }
      });
      if (foes) {
        const yl = y0 + 56 + hs.length * 30 + 10;
        ctx.fillStyle = 'rgba(255, 183, 3, 0.35)';
        ctx.fillRect(x0 + 20, yl - 14, w - 40, 1);
        text('DESTROYED', x0 + 20, yl + 6, 11, 'left', '#ffd9b0', 700);
        if (!foes.length) text('none yet', x0 + 20, yl + 34, 13, 'left', 'rgba(255,230,210,0.6)', 600);
        const gap = Math.min(78, (w - 60) / Math.max(1, foes.length));
        foes.forEach(([k, n], i) => {
          const x = x0 + 40 + i * gap, y = yl + 34;
          drawTank(ctx, x, y, 0, -Math.PI / 2, TYPES[k], 1, 0, 0.55);
          text(`× ${n}`, x + 16, y, 13, 'left', '#fff', 800);
        });
      }
      ctx.restore();
    }

    // Enemy types destroyed in this mission, with counts.
    function destroyedList() {
      const list = role === 'guest'
        ? tanks.filter(t => t.team === 1).map(t => t.type)
        : spawns.filter(sp => sp.pid === undefined).map(sp => sp.type);
      const counts = {};
      for (const k of list) counts[k] = (counts[k] || 0) + 1;
      return ENEMY_KEYS.filter(k => counts[k]).map(k => [k, counts[k]]);
    }

    // versus standings: "2 : 1" for two players, "P1 2 · P2 1 · P3 0" for more
    function scoreLine() {
      const hs = humans();
      if (hs.length === 2) return `${vs.wins[hs[0].pid]} : ${vs.wins[hs[1].pid]}`;
      return hs.map(p => `P${p.pid + 1} ${vs.wins[p.pid]}`).join('  ·  ');
    }

    function drawBanner() {
      let title = null, sub = null, icons = null, color = '#fff', kills = null;
      if (state === 'intro') {
        if (mode === 'playground') {
          title = 'PLAYGROUND';
        } else if (mode === 'versus') {
          title = `ROUND ${vs.round}`;
          const hs = humans();
          sub = (arenaName ? `${arenaName}   ·   ` : '') +
            (hs.length === 2 ? `Player ${hs[0].pid + 1}  ${scoreLine()}  Player ${hs[1].pid + 1}` : scoreLine());
        } else {
          title = `MISSION ${mission}`;
          const foes = tanks.filter(t => t.alive && t.team === 1);
          sub = `${foes.length} enem${foes.length === 1 ? 'y' : 'ies'}`;
          icons = foes;
        }
      } else if (state === 'clear') {
        title = 'MISSION CLEAR';
        sub = demo ? null : `+${fmt(lastGain)} points`;
        if (!demo) kills = destroyedList();
      } else if (state === 'dead') {
        title = demo ? 'ROVER DOWN' : mode === 'coop' ? 'MISSION FAILED' : 'TANK DESTROYED';
        sub = demo ? null : mode === 'playground' ? 'Back in a moment…' : (lives > 0 ? `${lives} ${lives === 1 ? 'life' : 'lives'} left` : 'No lives left');
      } else if (state === 'roundEnd') {
        const w = vs.roundWinner;
        title = w >= 0 ? `PLAYER ${w + 1} SCORES` : 'DRAW';
        color = w >= 0 ? TYPES[PLAYER_TYPES[w]].color : '#fff';
        sub = scoreLine();
      }
      if (!title) return;
      if (state !== 'intro' && stateT < 0.6) return;
      const t = state === 'intro' ? stateT : stateT - 0.6;
      if (kills && kills.length) { drawClearBanner(title, sub, kills, t); return; }
      const bandH = icons ? 150 : 110;
      ctx.save();
      ctx.globalAlpha = clamp(t * 4, 0, 1);
      ctx.fillStyle = 'rgba(25, 8, 4, 0.72)';
      ctx.fillRect(0, VH / 2 - bandH / 2, VW, bandH);
      ctx.fillStyle = '#ffb703';
      ctx.fillRect(0, VH / 2 - bandH / 2, VW, 3);
      ctx.fillRect(0, VH / 2 + bandH / 2 - 3, VW, 3);
      const ty = VH / 2 - (icons ? 32 : 12);
      text(title, VW / 2, ty, demo ? 34 : 40, 'center', color, 800);
      if (sub) text(sub, VW / 2, ty + 36, 16, 'center', '#ffd9b0', 600);
      if (icons) {
        const n = icons.length, gap = 44, x0 = VW / 2 - (n - 1) * gap / 2;
        icons.forEach((e, i) => drawTank(ctx, x0 + i * gap, VH / 2 + 46, 0, -Math.PI / 2, e.def, 1, 0, 0.8));
      }
      ctx.restore();
    }

    function drawClearBanner(title, sub, kills, t) {
      const bandH = 230, top = VH / 2 - bandH / 2;
      ctx.save();
      ctx.globalAlpha = clamp(t * 4, 0, 1);
      ctx.fillStyle = 'rgba(25, 8, 4, 0.78)';
      ctx.fillRect(0, top, VW, bandH);
      ctx.fillStyle = '#ffb703';
      ctx.fillRect(0, top, VW, 3);
      ctx.fillRect(0, top + bandH - 3, VW, 3);
      text(title, VW / 2, top + 42, 40, 'center', '#fff', 800);
      if (sub) text(sub, VW / 2, top + 78, 16, 'center', '#ffd9b0', 600);
      text('DESTROYED', VW / 2, top + 108, 11, 'center', 'rgba(255,217,176,0.7)', 800);
      const gap = Math.min(96, (VW - 120) / kills.length), x0 = VW / 2 - (kills.length - 1) * gap / 2;
      kills.forEach(([k, n], i) => {
        // tanks pop in one after another
        const pop = clamp((t - 0.25 - i * 0.12) * 5, 0, 1);
        if (pop <= 0) return;
        const x = x0 + i * gap, y = top + 145;
        ctx.globalAlpha = pop;
        drawTank(ctx, x, y, 0, -Math.PI / 2, TYPES[k], 1, 0, 0.75 + 0.25 * pop);
        text(`× ${n}`, x, y + 32, 14, 'center', '#fff', 800);
        text(TYPES[k].name, x, y + 50, 11, 'center', TYPES[k].color, 700);
      });
      ctx.globalAlpha = clamp(t * 4, 0, 1);
      if (role !== 'guest' && t > 0.9) text(touchMode ? 'Tap to continue' : 'Click to continue', VW / 2, top + bandH - 14, 10, 'center', 'rgba(255,230,210,0.55)', 600);
      ctx.restore();
    }

    // ---------------- overlay (HTML menus) ----------------
    const btn = (act, label) => `<button data-act="${act}">${label}</button>`;
    const P1_KEYS = '<span><kbd>WASD</kbd> drive</span><span><kbd>Mouse</kbd> aim</span><span><kbd>Click</kbd> fire</span><span><kbd>Right click</kbd> / <kbd>Space</kbd> mine</span>';
    const P2_KEYS = '<span><kbd>Arrows</kbd> drive</span><span><kbd>,</kbd> <kbd>.</kbd> turn turret</span><span><kbd>Enter</kbd> / <kbd>-</kbd> fire</span><span><kbd>Right Shift</kbd> mine</span>';

    function controlsHtml() {
      return `<div class="vt-controls">
        <div><b style="color:${TYPES.player.color}">Player 1</b><div class="vt-keys">${P1_KEYS}</div></div>
        <div><b style="color:${TYPES.player2.color}">Player 2</b><div class="vt-keys">${P2_KEYS}</div><p class="vt-small">…or plug in a gamepad.</p></div>
      </div>`;
    }

    // per-player stats on the end screens of games with more than one player
    function playerStatsHtml() {
      const hs = humans();
      if (hs.length < 2) return '';
      const rows = hs.map(p => {
        const st = pstats[p.pid];
        return `<tr><td><i style="background:${p.def.color}"></i>Player ${p.pid + 1}${p.pid === localPid() && role !== 'local' ? ' (you)' : ''}</td><td>${st.k}</td><td>${st.d}</td><td>${st.s}</td><td>${st.i}</td></tr>`;
      }).join('');
      return `<table class="vt-pstats"><tr><th></th><th>Kills</th><th>Deaths</th><th>Shots</th><th>Items</th></tr>${rows}</table>`;
    }

    function killsHtml() {
      const parts = ENEMY_KEYS.filter(k => stats.kills[k]).map(k =>
        `<span class="vt-chip"><i style="background:${TYPES[k].color};border-color:${TYPES[k].dark}"></i>${TYPES[k].name} × ${stats.kills[k]}</span>`);
      return parts.length ? `<div class="vt-chips">${parts.join('')}</div>` : '';
    }

    function boardHtml() {
      const b = ui.board;
      if (!b) return '<p class="vt-small">Loading…</p>';
      const src = b.source === 'global' ? 'Global leaderboard' : b.source === 'fallback' ? 'Leaderboard offline – showing scores from this browser' : 'Scores from this browser';
      if (!b.rows.length) return `<p class="vt-small">No scores yet – be the first!</p><p class="vt-small">${src}</p>`;
      const rows = b.rows.map((r, i) => {
        const me = ui.submitted && r.name === ui.name && r.score === score ? ' class="vt-me"' : '';
        return `<tr${me}><td>${i + 1}</td><td>${esc(r.name)}</td><td>${fmt(r.score)}</td><td>${r.mission}</td></tr>`;
      }).join('');
      return `<table class="vt-board"><tr><th>#</th><th>Name</th><th>Score</th><th>Mission</th></tr>${rows}</table><p class="vt-small">${src}</p>`;
    }

    async function loadBoard(m) {
      ui.boardMode = m;
      ui.board = null;
      updateOverlay();
      const res = await board.top(m);
      if (ui.boardMode === m) { ui.board = res; updateOverlay(); }
    }

    async function submitScore() {
      const name = (ui.name || '').trim().slice(0, 16);
      if (!name) { ui.error = 'Please enter a name.'; updateOverlay(); return; }
      ui.name = name;
      persist();
      ui.submitting = true;
      ui.error = '';
      updateOverlay();
      const boardMode = mode === 'coop' ? 'coop' : 'solo';
      const kills = Object.values(stats.kills).reduce((a, b) => a + b, 0);
      const ok = await board.submit({ name, score, mission, mode: boardMode, kills, duration_s: Math.round(stats.runTime) });
      if (!ok) ui.error = 'The global leaderboard did not accept the score – it was saved in this browser.';
      ui.submitting = false;
      ui.submitted = true;
      loadBoard(boardMode);
    }

    function menuHtml() {
      const cp = save.checkpoint || 1, ccp = save.coopCheckpoint || 1;
      const notice = ui.notice ? `<p class="vt-notice">${esc(ui.notice)}</p>` : '';
      const err = ui.error ? `<p class="vt-error">${esc(ui.error)}</p>` : '';
      switch (ui.view) {
        case 'local':
          return `<h2>LOCAL</h2><p class="vt-sub">Two players, one keyboard.</p>
            <div class="vt-modes">
              <div><b>Co-op</b><p class="vt-small">Two tanks, one campaign, shared lives.</p>
                <div class="vt-btns">${btn('coop-start', 'Co-op · Mission 1')}${ccp > 1 ? btn('coop-continue', `Co-op · Mission ${ccp}`) : ''}</div></div>
              <div><b>Versus</b><p class="vt-small">Best of three rounds, a new arena each round.</p>
                <div class="vt-btns">${btn('vs-start', 'Versus')}</div></div>
            </div>${controlsHtml()}
            <div class="vt-btns">${btn('back', 'Back')}</div>`;
        case 'online':
          return `<h2>ONLINE</h2><p class="vt-sub">Co-op or versus with up to 3 friends, browser to browser.</p>
            <div class="vt-btns">${btn('host', 'Host a game')}${btn('join-view', 'Join a game')}${btn('back', 'Back')}</div>`;
        case 'host': {
          let body;
          if (ui.net === 'error') body = err;
          else if (!ui.code) body = '<p class="vt-small">Creating room…</p>';
          else body = `<p class="vt-small">Send this code to your friend:</p><div class="vt-code">${esc(ui.code)}</div><p class="vt-small">Waiting for them to join…</p>`;
          return `<h2>HOST GAME</h2>${body}<div class="vt-btns">${btn('net-cancel', 'Cancel')}</div>`;
        }
        case 'join':
          return `<h2>JOIN GAME</h2><p class="vt-sub">Enter the code from your friend.</p>
            <div class="vt-submit"><input data-field="code" maxlength="5" placeholder="CODE" autocomplete="off" value="${esc(ui.code)}">${btn('join', ui.net === 'connecting' ? 'Connecting…' : 'Join')}</div>
            ${err}<div class="vt-btns">${btn('net-cancel', 'Back')}</div>`;
        case 'board':
          return `<h2>LEADERBOARD</h2>
            <div class="vt-tabs">${['solo', 'coop'].map(m => `<button data-act="board-${m}" class="${ui.boardMode === m ? 'vt-active' : ''}">${m === 'solo' ? 'Solo' : 'Co-op'}</button>`).join('')}</div>
            ${boardHtml()}<div class="vt-btns">${btn('back', 'Back')}</div>`;
        default:
          if (touchMode) {
            return `<h2>VENUS TANKS</h2>${notice}
              <div class="vt-btns vt-grid">
                ${btn('solo', 'Solo')}${cp > 1 ? btn('solo-continue', `Solo · Mission ${cp}`) : ''}
                ${btn('view-online', 'Online')}${btn('playground', 'Playground')}
                ${btn('view-board', 'Leaderboard')}${fsButton()}
              </div>
              <p class="vt-small">Left thumb drives · right thumb aims, let go to fire · MINE button lays a mine</p>`;
          }
          return `<h2>VENUS TANKS</h2><p class="vt-sub">Ricochet tank battles on the surface of Venus</p>${notice}
            <div class="vt-btns vt-grid">
              ${btn('solo', 'Solo')}${cp > 1 ? btn('solo-continue', `Solo · Mission ${cp}`) : ''}
              ${btn('view-local', 'Local')}${btn('view-online', 'Online')}
              ${btn('playground', 'Playground')}${btn('view-board', 'Leaderboard')}
            </div>
            <div class="vt-keys">${P1_KEYS}<span><kbd>P</kbd> pause</span></div>`;
      }
    }

    // The online lobby. The host picks the mode and starts once every guest is ready.
    function lobbyHtml() {
      const host = role === 'host';
      const lb = host ? [lobby.mode, ...lobby.slots.map((on, pid) => (on ? (lobby.ready[pid] ? 2 : 1) : 0))] : ui.lb;
      if (!lb || (!host && myPid < 0)) {
        return `<h2>ONLINE LOBBY</h2><p class="vt-small">Joining…</p><div class="vt-btns">${btn('leave', 'Leave')}</div>`;
      }
      const [m, ...st] = lb;
      const me = localPid();
      const rows = st.map((s, pid) => {
        const def = TYPES[PLAYER_TYPES[pid]];
        const who = s === 0 ? '<span class="vt-slot-free">free</span>'
          : pid === 0 ? '<span class="vt-slot-ok">host</span>'
          : s === 2 ? '<span class="vt-slot-ok">ready</span>' : '<span class="vt-slot-wait">not ready</span>';
        return `<div class="vt-slot${s ? '' : ' vt-slot-empty'}"><i style="background:${def.color}"></i><b>Player ${pid + 1}${pid === me ? ' (you)' : ''}</b>${who}</div>`;
      }).join('');
      const cp = save.coopCheckpoint || 1;
      const modes = [['coop', 'Co-op · Mission 1'], ...(cp > 1 ? [['coop-cont', `Co-op · Mission ${cp}`]] : []), ['versus', 'Versus · everyone vs everyone']];
      const count = st.filter(Boolean).length, allReady = st.every(s => s !== 1);
      const code = host && ui.code ? `<p class="vt-small">Room code for up to 3 friends:</p><div class="vt-code">${esc(ui.code)}</div>` : '';
      const err = ui.error ? `<p class="vt-error">${esc(ui.error)}</p>` : '';
      if (host) {
        const why = count < 2 ? 'Waiting for players to join…' : !allReady ? 'Waiting until everyone is ready…' : '';
        return `<h2>ONLINE LOBBY</h2>${code}<div class="vt-slots">${rows}</div>
          <div class="vt-tabs">${modes.map(([k, label]) => `<button data-act="lb-mode-${k}" class="${m === k ? 'vt-active' : ''}">${label}</button>`).join('')}</div>
          ${why ? `<p class="vt-small">${why}</p>` : ''}${err}
          <div class="vt-btns"><button data-act="lb-start"${why ? ' disabled' : ''}>Start</button>${btn('leave', 'Leave')}</div>`;
      }
      const label = (modes.find(([k]) => k === m) || modes[0])[1];
      const ready = st[me] === 2;
      return `<h2>ONLINE LOBBY</h2><p class="vt-sub">Mode: <b>${label}</b></p><div class="vt-slots">${rows}</div>
        <p class="vt-small">${ready ? 'Waiting for the host to start…' : 'Press Ready when you are set.'}</p>
        <div class="vt-btns"><button data-act="lb-ready" class="${ready ? '' : 'vt-primary'}">${ready ? 'Not ready' : 'Ready'}</button>${btn('leave', 'Leave')}</div>`;
    }

    function overlayHtml() {
      const guest = role === 'guest', host = role === 'host';
      const waiting = '<p class="vt-small">Waiting for the host…</p>';
      switch (state) {
        case 'menu':
          return menuHtml();
        case 'lobby':
          return lobbyHtml();
        case 'paused':
          return `<h2>PAUSED</h2><div class="vt-btns">${btn('resume', 'Resume')}${btn('quit', guest ? 'Leave game' : host ? 'Back to lobby' : 'Quit to menu')}${touchMode ? fsButton() : ''}</div>`;
        case 'over': {
          let submit = '';
          if (testMode || (guest && ui.hostTest)) {
            submit = '<p class="vt-small">Test mode: this run is not saved to the leaderboard.</p>';
          } else if (score > 0) {
            if (ui.submitted) submit = boardHtml();
            else submit = `<div class="vt-submit"><input data-field="name" maxlength="16" placeholder="Your name" value="${esc(ui.name)}">${btn('submit', ui.submitting ? 'Saving…' : 'Submit score')}</div>`;
          }
          const buttons = ui.orphan ? btn('menu', 'Menu')
            : guest ? waiting + btn('leave', 'Leave')
            : host ? btn('lobby', 'Back to lobby') + btn('leave', 'Leave')
            : btn('retry', `Retry · Mission ${checkpointFor(mode)}`) + btn('menu', 'Menu');
          const left = ui.orphan ? '<p class="vt-notice">The host left the game. You can still save your score.</p>' : '';
          return `<h2>${ui.finished ? 'RUN COMPLETE' : 'GAME OVER'}</h2>${left}
            <p class="vt-sub">Mission ${mission} · Score <b>${fmt(score)}</b></p>${playerStatsHtml()}${killsHtml()}${submit}
            ${ui.error ? `<p class="vt-error">${esc(ui.error)}</p>` : ''}<div class="vt-btns">${buttons}</div>`;
        }
        case 'win':
          return `<h2>VENUS IS YOURS</h2><p class="vt-sub">All ${CAMPAIGN_LENGTH} missions cleared · Score <b>${fmt(score)}</b></p>${playerStatsHtml()}${killsHtml()}
            <div class="vt-btns">${guest ? waiting : btn('endless', 'Endless mode') + btn('finish', 'Finish & submit')}</div>`;
        case 'vsover': {
          const w = Math.max(0, vs.wins.findIndex(x => x >= vsTarget()));
          const def = TYPES[PLAYER_TYPES[w]];
          const buttons = guest ? waiting + btn('leave', 'Leave')
            : host ? btn('rematch', 'Rematch') + btn('lobby', 'Back to lobby')
            : btn('rematch', 'Rematch') + btn('menu', 'Menu');
          return `<h2 style="color:${def.color}">PLAYER ${w + 1} WINS</h2><p class="vt-sub">${scoreLine()}</p>${playerStatsHtml()}<div class="vt-btns">${buttons}</div>`;
        }
      }
      return '';
    }

    function updateOverlay() {
      if (!overlay) return;
      const html = overlayHtml();
      overlay.innerHTML = html ? `<div class="vt-panel">${html}</div>` : '';
      overlay.classList.toggle('vt-hidden', !html);
      canvas.classList.toggle('vt-playing', !html);
      const field = overlay.querySelector('input[data-field]');
      if (field && !touchMode && (state === 'over' || ui.view === 'join')) field.focus();
      syncTouchUI();
    }

    // ---------------- touch controls & fullscreen ----------------
    // Twin-stick layout: a floating stick for whichever half of the screen a
    // thumb lands on. Left drives, right aims; letting go of the right stick fires.
    const wrap = canvas.parentElement;
    let touchMode = !demo && !!overlay && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    let touchUI = null, rotateHint = null, nativeFs = false;
    const STICK_R = 50;                 // CSS pixels a thumb can travel from the stick centre
    const touchPointers = new Map();    // pointerId -> { kind, ox, oy, t0, moved }

    function buildTouchUI() {
      if (touchUI || demo || !overlay || !wrap) return;
      touchUI = document.createElement('div');
      touchUI.className = 'vt-touch';
      touchUI.innerHTML = `
        <div class="vt-stick vt-stick-move"><div class="vt-knob"></div></div>
        <div class="vt-stick vt-stick-aim"><div class="vt-knob"></div></div>
        <button class="vt-tbtn vt-tbtn-mine" type="button" aria-label="Lay mine">MINE</button>
        <button class="vt-tbtn vt-tbtn-pause" type="button" aria-label="Pause">II</button>`;
      wrap.insertBefore(touchUI, overlay);
      rotateHint = document.createElement('div');
      rotateHint.className = 'vt-rotate';
      rotateHint.innerHTML = '<div><div class="vt-rotate-icon">⟳</div>Turn your phone sideways</div>';
      wrap.appendChild(rotateHint);

      const btnDown = (sel, fn) => touchUI.querySelector(sel).addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        unlockAudio();
        fn();
      });
      btnDown('.vt-tbtn-mine', () => { if (state === 'play') pressMine(localPid()); });
      btnDown('.vt-tbtn-pause', () => togglePause());

      touchUI.addEventListener('pointerdown', onTouchDown);
      touchUI.addEventListener('pointermove', onTouchMove);
      touchUI.addEventListener('pointerup', onTouchUp);
      touchUI.addEventListener('pointercancel', onTouchUp);
      resetSticks();
    }

    function stickEl(kind) { return touchUI.querySelector(kind === 'move' ? '.vt-stick-move' : '.vt-stick-aim'); }

    function placeStick(kind, x, y, active) {
      const el = stickEl(kind);
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.classList.toggle('vt-active', active);
      el.firstElementChild.style.transform = 'translate(0px, 0px)';
    }

    function resetSticks() {
      if (!touchUI) return;
      const r = touchUI.getBoundingClientRect();
      const h = r.height || 300, w = r.width || 450;
      const y = h - Math.min(110, h * 0.3);
      if (![...touchPointers.values()].some(p => p.kind === 'move')) placeStick('move', Math.min(110, w * 0.16), y, false);
      if (![...touchPointers.values()].some(p => p.kind === 'aim')) placeStick('aim', w - Math.min(110, w * 0.16), y, false);
    }

    function onTouchDown(e) {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      unlockAudio();
      const r = touchUI.getBoundingClientRect();
      const kind = e.clientX - r.left < r.width / 2 ? 'move' : 'aim';
      if ([...touchPointers.values()].some(p => p.kind === kind)) return;
      try { touchUI.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      touchPointers.set(e.pointerId, { kind, ox: e.clientX, oy: e.clientY, t0: performance.now(), moved: false });
      placeStick(kind, e.clientX - r.left, e.clientY - r.top, true);
    }

    function onTouchMove(e) {
      const p = touchPointers.get(e.pointerId);
      if (!p) return;
      e.preventDefault();
      let dx = e.clientX - p.ox, dy = e.clientY - p.oy;
      const d = hypot(dx, dy);
      if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
      stickEl(p.kind).firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
      const inp = inputs[localPid()];
      if (p.kind === 'move') {
        const m = Math.min(d, STICK_R) / STICK_R;
        inp.padX = m < 0.2 ? 0 : dx / STICK_R;
        inp.padY = m < 0.2 ? 0 : dy / STICK_R;
      } else if (d > 12) {
        p.moved = true;
        inp.padAim = Math.atan2(dy, dx);
        inp.aimMode = 'angle';
      }
    }

    function onTouchUp(e) {
      const p = touchPointers.get(e.pointerId);
      if (!p) return;
      touchPointers.delete(e.pointerId);
      const inp = inputs[localPid()];
      if (p.kind === 'move') {
        inp.padX = inp.padY = 0;
      } else {
        inp.padAim = null;
        // fire when the aim stick is released after aiming, or on a quick tap
        if (state === 'play' && (p.moved || performance.now() - p.t0 < 300)) pressFire(localPid());
        if (state === 'intro' && role !== 'guest' && !p.moved) setState('play');
        if (state === 'clear' && role !== 'guest' && !p.moved && stateT > 1.5) stateT = CLEAR_TIME;
      }
      resetSticks();
    }

    // ---------------- view size ----------------
    // The game page puts the view in a frame with a grip at its corner: drag to resize,
    // double-click to go back to the default size. The chosen width is remembered.
    let sizeObs = null, frameEl = null;
    function buildSizer() {
      if (demo || !wrap || !wrap.classList.contains('vt-wrap')) return;
      frameEl = document.createElement('div');
      frameEl.className = 'vt-frame';
      wrap.parentNode.insertBefore(frameEl, wrap);
      frameEl.appendChild(wrap);
      const grip = document.createElement('div');
      grip.className = 'vt-grip';
      grip.title = 'Drag to resize · double-click to reset';
      frameEl.appendChild(grip);
      const maxW = () => document.documentElement.clientWidth - 40;
      const setW = w => { frameEl.style.width = w ? Math.round(clamp(w, 420, maxW())) + 'px' : ''; };
      if (save.viewW) setW(save.viewW);
      let drag = null;
      on(grip, 'pointerdown', e => {
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, y: e.clientY, w: frameEl.getBoundingClientRect().width };
        frameEl.classList.add('vt-resizing');
      });
      on(grip, 'pointermove', e => {
        if (!drag) return;
        // the frame is centred, so the corner moves half as far as the width changes
        const dx = (e.clientX - drag.x) * 2, dy = (e.clientY - drag.y) * VW / VH;
        setW(drag.w + (Math.abs(dx) > Math.abs(dy) ? dx : dy));
      });
      const end = () => {
        if (!drag) return;
        drag = null;
        frameEl.classList.remove('vt-resizing');
        save.viewW = Math.round(frameEl.getBoundingClientRect().width);
        persist();
      };
      on(grip, 'pointerup', end);
      on(grip, 'pointercancel', end);
      on(grip, 'dblclick', () => { setW(0); delete save.viewW; persist(); });
      on(window, 'resize', () => { if (save.viewW) setW(save.viewW); });
      if (window.ResizeObserver) {
        sizeObs = new ResizeObserver(() => fitResolution());
        sizeObs.observe(canvas);
      }
      fitResolution();
    }

    // Sharp at any size: the canvas gets as many pixels as it covers on screen (capped).
    function fitResolution() {
      const shown = canvas.getBoundingClientRect().width;
      if (!shown) return;
      const want = clamp(shown * (window.devicePixelRatio || 1) / VW, 1, 2.5);
      if (Math.abs(want - dpr) / dpr < 0.12) return;
      dpr = want;
      canvas.width = Math.round(VW * dpr);
      canvas.height = Math.round(VH * dpr);
      for (const L of [ground, decals, walls]) {
        const n = makeLayer(dpr * zoom, W, H);
        if (L === decals) n.x.drawImage(L.c, 0, 0, W, H);   // keep the scorch marks
        L.c = n.c;
        L.x = n.x;
      }
      renderGround(groundSeed);
      wallsDirty = true;
    }

    let volUI = null, lastPointer = 'mouse';
    function buildVolumeUI() {
      if (demo || !wrap || volUI) return;
      volUI = document.createElement('div');
      volUI.className = 'vt-vol';
      volUI.innerHTML = `
        <button class="vt-vol-btn" type="button" aria-label="Sound on/off">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path class="vt-spk" d="M4 9h4l5-4v14l-5-4H4z"/>
          <path class="vt-w1" d="M16 9.5a3.5 3.5 0 0 1 0 5"/><path class="vt-w2" d="M18.5 7a7 7 0 0 1 0 10"/>
          <path class="vt-x" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>
        </button>
        <input class="vt-vol-range" type="range" min="0" max="100" step="1" aria-label="Volume">`;
      wrap.appendChild(volUI);
      const btnEl = volUI.querySelector('button'), range = volUI.querySelector('input');
      volUI.addEventListener('pointerdown', e => { lastPointer = e.pointerType; e.stopPropagation(); });
      btnEl.addEventListener('click', () => {
        unlockAudio();
        // on touch screens the first tap only unfolds the slider
        if (lastPointer === 'touch' && !volUI.classList.contains('vt-open')) { volUI.classList.add('vt-open'); return; }
        Sfx.muted = !Sfx.muted;
        if (!Sfx.muted && Sfx.volume < 0.05) Sfx.volume = 0.5;
        Sfx.applyVolume();
        syncVolumeUI();
        persist();
        btnEl.blur();
      });
      range.addEventListener('input', () => {
        unlockAudio();
        Sfx.volume = range.value / 100;
        Sfx.muted = Sfx.volume === 0;
        Sfx.applyVolume();
        syncVolumeUI();
      });
      // hand the keyboard back to the game once the slider is let go
      range.addEventListener('change', () => { persist(); range.blur(); });
      on(window, 'pointerdown', e => { if (volUI && !volUI.contains(e.target)) volUI.classList.remove('vt-open'); });
      syncVolumeUI();
    }
    function syncVolumeUI() {
      if (!volUI) return;
      const v = Sfx.muted ? 0 : Sfx.volume;
      volUI.dataset.level = v === 0 ? '0' : v < 0.5 ? '1' : '2';
      const range = volUI.querySelector('input');
      if (document.activeElement !== range) range.value = Math.round(Sfx.muted ? 0 : Sfx.volume * 100);
      volUI.classList.toggle('vt-vol-hide', touchMode && engaged());
    }

    function syncTouchUI() {
      syncVolumeUI();
      if (touchMode) buildTouchUI();
      if (!touchUI) return;
      const show = touchMode && engaged();
      touchUI.classList.toggle('vt-show', show);
      if (!show) {
        touchPointers.clear();
        const inp = inputs[localPid()];
        inp.padX = inp.padY = 0;
        inp.padAim = null;
      }
      resetSticks();
    }

    function setTouchMode(on) {
      if (on === touchMode || demo || !overlay) return;
      touchMode = on;
      if (on) inputs[localPid()].aimMode = 'angle';
      updateOverlay();
    }

    const isFullscreen = () => !!wrap && wrap.classList.contains('vt-fs');
    function fsButton() { return btn('fullscreen', isFullscreen() ? 'Exit fullscreen' : 'Play fullscreen'); }

    function setFullscreen(onFs) {
      if (!wrap) return;
      wrap.classList.toggle('vt-fs', onFs);
      document.documentElement.classList.toggle('vt-noscroll', onFs);
      if (onFs) {
        const req = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
        if (req) {
          Promise.resolve(req.call(wrap)).then(() => {
            nativeFs = true;
            if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => { /* not supported */ });
          }).catch(() => { /* e.g. iPhone: CSS fullscreen only */ });
        }
      } else if (nativeFs) {
        nativeFs = false;
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if ((document.fullscreenElement || document.webkitFullscreenElement) && exit) Promise.resolve(exit.call(document)).catch(() => { /* ignore */ });
      }
      updateOverlay();
      setTimeout(resetSticks, 300);
    }

    function act(a) {
      unlockAudio();
      const guest = role === 'guest', host = role === 'host';
      switch (a) {
        case 'solo': save.checkpoint = 1; persist(); startCampaign('solo', 1); break;
        case 'solo-continue': startCampaign('solo', save.checkpoint || 1); break;
        case 'view-local': case 'view-online': case 'view-board':
          ui.view = a.slice(5); ui.notice = ''; ui.error = '';
          if (ui.view === 'board') loadBoard(ui.boardMode); else updateOverlay();
          break;
        case 'back': ui.view = 'main'; ui.error = ''; updateOverlay(); break;
        case 'coop-start': case 'lobby-coop': startCampaign('coop', 1); break;
        case 'coop-continue': case 'lobby-coop-continue': startCampaign('coop', save.coopCheckpoint || 1); break;
        case 'vs-start': case 'lobby-vs': case 'rematch': startVersus(); break;
        case 'lb-mode-coop': case 'lb-mode-coop-cont': case 'lb-mode-versus':
          if (host) { lobby.mode = a.slice(8); updateOverlay(); }
          break;
        case 'lb-start': {
          if (!host) break;
          const count = lobby.slots.filter(Boolean).length;
          if (count < 2 || lobby.slots.some((on, pid) => on && !lobby.ready[pid])) break;
          if (lobby.mode === 'versus') startVersus();
          else startCampaign('coop', lobby.mode === 'coop-cont' ? save.coopCheckpoint || 1 : 1);
          break;
        }
        case 'lb-ready':
          if (guest && ui.lb && myPid > 0) {
            const v = ui.lb[1 + myPid] !== 2;
            ui.lb = ui.lb.slice();
            ui.lb[1 + myPid] = v ? 2 : 1;        // show it at once; the host confirms
            Net.send({ t: 'rdy', v: v ? 1 : 0, q: ++readySeq });
            updateOverlay();
          }
          break;
        case 'playground': startPlayground(); break;
        case 'host':
          ui.view = 'host'; ui.code = ''; ui.error = ''; ui.net = 'creating';
          updateOverlay();
          Net.host().catch(e => onNetStatus('error', e.message));
          break;
        case 'join-view': ui.view = 'join'; ui.code = ''; ui.error = ''; ui.net = ''; updateOverlay(); break;
        case 'join':
          if (ui.code.length !== 5) { ui.error = 'The code has 5 characters.'; updateOverlay(); break; }
          ui.net = 'connecting'; ui.error = '';
          updateOverlay();
          Net.join(ui.code).catch(e => onNetStatus('error', e.message));
          break;
        case 'net-cancel': Net.close(); ui.net = ''; ui.code = ''; ui.error = ''; ui.view = 'online'; updateOverlay(); break;
        case 'leave': leaveOnline(''); break;
        case 'resume': if (guest) Net.send({ t: 'cmd', c: 'resume' }); else setState(prevState); break;
        case 'quit': if (guest) leaveOnline(''); else if (host) setState('lobby'); else toMenu(); break;
        case 'retry': startCampaign(mode, checkpointFor(mode)); break;
        case 'menu': toMenu(); break;
        case 'lobby': setState('lobby'); break;
        case 'endless': loadMission(CAMPAIGN_LENGTH + 1); setState('intro'); break;
        case 'finish': ui.finished = true; setState('over'); break;
        case 'submit': if (!ui.submitting) submitScore(); break;
        case 'board-solo': loadBoard('solo'); break;
        case 'board-coop': loadBoard('coop'); break;
        case 'fullscreen': setFullscreen(!isFullscreen()); break;
      }
    }

    if (overlay) {
      overlay.addEventListener('click', e => {
        const b = e.target.closest('button[data-act]');
        if (b) act(b.dataset.act);
      });
      overlay.addEventListener('input', e => {
        const f = e.target.dataset && e.target.dataset.field;
        if (f === 'name') ui.name = e.target.value;
        if (f === 'code') {
          ui.code = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
          e.target.value = ui.code;
        }
      });
      overlay.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        const f = e.target.dataset && e.target.dataset.field;
        if (f === 'name') act('submit');
        if (f === 'code') act('join');
      });
    }

    // ---------------- input ----------------
    function pause() {
      if (state === 'play' || state === 'intro' || state === 'dead' || state === 'clear' || state === 'roundEnd') {
        prevState = state;
        setState('paused');
      }
    }
    function togglePause() {
      if (role === 'guest') { Net.send({ t: 'cmd', c: state === 'paused' ? 'resume' : 'pause' }); return; }
      if (state === 'paused') setState(prevState); else pause();
    }
    const engaged = () => ['play', 'intro', 'dead', 'clear', 'roundEnd'].includes(state);

    const PRIMARY = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
    const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

    function keyHandler(down) {
      return e => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        const code = e.code;
        if (code === 'Tab' && !demo && state !== 'menu' && state !== 'lobby') {
          showBoard = down;
          e.preventDefault();
          return;
        }
        const two = local2P();
        const me = inputs[localPid()];
        if (PRIMARY[code]) {
          const was = me[PRIMARY[code]];
          me[PRIMARY[code]] = down;
          if (role === 'guest' && was !== down) sendInputNow();
          return;
        }
        if (ARROWS[code]) {
          const target = two ? inputs[1] : me, was = target[ARROWS[code]];
          target[ARROWS[code]] = down;
          if (role === 'guest' && was !== down) sendInputNow();
          if (engaged()) e.preventDefault();
          return;
        }
        if (two) {
          const p2 = inputs[1];
          if (code === 'Comma' || code === 'Numpad4') { p2.turnL = down; return; }
          if (code === 'Period' || code === 'Numpad6') { p2.turnR = down; return; }
          if (code === 'Enter' || code === 'NumpadEnter' || code === 'Slash' || code === 'Minus' || code === 'Numpad0') {
            if (down && !e.repeat && state === 'play') pressFire(1);
            e.preventDefault();
            return;
          }
          if (code === 'ShiftRight' || code === 'NumpadDecimal') {
            if (down && !e.repeat && state === 'play') pressMine(1);
            return;
          }
        }
        if (code === 'Space' && engaged()) {
          e.preventDefault();
          if (down && !e.repeat && state === 'play') pressMine(localPid());
          return;
        }
        if (!down) return;
        if ((testMode || mode === 'playground') && role !== 'guest' && state === 'play' && (/^Digit[0-9]$/.test(code) || code === 'KeyR')) {
          const n = code === 'KeyR' ? -1 : +code.slice(5), p = players[0];
          if (n >= 1 && n <= POWERUP_KEYS.length && p && p.alive) givePowerup(p, POWERUP_KEYS[n - 1]);
          else if (n === -1 && mode === 'playground') for (const pad of pads) { pad.on = true; pad.age = 0; }
          else if (n === -1) spawnItem();
          else if (n === 0 && p) { p.weapon = null; p.shots = 0; p.shield = false; p.turboT = 0; p.ammoT = 0; }
          return;
        }
        if (code === 'KeyP' || code === 'Escape') {
          if (state === 'paused' || engaged()) { e.preventDefault(); togglePause(); }
        } else if (code === 'KeyM' && state !== 'menu') {
          Sfx.muted = !Sfx.muted;
          Sfx.applyVolume();
          syncVolumeUI();
          persist();
        }
      };
    }

    function mousePos(e) {
      const r = canvas.getBoundingClientRect();
      const i = inputs[localPid()];
      i.mx = (e.clientX - r.left) / r.width * W;
      i.my = (e.clientY - r.top) / r.height * H;
      i.aimMode = 'mouse';
    }

    function pollPads() {
      if (!navigator.getGamepads) return;
      const pads = Array.from(navigator.getGamepads()).filter(Boolean);
      const assign = local2P() ? [[pads[0], 1], [pads[1], 0]] : [[pads[0], localPid()]];
      assign.forEach(([pad, pid], slot) => {
        if (!pad) return;
        const i = inputs[pid], prev = padPrev[slot];
        const dz = v => (Math.abs(v) < 0.25 ? 0 : v);
        const pressed = k => !!(pad.buttons[k] && pad.buttons[k].pressed);
        i.padX = dz(pad.axes[0] || 0) + (pressed(15) ? 1 : 0) - (pressed(14) ? 1 : 0);
        i.padY = dz(pad.axes[1] || 0) + (pressed(13) ? 1 : 0) - (pressed(12) ? 1 : 0);
        const ax = pad.axes[2] || 0, ay = pad.axes[3] || 0;
        if (hypot(ax, ay) > 0.45) { i.padAim = Math.atan2(ay, ax); i.aimMode = 'angle'; } else i.padAim = null;
        const fireBtn = pressed(7) || pressed(5), mineBtn = pressed(6) || pressed(4) || pressed(0), startBtn = pressed(9);
        if (fireBtn && !prev.fire && state === 'play') pressFire(pid);
        if (mineBtn && !prev.mine && state === 'play') pressMine(pid);
        if (startBtn && !prev.start && (engaged() || state === 'paused')) togglePause();
        prev.fire = fireBtn; prev.mine = mineBtn; prev.start = startBtn;
      });
    }

    const listeners = [];
    function on(target, type, fn, o) { target.addEventListener(type, fn, o); listeners.push([target, type, fn, o]); }

    if (!demo) {
      Net.onData = onNetData;
      Net.onStatus = onNetStatus;
      // a guest gets the lowest free slot, but only while the host is in the lobby
      Net.onJoin = () => {
        if (role !== 'host' || state !== 'lobby') return -1;
        for (let pid = 1; pid < MAX_PLAYERS; pid++) if (!lobby.slots[pid]) return pid;
        return -1;
      };
      on(window, 'keydown', keyHandler(true));
      on(window, 'keyup', keyHandler(false));
      on(window, 'blur', () => {
        resetInputs();
        showBoard = false;
        if (role === 'local') pause();
      });
      on(document, 'visibilitychange', () => { if (document.hidden && role === 'local') pause(); });
      on(canvas, 'mousemove', e => { mousePos(e); inputs[localPid()].mouseIn = true; });
      on(canvas, 'mouseleave', () => { inputs[localPid()].mouseIn = false; });
      on(canvas, 'mousedown', e => {
        mousePos(e);
        unlockAudio();
        if (state === 'intro' && e.button === 0 && role !== 'guest') { setState('play'); return; }
        if (state === 'clear' && e.button === 0 && role !== 'guest' && stateT > 1.5) { stateT = CLEAR_TIME; return; }
        if (state !== 'play') return;
        if (e.button === 0) pressFire(localPid());
        if (e.button === 2) pressMine(localPid());
        e.preventDefault();
      });
      on(canvas, 'contextmenu', e => e.preventDefault());
      on(window, 'beforeunload', () => Net.close());
      on(window, 'pagehide', () => Net.close());
      // switch between touch and mouse layouts depending on what is actually used
      on(window, 'pointerdown', e => { if (e.pointerType === 'touch') setTouchMode(true); }, true);
      on(window, 'pointermove', e => {
        if (e.pointerType === 'mouse' && (Math.abs(e.movementX) + Math.abs(e.movementY)) > 2 && wrap && wrap.contains(e.target)) setTouchMode(false);
      });
      on(window, 'resize', () => resetSticks());
      const onFsChange = () => {
        if (!(document.fullscreenElement || document.webkitFullscreenElement) && nativeFs) {
          nativeFs = false;
          if (isFullscreen()) setFullscreen(false);
        }
      };
      on(document, 'fullscreenchange', onFsChange);
      on(document, 'webkitfullscreenchange', onFsChange);
    } else if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; });
      io.observe(canvas);
    }

    // ---------------- main loop ----------------
    let last = performance.now(), acc = 0, ticker = null;
    function frame(now) {
      rafId = requestAnimationFrame(frame);
      if (step(now)) render();
    }

    // One step of the game (and of the online traffic); false if nothing ran.
    function step(now) {
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
      last = now;
      if (!running || !visible) return false;
      if (!demo) pollPads();
      if (role === 'guest') {
        guestUpdate(dt);
        inputSendT -= dt;
        if (inputSendT <= 0) { inputSendT = SNAP_RATE; sendInput(); }
      } else {
        acc += dt;
        let steps = 0;
        while (acc >= STEP && steps < 8) { update(STEP); acc -= STEP; steps++; }
        if (steps === 8) acc = 0;
        if (role === 'host') {
          snapT -= dt;
          // answer a guest's shot or mine in this frame instead of at the next regular snapshot
          if (snapT <= 0 || (netUrgent && steps > 0)) { snapT = SNAP_RATE; netUrgent = false; Net.send(snapshot()); }
        }
      }
      return true;
    }

    // Browsers stop animation frames in background tabs. Online that would freeze the game for
    // everyone, so a worker timer (which keeps running there) steps the game whenever frames stall.
    function startTicker() {
      if (ticker || demo || !window.Worker || !window.Blob) return;
      try {
        const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 16);'], { type: 'text/javascript' }));
        ticker = new Worker(url);
        URL.revokeObjectURL(url);
        ticker.onmessage = () => {
          const now = performance.now();
          if (role !== 'local' && now - last > 100) step(now);
        };
      } catch (e) { ticker = null; }
    }
    function stopTicker() {
      if (ticker) ticker.terminate();
      ticker = null;
    }

    buildVolumeUI();
    buildSizer();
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
        if (!demo) { Net.close(); stopTicker(); Sfx.musicOff(true); }
        if (volUI) volUI.remove();
        if (sizeObs) sizeObs.disconnect();
      },
      // debugging / testing helpers
      get state() { return state; },
      get mission() { return mission; },
      get score() { return score; },
      get tanks() { return tanks; },
      get item() { return item; },
      get pads() { return pads; },
      get sfx() { return Sfx; },
      get net() { return Net; },
      get netClock() { return { clockOff, lastSnapQ, INTERP_MS }; },
      guestTick(dt) { if (role === 'guest') guestUpdate(dt); },
      buddyTest(pid = 0) { return players[pid] && spawnBuddy(players[pid]); },
      get mode() { return mode; },
      tile(x, y) { return ['empty', 'wall', 'crate', 'lava'][tileAtPx(x, y)]; },
      get bullets() { return bullets; },
      get mines() { return mines; },
      get ghostMines() { return ghostMines; },
      get role() { return role; },
      get lobby() { return lobby; },
      get myPid() { return myPid; },
      get arena() { return [arenaName, COLS, ROWS]; },
      get activePids() { return activePids; },
      give(key, pid = 0) { if (players[pid]) givePowerup(players[pid], key); },
      spawnItem(key) { return spawnItem(key); },
      warp(n) { lives = 3; loadMission(n); setState('intro'); },
      start(m) { if (m === 'versus') startVersus(); else startCampaign(m || 'solo', 1); },
      simulate(seconds) {
        for (let i = 0; i < seconds / STEP; i++) update(STEP);
        return { state, mission, score, wins: vs.wins.slice(), alive: tanks.filter(t => t.alive).map(t => t.type), shells: bullets.length, mines: mines.length };
      },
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

  window.VenusTanks = { create, drawIcon, TYPES, ENEMY_KEYS, MAPS, VS_MAPS, ARENAS };
})();
