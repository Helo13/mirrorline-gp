/* MIRRORLINE GP — Configuration, Constants, Palette, Roster & Deterministic RNG */
(function (global) {
  'use strict';

  const MLGP = (global.MLGP = global.MLGP || {});

  // Deterministic PRNG (Mulberry32)
  function createRng(seed) {
    let a = (seed >>> 0) || 1;
    return function rand() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  MLGP.createRng = createRng;
  MLGP.hashSeed = hashSeed;

  MLGP.CONFIG = {
    TITLE: 'MIRRORLINE GP',
    TOTAL_LAPS: 3,
    TOTAL_KARTS: 8,
    PLAYER_START_SLOT: 3, // 0-indexed => 4th place on grid
    ITEM_ROWS: 4,
    ITEMS_PER_ROW: 3,
    TOTAL_ITEM_BOXES: 12,
    FLIPS_PER_LAP: 2, // Mirror Gate at 50% + Finish Line at 100%

    // Track sizing (world pixels)
    WORLD_W: 3800,
    WORLD_H: 2600,
    TRACK_HALF_WIDTH: 142,
    SHOULDER_WIDTH: 24,
    WALL_MARGIN: 245, // soft outer barrier distance from centerline
    TRACK_SAMPLES: 520,

    // Countdown & timing
    COUNTDOWN_SECONDS: 3.3,
    FIXED_DT: 1 / 60,
    MAX_DT: 0.05,

    // Kart physics
    KART_RADIUS: 22,
    MAX_SPEED: 545,          // ~180 km/h on HUD
    ACCEL: 410,
    BRAKE_DECEL: 560,
    COAST_DRAG: 155,
    REVERSE_MAX: 185,
    STEER_RATE: 2.55,
    GRIP_NORMAL: 8.6,
    GRIP_DRIFT: 3.45,
    DRIFT_TURN_MULT: 1.24,
    OFFTRACK_SPEED_MULT: 0.56,
    OFFTRACK_DRAG: 490,
    BOOST_SPEED_MULT: 1.46,
    BOOST_ACCEL_MULT: 2.0,
    BOOST_DURATION: 1.6,
    MINITURBO_LVL1_TIME: 0.72,
    MINITURBO_LVL2_TIME: 1.45,
    MINITURBO_LVL1_DUR: 0.55,
    MINITURBO_LVL2_DUR: 1.05,
    MINITURBO_SPEED_MULT: 1.26,

    // Items
    ITEM_BOX_RADIUS: 26,
    ITEM_RESPAWN_TIME: 4.5,
    ITEM_ROULETTE_TIME: 0.55,
    SHIELD_DURATION: 8.5,
    OIL_RADIUS: 26,
    OIL_LIFETIME: 24.0,
    OIL_SPIN_DURATION: 1.08,
    MAX_OIL_SLICKS: 18,
    SWAP_COOLDOWN_INVULN: 0.4,

    // Mirror Gate flip transition
    FLIP_FLASH_DURATION: 0.68,
    FLIP_ANIM_DURATION: 0.48,
    MIRROR_GATE_S: 0.5, // exact half-lap fraction

    // Camera
    CAM_BASE_ZOOM: 0.96,
    CAM_FAST_ZOOM: 0.85,
    CAM_BOOST_ZOOM: 0.80,
    CAM_LOOKAHEAD: 0.24,
    CAM_SMOOTH: 6.8,

    // Particles & skids
    MAX_SKIDS: 1200,
    MAX_PARTICLES: 460,
    MAX_CALLOUTS: 16,

    // Speed display scale
    SPEED_TO_KMH: 0.34,
  };

  // Vibrant sunlit arcade palette with violet/magenta mirror identity
  MLGP.PALETTE = {
    grassBase: '#3f8f4e',
    grassStripe: '#479b57',
    grassDark: '#2e6f3b',
    sand: '#e3cc98',
    waterDeep: '#2176a6',
    waterShallow: '#39a0c8',
    waterFoam: 'rgba(235, 250, 255, 0.55)',
    asphalt: '#323743',
    asphaltAlt: '#383e4c',
    asphaltMirror: '#34304b',
    asphaltGroove: 'rgba(20, 22, 30, 0.32)',
    asphaltLine: 'rgba(255, 255, 255, 0.28)',
    curbRed: '#e8414d',
    curbWhite: '#f7f8fc',
    curbPurple: '#9b4dff',
    curbCyan: '#35e0f2',
    mirrorCore: '#e8a2ff',
    mirrorGlow: '#b14cff',
    mirrorEdge: '#ff3bd4',
    mirrorCyan: '#39f0ff',
    barrierLight: '#eef2f9',
    barrierDark: '#4a5266',
    shadow: 'rgba(10, 14, 24, 0.34)',
    skidDark: 'rgba(16, 18, 24, 0.42)',
    skidPurple: 'rgba(176, 76, 255, 0.36)',
  };

  // Item catalog & position-weighted distribution (index 0 = 1st place ... 7 = 8th place)
  MLGP.ITEMS = {
    BOOST: {
      id: 'BOOST',
      label: 'BOOST',
      short: 'BST',
      color: '#ff9524',
      glow: '#ffdd4d',
      desc: 'Speed burst',
    },
    SHIELD: {
      id: 'SHIELD',
      label: 'SHIELD',
      short: 'SHD',
      color: '#34d8ff',
      glow: '#9bf3ff',
      desc: 'Blocks 1 hit',
    },
    OIL: {
      id: 'OIL',
      label: 'OIL',
      short: 'OIL',
      color: '#5a3b7d',
      glow: '#c06bff',
      desc: 'Spin slick',
    },
    SWAP: {
      id: 'SWAP',
      label: 'SWAP',
      short: 'SWP',
      color: '#f242c9',
      glow: '#ff9ef0',
      desc: 'Trade ahead',
    },
  };

  // [BOOST, SHIELD, OIL, SWAP] weights by race rank (1..8)
  MLGP.ITEM_WEIGHTS = [
    [10, 40, 50, 0],  // 1st
    [22, 34, 34, 10], // 2nd
    [32, 26, 24, 18], // 3rd
    [38, 22, 18, 22], // 4th
    [42, 18, 12, 28], // 5th
    [44, 15, 8,  33], // 6th
    [46, 12, 4,  38], // 7th
    [48, 10, 0,  42], // 8th
  ];

  MLGP.pickWeightedItem = function pickWeightedItem(rank, rng) {
    const idx = Math.max(0, Math.min(7, rank - 1));
    const w = MLGP.ITEM_WEIGHTS[idx];
    const keys = ['BOOST', 'SHIELD', 'OIL', 'SWAP'];
    const total = w[0] + w[1] + w[2] + w[3];
    let r = (rng ? rng() : Math.random()) * total;
    for (let i = 0; i < 4; i++) {
      r -= w[i];
      if (r <= 0) return keys[i];
    }
    return 'BOOST';
  };

  // 8 original racers (player takes slot index 3 => starts 4th)
  MLGP.ROSTER = [
    { name: 'VEXA',   number: '01', body: '#ff3b5c', accent: '#ffe14d', helmet: '#ffffff', visor: '#1e2840', skill: 1.015, aggro: 0.80, lane: -0.25 },
    { name: 'KOBALT', number: '07', body: '#2c8cff', accent: '#6ef2ff', helmet: '#e8f7ff', visor: '#172a4a', skill: 1.005, aggro: 0.65, lane:  0.22 },
    { name: 'SOLARA', number: '12', body: '#ff901c', accent: '#fff1a6', helmet: '#fff7e8', visor: '#3d2214', skill: 0.996, aggro: 0.72, lane: -0.10 },
    { name: 'YOU',    number: '44', body: '#19e2c4', accent: '#b94dff', helmet: '#ffffff', visor: '#20153d', skill: 1.000, aggro: 0.00, lane:  0.00, isPlayer: true },
    { name: 'NYX',    number: '19', body: '#9b4dff', accent: '#ff52d9', helmet: '#f4e6ff', visor: '#1a0f33', skill: 0.986, aggro: 0.85, lane:  0.30 },
    { name: 'MOSS',   number: '23', body: '#4ad64f', accent: '#d8ff72', helmet: '#f2ffe8', visor: '#1d361d', skill: 0.976, aggro: 0.52, lane: -0.32 },
    { name: 'BRASS',  number: '58', body: '#e5b93c', accent: '#363b47', helmet: '#fff4d4', visor: '#2b2416', skill: 0.965, aggro: 0.78, lane:  0.14 },
    { name: 'CHILL',  number: '88', body: '#e8eef7', accent: '#ff4f8b', helmet: '#ffedf3', visor: '#1e2c44', skill: 0.952, aggro: 0.60, lane: -0.18 },
  ];

  MLGP.formatTime = function formatTime(sec) {
    const s = Math.max(0, sec);
    const mins = Math.floor(s / 60);
    const rem = s - mins * 60;
    const whole = Math.floor(rem);
    const ms = Math.floor((rem - whole) * 100);
    return (
      String(mins).padStart(1, '0') + ':' +
      String(whole).padStart(2, '0') + '.' +
      String(ms).padStart(2, '0')
    );
  };

  MLGP.ordinal = function ordinal(n) {
    if (n === 1) return '1st';
    if (n === 2) return '2nd';
    if (n === 3) return '3rd';
    return n + 'th';
  };
})(window);
