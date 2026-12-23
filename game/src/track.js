/* MIRRORLINE GP — Track Spline, Spatial Queries, Item Slots & Pre-baked Environment Canvas */
(function (global) {
  'use strict';

  const MLGP = global.MLGP;
  const CFG = MLGP.CONFIG;
  const PAL = MLGP.PALETTE;

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return {
      x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
      y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    };
  }

  function createTrack() {
    // Original flowing Grand Prix circuit with sweeping chicane, fast straight,
    // lakeside mirror hairpin, and technical S-curves. Clockwise direction.
    const control = [
      { x: 1450, y: 2050 }, // 0: Start/Finish straight entry
      { x: 2080, y: 2050 }, // 1: Start/Finish line near here
      { x: 2760, y: 2050 }, // 2: Turn 1 approach
      { x: 3250, y: 1850 }, // 3: Sweeping Turn 1
      { x: 3320, y: 1320 }, // 4: East climb
      { x: 2920, y: 1020 }, // 5: Inner chicane right
      { x: 3140, y: 630 },  // 6: North-east hairpin entry
      { x: 2660, y: 390 },  // 7: North apex (Mirror sector)
      { x: 1960, y: 450 },  // 8: Mirror Gate straight! (~50%)
      { x: 1360, y: 510 },  // 9: Fast left sweep
      { x: 760,  y: 440 },  // 10: West crest
      { x: 460,  y: 820 },  // 11: West bowl turn
      { x: 960,  y: 1120 }, // 12: Switchback in
      { x: 650,  y: 1520 }, // 13: Switchback out
      { x: 820,  y: 1960 }, // 14: Final corner exit
    ];

    // Dense oversampling for accurate arc-length parameterization
    const dense = [];
    const perSeg = 36;
    const nCtrl = control.length;
    for (let i = 0; i < nCtrl; i++) {
      const p0 = control[(i - 1 + nCtrl) % nCtrl];
      const p1 = control[i];
      const p2 = control[(i + 1) % nCtrl];
      const p3 = control[(i + 2) % nCtrl];
      for (let j = 0; j < perSeg; j++) {
        dense.push(catmullRom(p0, p1, p2, p3, j / perSeg));
      }
    }

    const cumLen = [0];
    let totalLen = 0;
    for (let i = 1; i <= dense.length; i++) {
      const a = dense[i - 1];
      const b = dense[i % dense.length];
      totalLen += Math.hypot(b.x - a.x, b.y - a.y);
      cumLen.push(totalLen);
    }

    // Shift s=0 to start/finish line near control[1] (bottom straight, heading right)
    const startSearchX = 1900;
    const startSearchY = 2050;
    let startIdxDense = 0;
    let bestD = Infinity;
    for (let i = 0; i < dense.length; i++) {
      const d = Math.hypot(dense[i].x - startSearchX, dense[i].y - startSearchY);
      if (d < bestD) {
        bestD = d;
        startIdxDense = i;
      }
    }
    const startOffsetLen = cumLen[startIdxDense];

    function sampleAtArcLength(sRaw) {
      let s = ((sRaw + startOffsetLen) % totalLen + totalLen) % totalLen;
      let lo = 0;
      let hi = dense.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumLen[mid + 1] <= s) lo = mid + 1;
        else hi = mid;
      }
      const segLen = cumLen[lo + 1] - cumLen[lo] || 1;
      const t = (s - cumLen[lo]) / segLen;
      const a = dense[lo];
      const b = dense[(lo + 1) % dense.length];
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      };
    }

    // Build uniform arc-length samples
    const N = CFG.TRACK_SAMPLES;
    const samples = [];
    for (let i = 0; i < N; i++) {
      const s = (i / N) * totalLen;
      const p = sampleAtArcLength(s);
      samples.push({ x: p.x, y: p.y, s, tx: 1, ty: 0, nx: 0, ny: 1, angle: 0, curvature: 0 });
    }

    for (let i = 0; i < N; i++) {
      const prev = samples[(i - 2 + N) % N];
      const next = samples[(i + 2) % N];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const tx = dx / len;
      const ty = dy / len;
      // Right-hand normal (screen coords: +y down)
      const nx = -ty;
      const ny = tx;
      const cur = samples[i];
      cur.tx = tx;
      cur.ty = ty;
      cur.nx = nx;
      cur.ny = ny;
      cur.angle = Math.atan2(ty, tx);
    }

    for (let i = 0; i < N; i++) {
      const a = samples[(i - 5 + N) % N].angle;
      const b = samples[(i + 5) % N].angle;
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      samples[i].curvature = d; // signed turn angle over 10 sample steps
    }

    function getSampleAtS(s) {
      const norm = ((s % totalLen) + totalLen) % totalLen;
      const f = (norm / totalLen) * N;
      const i0 = Math.floor(f) % N;
      const i1 = (i0 + 1) % N;
      const t = f - Math.floor(f);
      const a = samples[i0];
      const b = samples[i1];
      let dAng = b.angle - a.angle;
      while (dAng > Math.PI) dAng -= Math.PI * 2;
      while (dAng < -Math.PI) dAng += Math.PI * 2;
      const angle = a.angle + dAng * t;
      const tx = Math.cos(angle);
      const ty = Math.sin(angle);
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        tx,
        ty,
        nx: -ty,
        ny: tx,
        angle,
        s: norm,
        curvature: a.curvature + (b.curvature - a.curvature) * t,
      };
    }

    function pointOnTrack(s, lateral) {
      const smp = getSampleAtS(s);
      return {
        x: smp.x + smp.nx * lateral,
        y: smp.y + smp.ny * lateral,
        angle: smp.angle,
        nx: smp.nx,
        ny: smp.ny,
        tx: smp.tx,
        ty: smp.ty,
      };
    }

    // Closest point query (optional hintIndex for fast O(1) lookup)
    function closestPoint(x, y, hintIndex) {
      let bestIdx = 0;
      let bestD2 = Infinity;
      if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < N) {
        const win = 28;
        for (let k = -win; k <= win; k++) {
          const idx = (hintIndex + k + N) % N;
          const p = samples[idx];
          const dx = x - p.x;
          const dy = y - p.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = idx;
          }
        }
      }
      if (bestD2 > 340 * 340) {
        for (let i = 0; i < N; i++) {
          const p = samples[i];
          const dx = x - p.x;
          const dy = y - p.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
      }
      const smp = samples[bestIdx];
      const dx = x - smp.x;
      const dy = y - smp.y;
      const along = dx * smp.tx + dy * smp.ty;
      const lateral = dx * smp.nx + dy * smp.ny;
      const s = ((smp.s + along) % totalLen + totalLen) % totalLen;
      return {
        index: bestIdx,
        s,
        lateral,
        dist: Math.abs(lateral),
        sample: smp,
      };
    }

    // 4 rows of 3 item boxes = 12 item boxes total
    const itemRowFractions = [0.13, 0.34, 0.62, 0.84];
    const itemLateralOffsets = [-76, 0, 76];
    const itemSpawns = [];
    let boxId = 0;
    for (let r = 0; r < itemRowFractions.length; r++) {
      const s = itemRowFractions[r] * totalLen;
      for (let c = 0; c < itemLateralOffsets.length; c++) {
        const pos = pointOnTrack(s, itemLateralOffsets[c]);
        itemSpawns.push({
          id: boxId++,
          row: r,
          col: c,
          s,
          lateral: itemLateralOffsets[c],
          x: pos.x,
          y: pos.y,
        });
      }
    }

    // Decorative props (guaranteed clear of track asphalt & shoulder)
    const propRng = MLGP.createRng(20261222);
    const props = {
      trees: [],
      stands: [],
      chevrons: [],
      lamps: [],
      pond: { x: 1850, y: 1260, rx: 370, ry: 210 },
    };

    // Grandstands along start/finish and north mirror straight
    for (let i = 0; i < 4; i++) {
      const s = (0.985 + i * 0.022) * totalLen;
      const pt = pointOnTrack(s, CFG.TRACK_HALF_WIDTH + 96);
      props.stands.push({ x: pt.x, y: pt.y, angle: pt.angle, w: 128, h: 46, color: i % 2 === 0 ? '#e8414d' : '#f2f5fb' });
    }
    for (let i = 0; i < 3; i++) {
      const s = (0.475 + i * 0.025) * totalLen;
      const pt = pointOnTrack(s, -(CFG.TRACK_HALF_WIDTH + 98));
      props.stands.push({ x: pt.x, y: pt.y, angle: pt.angle + Math.PI, w: 126, h: 44, color: i % 2 === 0 ? '#9b4dff' : '#35e0f2' });
    }

    // Corner chevron signs on sharp outer edges
    for (let i = 0; i < N; i += 8) {
      const smp = samples[i];
      if (Math.abs(smp.curvature) > 0.24) {
        const outerSide = smp.curvature > 0 ? -1 : 1;
        const lat = outerSide * (CFG.TRACK_HALF_WIDTH + 48);
        props.chevrons.push({
          x: smp.x + smp.nx * lat,
          y: smp.y + smp.ny * lat,
          angle: smp.angle,
          side: outerSide,
          mirror: i >= N * 0.48 && i <= N * 0.98,
        });
      }
    }

    // Trackside lamp posts
    for (let i = 0; i < N; i += 20) {
      const smp = samples[i];
      const side = (i / 20) % 2 === 0 ? 1 : -1;
      const lat = side * (CFG.TRACK_HALF_WIDTH + 54);
      props.lamps.push({
        x: smp.x + smp.nx * lat,
        y: smp.y + smp.ny * lat,
        mirror: smp.s >= totalLen * CFG.MIRROR_GATE_S,
      });
    }

    // Scenic trees scattered safely outside the track and central pond
    for (let t = 0; t < 260; t++) {
      const tx = 110 + propRng() * (CFG.WORLD_W - 220);
      const ty = 110 + propRng() * (CFG.WORLD_H - 220);
      const near = closestPoint(tx, ty);
      if (near.dist < CFG.TRACK_HALF_WIDTH + 108) continue;
      // Avoid pond interior
      const pdx = (tx - props.pond.x) / (props.pond.rx + 46);
      const pdy = (ty - props.pond.y) / (props.pond.ry + 46);
      if (pdx * pdx + pdy * pdy < 1) continue;
      // Avoid overlapping grandstands
      let blocked = false;
      for (const st of props.stands) {
        if (Math.hypot(tx - st.x, ty - st.y) < 115) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      props.trees.push({
        x: tx,
        y: ty,
        r: 22 + propRng() * 24,
        shade: propRng(),
        pine: propRng() > 0.62,
        mirrorTint: near.s >= totalLen * CFG.MIRROR_GATE_S && near.s < totalLen * 0.96,
      });
    }

    const mirrorGateS = totalLen * CFG.MIRROR_GATE_S;
    const mirrorGate = getSampleAtS(mirrorGateS);
    const startLine = getSampleAtS(0);

    // Precompute bounding box for minimap
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of samples) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }

    const track = {
      samples,
      totalLen,
      mirrorGateS,
      mirrorGate,
      startLine,
      itemSpawns,
      props,
      bounds: { minX, maxX, minY, maxY },
      getSampleAtS,
      pointOnTrack,
      closestPoint,
      bgCanvas: null,
    };

    track.bgCanvas = bakeTrackCanvas(track);
    return track;
  }

  function traceLoop(ctx, samples) {
    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y);
    for (let i = 1; i < samples.length; i++) {
      ctx.lineTo(samples[i].x, samples[i].y);
    }
    ctx.closePath();
  }

  function bakeTrackCanvas(track) {
    const scale = 0.75; // crisp yet memory-friendly offscreen bake (2850x1950)
    const cw = Math.round(CFG.WORLD_W * scale);
    const ch = Math.round(CFG.WORLD_H * scale);
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d');
    ctx.scale(scale, scale);

    const { samples, props, totalLen } = track;
    const rng = MLGP.createRng(771199);

    // 1. Lush mowed grass base with diagonal stripes
    ctx.fillStyle = PAL.grassBase;
    ctx.fillRect(0, 0, CFG.WORLD_W, CFG.WORLD_H);
    ctx.save();
    ctx.fillStyle = PAL.grassStripe;
    ctx.translate(CFG.WORLD_W * 0.5, CFG.WORLD_H * 0.5);
    ctx.rotate(-0.22);
    for (let x = -2800; x < 2800; x += 150) {
      ctx.fillRect(x, -2600, 75, 5200);
    }
    ctx.restore();

    // Subtle turf patches
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(30, 82, 42, 0.16)' : 'rgba(130, 220, 120, 0.11)';
      ctx.beginPath();
      ctx.ellipse(rng() * CFG.WORLD_W, rng() * CFG.WORLD_H, 80 + rng() * 140, 40 + rng() * 80, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Central scenic lagoon with sandy shore & foam ring
    const pond = props.pond;
    ctx.save();
    ctx.translate(pond.x, pond.y);
    ctx.fillStyle = PAL.sand;
    ctx.beginPath();
    ctx.ellipse(0, 0, pond.rx + 28, pond.ry + 24, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.waterShallow;
    ctx.beginPath();
    ctx.ellipse(0, 0, pond.rx, pond.ry, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAL.waterDeep;
    ctx.beginPath();
    ctx.ellipse(-12, -8, pond.rx * 0.78, pond.ry * 0.74, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PAL.waterFoam;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, pond.rx - 14, pond.ry - 14, -0.08, 0, Math.PI * 2);
    ctx.stroke();
    // Gentle ripple highlights
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const rx = -pond.rx * 0.5 + (i % 4) * 115;
      const ry = -pond.ry * 0.35 + Math.floor(i / 4) * 95;
      ctx.beginPath();
      ctx.moveTo(rx - 22, ry);
      ctx.quadraticCurveTo(rx, ry - 6, rx + 22, ry);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Soft outer gravel/sand runoff & barrier outline
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    traceLoop(ctx, samples);
    ctx.strokeStyle = 'rgba(20, 42, 26, 0.25)';
    ctx.lineWidth = (CFG.WALL_MARGIN + 10) * 2;
    ctx.stroke();

    traceLoop(ctx, samples);
    ctx.strokeStyle = PAL.grassDark;
    ctx.lineWidth = (CFG.TRACK_HALF_WIDTH + 66) * 2;
    ctx.stroke();

    // Outer white/slate guard barrier ring
    traceLoop(ctx, samples);
    ctx.strokeStyle = PAL.barrierDark;
    ctx.lineWidth = (CFG.WALL_MARGIN + 4) * 2;
    ctx.stroke();
    traceLoop(ctx, samples);
    ctx.strokeStyle = PAL.grassBase;
    ctx.lineWidth = (CFG.WALL_MARGIN - 5) * 2;
    ctx.stroke();

    // Gravel runoff strip
    traceLoop(ctx, samples);
    ctx.strokeStyle = PAL.sand;
    ctx.lineWidth = (CFG.TRACK_HALF_WIDTH + CFG.SHOULDER_WIDTH + 10) * 2;
    ctx.stroke();

    // Main asphalt roadbed
    traceLoop(ctx, samples);
    ctx.strokeStyle = PAL.asphalt;
    ctx.lineWidth = CFG.TRACK_HALF_WIDTH * 2;
    ctx.stroke();

    // Subtle mirror-sector violet asphalt wash on second half (between Mirror Gate and Finish)
    const midIdx = Math.floor(samples.length * CFG.MIRROR_GATE_S);
    ctx.beginPath();
    ctx.moveTo(samples[midIdx].x, samples[midIdx].y);
    for (let i = midIdx + 1; i < samples.length; i++) {
      ctx.lineTo(samples[i].x, samples[i].y);
    }
    ctx.strokeStyle = PAL.asphaltMirror;
    ctx.lineWidth = CFG.TRACK_HALF_WIDTH * 2;
    ctx.stroke();

    // Subtle asphalt texture grain flecks
    ctx.save();
    for (let i = 0; i < samples.length; i += 1) {
      const smp = samples[i];
      for (let g = 0; g < 6; g++) {
        const lat = (rng() - 0.5) * CFG.TRACK_HALF_WIDTH * 1.85;
        ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(smp.x + smp.nx * lat, smp.y + smp.ny * lat, 3.5, 3.5);
      }
    }
    ctx.restore();

    // Racing line rubber groove
    traceLoop(ctx, samples);
    ctx.strokeStyle = PAL.asphaltGroove;
    ctx.lineWidth = CFG.TRACK_HALF_WIDTH * 0.72;
    ctx.stroke();

    // Alternating rumble curbs (red/white first half, purple/cyan mirror half!)
    for (let i = 0; i < samples.length; i++) {
      const a = samples[i];
      const b = samples[(i + 1) % samples.length];
      const isMirrorHalf = a.s >= totalLen * CFG.MIRROR_GATE_S;
      const even = Math.floor(i / 2) % 2 === 0;
      const col = isMirrorHalf
        ? (even ? PAL.curbPurple : PAL.curbCyan)
        : (even ? PAL.curbRed : PAL.curbWhite);
      ctx.strokeStyle = col;
      ctx.lineWidth = 17;
      for (const side of [-1, 1]) {
        const off = side * (CFG.TRACK_HALF_WIDTH + 6);
        ctx.beginPath();
        ctx.moveTo(a.x + a.nx * off, a.y + a.ny * off);
        ctx.lineTo(b.x + b.nx * off, b.y + b.ny * off);
        ctx.stroke();
      }
    }

    // Crisp track edge white lines
    for (const side of [-1, 1]) {
      const off = side * (CFG.TRACK_HALF_WIDTH - 4);
      ctx.beginPath();
      for (let i = 0; i <= samples.length; i++) {
        const p = samples[i % samples.length];
        const px = p.x + p.nx * off;
        const py = p.y + p.ny * off;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Center dashed lane guide (subtle purple-tinted in mirror sector)
    for (let i = 0; i < samples.length; i += 4) {
      const a = samples[i];
      const b = samples[(i + 2) % samples.length];
      const isMirrorHalf = a.s >= totalLen * CFG.MIRROR_GATE_S;
      ctx.strokeStyle = isMirrorHalf ? 'rgba(218, 128, 255, 0.34)' : PAL.asphaltLine;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Subtle directional chevrons painted on asphalt inside mirror sector
    for (let i = 20; i < samples.length; i += 34) {
      const smp = samples[i];
      const isMirror = smp.s >= totalLen * CFG.MIRROR_GATE_S;
      ctx.save();
      ctx.translate(smp.x, smp.y);
      ctx.rotate(smp.angle);
      ctx.strokeStyle = isMirror ? 'rgba(182, 92, 255, 0.22)' : 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-14, -36);
      ctx.lineTo(14, 0);
      ctx.lineTo(-14, 36);
      ctx.stroke();
      ctx.restore();
    }

    // Painted Start/Finish checkered line
    const st = track.startLine;
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.rotate(st.angle);
    const cols = 3;
    const rows = 16;
    const cwCell = 14;
    const chCell = (CFG.TRACK_HALF_WIDTH * 2) / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#ffffff' : '#161922';
        ctx.fillRect(-cwCell * 1.5 + col * cwCell, -CFG.TRACK_HALF_WIDTH + r * chCell, cwCell, chCell + 0.5);
      }
    }
    ctx.restore();

    // Painted starting grid brackets (8 slots, 2 columns x 4 rows)
    for (let slot = 0; slot < CFG.TOTAL_KARTS; slot++) {
      const row = Math.floor(slot / 2);
      const col = slot % 2;
      const gs = totalLen - (72 + row * 72);
      const lat = col === 0 ? -48 : 48;
      const pt = track.pointOnTrack(gs, lat);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.angle);
      ctx.strokeStyle = slot === CFG.PLAYER_START_SLOT ? 'rgba(25, 226, 196, 0.85)' : 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(10, -24);
      ctx.lineTo(26, -24);
      ctx.lineTo(26, 24);
      ctx.lineTo(10, 24);
      ctx.stroke();
      ctx.restore();
    }

    // Painted Mirror Gate road strip under overhead laser arch
    const mg = track.mirrorGate;
    ctx.save();
    ctx.translate(mg.x, mg.y);
    ctx.rotate(mg.angle);
    const mgGrad = ctx.createLinearGradient(-46, 0, 46, 0);
    mgGrad.addColorStop(0, 'rgba(177, 76, 255, 0)');
    mgGrad.addColorStop(0.5, 'rgba(220, 120, 255, 0.65)');
    mgGrad.addColorStop(1, 'rgba(57, 240, 255, 0)');
    ctx.fillStyle = mgGrad;
    ctx.fillRect(-46, -CFG.TRACK_HALF_WIDTH, 92, CFG.TRACK_HALF_WIDTH * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -CFG.TRACK_HALF_WIDTH);
    ctx.lineTo(0, CFG.TRACK_HALF_WIDTH);
    ctx.stroke();
    ctx.restore();

    // Painted pad markings underneath each of the 12 item boxes
    for (const sp of track.itemSpawns) {
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(-20, -20, 40, 40);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-20, -20, 40, 40);
      ctx.restore();
    }

    // Outer trackside corner chevrons
    for (const chv of props.chevrons) {
      ctx.save();
      ctx.translate(chv.x, chv.y);
      ctx.rotate(chv.angle);
      ctx.fillStyle = '#1b202b';
      ctx.fillRect(-16, -9, 32, 18);
      ctx.strokeStyle = chv.mirror ? '#d178ff' : '#ffd83b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.lineTo(6, 0);
      ctx.lineTo(-6, 6);
      ctx.stroke();
      ctx.restore();
    }

    // Grandstands with colorful spectator dots
    for (const st of props.stands) {
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.rotate(st.angle);
      ctx.fillStyle = PAL.shadow;
      ctx.fillRect(-st.w / 2 + 7, -st.h / 2 + 8, st.w, st.h);
      ctx.fillStyle = '#2a303f';
      ctx.fillRect(-st.w / 2, -st.h / 2, st.w, st.h);
      ctx.fillStyle = st.color;
      ctx.fillRect(-st.w / 2, -st.h / 2, st.w, 12);
      ctx.fillRect(-st.w / 2, st.h / 2 - 8, st.w, 8);
      const specCols = ['#ff5f7e', '#ffe45e', '#6df5ff', '#ffffff', '#b86dff', '#73ff95'];
      for (let rx = -st.w / 2 + 10; rx < st.w / 2 - 8; rx += 11) {
        for (let ry = -st.h / 2 + 18; ry < st.h / 2 - 12; ry += 10) {
          ctx.fillStyle = specCols[Math.floor(rng() * specCols.length)];
          ctx.beginPath();
          ctx.arc(rx, ry, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Trackside lamp posts
    for (const lp of props.lamps) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.arc(lp.x + 4, lp.y + 5, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d7deea';
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lp.mirror ? '#e08cff' : '#fff5c2';
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Trees (round canopy & pine accents)
    for (const tr of props.trees) {
      ctx.fillStyle = PAL.shadow;
      ctx.beginPath();
      ctx.arc(tr.x + 9, tr.y + 11, tr.r * 0.94, 0, Math.PI * 2);
      ctx.fill();

      if (tr.pine) {
        ctx.fillStyle = tr.mirrorTint ? '#285249' : '#225934';
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = tr.mirrorTint ? '#34736a' : '#2f7a44';
        ctx.beginPath();
        ctx.arc(tr.x - 2, tr.y - 2, tr.r * 0.68, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = tr.mirrorTint ? '#499e94' : '#4ca45a';
        ctx.beginPath();
        ctx.arc(tr.x - 4, tr.y - 4, tr.r * 0.36, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const base = tr.shade > 0.5 ? '#2f7b3e' : '#3b8c42';
        const hi = tr.shade > 0.5 ? '#55b254' : '#69c45a';
        ctx.fillStyle = base;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hi;
        ctx.beginPath();
        ctx.arc(tr.x - tr.r * 0.24, tr.y - tr.r * 0.24, tr.r * 0.66, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return c;
  }

  MLGP.createTrack = createTrack;
})(window);
