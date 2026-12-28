// Ses: WebAudio ile sentezlenen ahşap tıkırtıları (dosya yok, harici istek yok).
import { STORAGE_KEYS } from './config.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class SoundKit {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEYS.sound); } catch { /* yoksay */ }
    this.enabled = saved !== '0';
    this._recent = [];
    this._lastMechanical = 0;
  }

  _ensure() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      return false;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.55 : 0;
    // Yumuşak limitleyici: çöküş anında üst üste binen tıkırtılar bozulmasın.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.003;
    comp.release.value = 0.16;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 0.5);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;
    return true;
  }

  /** Kullanıcı etkileşiminden sonra ses bağlamını uyandır. */
  unlock() {
    if (!this._ensure()) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setEnabled(on) {
    this.enabled = !!on;
    try { localStorage.setItem(STORAGE_KEYS.sound, this.enabled ? '1' : '0'); } catch { /* yoksay */ }
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(this.enabled ? 0.55 : 0, this.ctx.currentTime, 0.02);
    }
    if (this.enabled) this.unlock();
  }

  toggle() {
    this.setEnabled(!this.enabled);
    if (this.enabled) this.ui();
    return this.enabled;
  }

  _tone(t, { freq, freqEnd, gain, decay, type = 'triangle' }) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + decay);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + decay + 0.03);
  }

  _burst(t, { freq, q = 1.2, gain, decay }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t, Math.random() * 0.3, decay + 0.05);
  }

  _gate(now, windowMs = 140, max = 7) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return false;
    this._recent = this._recent.filter((t) => now - t < windowMs);
    if (this._recent.length >= max) return false;
    this._recent.push(now);
    return true;
  }

  /** Ahşap tıkırtısı. strength 0..1, pitch ~0.7..1.4 */
  clack(strength = 0.6, pitch = 1, when = 0) {
    if (!this.ctx) { if (!this._ensure()) return; }
    const ctx = this.ctx;
    const now = ctx.currentTime + when;
    if (!this._gate(now)) return;
    const s = clamp(strength, 0.05, 1);
    const p = pitch * (0.94 + Math.random() * 0.12);
    this._burst(now, { freq: 1500 * p, q: 1.1, gain: 0.5 * s, decay: 0.04 + 0.02 * s });
    this._tone(now, { freq: 520 * p, freqEnd: 360 * p, gain: 0.34 * s, decay: 0.075 + 0.04 * s });
    this._tone(now, { freq: 1040 * p, freqEnd: 780 * p, gain: 0.16 * s, decay: 0.04 });
    this._tone(now, { freq: 168, freqEnd: 118, gain: 0.3 * s, decay: 0.09 + 0.04 * s, type: 'sine' });
  }

  /** Bloğu kavrama: kısa, yumuşak tık. */
  pick() {
    if (!this.ctx) { if (!this._ensure()) return; }
    if (!this._gate(this.ctx.currentTime)) return;
    const t = this.ctx.currentTime;
    this._burst(t, { freq: 900, q: 0.9, gain: 0.16, decay: 0.05 });
    this._tone(t, { freq: 330, freqEnd: 260, gain: 0.16, decay: 0.06 });
  }

  /** Bloğu yuvaya bırakma: tok bir "tak" ve kısa oturma tıkırtısı. */
  place(strength = 0.85) {
    if (!this.ctx) { if (!this._ensure()) return; }
    const t = this.ctx.currentTime;
    if (!this._gate(t)) return;
    const s = clamp(strength, 0.2, 1);
    this._burst(t, { freq: 1250, q: 1.0, gain: 0.5 * s, decay: 0.05 });
    this._tone(t, { freq: 430, freqEnd: 300, gain: 0.42 * s, decay: 0.11 });
    this._tone(t, { freq: 860, freqEnd: 640, gain: 0.2 * s, decay: 0.05 });
    this._tone(t, { freq: 150, freqEnd: 104, gain: 0.36 * s, decay: 0.12, type: 'sine' });
    this._burst(t + 0.07, { freq: 1700, q: 1.4, gain: 0.18 * s, decay: 0.035 });
    this._tone(t + 0.07, { freq: 620, freqEnd: 480, gain: 0.12 * s, decay: 0.05 });
  }

  /** Erken bırakma / geri kayma. */
  returnDrop() {
    if (!this.ctx) { if (!this._ensure()) return; }
    const t = this.ctx.currentTime;
    if (!this._gate(t)) return;
    this._burst(t, { freq: 800, q: 0.8, gain: 0.24, decay: 0.06 });
    this._tone(t, { freq: 300, freqEnd: 220, gain: 0.24, decay: 0.09 });
    this._burst(t + 0.11, { freq: 1100, q: 1.2, gain: 0.14, decay: 0.04 });
  }

  /** Kule yeniden kurulurken blokların dizilme tıkırtıları. */
  shuffle(count = 6) {
    if (!this.ctx) { if (!this._ensure()) return; }
    if (!this.enabled || this.ctx.state !== 'running') return;
    for (let i = 0; i < count; i++) {
      const when = 0.02 + i * 0.055 + Math.random() * 0.03;
      this._burst(this.ctx.currentTime + when, { freq: 1300 + Math.random() * 600, q: 1.2, gain: 0.12 + Math.random() * 0.08, decay: 0.035 });
      this._tone(this.ctx.currentTime + when, { freq: 420 + Math.random() * 180, freqEnd: 280, gain: 0.12, decay: 0.06 });
    }
  }

  /** Çöküş: art arda takırtılar ve tok bir gümleme. */
  collapse() {
    if (!this.ctx) { if (!this._ensure()) return; }
    const t = this.ctx.currentTime;
    if (!this.enabled || this.ctx.state !== 'running') return;
    const n = 10;
    for (let i = 0; i < n; i++) {
      const when = 0.02 + i * (0.05 + Math.random() * 0.06);
      const s = 0.35 + Math.random() * 0.45;
      const p = 0.72 + Math.random() * 0.6;
      const tt = t + when;
      this._burst(tt, { freq: 1400 * p, q: 1.1, gain: 0.42 * s, decay: 0.05 });
      this._tone(tt, { freq: 500 * p, freqEnd: 330 * p, gain: 0.34 * s, decay: 0.09 });
      this._tone(tt, { freq: 170, freqEnd: 110, gain: 0.28 * s, decay: 0.11, type: 'sine' });
    }
    this._tone(t + 0.28, { freq: 92, freqEnd: 48, gain: 0.5, decay: 0.34, type: 'sine' });
    this._burst(t + 0.28, { freq: 320, q: 0.7, gain: 0.3, decay: 0.18 });
  }

  /** Çarpışma hızına göre fiziksel takırtı (sürekli olaylardan). */
  impact(speed) {
    if (!this.enabled) return;
    if (speed < 1.6) return;
    const s = clamp(0.1 + (speed - 1.6) / 13, 0.12, 0.9);
    const p = 0.85 + Math.random() * 0.45;
    this.clack(s, p);
  }

  ui() {
    if (!this.enabled) return;
    if (!this._ensure()) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this._burst(t, { freq: 2400, q: 1.6, gain: 0.1, decay: 0.022 });
    this._tone(t, { freq: 760, freqEnd: 640, gain: 0.07, decay: 0.035 });
  }
}
