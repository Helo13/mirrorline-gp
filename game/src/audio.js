/* MIRRORLINE GP — Procedural WebAudio Engine, SFX & Synthwave Music Loop (Zero External Files) */
(function (global) {
  'use strict';

  const MLGP = global.MLGP;

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.musicGain = null;
      this.engineOsc1 = null;
      this.engineOsc2 = null;
      this.engineGain = null;
      this.engineFilter = null;
      this.driftNoise = null;
      this.driftGain = null;
      this.driftFilter = null;
      this.muted = false;
      this.unlocked = false;
      this.musicTimer = null;
      this.beatStep = 0;
      this.playingMusic = false;
      this.musicFast = false;
      this.mirrored = false;
    }

    init() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.42;
        this.master.connect(this.ctx.destination);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.22;
        this.musicGain.connect(this.master);

        // Dual oscillator engine synth
        this.engineFilter = this.ctx.createBiquadFilter();
        this.engineFilter.type = 'lowpass';
        this.engineFilter.frequency.value = 340;
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0;

        this.engineOsc1 = this.ctx.createOscillator();
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc1.frequency.value = 68;
        this.engineOsc2 = this.ctx.createOscillator();
        this.engineOsc2.type = 'triangle';
        this.engineOsc2.frequency.value = 136;

        this.engineOsc1.connect(this.engineFilter);
        this.engineOsc2.connect(this.engineFilter);
        this.engineFilter.connect(this.engineGain);
        this.engineGain.connect(this.master);
        this.engineOsc1.start();
        this.engineOsc2.start();

        // Filtered noise for tire drift screech
        const bufLen = this.ctx.sampleRate * 1.5;
        const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
        this.driftNoise = this.ctx.createBufferSource();
        this.driftNoise.buffer = buf;
        this.driftNoise.loop = true;

        this.driftFilter = this.ctx.createBiquadFilter();
        this.driftFilter.type = 'bandpass';
        this.driftFilter.frequency.value = 1650;
        this.driftFilter.Q.value = 3.2;

        this.driftGain = this.ctx.createGain();
        this.driftGain.gain.value = 0;

        this.driftNoise.connect(this.driftFilter);
        this.driftFilter.connect(this.driftGain);
        this.driftGain.connect(this.master);
        this.driftNoise.start();

        this.unlocked = true;
      } catch (_err) {
        // Silently degrade if WebAudio is blocked
      }
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
      }
      return this.muted;
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    updateEngine(speedRatio, active, boosting, drifting, offtrack) {
      if (!this.unlocked || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (!active || this.muted) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.06);
        this.driftGain.gain.setTargetAtTime(0, now, 0.05);
        return;
      }
      const sp = Math.max(0, Math.min(1.6, speedRatio));
      const baseHz = 56 + sp * 112 + (boosting ? 46 : 0) + (this.mirrored ? 10 : 0);
      this.engineOsc1.frequency.setTargetAtTime(baseHz, now, 0.04);
      this.engineOsc2.frequency.setTargetAtTime(baseHz * (boosting ? 2.02 : 1.5), now, 0.04);
      this.engineFilter.frequency.setTargetAtTime(
        offtrack ? 280 : 320 + sp * 680 + (boosting ? 420 : 0),
        now,
        0.05
      );
      this.engineGain.gain.setTargetAtTime(0.06 + Math.min(0.11, sp * 0.08), now, 0.06);

      const screech = drifting && sp > 0.35 ? Math.min(0.09, sp * 0.075) : 0;
      this.driftGain.gain.setTargetAtTime(screech, now, 0.04);
      this.driftFilter.frequency.setTargetAtTime(offtrack ? 920 : 1550 + sp * 350, now, 0.05);
    }

    playTone(freq, dur, type, vol, slideTo, delay) {
      if (!this.unlocked || !this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.18, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    playNoiseBurst(dur, filterFreq, vol) {
      if (!this.unlocked || !this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = filterFreq || 900;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol || 0.15, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.master);
      src.start(t0);
    }

    countdown(go) {
      if (go) {
        this.playTone(880, 0.36, 'square', 0.16, 1320);
        this.playTone(1320, 0.42, 'triangle', 0.18, 1760, 0.04);
      } else {
        this.playTone(440, 0.16, 'triangle', 0.18, 390);
      }
    }

    mirrorFlip(toMirrored) {
      this.mirrored = !!toMirrored;
      if (toMirrored) {
        // Dramatic upward crystalline prism flip
        this.playTone(220, 0.38, 'sawtooth', 0.14, 880);
        this.playTone(440, 0.42, 'triangle', 0.16, 1320, 0.04);
        this.playTone(988, 0.25, 'sine', 0.13, 1480, 0.12);
        this.playNoiseBurst(0.28, 2200, 0.12);
      } else {
        // Crisp downward snap back to normal
        this.playTone(880, 0.34, 'sawtooth', 0.12, 260);
        this.playTone(1320, 0.28, 'triangle', 0.14, 520, 0.03);
        this.playTone(660, 0.24, 'sine', 0.12, 440, 0.11);
        this.playNoiseBurst(0.22, 1400, 0.10);
      }
    }

    itemPickup() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((n, i) => this.playTone(n, 0.09, 'triangle', 0.14, null, i * 0.045));
    }

    boost() {
      this.playTone(190, 0.42, 'sawtooth', 0.18, 690);
      this.playNoiseBurst(0.36, 1600, 0.16);
    }

    shield() {
      this.playTone(392, 0.25, 'sine', 0.16, 784);
      this.playTone(587, 0.3, 'triangle', 0.12, 1174, 0.06);
    }

    shieldBreak() {
      this.playTone(1240, 0.18, 'square', 0.12, 320);
      this.playNoiseBurst(0.18, 2800, 0.14);
    }

    oilDrop() {
      this.playTone(260, 0.14, 'sine', 0.15, 95);
    }

    spinOut() {
      this.playTone(720, 0.48, 'triangle', 0.16, 190);
      this.playTone(520, 0.26, 'sine', 0.10, 880, 0.14);
      this.playNoiseBurst(0.24, 1100, 0.12);
    }

    swap() {
      this.playTone(320, 0.12, 'square', 0.12, 960);
      this.playTone(960, 0.16, 'sawtooth', 0.13, 380, 0.10);
      this.playTone(1280, 0.22, 'sine', 0.14, 1760, 0.18);
    }

    bump() {
      this.playTone(125, 0.09, 'triangle', 0.16, 58);
      this.playNoiseBurst(0.06, 420, 0.10);
    }

    lap(isFinal) {
      if (isFinal) {
        [523, 659, 784, 1046, 1318].forEach((n, i) =>
          this.playTone(n, 0.18, 'square', 0.11, null, i * 0.07)
        );
      } else {
        [587, 784, 1046].forEach((n, i) =>
          this.playTone(n, 0.14, 'triangle', 0.14, null, i * 0.06)
        );
      }
    }

    finish(won) {
      const seq = won
        ? [523, 659, 784, 1046, 784, 1046, 1318]
        : [440, 523, 659, 587, 523];
      seq.forEach((n, i) =>
        this.playTone(n, i === seq.length - 1 ? 0.52 : 0.16, 'triangle', 0.15, null, i * 0.09)
      );
    }

    startMusic(fast) {
      this.musicFast = !!fast;
      if (this.playingMusic) return;
      this.playingMusic = true;
      this.scheduleMusicTick();
    }

    setMusicFast(fast) {
      this.musicFast = !!fast;
    }

    stopMusic() {
      this.playingMusic = false;
      if (this.musicTimer) {
        clearTimeout(this.musicTimer);
        this.musicTimer = null;
      }
    }

    scheduleMusicTick() {
      if (!this.playingMusic) return;
      const stepMs = this.musicFast ? 128 : 146; // ~103-117 BPM 16th-note pulse
      if (this.unlocked && this.ctx && !this.muted) {
        const now = this.ctx.currentTime;
        // Normal mode bright major/synthwave bass; mirrored shifts into moody harmonic minor!
        const bassNormal = [110, 110, 146.8, 110, 130.8, 130.8, 164.8, 146.8];
        const bassMirror = [110, 110, 138.6, 110, 123.5, 123.5, 164.8, 130.8];
        const arpNormal = [440, 554.4, 659.3, 880, 523.3, 659.3, 784, 659.3];
        const arpMirror = [440, 523.3, 659.3, 830.6, 493.9, 659.3, 784, 987.8];
        const step = this.beatStep % 16;

        // Punchy synth bass on 8th notes
        if (step % 2 === 0) {
          const bFreq = (this.mirrored ? bassMirror : bassNormal)[(step >> 1) % 8];
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(bFreq, now);
          const flt = this.ctx.createBiquadFilter();
          flt.type = 'lowpass';
          flt.frequency.value = this.mirrored ? 480 : 560;
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.18, now + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
          osc.connect(flt);
          flt.connect(g);
          g.connect(this.musicGain);
          osc.start(now);
          osc.stop(now + 0.21);
        }

        // Sparkling arpeggio every 2nd/3rd step
        if (step % 2 === 1 || step % 4 === 0) {
          const aFreq = (this.mirrored ? arpMirror : arpNormal)[step % 8];
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(aFreq, now);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.08, now + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
          osc.connect(g);
          g.connect(this.musicGain);
          osc.start(now);
          osc.stop(now + 0.13);
        }

        // Kick on quarters (0, 4, 8, 12)
        if (step % 4 === 0) {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(138, now);
          osc.frequency.exponentialRampToValueAtTime(38, now + 0.12);
          g.gain.setValueAtTime(0.30, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
          osc.connect(g);
          g.connect(this.musicGain);
          osc.start(now);
          osc.stop(now + 0.15);
        }

        this.beatStep++;
      }
      this.musicTimer = setTimeout(() => this.scheduleMusicTick(), stepMs);
    }
  }

  MLGP.SoundEngine = SoundEngine;
})(window);
