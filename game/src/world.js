/* MIRRORLINE GP — Simulation World, Kart Physics, Drift, Items, AI & Mirror Gate Logic */
(function (global) {
  'use strict';

  const MLGP = global.MLGP;
  const CFG = MLGP.CONFIG;

  function normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function createWorld(track, sound, seed) {
    const world = {
      track,
      sound: sound || null,
      rng: MLGP.createRng(seed || 1),
      phase: 'menu', // 'menu' | 'countdown' | 'racing' | 'paused' | 'finish' | 'cover'
      prevPhase: 'racing',
      time: 0,
      raceTime: 0,
      countdown: CFG.COUNTDOWN_SECONDS,
      lastCountdownInt: 4,

      // Mirror state (player-centric world mirror)
      mirrored: false,
      mirrorTarget: 0,  // 0 = normal, 1 = mirrored
      mirrorFactor: 0,  // smoothly animated 0..1 for canvas scaleX & minimap flip
      flipFlash: 0,     // 1..0 bright purple/white flash burst
      flipSeamT: 0,     // 0..1 sweep position of glowing purple seam
      flipCount: 0,     // total player flips triggered this race
      flipBannerText: '',
      flipBannerTimer: 0,
      flipBannerColor: '#d070ff',

      // Entities
      karts: [],
      player: null,
      itemBoxes: [],
      oils: [],
      skids: [],
      particles: [],
      callouts: [],
      swapBeams: [],

      // Camera & juice
      cam: { x: track.startLine.x, y: track.startLine.y, zoom: CFG.CAM_BASE_ZOOM, shake: 0 },
      wrongWay: false,
      shotMode: null,
      shotFocus: null,
      showTitleBanner: false,

      // Menu demo preview flag
      demoMode: false,

      // Race results
      results: [],
    };

    resetRace(world, seed || 1, 'menu');
    return world;
  }

  function createKart(rosterEntry, slotIndex, track) {
    const row = Math.floor(slotIndex / 2);
    const col = slotIndex % 2;
    const gs = track.totalLen - (72 + row * 72);
    const lat = col === 0 ? -48 : 48;
    const pos = track.pointOnTrack(gs, lat);
    const near = track.closestPoint(pos.x, pos.y);

    return {
      id: slotIndex,
      name: rosterEntry.name,
      number: rosterEntry.number,
      body: rosterEntry.body,
      accent: rosterEntry.accent,
      helmet: rosterEntry.helmet,
      visor: rosterEntry.visor,
      isPlayer: !!rosterEntry.isPlayer,
      skill: rosterEntry.skill,
      aggro: rosterEntry.aggro,
      preferredLane: rosterEntry.lane * (CFG.TRACK_HALF_WIDTH - 48),

      // Transform & velocity
      x: pos.x,
      y: pos.y,
      angle: pos.angle,
      vx: 0,
      vy: 0,
      speed: 0,
      steerVisual: 0,
      hopZ: 0,
      hopVz: 0,
      wheelSpin: 0,

      // Drift & offtrack
      drifting: false,
      driftDir: 0,
      driftTime: 0,
      driftSparkLevel: 0,
      offtrack: false,

      // Status effects
      boostTimer: 0,
      boostPower: CFG.BOOST_SPEED_MULT,
      shieldTimer: 0,
      spinTimer: 0,
      spinAngle: 0,
      invulnTimer: 0,
      mirrorFlips: 0,
      isMirrored: false, // per-kart mirror sector flag

      // Item slot
      item: null,
      itemRoulette: 0,
      itemCooldown: 0,
      pendingItem: null,
      aiItemDelay: 0.9,
      aiLaneTimer: 0,
      aiLaneTarget: rosterEntry.lane * (CFG.TRACK_HALF_WIDTH - 52),
      aiBrake: false,

      // Race progress
      trackIndex: near.index,
      s: near.s,
      lastS: near.s,
      lateral: near.lateral,
      lap: 1,
      halfCheckpoint: false,
      progress: -((72 + row * 72)), // negative before start line so rank starts accurately
      rank: slotIndex + 1,
      finished: false,
      finishTime: 0,
      lapStartTime: 0,
      bestLapTime: Infinity,
      lastLapTime: 0,
      prevSkidL: null,
      prevSkidR: null,
    };
  }

  function resetRace(world, seed, targetPhase) {
    world.rng = MLGP.createRng(seed || 1);
    world.phase = targetPhase || 'countdown';
    world.raceTime = 0;
    world.countdown = CFG.COUNTDOWN_SECONDS;
    world.lastCountdownInt = 4;
    world.mirrored = false;
    world.mirrorTarget = 0;
    world.mirrorFactor = 0;
    world.flipFlash = 0;
    world.flipSeamT = 0;
    world.flipCount = 0;
    world.flipBannerText = '';
    world.flipBannerTimer = 0;
    world.wrongWay = false;
    world.shotMode = null;
    world.shotFocus = null;
    world.showTitleBanner = false;
    world.demoMode = targetPhase === 'menu';
    world.results = [];

    world.oils = [];
    world.skids = [];
    world.particles = [];
    world.callouts = [];
    world.swapBeams = [];

    world.karts = MLGP.ROSTER.map((entry, idx) => createKart(entry, idx, world.track));
    world.player = world.karts.find((k) => k.isPlayer) || world.karts[0];

    world.itemBoxes = world.track.itemSpawns.map((sp) => ({
      id: sp.id,
      row: sp.row,
      col: sp.col,
      s: sp.s,
      lateral: sp.lateral,
      x: sp.x,
      y: sp.y,
      active: true,
      respawnTimer: 0,
      phase: (sp.id * 0.63) % (Math.PI * 2),
    }));

    // Frame camera on player & starting grid
    const p = world.player;
    world.cam.x = p.x + Math.cos(p.angle) * 85;
    world.cam.y = p.y + Math.sin(p.angle) * 85;
    world.cam.zoom = targetPhase === 'menu' ? 0.80 : CFG.CAM_BASE_ZOOM;
    world.cam.shake = 0;

    if (world.sound) {
      world.sound.mirrored = false;
      world.sound.setMusicFast(false);
    }

    updateRanks(world);
  }

  function addParticle(world, x, y, vx, vy, size, life, color, kind) {
    if (world.particles.length >= CFG.MAX_PARTICLES) {
      world.particles.shift();
    }
    world.particles.push({ x, y, vx, vy, size, maxLife: life, life, color, kind: kind || 'dot' });
  }

  function addSkid(world, x1, y1, x2, y2, color, width) {
    if (Math.hypot(x2 - x1, y2 - y1) > 48) return;
    if (world.skids.length >= CFG.MAX_SKIDS) {
      world.skids.shift();
    }
    world.skids.push({ x1, y1, x2, y2, color: color || MLGP.PALETTE.skidDark, width: width || 5.2, alpha: 1 });
  }

  function addCallout(world, x, y, text, color, life) {
    if (world.callouts.length >= CFG.MAX_CALLOUTS) world.callouts.shift();
    world.callouts.push({ x, y, text, color: color || '#ffffff', life: life || 1.05, maxLife: life || 1.05 });
  }

  function triggerBanner(world, text, color, duration) {
    world.flipBannerText = text;
    world.flipBannerColor = color || '#e394ff';
    world.flipBannerTimer = duration || 1.55;
  }

  function spawnConfettiBurst(world, x, y, count) {
    const colors = ['#ff4f7b', '#ffe14d', '#39f0ff', '#b94dff', '#58ff8a', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const a = world.rng() * Math.PI * 2;
      const spd = 110 + world.rng() * 260;
      addParticle(
        world,
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd - 40,
        5 + world.rng() * 5,
        0.9 + world.rng() * 0.9,
        colors[Math.floor(world.rng() * colors.length)],
        'confetti'
      );
    }
  }

  function spawnMirrorShards(world, x, y, count) {
    const cols = ['#e8a2ff', '#b14cff', '#39f0ff', '#ff3bd4', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const a = world.rng() * Math.PI * 2;
      const spd = 90 + world.rng() * 260;
      addParticle(
        world,
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        4 + world.rng() * 5,
        0.45 + world.rng() * 0.45,
        cols[i % cols.length],
        'shard'
      );
    }
  }

  function triggerMirrorFlip(world, toMirrored, kart) {
    world.mirrored = !!toMirrored;
    world.mirrorTarget = world.mirrored ? 1 : 0;
    world.flipFlash = 1.0;
    world.flipSeamT = 0.0;
    world.flipCount++;
    world.cam.shake = Math.max(world.cam.shake, 10);
    spawnMirrorShards(world, kart.x, kart.y, 28);
    if (world.mirrored) {
      triggerBanner(world, 'MIRROR FLIP!', '#d978ff', 1.6);
      addCallout(world, kart.x, kart.y - 36, 'MIRRORED!', '#e49aff', 1.15);
    } else {
      triggerBanner(world, 'WORLD RESTORED', '#44f0ff', 1.35);
      addCallout(world, kart.x, kart.y - 36, 'UNFLIPPED!', '#5cf4ff', 1.05);
    }
    if (world.sound && !world.demoMode) {
      world.sound.mirrorFlip(world.mirrored);
    }
  }

  function grantItem(world, kart) {
    if (kart.item || kart.itemRoulette > 0) return;
    const itemKey = MLGP.pickWeightedItem(kart.rank, world.rng);
    if (kart.isPlayer && !world.demoMode) {
      kart.pendingItem = itemKey;
      kart.itemRoulette = CFG.ITEM_ROULETTE_TIME;
      if (world.sound) world.sound.itemPickup();
    } else {
      kart.item = itemKey;
      kart.aiItemDelay = 0.65 + world.rng() * 1.65;
    }
  }

  function useItem(world, kart) {
    if (kart.itemRoulette > 0 || !kart.item || kart.finished || kart.spinTimer > 0) return false;
    const id = kart.item;
    kart.item = null;

    if (id === 'BOOST') {
      kart.boostTimer = Math.max(kart.boostTimer, CFG.BOOST_DURATION);
      kart.boostPower = CFG.BOOST_SPEED_MULT;
      kart.hopVz = 105;
      addCallout(world, kart.x, kart.y - 30, 'BOOST!', '#ffbb3b', 0.9);
      if (kart.isPlayer) world.cam.shake = Math.max(world.cam.shake, 5);
      if (kart.isPlayer && world.sound && !world.demoMode) world.sound.boost();
      return true;
    }

    if (id === 'SHIELD') {
      kart.shieldTimer = CFG.SHIELD_DURATION;
      addCallout(world, kart.x, kart.y - 30, 'SHIELD!', '#55eeff', 0.9);
      if (kart.isPlayer && world.sound && !world.demoMode) world.sound.shield();
      return true;
    }

    if (id === 'OIL') {
      const bx = kart.x - Math.cos(kart.angle) * 42;
      const by = kart.y - Math.sin(kart.angle) * 42;
      if (world.oils.length >= CFG.MAX_OIL_SLICKS) world.oils.shift();
      world.oils.push({
        x: bx,
        y: by,
        ownerId: kart.id,
        grace: 0.75,
        life: CFG.OIL_LIFETIME,
        radius: CFG.OIL_RADIUS,
        seed: world.rng() * 100,
      });
      addCallout(world, kart.x, kart.y - 30, 'OIL!', '#c87cff', 0.75);
      if (kart.isPlayer && world.sound && !world.demoMode) world.sound.oilDrop();
      return true;
    }

    if (id === 'SWAP') {
      // Find the kart immediately ahead in race standings
      const target = world.karts.find((o) => o.rank === kart.rank - 1 && !o.finished);
      if (!target) {
        // If already 1st, grant a snappy pulse boost so SWAP is never wasted
        kart.boostTimer = Math.max(kart.boostTimer, 0.75);
        kart.boostPower = 1.3;
        addCallout(world, kart.x, kart.y - 30, 'SURGE!', '#ff7cf0', 0.9);
        if (kart.isPlayer && world.sound && !world.demoMode) world.sound.boost();
        return true;
      }

      world.swapBeams.push({
        x1: kart.x, y1: kart.y,
        x2: target.x, y2: target.y,
        life: 0.65, maxLife: 0.65,
      });

      if (target.shieldTimer > 0) {
        // Shield blocks the SWAP!
        target.shieldTimer = 0;
        spawnMirrorShards(world, target.x, target.y, 16);
        addCallout(world, target.x, target.y - 32, 'BLOCKED!', '#55eeff', 1.0);
        addCallout(world, kart.x, kart.y - 32, 'SHIELDED!', '#ff7cf0', 0.95);
        if ((kart.isPlayer || target.isPlayer) && world.sound && !world.demoMode) {
          world.sound.shieldBreak();
        }
        return true;
      }

      // Trade exact positions, progress, lap, checkpoint & mirror state
      const fields = ['x', 'y', 'angle', 's', 'lastS', 'lateral', 'trackIndex', 'lap', 'halfCheckpoint', 'progress', 'isMirrored'];
      for (const f of fields) {
        const tmp = kart[f];
        kart[f] = target[f];
        target[f] = tmp;
      }
      // Preserve reasonable forward velocities along new headings
      const spdA = Math.max(260, kart.speed);
      const spdB = Math.max(220, target.speed);
      kart.vx = Math.cos(kart.angle) * spdA;
      kart.vy = Math.sin(kart.angle) * spdA;
      target.vx = Math.cos(target.angle) * spdB;
      target.vy = Math.sin(target.angle) * spdB;
      kart.invulnTimer = CFG.SWAP_COOLDOWN_INVULN;
      target.invulnTimer = CFG.SWAP_COOLDOWN_INVULN;
      kart.prevSkidL = kart.prevSkidR = null;
      target.prevSkidL = target.prevSkidR = null;

      spawnMirrorShards(world, kart.x, kart.y, 20);
      spawnMirrorShards(world, target.x, target.y, 20);
      addCallout(world, kart.x, kart.y - 32, 'SWAP!', '#ff72f0', 1.05);
      addCallout(world, target.x, target.y - 32, 'SWAPPED!', '#ffa8f7', 1.05);
      if (kart.isPlayer || target.isPlayer) {
        world.cam.shake = Math.max(world.cam.shake, 9);
        if (kart.isPlayer && world.mirrored !== kart.isMirrored) {
          triggerMirrorFlip(world, kart.isMirrored, kart);
        }
        if (world.sound && !world.demoMode) world.sound.swap();
      }
      return true;
    }

    return false;
  }

  function applyOilHit(world, kart) {
    if (kart.invulnTimer > 0 || kart.spinTimer > 0) return;
    if (kart.shieldTimer > 0) {
      kart.shieldTimer = 0;
      spawnMirrorShards(world, kart.x, kart.y, 16);
      addCallout(world, kart.x, kart.y - 30, 'BLOCKED!', '#55eeff', 0.95);
      if (kart.isPlayer && world.sound && !world.demoMode) world.sound.shieldBreak();
      return;
    }
    kart.spinTimer = CFG.OIL_SPIN_DURATION;
    kart.spinAngle = 0;
    kart.boostTimer = 0;
    kart.drifting = false;
    kart.driftTime = 0;
    kart.driftSparkLevel = 0;
    kart.vx *= 0.42;
    kart.vy *= 0.42;
    addCallout(world, kart.x, kart.y - 30, 'SPIN!', '#d58cff', 1.0);
    if (kart.isPlayer) {
      world.cam.shake = Math.max(world.cam.shake, 11);
      if (world.sound && !world.demoMode) world.sound.spinOut();
    }
    for (let i = 0; i < 10; i++) {
      const a = world.rng() * Math.PI * 2;
      addParticle(world, kart.x, kart.y, Math.cos(a) * 110, Math.sin(a) * 110, 6, 0.55, '#3b2852', 'smoke');
    }
  }

  function computeAIInput(world, kart, dt) {
    const track = world.track;
    const lookDist = 175 + Math.min(180, kart.speed * 0.34);
    const ahead = track.getSampleAtS(kart.s + lookDist);
    const farAhead = track.getSampleAtS(kart.s + lookDist + 135);

    // Occasional lane shifts to pass or grab item boxes
    kart.aiLaneTimer -= dt;
    if (kart.aiLaneTimer <= 0) {
      kart.aiLaneTimer = 1.2 + world.rng() * 1.8;
      kart.aiLaneTarget = kart.preferredLane + (world.rng() - 0.5) * 85;
      const clampLat = CFG.TRACK_HALF_WIDTH - 40;
      if (kart.aiLaneTarget > clampLat) kart.aiLaneTarget = clampLat;
      if (kart.aiLaneTarget < -clampLat) kart.aiLaneTarget = -clampLat;
    }

    // Opportunistically aim for an active item box straight ahead when holding none
    let targetLat = kart.aiLaneTarget;
    if (!kart.item) {
      let bestBox = null;
      let bestAhead = 340;
      for (const box of world.itemBoxes) {
        if (!box.active) continue;
        let ds = box.s - kart.s;
        if (ds < -track.totalLen * 0.5) ds += track.totalLen;
        if (ds > track.totalLen * 0.5) ds -= track.totalLen;
        if (ds > 30 && ds < bestAhead) {
          bestAhead = ds;
          bestBox = box;
        }
      }
      if (bestBox) targetLat = bestBox.lateral;
    }

    // Mildly steer away from oil slicks directly ahead
    for (const oil of world.oils) {
      const dx = oil.x - kart.x;
      const dy = oil.y - kart.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 170) {
        const oilInfo = track.closestPoint(oil.x, oil.y, kart.trackIndex);
        if (Math.abs(oilInfo.lateral - targetLat) < 48) {
          targetLat = oilInfo.lateral > 0 ? -75 : 75;
        }
      }
    }

    const tx = ahead.x + ahead.nx * targetLat;
    const ty = ahead.y + ahead.ny * targetLat;
    const desiredAng = Math.atan2(ty - kart.y, tx - kart.x);
    const diff = normAngle(desiredAng - kart.angle);

    const steer = Math.max(-1, Math.min(1, diff * 2.55));
    const curve = Math.max(Math.abs(ahead.curvature), Math.abs(farAhead.curvature));
    const sharpTurn = curve > 0.36;
    kart.aiBrake = sharpTurn && kart.speed > 435;
    const wantDrift = Math.abs(diff) > 0.34 && curve > 0.22 && kart.speed > 320;

    // Gentle rubber-banding relative to player
    const player = world.player;
    let paceMult = kart.skill;
    if (player && !kart.isPlayer && !world.demoMode) {
      const gap = kart.progress - player.progress; // positive = AI ahead
      const rb = Math.max(-0.075, Math.min(0.085, -gap / 3600));
      paceMult += rb;
    }
    paceMult = Math.max(0.89, Math.min(1.09, paceMult));

    // Smart item usage
    let fireItem = false;
    if (kart.item && kart.aiItemDelay <= 0 && !kart.finished) {
      if (kart.item === 'BOOST' && !sharpTurn) fireItem = true;
      else if (kart.item === 'SHIELD') fireItem = true;
      else if (kart.item === 'OIL' && kart.rank <= 6) fireItem = true;
      else if (kart.item === 'SWAP' && kart.rank > 1) fireItem = true;
    } else if (kart.item) {
      kart.aiItemDelay -= dt;
    }

    return {
      throttle: kart.aiBrake ? 0.15 : 1,
      brake: kart.aiBrake ? 0.65 : 0,
      steer,
      drift: wantDrift,
      item: fireItem,
      paceMult,
    };
  }

  function updateKartPhysics(world, kart, input, dt) {
    const track = world.track;

    if (kart.invulnTimer > 0) kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
    if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
    if (kart.boostTimer > 0) kart.boostTimer = Math.max(0, kart.boostTimer - dt);
    if (kart.itemCooldown > 0) kart.itemCooldown = Math.max(0, kart.itemCooldown - dt);

    // Finish item roulette
    if (kart.itemRoulette > 0) {
      kart.itemRoulette -= dt;
      if (kart.itemRoulette <= 0) {
        kart.itemRoulette = 0;
        kart.item = kart.pendingItem;
        kart.pendingItem = null;
      }
    }

    // Little vertical hop animation
    if (kart.hopZ > 0 || kart.hopVz !== 0) {
      kart.hopZ += kart.hopVz * dt;
      kart.hopVz -= 560 * dt;
      if (kart.hopZ <= 0) {
        kart.hopZ = 0;
        kart.hopVz = 0;
      }
    }

    // Trigger item
    if (input.item) {
      useItem(world, kart);
    }

    // Handle oil spin-out state
    if (kart.spinTimer > 0) {
      kart.spinTimer -= dt;
      kart.spinAngle += 13.5 * dt;
      kart.vx *= Math.pow(0.18, dt);
      kart.vy *= Math.pow(0.18, dt);
      kart.x += kart.vx * dt;
      kart.y += kart.vy * dt;
      kart.speed = Math.hypot(kart.vx, kart.vy);
      return;
    }
    kart.spinAngle = 0;

    // Ground surface check
    const near = track.closestPoint(kart.x, kart.y, kart.trackIndex);
    kart.trackIndex = near.index;
    kart.lateral = near.lateral;
    kart.offtrack = near.dist > CFG.TRACK_HALF_WIDTH + 8;

    const offGrassMult = (kart.offtrack && kart.boostTimer <= 0) ? CFG.OFFTRACK_SPEED_MULT : 1.0;
    const boostMult = kart.boostTimer > 0 ? kart.boostPower : 1.0;
    const maxSpd = CFG.MAX_SPEED * offGrassMult * boostMult * (input.paceMult || 1.0);

    // Steering input: when player is in MIRROR mode, world-space steering is inverted!
    // Combined with the left-right mirrored rendering transform, this keeps screen controls coherent
    // while strictly inverting world steering.
    let steerCmd = input.steer;
    if (kart.isPlayer && world.mirrored) {
      steerCmd = -steerCmd;
    }

    // Smooth visual steering angle for front wheels
    kart.steerVisual += (steerCmd - kart.steerVisual) * Math.min(1, dt * 14);

    // Drift state & mini-turbo spark buildup
    const canDrift = kart.speed > 265 && Math.abs(steerCmd) > 0.25 && !kart.offtrack && input.throttle > 0.1;
    if (input.drift && canDrift) {
      if (!kart.drifting) {
        kart.drifting = true;
        kart.driftDir = steerCmd > 0 ? 1 : -1;
        kart.driftTime = 0;
        kart.driftSparkLevel = 0;
        if (kart.isPlayer && kart.hopZ === 0) kart.hopVz = 72;
      }
      kart.driftTime += dt;
      if (kart.driftTime >= CFG.MINITURBO_LVL2_TIME) kart.driftSparkLevel = 2;
      else if (kart.driftTime >= CFG.MINITURBO_LVL1_TIME) kart.driftSparkLevel = 1;
    } else if (kart.drifting) {
      // Release mini-turbo!
      if (kart.driftSparkLevel === 2) {
        kart.boostTimer = Math.max(kart.boostTimer, CFG.MINITURBO_LVL2_DUR);
        kart.boostPower = CFG.MINITURBO_SPEED_MULT;
        addCallout(world, kart.x, kart.y - 26, 'SUPER!', '#d870ff', 0.72);
      } else if (kart.driftSparkLevel === 1) {
        kart.boostTimer = Math.max(kart.boostTimer, CFG.MINITURBO_LVL1_DUR);
        kart.boostPower = 1.20;
      }
      kart.drifting = false;
      kart.driftTime = 0;
      kart.driftSparkLevel = 0;
    }

    // Current forward & right unit vectors
    const fx = Math.cos(kart.angle);
    const fy = Math.sin(kart.angle);
    const rx = -fy;
    const ry = fx;

    let fwdVel = kart.vx * fx + kart.vy * fy;
    let latVel = kart.vx * rx + kart.vy * ry;

    // Acceleration / braking / coasting
    if (input.throttle > 0) {
      const accel = CFG.ACCEL * (kart.boostTimer > 0 ? CFG.BOOST_ACCEL_MULT : 1.0) * (input.paceMult || 1.0);
      fwdVel += accel * input.throttle * dt;
    } else if (input.brake > 0) {
      if (fwdVel > 16) fwdVel -= CFG.BRAKE_DECEL * input.brake * dt;
      else fwdVel -= CFG.ACCEL * 0.55 * input.brake * dt;
    } else {
      const drag = kart.offtrack ? CFG.OFFTRACK_DRAG : CFG.COAST_DRAG;
      if (fwdVel > 0) fwdVel = Math.max(0, fwdVel - drag * dt);
      else fwdVel = Math.min(0, fwdVel + drag * dt);
    }

    // Extra off-track drag when above grass cap
    if (kart.offtrack && kart.boostTimer <= 0 && fwdVel > maxSpd) {
      fwdVel -= CFG.OFFTRACK_DRAG * 1.6 * dt;
    }

    if (fwdVel > maxSpd) {
      fwdVel += (maxSpd - fwdVel) * Math.min(1, dt * 6.5);
    }
    if (fwdVel < -CFG.REVERSE_MAX) fwdVel = -CFG.REVERSE_MAX;

    // Auto-boost nudge when active
    if (kart.boostTimer > 0 && fwdVel < maxSpd * 0.88) {
      fwdVel = Math.min(maxSpd, fwdVel + 520 * dt);
    }

    // Turning angular velocity scales smoothly with speed
    const speedFactor = Math.min(1, Math.abs(fwdVel) / 145);
    const reverseFlip = fwdVel < -10 ? -1 : 1;
    let turnAmt = steerCmd * CFG.STEER_RATE * speedFactor * reverseFlip;
    if (kart.drifting) {
      // Locked slightly into drift arc with countersteer control
      turnAmt = (kart.driftDir * 0.62 + steerCmd * 0.68) * CFG.STEER_RATE * CFG.DRIFT_TURN_MULT * speedFactor;
    }
    kart.angle = normAngle(kart.angle + turnAmt * dt);

    // Apply lateral grip to dampen sideways slip
    const grip = kart.drifting ? CFG.GRIP_DRIFT : (kart.offtrack ? 5.0 : CFG.GRIP_NORMAL);
    latVel *= Math.exp(-grip * dt);

    // Recombine world velocity along updated heading
    const nfx = Math.cos(kart.angle);
    const nfy = Math.sin(kart.angle);
    const nrx = -nfy;
    const nry = nfx;
    kart.vx = nfx * fwdVel + nrx * latVel;
    kart.vy = nfy * fwdVel + nry * latVel;

    // Integrate position
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
    kart.speed = Math.hypot(kart.vx, kart.vy);
    kart.wheelSpin += fwdVel * dt * 0.08;

    // Soft outer barrier containment (keeps all karts inside circuit corridor)
    const after = track.closestPoint(kart.x, kart.y, kart.trackIndex);
    kart.trackIndex = after.index;
    kart.lateral = after.lateral;
    kart.s = after.s;
    const maxLat = CFG.WALL_MARGIN - CFG.KART_RADIUS;
    if (Math.abs(after.lateral) > maxLat) {
      const sign = after.lateral > 0 ? 1 : -1;
      const push = Math.abs(after.lateral) - maxLat;
      kart.x -= after.sample.nx * sign * push;
      kart.y -= after.sample.ny * sign * push;
      // Gently reflect outward normal velocity
      const vn = kart.vx * after.sample.nx + kart.vy * after.sample.ny;
      if (vn * sign > 0) {
        kart.vx -= after.sample.nx * vn * 1.25;
        kart.vy -= after.sample.ny * vn * 1.25;
        kart.vx *= 0.88;
        kart.vy *= 0.88;
      }
      kart.lateral = sign * maxLat;
    }

    // Skid marks & particles
    const rearX = kart.x - nfx * 16;
    const rearY = kart.y - nfy * 16;
    const lx = rearX - nrx * 13;
    const ly = rearY - nry * 13;
    const rxW = rearX + nrx * 13;
    const ryW = rearY + nry * 13;

    const showSkids = (kart.drifting || Math.abs(latVel) > 95 || (kart.aiBrake && kart.speed > 260)) && !kart.offtrack;
    if (showSkids) {
      const skidCol = kart.isMirrored ? MLGP.PALETTE.skidPurple : MLGP.PALETTE.skidDark;
      if (kart.prevSkidL && kart.prevSkidR) {
        addSkid(world, kart.prevSkidL.x, kart.prevSkidL.y, lx, ly, skidCol, 5.4);
        addSkid(world, kart.prevSkidR.x, kart.prevSkidR.y, rxW, ryW, skidCol, 5.4);
      }
      kart.prevSkidL = { x: lx, y: ly };
      kart.prevSkidR = { x: rxW, y: ryW };
    } else {
      kart.prevSkidL = null;
      kart.prevSkidR = null;
    }

    // Drift sparks
    if (kart.drifting && world.rng() < 0.72) {
      const sparkCol =
        kart.driftSparkLevel === 2 ? '#d96bff'
        : kart.driftSparkLevel === 1 ? '#ff9924'
        : '#5be9ff';
      const side = kart.driftDir > 0 ? { x: lx, y: ly } : { x: rxW, y: ryW };
      addParticle(
        world,
        side.x,
        side.y,
        -nfx * (60 + world.rng() * 80) + (world.rng() - 0.5) * 90,
        -nfy * (60 + world.rng() * 80) + (world.rng() - 0.5) * 90,
        kart.driftSparkLevel === 2 ? 4.8 : 3.6,
        0.26 + world.rng() * 0.14,
        sparkCol,
        'spark'
      );
    }

    // Grass tufts when off-track
    if (kart.offtrack && kart.speed > 90 && world.rng() < 0.55) {
      addParticle(
        world,
        rearX + (world.rng() - 0.5) * 20,
        rearY + (world.rng() - 0.5) * 20,
        -nfx * 60 + (world.rng() - 0.5) * 70,
        -nfy * 60 + (world.rng() - 0.5) * 70,
        4.5 + world.rng() * 3.5,
        0.38,
        world.rng() > 0.5 ? '#59b851' : '#b8d177',
        'dust'
      );
    }

    // Boost flame puffs
    if (kart.boostTimer > 0 && world.rng() < 0.92) {
      addParticle(
        world,
        rearX - nfx * 6 + (world.rng() - 0.5) * 10,
        rearY - nfy * 6 + (world.rng() - 0.5) * 10,
        -nfx * 130 + (world.rng() - 0.5) * 40,
        -nfy * 130 + (world.rng() - 0.5) * 40,
        6 + world.rng() * 5,
        0.24,
        world.rng() > 0.45 ? '#ffae2b' : '#fff080',
        'flame'
      );
    }
  }

  function updateLapAndMirrorCrossing(world, kart) {
    const L = world.track.totalLen;
    const mid = world.track.mirrorGateS;
    const prev = kart.lastS;
    const curr = kart.s;
    let ds = curr - prev;
    if (ds < -L * 0.5) ds += L;
    if (ds > L * 0.5) ds -= L;

    // Detect crossing Mirror Gate (s = 0.5 * L) forward
    if (ds > 0 && prev < mid && curr >= mid && !kart.halfCheckpoint) {
      kart.halfCheckpoint = true;
      kart.isMirrored = true;
      kart.mirrorFlips++;
      if (kart.isPlayer && !world.demoMode) {
        triggerMirrorFlip(world, true, kart);
      }
    }

    // Detect crossing Finish Line (s wraps L -> 0) forward after clearing Mirror Gate
    if (ds > 0 && prev > L * 0.72 && curr < L * 0.28) {
      if (kart.halfCheckpoint) {
        const lapDuration = world.raceTime - kart.lapStartTime;
        kart.lastLapTime = lapDuration;
        if (lapDuration < kart.bestLapTime && lapDuration > 4) {
          kart.bestLapTime = lapDuration;
        }
        kart.lapStartTime = world.raceTime;
        kart.halfCheckpoint = false;
        kart.isMirrored = false;
        kart.mirrorFlips++;

        if (kart.isPlayer && !world.demoMode) {
          triggerMirrorFlip(world, false, kart);
        }

        if (kart.lap >= CFG.TOTAL_LAPS) {
          if (!kart.finished) {
            kart.finished = true;
            kart.finishTime = world.raceTime;
            spawnConfettiBurst(world, kart.x, kart.y, kart.isPlayer ? 56 : 22);
            if (kart.isPlayer && !world.demoMode) {
              finishRace(world);
            }
          }
        } else {
          kart.lap++;
          if (kart.isPlayer && !world.demoMode) {
            const isFinal = kart.lap === CFG.TOTAL_LAPS;
            triggerBanner(world, isFinal ? 'FINAL LAP!' : 'LAP ' + kart.lap + ' / ' + CFG.TOTAL_LAPS, isFinal ? '#ffcf33' : '#58f5ff', 1.6);
            if (world.sound) {
              world.sound.lap(isFinal);
              if (isFinal) world.sound.setMusicFast(true);
            }
          }
        }
      }
    }

    // Progress metric for reliable 1..8 ranking
    const sProg = (!kart.halfCheckpoint && curr > L * 0.75) ? curr - L : curr;
    if (kart.finished) {
      kart.progress = CFG.TOTAL_LAPS * L + (10000 - kart.finishTime);
    } else {
      kart.progress = (kart.lap - 1) * L + sProg;
    }

    // Wrong way indicator for player
    if (kart.isPlayer && !kart.finished) {
      const smp = world.track.samples[kart.trackIndex];
      const dot = Math.cos(kart.angle) * smp.tx + Math.sin(kart.angle) * smp.ty;
      world.wrongWay = dot < -0.35 && kart.speed > 75;
    }

    kart.lastS = curr;
  }

  function resolveKartCollisions(world) {
    const karts = world.karts;
    const minDist = CFG.KART_RADIUS * 2;
    for (let i = 0; i < karts.length; i++) {
      for (let j = i + 1; j < karts.length; j++) {
        const a = karts[i];
        const b = karts[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < minDist) {
          const nx = dx / d;
          const ny = dy / d;
          const overlap = (minDist - d) * 0.52;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const sepVel = rvx * nx + rvy * ny;
          if (sepVel < 0) {
            const imp = -sepVel * 0.58 + 24;
            a.vx -= nx * imp;
            a.vy -= ny * imp;
            b.vx += nx * imp;
            b.vy += ny * imp;
            if ((a.isPlayer || b.isPlayer) && !world.demoMode) {
              world.cam.shake = Math.max(world.cam.shake, Math.min(6, Math.abs(sepVel) * 0.025 + 1.5));
              if (world.sound && Math.abs(sepVel) > 55) world.sound.bump();
            }
            const mx = (a.x + b.x) * 0.5;
            const my = (a.y + b.y) * 0.5;
            for (let s = 0; s < 3; s++) {
              addParticle(world, mx, my, (world.rng() - 0.5) * 180, (world.rng() - 0.5) * 180, 3.5, 0.2, '#fff5a8', 'spark');
            }
          }
        }
      }
    }
  }

  function updateItemBoxesAndOils(world, dt) {
    // Update respawning item boxes
    for (const box of world.itemBoxes) {
      box.phase += dt * 3.1;
      if (!box.active) {
        box.respawnTimer -= dt;
        if (box.respawnTimer <= 0) {
          box.active = true;
          box.respawnTimer = 0;
        }
        continue;
      }
      for (const kart of world.karts) {
        if (kart.finished) continue;
        const d = Math.hypot(kart.x - box.x, kart.y - box.y);
        if (d < CFG.KART_RADIUS + CFG.ITEM_BOX_RADIUS) {
          box.active = false;
          box.respawnTimer = CFG.ITEM_RESPAWN_TIME;
          grantItem(world, kart);
          spawnMirrorShards(world, box.x, box.y, 12);
          break;
        }
      }
    }

    // Update oil slicks
    for (let i = world.oils.length - 1; i >= 0; i--) {
      const oil = world.oils[i];
      oil.life -= dt;
      if (oil.grace > 0) oil.grace -= dt;
      if (oil.life <= 0) {
        world.oils.splice(i, 1);
        continue;
      }
      for (const kart of world.karts) {
        if (kart.finished) continue;
        if (kart.id === oil.ownerId && oil.grace > 0) continue;
        if (Math.hypot(kart.x - oil.x, kart.y - oil.y) < oil.radius + CFG.KART_RADIUS * 0.65) {
          applyOilHit(world, kart);
          world.oils.splice(i, 1);
          break;
        }
      }
    }
  }

  function updateRanks(world) {
    const sorted = world.karts.slice().sort((a, b) => b.progress - a.progress);
    sorted.forEach((k, idx) => {
      k.rank = idx + 1;
    });
  }

  function finishRace(world) {
    world.phase = 'finish';
    // Estimate remaining finish times for AI racers still on track
    const L = world.track.totalLen;
    const totalDist = CFG.TOTAL_LAPS * L;
    const sorted = world.karts.slice().sort((a, b) => b.progress - a.progress);
    world.results = sorted.map((k, idx) => {
      let estTime = k.finishTime;
      if (!k.finished) {
        const rem = Math.max(40, totalDist - k.progress);
        const avgSpd = Math.max(360, k.speed * 0.92 + 120);
        estTime = world.raceTime + rem / avgSpd;
        k.finishTime = estTime;
      }
      return {
        rank: idx + 1,
        name: k.name,
        number: k.number,
        body: k.body,
        accent: k.accent,
        isPlayer: k.isPlayer,
        finishTime: estTime,
        bestLap: k.bestLapTime < 999 ? k.bestLapTime : estTime / CFG.TOTAL_LAPS,
        flips: Math.max(k.mirrorFlips, CFG.TOTAL_LAPS * CFG.FLIPS_PER_LAP),
      };
    });
    if (world.sound) {
      world.sound.finish(world.player.rank === 1);
    }
  }

  function updateEffects(world, dt) {
    // Smooth mirror flip animation factor (0 -> 1 or 1 -> 0)
    const speed = 1 / CFG.FLIP_ANIM_DURATION;
    if (world.mirrorFactor < world.mirrorTarget) {
      world.mirrorFactor = Math.min(world.mirrorTarget, world.mirrorFactor + dt * speed);
    } else if (world.mirrorFactor > world.mirrorTarget) {
      world.mirrorFactor = Math.max(world.mirrorTarget, world.mirrorFactor - dt * speed);
    }

    if (world.flipFlash > 0) {
      world.flipFlash = Math.max(0, world.flipFlash - dt / CFG.FLIP_FLASH_DURATION);
    }
    if (world.flipSeamT < 1) {
      world.flipSeamT = Math.min(1, world.flipSeamT + dt / 0.56);
    }
    if (world.flipBannerTimer > 0) {
      world.flipBannerTimer = Math.max(0, world.flipBannerTimer - dt);
    }

    // Particles
    for (let i = world.particles.length - 1; i >= 0; i--) {
      const pt = world.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        world.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.28, dt);
      pt.vy *= Math.pow(0.28, dt);
      if (pt.kind === 'confetti') pt.vy += 120 * dt;
    }

    // Callouts
    for (let i = world.callouts.length - 1; i >= 0; i--) {
      const c = world.callouts[i];
      c.life -= dt;
      c.y -= 32 * dt;
      if (c.life <= 0) world.callouts.splice(i, 1);
    }

    // Swap lightning beams
    for (let i = world.swapBeams.length - 1; i >= 0; i--) {
      world.swapBeams[i].life -= dt;
      if (world.swapBeams[i].life <= 0) world.swapBeams.splice(i, 1);
    }

    // Gentle decay on old skid marks when buffer is very full
    for (let i = world.skids.length - 1; i >= 0; i--) {
      if (world.skids.length > CFG.MAX_SKIDS * 0.8) {
        world.skids[i].alpha -= dt * 0.08;
        if (world.skids[i].alpha <= 0.05) world.skids.splice(i, 1);
      }
    }
  }

  function updateCamera(world, dt) {
    if (world.shotFocus) {
      world.cam.x = world.shotFocus.x;
      world.cam.y = world.shotFocus.y;
      world.cam.zoom = world.shotFocus.zoom;
      world.cam.shake = Math.max(0, world.cam.shake - dt * 18);
      return;
    }
    const p = world.player;
    const tx = p.x + p.vx * CFG.CAM_LOOKAHEAD;
    const ty = p.y + p.vy * CFG.CAM_LOOKAHEAD;
    const sm = 1 - Math.exp(-CFG.CAM_SMOOTH * dt);
    world.cam.x += (tx - world.cam.x) * sm;
    world.cam.y += (ty - world.cam.y) * sm;

    const spdRatio = Math.min(1, p.speed / CFG.MAX_SPEED);
    const targetZoom = p.boostTimer > 0
      ? CFG.CAM_BOOST_ZOOM
      : (CFG.CAM_BASE_ZOOM + (CFG.CAM_FAST_ZOOM - CFG.CAM_BASE_ZOOM) * spdRatio);
    world.cam.zoom += (targetZoom - world.cam.zoom) * (1 - Math.exp(-4.2 * dt));
    world.cam.shake = Math.max(0, world.cam.shake - dt * 22);
  }

  function stepWorld(world, playerInput, dt) {
    world.time += dt;

    if (world.phase === 'paused' || world.phase === 'cover') {
      updateCamera(world, dt);
      return;
    }

    if (world.phase === 'countdown') {
      world.countdown -= dt;
      const curInt = Math.ceil(world.countdown);
      if (curInt < world.lastCountdownInt && curInt >= 1 && curInt <= 3) {
        world.lastCountdownInt = curInt;
        if (world.sound) world.sound.countdown(false);
      }
      if (world.countdown <= 0.3) {
        world.phase = 'racing';
        if (world.sound) {
          world.sound.countdown(true);
          world.sound.startMusic(false);
        }
        triggerBanner(world, 'GO!', '#4dffa6', 0.9);
      }
      updateEffects(world, dt);
      updateCamera(world, dt);
      return;
    }

    if (world.phase === 'racing' || world.phase === 'menu' || world.phase === 'finish') {
      if (world.phase === 'racing') world.raceTime += dt;

      for (const kart of world.karts) {
        let inp;
        if (kart.isPlayer && world.phase === 'racing' && !kart.finished) {
          inp = playerInput;
        } else {
          inp = computeAIInput(world, kart, dt);
        }
        updateKartPhysics(world, kart, inp, dt);
        if (world.phase === 'racing') {
          updateLapAndMirrorCrossing(world, kart);
        }
      }

      resolveKartCollisions(world);
      updateItemBoxesAndOils(world, dt);
      updateRanks(world);
      updateEffects(world, dt);
      updateCamera(world, dt);

      if (world.sound) {
        const p = world.player;
        world.sound.updateEngine(
          p.speed / CFG.MAX_SPEED,
          world.phase === 'racing',
          p.boostTimer > 0,
          p.drifting,
          p.offtrack
        );
      }
    }
  }

  // Deterministic scene staging for ?shot=cover|grid|items|finish&seed=1
  function stageShot(world, shot, seed) {
    const sSeed = Number.isFinite(Number(seed)) ? Number(seed) : 1;
    resetRace(world, sSeed, 'racing');
    world.shotMode = shot;
    world.demoMode = true;

    const track = world.track;
    const L = track.totalLen;

    function placeKart(kart, s, lat, angleOff, speed) {
      const pt = track.pointOnTrack(s, lat);
      const near = track.closestPoint(pt.x, pt.y);
      kart.x = pt.x;
      kart.y = pt.y;
      kart.angle = pt.angle + (angleOff || 0);
      kart.s = near.s;
      kart.lastS = near.s;
      kart.lateral = near.lateral;
      kart.trackIndex = near.index;
      kart.speed = speed || 460;
      kart.vx = Math.cos(kart.angle) * kart.speed;
      kart.vy = Math.sin(kart.angle) * kart.speed;
    }

    if (shot === 'grid') {
      world.phase = 'countdown';
      world.countdown = 2.4;
      world.lastCountdownInt = 3;
      const p = world.player;
      world.shotFocus = {
        x: track.startLine.x - 165,
        y: track.startLine.y,
        zoom: 1.02,
      };
      // subtle exhaust puffs on grid
      for (const k of world.karts) {
        const rx = k.x - Math.cos(k.angle) * 24;
        const ry = k.y - Math.sin(k.angle) * 24;
        addParticle(world, rx, ry, -40, (world.rng() - 0.5) * 18, 6, 0.7, 'rgba(240,245,255,0.65)', 'smoke');
      }
      world.cam.x = world.shotFocus.x;
      world.cam.y = world.shotFocus.y;
      world.cam.zoom = world.shotFocus.zoom;
      world.player.rank = 4;
      void p;
      return;
    }

    if (shot === 'cover') {
      // Mid-race dramatic Mirror Gate flip moment with purple seam + title banner!
      world.phase = 'cover';
      world.showTitleBanner = true;
      world.raceTime = 41.37;
      world.mirrored = true;
      world.mirrorTarget = 1;
      world.mirrorFactor = 1;
      world.flipFlash = 0.58;
      world.flipSeamT = 0.5;
      world.flipCount = 3;
      world.flipBannerText = 'MIRROR FLIP!';
      world.flipBannerTimer = 1.4;

      const mgS = track.mirrorGateS;
      const offsets = [
        [mgS + 145, -48, -0.06, 510], // VEXA
        [mgS + 78,   56,  0.05, 505], // KOBALT
        [mgS + 32,  -82, -0.04, 495], // SOLARA
        [mgS - 18,    4,  0.08, 610], // YOU (player blasting through seam!)
        [mgS - 72,   66, -0.07, 485], // NYX
        [mgS - 118, -62,  0.04, 470], // MOSS
        [mgS - 178,  34,  0.02, 460], // BRASS
        [mgS - 235, -36, -0.03, 450], // CHILL
      ];
      world.karts.forEach((k, idx) => {
        const [s, lat, ao, sp] = offsets[idx];
        placeKart(k, s, lat, ao, sp);
        k.lap = 2;
        k.halfCheckpoint = s >= mgS;
        k.isMirrored = k.halfCheckpoint;
        k.progress = (k.lap - 1) * L + k.s;
      });

      world.player.boostTimer = 1.1;
      world.player.boostPower = 1.42;
      world.player.item = 'SWAP';
      world.player.drifting = true;
      world.player.driftDir = 1;
      world.player.driftSparkLevel = 2;
      world.karts[1].shieldTimer = 4.5;
      world.karts[4].drifting = true;
      world.karts[4].driftSparkLevel = 1;

      // Rich dynamic skid trails, mirror shards, flames & oil slick
      for (const k of [world.player, world.karts[0], world.karts[1], world.karts[4]]) {
        for (let i = 0; i < 18; i++) {
          const back = track.pointOnTrack(k.s - i * 10, k.lateral + (k.isPlayer ? Math.sin(i * 0.4) * 8 : 0));
          const nxt = track.pointOnTrack(k.s - (i + 1) * 10, k.lateral + (k.isPlayer ? Math.sin((i + 1) * 0.4) * 8 : 0));
          addSkid(world, back.x - back.nx * 12, back.y - back.ny * 12, nxt.x - nxt.nx * 12, nxt.y - nxt.ny * 12, '#b04cff', 5.2);
          addSkid(world, back.x + back.nx * 12, back.y + back.ny * 12, nxt.x + nxt.nx * 12, nxt.y + nxt.ny * 12, '#b04cff', 5.2);
        }
      }
      const oilPt = track.pointOnTrack(mgS + 98, -12);
      world.oils.push({ x: oilPt.x, y: oilPt.y, ownerId: 0, grace: 0, life: 18, radius: 26, seed: 3 });

      spawnMirrorShards(world, world.player.x, world.player.y, 44);
      for (let i = 0; i < 24; i++) {
        const px = world.player.x - Math.cos(world.player.angle) * (20 + i * 5);
        const py = world.player.y - Math.sin(world.player.angle) * (20 + i * 5) + (world.rng() - 0.5) * 14;
        addParticle(world, px, py, -80, (world.rng() - 0.5) * 30, 8 - i * 0.2, 0.35, i % 2 ? '#ffae2b' : '#fff080', 'flame');
      }

      updateRanks(world);
      const focusPt = track.pointOnTrack(mgS + 10, 0);
      world.shotFocus = { x: focusPt.x, y: focusPt.y, zoom: 0.98 };
      world.cam.x = focusPt.x;
      world.cam.y = focusPt.y;
      world.cam.zoom = 0.98;
      return;
    }

    if (shot === 'items') {
      // Close-up mid-race over row 1 (3 glowing prismatic item boxes) with active items!
      world.phase = 'cover';
      world.raceTime = 24.18;
      world.mirrored = false;
      world.mirrorTarget = 0;
      world.mirrorFactor = 0;

      const rowS = 0.13 * L;
      const placements = [
        [rowS + 112, -55, -0.05, 500], // VEXA
        [rowS + 52,   58,  0.04, 495], // KOBALT
        [rowS - 54,  -78,  0.02, 530], // SOLARA (aiming left box)
        [rowS - 66,    0,  0.00, 560], // YOU (aiming center box!)
        [rowS - 96,   76, -0.03, 515], // NYX (aiming right box!)
        [rowS - 185, -30,  0.05, 480], // MOSS
        [rowS - 245,  46, -0.04, 465], // BRASS
        [rowS - 310, -18,  0.02, 455], // CHILL
      ];
      world.karts.forEach((k, idx) => {
        const [s, lat, ao, sp] = placements[idx];
        placeKart(k, s, lat, ao, sp);
        k.lap = 1;
        k.progress = k.s;
      });

      world.player.boostTimer = 0.85;
      world.player.boostPower = 1.38;
      world.player.item = 'BOOST';
      world.karts[1].shieldTimer = 6.2;
      world.karts[4].item = 'SHIELD';
      const oilPt = track.pointOnTrack(rowS + 150, -34);
      world.oils.push({ x: oilPt.x, y: oilPt.y, ownerId: 0, grace: 0, life: 16, radius: 26, seed: 8 });
      for (let i = 0; i < 14; i++) {
        const px = world.player.x - Math.cos(world.player.angle) * (18 + i * 5);
        const py = world.player.y - Math.sin(world.player.angle) * (18 + i * 5);
        addParticle(world, px, py, -60, (world.rng() - 0.5) * 20, 7 - i * 0.25, 0.35, i % 2 ? '#ff9f24' : '#ffe866', 'flame');
      }

      updateRanks(world);
      const focusPt = track.pointOnTrack(rowS - 8, 0);
      world.shotFocus = { x: focusPt.x, y: focusPt.y, zoom: 1.24 };
      world.cam.x = focusPt.x;
      world.cam.y = focusPt.y;
      world.cam.zoom = 1.24;
      return;
    }

    if (shot === 'finish') {
      // Finished race with celebratory confetti & crisp standings table
      world.raceTime = 128.44;
      world.mirrored = false;
      world.mirrorFactor = 0;
      world.flipCount = 6;

      const order = [3, 0, 1, 2, 4, 5, 6, 7]; // Player wins 1st in preview!
      const baseTimes = [128.44, 129.18, 130.62, 131.85, 133.40, 135.12, 137.04, 139.68];
      order.forEach((kIdx, rankIdx) => {
        const k = world.karts[kIdx];
        k.finished = true;
        k.finishTime = baseTimes[rankIdx];
        k.bestLapTime = baseTimes[rankIdx] / 3 - 0.85;
        k.lap = CFG.TOTAL_LAPS;
        k.mirrorFlips = 6;
        k.rank = rankIdx + 1;
        k.progress = CFG.TOTAL_LAPS * L + (10000 - k.finishTime);
        placeKart(k, 80 - rankIdx * 54, (rankIdx % 2 === 0 ? -42 : 42), 0, 260);
      });

      spawnConfettiBurst(world, world.player.x, world.player.y, 95);
      finishRace(world);
      world.shotFocus = { x: track.startLine.x - 40, y: track.startLine.y, zoom: 0.94 };
      world.cam.x = world.shotFocus.x;
      world.cam.y = world.shotFocus.y;
      world.cam.zoom = world.shotFocus.zoom;
    }
  }

  MLGP.createWorld = createWorld;
  MLGP.resetRace = resetRace;
  MLGP.stepWorld = stepWorld;
  MLGP.useItem = useItem;
  MLGP.stageShot = stageShot;
})(window);
