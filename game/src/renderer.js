/* MIRRORLINE GP — Layered 2D Canvas Renderer, World Mirror Transform, Purple Seam & Unflipped HUD */
(function (global) {
  'use strict';

  const MLGP = global.MLGP;
  const CFG = MLGP.CONFIG;
  const PAL = MLGP.PALETTE;

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const state = {
      canvas,
      ctx,
      width: 1280,
      height: 720,
      dpr: 1,
    };

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width || global.innerWidth || 1280));
      const h = Math.max(240, Math.round(rect.height || global.innerHeight || 720));
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      state.width = w;
      state.height = h;
      state.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    function worldToScreen(world, wx, wy, scaleX) {
      const cx = state.width * 0.5;
      const cy = state.height * 0.5;
      const dx = (wx - world.cam.x) * world.cam.zoom;
      const dy = (wy - world.cam.y) * world.cam.zoom;
      return {
        x: cx + dx * scaleX,
        y: cy + dy,
      };
    }

    function drawOilSlick(oil, t) {
      ctx.save();
      ctx.translate(oil.x, oil.y);
      const fade = Math.min(1, oil.life / 2.5);
      ctx.globalAlpha = fade;

      // Irregular glossy puddle
      ctx.fillStyle = '#120e1c';
      ctx.beginPath();
      const pts = 10;
      for (let i = 0; i < pts; i++) {
        const a = (i / pts) * Math.PI * 2;
        const r = oil.radius * (0.86 + Math.sin(a * 3 + oil.seed) * 0.17 + Math.cos(a * 2 - oil.seed) * 0.1);
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Iridescent sheen
      const sheen = ctx.createRadialGradient(-5, -5, 2, 0, 0, oil.radius);
      sheen.addColorStop(0, 'rgba(195, 92, 255, 0.58)');
      sheen.addColorStop(0.45, 'rgba(54, 224, 255, 0.32)');
      sheen.addColorStop(1, 'rgba(18, 14, 28, 0)');
      ctx.fillStyle = sheen;
      ctx.fill();

      // Specular glint
      ctx.fillStyle = `rgba(255, 255, 255, ${0.28 + Math.sin(t * 4 + oil.seed) * 0.12})`;
      ctx.beginPath();
      ctx.ellipse(-7, -7, 7, 3.5, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawItemBox(box, t) {
      if (!box.active) {
        // Respawn cooldown ring
        const pct = 1 - Math.max(0, box.respawnTimer / CFG.ITEM_RESPAWN_TIME);
        ctx.save();
        ctx.translate(box.x, box.y);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#c87cff';
        ctx.beginPath();
        ctx.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return;
      }

      const bob = Math.sin(box.phase) * 4.5;
      const hue = (t * 95 + box.id * 35) % 360;

      ctx.save();
      ctx.translate(box.x, box.y);

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
      ctx.beginPath();
      ctx.ellipse(0, 13, 19 - bob * 0.35, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Outer prism halo
      const halo = ctx.createRadialGradient(0, -6 + bob, 4, 0, -6 + bob, 32);
      halo.addColorStop(0, `hsla(${hue}, 100%, 72%, 0.55)`);
      halo.addColorStop(1, `hsla(${(hue + 90) % 360}, 100%, 60%, 0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, -6 + bob, 32, 0, Math.PI * 2);
      ctx.fill();

      // Rotating crystalline cube
      ctx.translate(0, -6 + bob);
      ctx.rotate(Math.sin(t * 2.1 + box.id) * 0.28 + Math.PI / 4);
      const sz = 16.5;
      const grad = ctx.createLinearGradient(-sz, -sz, sz, sz);
      grad.addColorStop(0, `hsl(${hue}, 95%, 64%)`);
      grad.addColorStop(0.5, `hsl(${(hue + 65) % 360}, 95%, 68%)`);
      grad.addColorStop(1, `hsl(${(hue + 140) % 360}, 95%, 60%)`);
      drawRoundedRect(ctx, -sz, -sz, sz * 2, sz * 2, 5);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.stroke();

      // Inner bevel highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.6;
      drawRoundedRect(ctx, -sz + 4, -sz + 4, (sz - 4) * 2, (sz - 4) * 2, 3);
      ctx.stroke();

      // Bold "?" mark (unrotated upright)
      ctx.rotate(-(Math.sin(t * 2.1 + box.id) * 0.28 + Math.PI / 4));
      ctx.font = '900 19px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(18, 12, 34, 0.72)';
      ctx.fillText('?', 1.5, 2.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('?', 0, 1);

      ctx.restore();
    }

    function drawKart(world, kart, t) {
      ctx.save();
      ctx.translate(kart.x, kart.y);

      // Soft contact shadow
      ctx.save();
      ctx.translate(5, 7 + kart.hopZ * 0.2);
      ctx.rotate(kart.angle + kart.spinAngle);
      ctx.fillStyle = 'rgba(8, 10, 18, 0.36)';
      drawRoundedRect(ctx, -23, -16, 46, 32, 11);
      ctx.fill();
      ctx.restore();

      // Apply hop lift and rotation
      ctx.translate(0, -kart.hopZ * 0.55);
      ctx.rotate(kart.angle + kart.spinAngle);

      // Boost flame exhaust cone
      if (kart.boostTimer > 0) {
        const flick = 0.8 + Math.sin(t * 50 + kart.id) * 0.25;
        ctx.save();
        ctx.fillStyle = '#ff9d24';
        ctx.beginPath();
        ctx.moveTo(-22, -7);
        ctx.lineTo(-48 * flick, 0);
        ctx.lineTo(-22, 7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fff391';
        ctx.beginPath();
        ctx.moveTo(-22, -4);
        ctx.lineTo(-37 * flick, 0);
        ctx.lineTo(-22, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Twin exhaust pipes
      ctx.fillStyle = '#2d3342';
      ctx.fillRect(-24, -10, 8, 5);
      ctx.fillRect(-24, 5, 8, 5);
      ctx.fillStyle = '#b4c0d4';
      ctx.fillRect(-25, -9, 3, 3);
      ctx.fillRect(-25, 6, 3, 3);

      // Rear rubber tires (wide slicks)
      ctx.fillStyle = '#181a21';
      drawRoundedRect(ctx, -18, -19, 16, 8, 3);
      ctx.fill();
      drawRoundedRect(ctx, -18, 11, 16, 8, 3);
      ctx.fill();

      // Front rubber tires (pivot with steering!)
      const frontSteer = kart.steerVisual * 0.42;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(11, side * 14.5);
        ctx.rotate(frontSteer);
        ctx.fillStyle = '#181a21';
        drawRoundedRect(ctx, -7, -3.8, 14, 7.6, 2.8);
        ctx.fill();
        ctx.fillStyle = '#5f687a';
        ctx.fillRect(-2, -1.5, 4, 3);
        ctx.restore();
      }

      // Rear spoiler wing
      ctx.fillStyle = kart.accent;
      drawRoundedRect(ctx, -22, -15, 7, 30, 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Main sculpted kart chassis
      ctx.fillStyle = kart.body;
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.quadraticCurveTo(21, -11, 8, -13);
      ctx.lineTo(-14, -14);
      ctx.quadraticCurveTo(-20, -10, -20, 0);
      ctx.quadraticCurveTo(-20, 10, -14, 14);
      ctx.lineTo(8, 13);
      ctx.quadraticCurveTo(21, 11, 24, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(10, 14, 24, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Center racing stripe
      ctx.fillStyle = kart.accent;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(14, -4);
      ctx.lineTo(-16, -4.5);
      ctx.lineTo(-16, 4.5);
      ctx.lineTo(14, 4);
      ctx.closePath();
      ctx.fill();

      // Side pod highlights
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      drawRoundedRect(ctx, -9, -11.5, 16, 3.2, 1.5);
      ctx.fill();
      drawRoundedRect(ctx, -9, 8.3, 16, 3.2, 1.5);
      ctx.fill();

      // Cockpit recess
      ctx.fillStyle = '#1b2030';
      drawRoundedRect(ctx, -10, -7, 15, 14, 6);
      ctx.fill();

      // Driver helmet + glossy visor
      ctx.fillStyle = kart.helmet;
      ctx.beginPath();
      ctx.arc(-2, 0, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Visor
      ctx.fillStyle = kart.visor;
      ctx.beginPath();
      ctx.arc(1.8, 0, 6.2, -0.78, 0.78);
      ctx.closePath();
      ctx.fill();

      // Helmet reflection
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(-4.5, -3, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // Player neon under-ring so YOU always pop instantly
      if (kart.isPlayer) {
        ctx.strokeStyle = world.mirrored ? 'rgba(216, 112, 255, 0.85)' : 'rgba(25, 226, 196, 0.85)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 27 + Math.sin(t * 7) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Shield energy dome
      if (kart.shieldTimer > 0) {
        const pulse = 0.7 + Math.sin(t * 10) * 0.2;
        const grad = ctx.createRadialGradient(0, 0, 12, 0, 0, 34);
        grad.addColorStop(0, 'rgba(70, 232, 255, 0.08)');
        grad.addColorStop(0.75, `rgba(70, 232, 255, ${0.28 * pulse})`);
        grad.addColorStop(1, `rgba(195, 110, 255, ${0.65 * pulse})`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(160, 248, 255, ${0.88 * pulse})`;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, 32, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Drift mini-turbo spark glow at rear wheels
      if (kart.drifting && kart.driftSparkLevel > 0) {
        const col = kart.driftSparkLevel === 2 ? '#e07aff' : '#ffad33';
        ctx.fillStyle = col;
        const sr = kart.driftSparkLevel === 2 ? 9 : 6;
        ctx.beginPath();
        ctx.arc(-18, kart.driftDir > 0 ? -16 : 16, sr * (0.8 + Math.sin(t * 36) * 0.25), 0, Math.PI * 2);
        ctx.fill();
      }

      // Spin-out stars
      if (kart.spinTimer > 0) {
        for (let i = 0; i < 3; i++) {
          const sa = t * 9 + (i * Math.PI * 2) / 3;
          ctx.fillStyle = '#ffe552';
          ctx.beginPath();
          ctx.arc(Math.cos(sa) * 20, Math.sin(sa) * 20, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    function drawOverheadGantries(track, t, mirrored) {
      // 1. Start / Finish checkered gantry arch
      const st = track.startLine;
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.rotate(st.angle);

      const hw = CFG.TRACK_HALF_WIDTH + 22;
      // Pillars shadow
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(-10, -hw - 6, 30, 18);
      ctx.fillRect(-10, hw - 12, 30, 18);
      // Overhead beam shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(10, -hw, 14, hw * 2);

      // Overhead gantry bar
      ctx.fillStyle = '#1f2533';
      ctx.fillRect(-10, -hw, 20, hw * 2);
      // Accent stripes
      for (let y = -hw + 8; y < hw - 12; y += 22) {
        ctx.fillStyle = Math.floor(y / 22) % 2 === 0 ? '#ffffff' : '#e8414d';
        ctx.fillRect(-6, y, 12, 11);
      }
      // Side pylons
      ctx.fillStyle = '#eef2f9';
      drawRoundedRect(ctx, -14, -hw - 12, 28, 20, 4);
      ctx.fill();
      drawRoundedRect(ctx, -14, hw - 8, 28, 20, 4);
      ctx.fill();
      ctx.restore();

      // 2. Glowing Purple Mirror Gate at exact half-lap!
      const mg = track.mirrorGate;
      ctx.save();
      ctx.translate(mg.x, mg.y);
      ctx.rotate(mg.angle);

      const pulse = 0.72 + Math.sin(t * 6.5) * 0.28;
      // Wide luminous energy field across the road
      const fieldGrad = ctx.createLinearGradient(-56, 0, 56, 0);
      fieldGrad.addColorStop(0, 'rgba(177, 76, 255, 0)');
      fieldGrad.addColorStop(0.35, `rgba(177, 76, 255, ${0.22 * pulse})`);
      fieldGrad.addColorStop(0.5, `rgba(255, 110, 232, ${0.62 * pulse})`);
      fieldGrad.addColorStop(0.65, `rgba(57, 240, 255, ${0.25 * pulse})`);
      fieldGrad.addColorStop(1, 'rgba(57, 240, 255, 0)');
      ctx.fillStyle = fieldGrad;
      ctx.fillRect(-56, -hw, 112, hw * 2);

      // Animated double laser ribbons
      ctx.strokeStyle = `rgba(232, 162, 255, ${0.9 * pulse})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let y = -hw; y <= hw; y += 12) {
        const x = Math.sin(y * 0.045 + t * 8) * 6;
        if (y === -hw) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = `rgba(57, 240, 255, ${0.85 * pulse})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let y = -hw; y <= hw; y += 12) {
        const x = -Math.sin(y * 0.045 + t * 8) * 6;
        if (y === -hw) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Overhead prism arch beam
      ctx.fillStyle = '#221436';
      ctx.fillRect(-10, -hw, 20, hw * 2);
      ctx.fillStyle = mirrored ? '#39f0ff' : '#d26eff';
      ctx.fillRect(-3, -hw + 8, 6, (hw - 8) * 2);

      // Glowing crystal diamonds along the arch
      for (let y = -hw + 28; y <= hw - 28; y += 52) {
        ctx.save();
        ctx.translate(0, y);
        ctx.rotate(Math.PI / 4 + t * 1.6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-6, -6, 12, 12);
        ctx.fillStyle = PAL.mirrorGlow;
        ctx.fillRect(-3.5, -3.5, 7, 7);
        ctx.restore();
      }

      // Twin pylon towers
      for (const py of [-hw - 12, hw - 10]) {
        ctx.fillStyle = '#1b112c';
        drawRoundedRect(ctx, -16, py, 32, 22, 6);
        ctx.fill();
        ctx.strokeStyle = '#d47cff';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = `rgba(255, 110, 240, ${pulse})`;
        ctx.beginPath();
        ctx.arc(0, py + 11, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawParticles(world) {
      for (const pt of world.particles) {
        const a = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = pt.color;
        if (pt.kind === 'confetti') {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.life * 11 + pt.size);
          ctx.fillRect(-pt.size * 0.7, -pt.size * 0.35, pt.size * 1.4, pt.size * 0.7);
        } else if (pt.kind === 'shard') {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(Math.atan2(pt.vy, pt.vx));
          ctx.beginPath();
          ctx.moveTo(pt.size * 1.6, 0);
          ctx.lineTo(-pt.size, -pt.size * 0.55);
          ctx.lineTo(-pt.size, pt.size * 0.55);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * (pt.kind === 'smoke' ? (1.4 - a * 0.4) : a), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    function drawSwapBeams(world) {
      for (const b of world.swapBeams) {
        const a = Math.max(0, b.life / b.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = '#ff6ef0';
        ctx.lineWidth = 8 * a;
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        const segs = 10;
        for (let i = 1; i < segs; i++) {
          const f = i / segs;
          const jitter = Math.sin(f * 26 + world.time * 40) * 16;
          const mx = b.x1 + (b.x2 - b.x1) * f;
          const my = b.y1 + (b.y2 - b.y1) * f;
          const dx = b.x2 - b.x1;
          const dy = b.y2 - b.y1;
          const len = Math.hypot(dx, dy) || 1;
          ctx.lineTo(mx - (dy / len) * jitter, my + (dx / len) * jitter);
        }
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6 * a;
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawMirrorSeamAndFlash(world) {
      const w = state.width;
      const h = state.height;

      // Subtle purple vignette border whenever mirrored mode is active
      if (world.mirrorFactor > 0.02) {
        const alpha = world.mirrorFactor * 0.34;
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.32, w * 0.5, h * 0.5, Math.max(w, h) * 0.68);
        grad.addColorStop(0, 'rgba(177, 76, 255, 0)');
        grad.addColorStop(1, `rgba(177, 76, 255, ${alpha})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      // Dramatic glowing purple vertical Mirror Seam + flash during crossing (and cover shot!)
      if (world.flipFlash > 0.01) {
        const f = world.flipFlash;
        // Full-screen violet/magenta wash
        ctx.fillStyle = `rgba(210, 120, 255, ${f * 0.24})`;
        ctx.fillRect(0, 0, w, h);

        // Centered vertical seam (or sweeping slightly on flip)
        const seamX = w * 0.5 + (world.shotMode === 'cover' ? 0 : (world.flipSeamT - 0.5) * w * 0.14);
        const beamW = 70 + f * 95;
        const sg = ctx.createLinearGradient(seamX - beamW, 0, seamX + beamW, 0);
        sg.addColorStop(0, 'rgba(177, 76, 255, 0)');
        sg.addColorStop(0.32, `rgba(177, 76, 255, ${f * 0.55})`);
        sg.addColorStop(0.5, `rgba(255, 255, 255, ${Math.min(1, f * 1.15)})`);
        sg.addColorStop(0.68, `rgba(57, 240, 255, ${f * 0.52})`);
        sg.addColorStop(1, 'rgba(57, 240, 255, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(seamX - beamW, 0, beamW * 2, h);

        // Razor-sharp glowing core line
        ctx.strokeStyle = `rgba(255, 224, 255, ${Math.min(1, f * 1.3)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(seamX, 0);
        ctx.lineTo(seamX, h);
        ctx.stroke();

        // Diagonal prism speed rays across seam
        ctx.save();
        ctx.strokeStyle = `rgba(235, 165, 255, ${f * 0.55})`;
        ctx.lineWidth = 2;
        for (let i = 0; i < 12; i++) {
          const ry = ((i + 0.5) / 12) * h;
          const span = 65 + (i % 3) * 45;
          ctx.beginPath();
          ctx.moveTo(seamX - span, ry + 14);
          ctx.lineTo(seamX + span, ry - 14);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    function drawItemIcon(itemKey, cx, cy, sz) {
      if (!itemKey) return;
      ctx.save();
      ctx.translate(cx, cy);
      if (itemKey === 'BOOST') {
        // Double flame chevron arrow
        ctx.fillStyle = '#ff9524';
        ctx.beginPath();
        ctx.moveTo(-sz * 0.7, -sz * 0.55);
        ctx.lineTo(sz * 0.15, 0);
        ctx.lineTo(-sz * 0.7, sz * 0.55);
        ctx.lineTo(-sz * 0.25, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffe552';
        ctx.beginPath();
        ctx.moveTo(-sz * 0.15, -sz * 0.65);
        ctx.lineTo(sz * 0.78, 0);
        ctx.lineTo(-sz * 0.15, sz * 0.65);
        ctx.lineTo(sz * 0.22, 0);
        ctx.closePath();
        ctx.fill();
      } else if (itemKey === 'SHIELD') {
        ctx.fillStyle = '#34d8ff';
        ctx.beginPath();
        ctx.moveTo(0, -sz * 0.78);
        ctx.lineTo(sz * 0.68, -sz * 0.36);
        ctx.lineTo(sz * 0.55, sz * 0.38);
        ctx.lineTo(0, sz * 0.82);
        ctx.lineTo(-sz * 0.55, sz * 0.38);
        ctx.lineTo(-sz * 0.68, -sz * 0.36);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#d4fbff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (itemKey === 'OIL') {
        ctx.fillStyle = '#241736';
        ctx.beginPath();
        ctx.ellipse(0, sz * 0.2, sz * 0.72, sz * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c87cff';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = '#50e4ff';
        ctx.beginPath();
        ctx.arc(-sz * 0.22, sz * 0.08, sz * 0.17, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d47cff';
        ctx.beginPath();
        ctx.moveTo(0, -sz * 0.72);
        ctx.quadraticCurveTo(sz * 0.35, -sz * 0.12, 0, sz * 0.06);
        ctx.quadraticCurveTo(-sz * 0.35, -sz * 0.12, 0, -sz * 0.72);
        ctx.fill();
      } else if (itemKey === 'SWAP') {
        ctx.strokeStyle = '#ff6ef0';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-sz * 0.58, -sz * 0.28);
        ctx.lineTo(sz * 0.45, -sz * 0.28);
        ctx.moveTo(sz * 0.22, -sz * 0.56);
        ctx.lineTo(sz * 0.55, -sz * 0.28);
        ctx.lineTo(sz * 0.22, 0);
        ctx.stroke();
        ctx.strokeStyle = '#55f2ff';
        ctx.beginPath();
        ctx.moveTo(sz * 0.58, sz * 0.28);
        ctx.lineTo(-sz * 0.45, sz * 0.28);
        ctx.moveTo(-sz * 0.22, 0);
        ctx.lineTo(-sz * 0.55, sz * 0.28);
        ctx.lineTo(-sz * 0.22, sz * 0.56);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawMinimap(world) {
      const w = state.width;
      const h = state.height;
      const mw = w < 640 ? 142 : 194;
      const mh = w < 640 ? 98 : 132;
      const pad = w < 640 ? 12 : 18;
      const mx = w - mw - pad;
      const my = h - mh - pad;

      // Unflipped HUD glass card
      ctx.save();
      drawRoundedRect(ctx, mx, my, mw, mh, 14);
      ctx.fillStyle = world.mirrored ? 'rgba(28, 16, 48, 0.80)' : 'rgba(14, 20, 32, 0.78)';
      ctx.fill();
      ctx.strokeStyle = world.mirrored ? 'rgba(210, 120, 255, 0.82)' : 'rgba(110, 232, 255, 0.42)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Label (always readable, unflipped!)
      ctx.font = '800 10px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = world.mirrored ? '#e49cff' : '#96f2ff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(world.mirrored ? 'MIRROR MAP' : 'TRACK MAP', mx + 10, my + 7);

      // Transform ONLY the map geometry left-to-right when mirrored!
      const b = world.track.bounds;
      const bw = b.maxX - b.minX;
      const bh = b.maxY - b.minY;
      const innerX = mx + 14;
      const innerY = my + 22;
      const innerW = mw - 28;
      const innerH = mh - 32;
      const sc = Math.min(innerW / bw, innerH / bh);
      const ox = (b.minX + b.maxX) * 0.5;
      const oy = (b.minY + b.maxY) * 0.5;
      const mapCx = innerX + innerW * 0.5;
      const mapCy = innerY + innerH * 0.5;
      const mapFlipX = 1 - 2 * world.mirrorFactor;

      ctx.save();
      ctx.translate(mapCx, mapCy);
      ctx.scale(mapFlipX, 1);

      // Track ribbon
      const smp = world.track.samples;
      ctx.beginPath();
      for (let i = 0; i < smp.length; i += 4) {
        const px = (smp[i].x - ox) * sc;
        const py = (smp[i].y - oy) * sc;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = world.mirrored ? '#c47dff' : '#d8e4f5';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Finish line tick (green/white)
      const st = world.track.startLine;
      ctx.strokeStyle = '#58ff9c';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo((st.x - ox) * sc - st.nx * 7, (st.y - oy) * sc - st.ny * 7);
      ctx.lineTo((st.x - ox) * sc + st.nx * 7, (st.y - oy) * sc + st.ny * 7);
      ctx.stroke();

      // Mirror Gate tick (glowing magenta)
      const mg = world.track.mirrorGate;
      ctx.strokeStyle = '#ff52e5';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo((mg.x - ox) * sc - mg.nx * 8, (mg.y - oy) * sc - mg.ny * 8);
      ctx.lineTo((mg.x - ox) * sc + mg.nx * 8, (mg.y - oy) * sc + mg.ny * 8);
      ctx.stroke();

      // All 8 karts
      for (const k of world.karts) {
        if (k.isPlayer) continue;
        ctx.fillStyle = k.body;
        ctx.beginPath();
        ctx.arc((k.x - ox) * sc, (k.y - oy) * sc, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Player highlighted pulsing marker
      const p = world.player;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc((p.x - ox) * sc, (p.y - oy) * sc, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#19e2c4';
      ctx.beginPath();
      ctx.arc((p.x - ox) * sc, (p.y - oy) * sc, 3.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();
    }

    function drawHUD(world) {
      if (world.phase === 'menu' || world.phase === 'finish') return;

      const w = state.width;
      const h = state.height;
      const p = world.player;
      const pad = w < 640 ? 12 : 18;

      // Top-left: Position + Lap + Mirror State pill
      ctx.save();
      drawRoundedRect(ctx, pad, pad, 178, 78, 14);
      ctx.fillStyle = world.mirrored ? 'rgba(28, 16, 48, 0.80)' : 'rgba(14, 20, 32, 0.78)';
      ctx.fill();
      ctx.strokeStyle = world.mirrored ? 'rgba(210, 120, 255, 0.78)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Position big numeral
      const posColors = ['#ffd93d', '#dce7f5', '#ff9b54', '#39f0ff'];
      const pCol = posColors[Math.min(3, p.rank - 1)];
      ctx.font = '900 40px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = pCol;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(MLGP.ordinal(p.rank), pad + 14, pad + 32);

      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.fillText('/ ' + CFG.TOTAL_KARTS, pad + 102, pad + 38);

      // Lap readout
      ctx.font = '800 13px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('LAP ' + Math.min(p.lap, CFG.TOTAL_LAPS) + ' / ' + CFG.TOTAL_LAPS, pad + 14, pad + 62);

      // Mirror mode indicator dot
      ctx.font = '800 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = world.mirrored ? '#e49cff' : '#73f5dc';
      ctx.fillText(world.mirrored ? '◈ MIRRORED' : '◇ NORMAL', pad + 166, pad + 62);
      ctx.restore();

      // Top-center: Compact Race Timer + event banner
      ctx.save();
      const tw = 128;
      drawRoundedRect(ctx, (w - tw) * 0.5, pad, tw, 36, 12);
      ctx.fillStyle = 'rgba(14, 20, 32, 0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.font = '800 17px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(MLGP.formatTime(world.raceTime), w * 0.5, pad + 19);
      ctx.restore();

      // Top-right: Item Slot card
      const ix = w - 102 - pad;
      ctx.save();
      drawRoundedRect(ctx, ix, pad, 102, 92, 14);
      ctx.fillStyle = world.mirrored ? 'rgba(28, 16, 48, 0.80)' : 'rgba(14, 20, 32, 0.78)';
      ctx.fill();
      const shownItem = p.itemRoulette > 0
        ? ['BOOST', 'SHIELD', 'OIL', 'SWAP'][Math.floor(world.time * 18) % 4]
        : p.item;
      ctx.strokeStyle = shownItem ? MLGP.ITEMS[shownItem].glow : 'rgba(255,255,255,0.24)';
      ctx.lineWidth = shownItem ? 2.6 : 1.8;
      ctx.stroke();

      ctx.font = '800 10px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('ITEM', ix + 51, pad + 7);

      if (shownItem) {
        drawItemIcon(shownItem, ix + 51, pad + 44, 22);
        ctx.font = '800 11px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = MLGP.ITEMS[shownItem].glow;
        ctx.fillText(MLGP.ITEMS[shownItem].label, ix + 51, pad + 68);
        ctx.font = '700 9px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.58)';
        ctx.fillText('SPACE', ix + 51, pad + 80);
      } else {
        ctx.font = '700 11px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.32)';
        ctx.fillText('EMPTY', ix + 51, pad + 44);
      }
      ctx.restore();

      // Bottom-left: Speedometer arc + Flip count
      const sx = pad;
      const sy = h - 98 - pad;
      ctx.save();
      drawRoundedRect(ctx, sx, sy, 148, 98, 14);
      ctx.fillStyle = world.mirrored ? 'rgba(28, 16, 48, 0.80)' : 'rgba(14, 20, 32, 0.78)';
      ctx.fill();
      ctx.strokeStyle = p.boostTimer > 0 ? '#ffcf3d' : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = p.boostTimer > 0 ? 2.4 : 1.8;
      ctx.stroke();

      const kmh = Math.round(p.speed * CFG.SPEED_TO_KMH);
      const maxKmh = 250;
      const pct = Math.min(1, kmh / maxKmh);
      const gx = sx + 74;
      const gy = sy + 64;
      const r = 42;
      ctx.lineCap = 'round';
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.arc(gx, gy, r, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();

      ctx.strokeStyle = p.boostTimer > 0 ? '#ffcf3d' : (world.mirrored ? '#d070ff' : '#39f0ff');
      ctx.beginPath();
      ctx.arc(gx, gy, r, Math.PI * 0.9, Math.PI * (0.9 + 1.2 * pct));
      ctx.stroke();

      ctx.font = '900 28px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = p.boostTimer > 0 ? '#ffe169' : '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(kmh), gx, gy - 4);
      ctx.font = '800 10px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.fillText('KM/H', gx, gy + 15);
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#e09aff';
      ctx.fillText('FLIPS: ' + world.flipCount, gx, sy + 87);
      ctx.restore();

      // Bottom-right: Mirrored Minimap
      drawMinimap(world);

      // Event banner (MIRROR FLIP!, FINAL LAP!, GO!, etc.)
      if (world.flipBannerTimer > 0 && world.flipBannerText && !world.showTitleBanner) {
        const alpha = Math.min(1, world.flipBannerTimer * 2.0);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '900 34px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const by = pad + 68;
        ctx.fillStyle = 'rgba(12, 8, 24, 0.72)';
        ctx.fillText(world.flipBannerText, w * 0.5 + 3, by + 3);
        ctx.fillStyle = world.flipBannerColor;
        ctx.fillText(world.flipBannerText, w * 0.5, by);
        ctx.restore();
      }

      // Wrong-way warning
      if (world.wrongWay && world.phase === 'racing') {
        const blink = Math.sin(world.time * 14) > 0;
        if (blink) {
          ctx.save();
          ctx.font = '900 30px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ff475c';
          ctx.fillText('◀ WRONG WAY ▶', w * 0.5, h * 0.24);
          ctx.restore();
        }
      }

      // Countdown 3-2-1 overlay
      if (world.phase === 'countdown') {
        const num = Math.max(1, Math.ceil(world.countdown - 0.15));
        const label = world.countdown <= 0.35 ? 'GO!' : String(num);
        const col = label === 'GO!' ? '#4dffb2' : (num === 1 ? '#ffe14d' : '#ff576a');
        ctx.save();
        ctx.translate(w * 0.5, h * 0.34);
        const pulse = 1 + (world.countdown % 1) * 0.28;
        ctx.scale(pulse, pulse);
        ctx.font = '900 92px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 10;
        ctx.strokeStyle = 'rgba(14, 10, 28, 0.85)';
        ctx.strokeText(label, 0, 0);
        ctx.fillStyle = col;
        ctx.fillText(label, 0, 0);
        ctx.restore();
      }

      // Cover screenshot stylized title banner
      if (world.showTitleBanner) {
        ctx.save();
        const bx = w * 0.5;
        const by = Math.max(115, h * 0.19);
        drawRoundedRect(ctx, bx - 285, by - 48, 570, 98, 22);
        ctx.fillStyle = 'rgba(14, 10, 32, 0.82)';
        ctx.fill();
        ctx.strokeStyle = '#d47cff';
        ctx.lineWidth = 3.5;
        ctx.stroke();

        ctx.font = 'italic 900 54px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const grad = ctx.createLinearGradient(bx - 210, by - 26, bx + 210, by + 18);
        grad.addColorStop(0, '#39f0ff');
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(1, '#ff52e5');
        ctx.fillStyle = grad;
        ctx.fillText('MIRRORLINE GP', bx, by - 7);

        ctx.font = '800 13px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#e6b8ff';
        ctx.fillText('MIRROR GATE FLIP  •  8 KARTS  •  3 LAPS  •  12 ITEM BOXES', bx, by + 29);
        ctx.restore();
      }
    }

    function render(world) {
      const w = state.width;
      const h = state.height;
      const dpr = state.dpr;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Deep lawn backdrop beyond map bounds
      ctx.fillStyle = PAL.grassDark;
      ctx.fillRect(0, 0, w, h);

      // Camera shake offset
      const sx = world.cam.shake > 0 ? (Math.sin(world.time * 73) * world.cam.shake) : 0;
      const sy = world.cam.shake > 0 ? (Math.cos(world.time * 61) * world.cam.shake) : 0;

      // World Mirror Transform: scaleX animates smoothly from +1 (Normal) to -1 (Mirrored)!
      // Passing through 0 gives an authentic physical mirror-flip illusion.
      let rawScaleX = 1 - 2 * world.mirrorFactor;
      if (Math.abs(rawScaleX) < 0.04) rawScaleX = rawScaleX >= 0 ? 0.04 : -0.04;

      ctx.save();
      ctx.translate(w * 0.5 + sx, h * 0.5 + sy);
      ctx.scale(rawScaleX, 1);
      ctx.scale(world.cam.zoom, world.cam.zoom);
      ctx.translate(-world.cam.x, -world.cam.y);

      // 1. Baked track & scenery
      ctx.drawImage(world.track.bgCanvas, 0, 0, CFG.WORLD_W, CFG.WORLD_H);

      // 2. Persistent skid marks
      ctx.lineCap = 'round';
      for (const sk of world.skids) {
        ctx.save();
        ctx.globalAlpha = sk.alpha;
        ctx.strokeStyle = sk.color;
        ctx.lineWidth = sk.width;
        ctx.beginPath();
        ctx.moveTo(sk.x1, sk.y1);
        ctx.lineTo(sk.x2, sk.y2);
        ctx.stroke();
        ctx.restore();
      }

      // 3. Oil slicks
      for (const oil of world.oils) {
        drawOilSlick(oil, world.time);
      }

      // 4. Item boxes
      for (const box of world.itemBoxes) {
        drawItemBox(box, world.time);
      }

      // 5. Karts (sorted slightly by y for clean overlap)
      const sortedKarts = world.karts.slice().sort((a, b) => a.y - b.y);
      for (const kart of sortedKarts) {
        drawKart(world, kart, world.time);
      }

      // 6. Overhead gantries (Start/Finish arch + pulsing purple Mirror Gate)
      drawOverheadGantries(world.track, world.time, world.mirrored);

      // 7. Swap warp beams & particles
      drawSwapBeams(world);
      drawParticles(world);

      ctx.restore(); // <-- End World Mirror Transform! Everything below is UNFLIPPED & razor-sharp!

      // Screen-space unflipped rival name tags (subtle)
      if (world.phase === 'racing' || world.phase === 'cover') {
        ctx.save();
        ctx.font = '800 10px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (const k of world.karts) {
          if (k.isPlayer && world.phase === 'racing') continue;
          const sp = worldToScreen(world, k.x, k.y - 34, rawScaleX);
          if (sp.x < -30 || sp.x > w + 30 || sp.y < -20 || sp.y > h + 20) continue;
          const txt = k.isPlayer ? 'YOU' : k.name;
          ctx.fillStyle = 'rgba(0,0,0,0.62)';
          ctx.fillText(txt, sp.x + 1, sp.y + 1);
          ctx.fillStyle = k.isPlayer ? '#39f0ff' : '#ffffff';
          ctx.fillText(txt, sp.x, sp.y);
        }
        ctx.restore();
      }

      // Screen-space unflipped floating callouts
      ctx.save();
      ctx.font = '900 17px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const c of world.callouts) {
        const sp = worldToScreen(world, c.x, c.y, rawScaleX);
        const alpha = Math.min(1, (c.life / c.maxLife) * 1.4);
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(10, 8, 22, 0.85)';
        ctx.strokeText(c.text, sp.x, sp.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, sp.x, sp.y);
      }
      ctx.restore();

      // Radial boost speed lines around viewport edges for arcade momentum
      if (world.player && world.player.boostTimer > 0 && (world.phase === 'racing' || world.phase === 'cover')) {
        const bAlpha = Math.min(0.65, world.player.boostTimer * 0.65);
        const cx = w * 0.5;
        const cy = h * 0.5;
        const innerR = Math.min(w, h) * 0.36;
        const outerR = Math.hypot(cx, cy);
        ctx.save();
        ctx.strokeStyle = world.mirrored
          ? `rgba(232, 162, 255, ${bAlpha})`
          : `rgba(255, 232, 128, ${bAlpha})`;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (let i = 0; i < 20; i++) {
          const ang = (i / 20) * Math.PI * 2 + Math.sin(world.time * 18 + i * 1.7) * 0.04;
          const r0 = innerR + ((i * 53 + Math.floor(world.time * 160)) % 95);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
          ctx.lineTo(cx + Math.cos(ang) * outerR, cy + Math.sin(ang) * outerR);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Mirror flip flash & glowing purple seam
      drawMirrorSeamAndFlash(world);

      // Unflipped HUD (position, lap, timer, item slot, speed, mirrored minimap)
      drawHUD(world);
    }

    resize();
    return {
      render,
      resize,
      state,
    };
  }

  MLGP.createRenderer = createRenderer;
})(window);
