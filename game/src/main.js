/* MIRRORLINE GP — Main Loop, Controls, Overlays & Deterministic Screenshot Staging */
(function (global) {
  'use strict';

  const MLGP = global.MLGP;
  const CFG = MLGP.CONFIG;

  const canvas = document.getElementById('game-canvas');
  const topControls = document.getElementById('top-controls');
  const menuOverlay = document.getElementById('menu-overlay');
  const pauseOverlay = document.getElementById('pause-overlay');
  const finishOverlay = document.getElementById('finish-overlay');

  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnMute = document.getElementById('btn-mute');
  const btnResume = document.getElementById('btn-resume');
  const btnPauseRestart = document.getElementById('btn-pause-restart');
  const btnRestart = document.getElementById('btn-restart');
  const btnMenu = document.getElementById('btn-menu');

  const finishTitle = document.getElementById('finish-title');
  const finishEyebrow = document.getElementById('finish-eyebrow');
  const resTime = document.getElementById('res-time');
  const resBest = document.getElementById('res-best');
  const resFlips = document.getElementById('res-flips');
  const resultsBody = document.getElementById('results-body');

  // Parse URL query parameters for deterministic screenshot staging
  const params = new URLSearchParams(global.location.search || '');
  const shotParam = (params.get('shot') || '').toLowerCase();
  const seedParam = parseInt(params.get('seed') || '1', 10);
  const seed = Number.isFinite(seedParam) ? seedParam : 1;

  // Initialize subsystems
  const sound = new MLGP.SoundEngine();
  const track = MLGP.createTrack();
  const world = MLGP.createWorld(track, sound, seed);
  const renderer = MLGP.createRenderer(canvas);

  // Input state
  const keys = Object.create(null);
  let itemQueued = false;
  let lastPhase = '';

  function syncMuteUI() {
    btnMute.textContent = sound.muted ? '✕' : '♪';
    btnMute.classList.toggle('muted', sound.muted);
  }

  function populateFinishScreen() {
    const pRes = world.results.find((r) => r.isPlayer) || world.results[0];
    if (pRes) {
      finishTitle.textContent = MLGP.ordinal(pRes.rank).toUpperCase() + ' PLACE' + (pRes.rank === 1 ? '!' : '');
      finishEyebrow.textContent = pRes.rank === 1 ? 'Mirror Champion' : pRes.rank <= 3 ? 'Podium Finish' : 'Checkered Flag';
      resTime.textContent = MLGP.formatTime(pRes.finishTime);
      resBest.textContent = MLGP.formatTime(pRes.bestLap);
      resFlips.textContent = String(world.flipCount || pRes.flips);
    }

    resultsBody.innerHTML = '';
    for (const r of world.results) {
      const tr = document.createElement('tr');
      if (r.isPlayer) tr.className = 'player-row';
      const rankCls = r.rank <= 3 ? 'rank-' + r.rank : '';
      tr.innerHTML =
        `<td class="${rankCls}">${MLGP.ordinal(r.rank)}</td>` +
        `<td><span class="racer-chip"><span class="swatch" style="background:${r.body}"></span>#${r.number} ${r.name}</span></td>` +
        `<td>${MLGP.formatTime(r.finishTime)}</td>` +
        `<td>${MLGP.formatTime(r.bestLap)}</td>` +
        `<td>${r.flips}</td>`;
      resultsBody.appendChild(tr);
    }
  }

  function syncOverlays() {
    if (world.phase === lastPhase) return;
    lastPhase = world.phase;

    menuOverlay.classList.toggle('hidden', world.phase !== 'menu');
    pauseOverlay.classList.toggle('hidden', world.phase !== 'paused');
    finishOverlay.classList.toggle('hidden', world.phase !== 'finish');
    const inRace = world.phase === 'countdown' || world.phase === 'racing';
    topControls.classList.toggle('hidden', !inRace);

    if (world.phase === 'finish') {
      populateFinishScreen();
    }
  }

  function startNewRace() {
    sound.init();
    sound.stopMusic();
    itemQueued = false;
    MLGP.resetRace(world, seed, 'countdown');
    lastPhase = '';
    syncOverlays();
  }

  function goToMenu() {
    sound.stopMusic();
    sound.updateEngine(0, false, false, false, false);
    MLGP.resetRace(world, seed, 'menu');
    lastPhase = '';
    syncOverlays();
  }

  function togglePause() {
    if (world.phase === 'racing' || world.phase === 'countdown') {
      world.prevPhase = world.phase;
      world.phase = 'paused';
      sound.updateEngine(0, false, false, false, false);
      syncOverlays();
    } else if (world.phase === 'paused') {
      world.phase = world.prevPhase || 'racing';
      syncOverlays();
    }
  }

  function readPlayerInput() {
    const up = !!(keys['ArrowUp'] || keys['KeyW']);
    const down = !!(keys['ArrowDown'] || keys['KeyS']);
    const left = !!(keys['ArrowLeft'] || keys['KeyA']);
    const right = !!(keys['ArrowRight'] || keys['KeyD']);
    const shiftHeld = !!(keys['ShiftLeft'] || keys['ShiftRight']);
    const useItemNow = itemQueued;
    itemQueued = false;

    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    // Allow automatic visual drift engagement when cornering hard at speed, OR holding Shift without an item
    const drift = (Math.abs(steer) > 0 && up && !world.player.offtrack && (shiftHeld || world.player.speed > 430));

    return {
      throttle: up ? 1 : 0,
      brake: down ? 1 : 0,
      steer,
      drift,
      item: useItemNow,
      paceMult: 1.0,
    };
  }

  // Event listeners
  global.addEventListener('resize', () => {
    renderer.resize();
    if (shotParam) renderer.render(world);
  });

  global.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (code === 'KeyM') {
        sound.init();
        sound.toggleMute();
        syncMuteUI();
      } else if (code === 'KeyP' || code === 'Escape') {
        togglePause();
      } else if (code === 'Enter') {
        if (world.phase === 'menu' || world.phase === 'finish' || world.phase === 'paused') {
          startNewRace();
        }
      } else if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        sound.init();
        if (world.phase === 'racing') {
          itemQueued = true;
        }
      }
    }

    keys[code] = true;
  });

  global.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  global.addEventListener('blur', () => {
    for (const k of Object.keys(keys)) keys[k] = false;
  });

  btnStart.addEventListener('click', startNewRace);
  btnRestart.addEventListener('click', startNewRace);
  btnPauseRestart.addEventListener('click', startNewRace);
  btnResume.addEventListener('click', togglePause);
  btnPause.addEventListener('click', togglePause);
  btnMenu.addEventListener('click', goToMenu);
  btnMute.addEventListener('click', () => {
    sound.init();
    sound.toggleMute();
    syncMuteUI();
  });

  // Expose read-only handle for debugging/QA
  global.__MLGP = { world, track, renderer, startNewRace };

  // Handle deterministic screenshot staging (?shot=cover|grid|items|finish&seed=1)
  if (shotParam && ['cover', 'grid', 'items', 'finish'].includes(shotParam)) {
    renderer.resize();
    MLGP.stageShot(world, shotParam, seed);
    lastPhase = '';
    syncOverlays();
    renderer.render(world);
    // Double-render on next animation frame to guarantee fonts/canvas paint cleanly
    requestAnimationFrame(() => {
      renderer.resize();
      renderer.render(world);
      global.__shotReady = true;
    });
    return;
  }

  // Normal live game loop
  syncOverlays();
  syncMuteUI();
  let lastTs = performance.now();
  let accumulator = 0;

  function frame(ts) {
    const rawDt = Math.min(CFG.MAX_DT, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    accumulator += rawDt;

    while (accumulator >= CFG.FIXED_DT) {
      const inp = readPlayerInput();
      MLGP.stepWorld(world, inp, CFG.FIXED_DT);
      accumulator -= CFG.FIXED_DT;
    }

    syncOverlays();
    renderer.render(world);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})(window);
