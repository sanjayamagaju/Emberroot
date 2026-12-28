/**
 * All sound is synthesised with the Web Audio API: effects, jungle ambience and a
 * generative percussion-and-kalimba score that thickens as the run speeds up.
 */
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17]; // minor pentatonic
const ROOT = 146.83; // D3
const note = (deg, oct = 0) => ROOT * 2 ** ((SCALE[((deg % 5) + 5) % 5] + 12 * (Math.floor(deg / 5) + oct)) / 12);
const PATTERNS = {
  low: ['x.....x...x.....', 'x.....x...x...x.'],
  high: ['....x.......x..x', '..x.x...x...x.x.'],
  shaker: ['x.xxx.xxx.xxx.xx'],
};

export class AudioManager {
  constructor(save) { this.save = save; this.ctx = null; this.intensity = 0; this.mode = 'menu'; this.night = 0; this.coinChain = 0; this.coinTime = 0; }

  /** Browsers only allow audio after a user gesture, so this runs on the first one. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !this.hidden) this.ctx.resume(); return; }
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctx) return;
    const c = this.ctx = new Ctx();
    this.master = c.createGain(); this.master.gain.value = this.save.data.muted ? 0 : 1;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    this.master.connect(comp).connect(c.destination);
    this.duck = c.createBiquadFilter(); this.duck.type = 'lowpass'; this.duck.frequency.value = 18000;
    this.music = c.createGain(); this.sfx = c.createGain();
    this.music.connect(this.duck).connect(this.master); this.sfx.connect(this.master);

    const len = c.sampleRate * 2, noise = this.noiseBuffer = c.createBuffer(1, len, c.sampleRate), d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const a = ir.getChannelData(ch); for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 3; }
    this.reverb = c.createConvolver(); this.reverb.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.32; this.reverb.connect(wet).connect(this.duck);
    this.sfxWet = c.createGain(); this.sfxWet.gain.value = 0.22; this.sfx.connect(this.sfxWet).connect(this.reverb);

    // distant water and wind
    const amb = c.createBufferSource(); amb.buffer = noise; amb.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 480; f.Q.value = 0.5;
    this.ambience = c.createGain(); this.ambience.gain.value = 0.045;
    amb.connect(f).connect(this.ambience).connect(this.sfx); amb.start();

    this.applyVolumes();
    this.step = 0; this.nextNote = c.currentTime + 0.1; this.nextBird = c.currentTime + 1;
    this.timer = setInterval(() => this.#schedule(), 40);
  }

  applyVolumes() {
    if (!this.ctx) return;
    const { music, sfx } = this.save.data.settings, t = this.ctx.currentTime;
    this.music.gain.setTargetAtTime(music * 0.55, t, 0.05); this.sfx.gain.setTargetAtTime(sfx, t, 0.05);
    this.master.gain.setTargetAtTime(this.save.data.muted ? 0 : 1, t, 0.03);
  }
  setMuted(m) { this.save.data.muted = m; this.save.save(); this.applyVolumes(); }
  /** 'menu' | 'run' | 'paused' | 'over' */
  setMode(mode) {
    this.mode = mode;
    this.duck?.frequency.setTargetAtTime(mode === 'paused' ? 380 : mode === 'over' ? 900 : 18000, this.ctx.currentTime, 0.12);
  }
  setHidden(hidden) { this.hidden = hidden; if (this.ctx) hidden ? this.ctx.suspend() : this.ctx.resume(); }

  // --- voices ---------------------------------------------------------------
  #tone(freq, { type = 'sine', dur = 0.2, gain = 0.2, to = 0, delay = 0, attack = 0.004, bus = this.sfx, at = null } = {}) {
    const c = this.ctx, t = (at ?? c.currentTime) + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.03);
  }
  #noise({ dur = 0.2, gain = 0.2, type = 'bandpass', freq = 1000, to = 0, q = 1, delay = 0, attack = 0.004, bus = this.sfx, at = null } = {}) {
    const c = this.ctx, t = (at ?? c.currentTime) + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuffer; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus); s.start(t, Math.random()); s.stop(t + dur + 0.03);
  }

  // --- effects --------------------------------------------------------------
  play(name, arg) { if (this.ctx && this.ctx.state === 'running') this[`$${name}`]?.(arg); }
  $step() { this.#noise({ dur: 0.07, gain: 0.13, type: 'lowpass', freq: 520 + Math.random() * 260 }); this.#tone(95, { dur: 0.06, gain: 0.09, to: 60 }); }
  $jump() { this.#noise({ dur: 0.24, gain: 0.14, freq: 500, to: 1900, q: 1.4 }); this.#tone(240, { dur: 0.16, gain: 0.05, to: 430, type: 'triangle' }); }
  $land() { this.#noise({ dur: 0.12, gain: 0.26, type: 'lowpass', freq: 420 }); this.#tone(90, { dur: 0.12, gain: 0.2, to: 48 }); }
  $slide() { this.#noise({ dur: 0.55, gain: 0.17, freq: 1500, to: 620, q: 0.8, attack: 0.03 }); }
  $lane() { this.#noise({ dur: 0.11, gain: 0.07, freq: 1300, to: 2300, q: 2 }); }
  $turn() { this.#noise({ dur: 0.3, gain: 0.16, freq: 700, to: 2200, q: 1.2 }); this.#tone(note(5), { dur: 0.4, gain: 0.07, type: 'triangle' }); }
  $coin() {
    const t = this.ctx.currentTime; this.coinChain = t - this.coinTime < 0.6 ? Math.min(this.coinChain + 1, 10) : 0; this.coinTime = t;
    const f = note(5 + this.coinChain, 1); this.#tone(f, { dur: 0.16, gain: 0.08, type: 'triangle' }); this.#tone(f * 2.76, { dur: 0.09, gain: 0.035 });
  }
  $relic(type) {
    const base = { magnet: 0, shield: 2, boost: 5, multiplier: 4 }[type] ?? 0;
    [0, 2, 4, 7].forEach((d, i) => this.#tone(note(base + d, 1), { dur: 0.5, gain: 0.1, type: 'triangle', delay: i * 0.06 }));
    if (type === 'boost') this.#noise({ dur: 1.1, gain: 0.24, freq: 400, to: 3200, q: 0.7, attack: 0.15 });
  }
  $expire() { this.#tone(note(4, 1), { dur: 0.25, gain: 0.06, to: note(0, 1), type: 'triangle' }); }
  $stumble() { this.#noise({ dur: 0.18, gain: 0.34, type: 'lowpass', freq: 900 }); this.#tone(150, { dur: 0.22, gain: 0.24, to: 62, type: 'triangle' }); }
  $smash() { this.#noise({ dur: 0.45, gain: 0.42, type: 'lowpass', freq: 2400, to: 260 }); this.#tone(110, { dur: 0.3, gain: 0.32, to: 40 }); for (let i = 0; i < 5; i++) this.#noise({ dur: 0.05, gain: 0.13, freq: 900 + Math.random() * 1500, delay: 0.09 + Math.random() * 0.3, q: 3 }); }
  $ward() { [9, 7, 4].forEach((d, i) => this.#tone(note(d, 1), { dur: 0.6, gain: 0.09, delay: i * 0.05 })); this.#noise({ dur: 0.35, gain: 0.14, type: 'highpass', freq: 3800 }); }
  $crash() { this.$smash(); this.#tone(70, { dur: 0.9, gain: 0.42, to: 30 }); [4, 2, 0, -3].forEach((d, i) => this.#tone(note(d), { dur: 0.9, gain: 0.1, type: 'triangle', delay: 0.35 + i * 0.17 })); }
  $fall() { this.#noise({ dur: 0.9, gain: 0.18, freq: 1500, to: 320, q: 0.9 }); }
  $splash() { this.#noise({ dur: 0.9, gain: 0.44, type: 'lowpass', freq: 3200, to: 380 }); [4, 2, 0, -3].forEach((d, i) => this.#tone(note(d), { dur: 0.9, gain: 0.1, type: 'triangle', delay: 0.5 + i * 0.17 })); }
  $click() { this.#noise({ dur: 0.05, gain: 0.15, freq: 1700, q: 3 }); this.#tone(note(2, 1), { dur: 0.12, gain: 0.05, type: 'triangle' }); }
  $count(last) { this.#tone(note(last ? 5 : 0, 1), { dur: 0.25, gain: 0.12, type: 'triangle' }); }
  $record() { [0, 2, 4, 5, 7, 9].forEach((d, i) => this.#tone(note(d, 1), { dur: 0.7, gain: 0.1, type: 'triangle', delay: 0.5 + i * 0.09 })); }

  // --- score ----------------------------------------------------------------
  #kalimba(f, at, gain) { this.#tone(f, { dur: 0.9, gain, bus: this.reverb, at }); this.#tone(f, { dur: 0.5, gain: gain * 0.8, type: 'triangle', bus: this.music, at }); this.#tone(f * 5.4, { dur: 0.06, gain: gain * 0.25, bus: this.music, at }); }
  #drum(f, at, gain) { this.#tone(f, { dur: 0.28, gain, to: f * 0.45, bus: this.music, at }); this.#noise({ dur: 0.04, gain: gain * 0.35, freq: f * 9, bus: this.music, at }); }

  #schedule() {
    const c = this.ctx; if (c.state !== 'running') return;
    const bpm = this.mode === 'run' ? 104 + this.intensity * 26 : 84, sixteenth = 60 / bpm / 4;
    if (this.nextNote < c.currentTime - 0.5) this.nextNote = c.currentTime + 0.05; // tab was asleep
    while (this.nextNote < c.currentTime + 0.14) { this.#beat(this.step++, this.nextNote, sixteenth); this.nextNote += sixteenth; }
    if (c.currentTime > this.nextBird) this.#wildlife();
  }
  #beat(step, at, len) {
    const i = step % 16, bar = Math.floor(step / 16), run = this.mode === 'run', hit = (p) => p[bar % p.length][i] === 'x';
    if (i === 0 && bar % 2 === 0) { // drone
      const deg = [0, 0, 3, 2][(bar / 2) % 4];
      for (const [m, g] of [[0.5, 0.1], [0.752, 0.05]]) this.#tone(note(deg) * m, { dur: len * 34, gain: g, type: 'triangle', attack: 0.9, bus: this.music, at });
    }
    if (run) {
      if (hit(PATTERNS.low)) this.#drum(82, at, i === 0 ? 0.5 : 0.36);
      if (this.intensity > 0.08 && hit(PATTERNS.high)) this.#drum(190, at, 0.2);
      if (this.intensity > 0.25 && hit(PATTERNS.shaker)) this.#noise({ dur: 0.04, gain: i % 4 ? 0.028 : 0.055, type: 'highpass', freq: 5200, bus: this.music, at });
      if (this.intensity > 0.6 && i % 8 === 6) this.#drum(260, at, 0.16);
    }
    // melody: a slowly mutating random walk over the scale
    const chance = run ? (i % 2 ? 0.1 : 0.42) : (i % 4 ? 0.05 : 0.45);
    if (Math.random() < chance) {
      this.degree = Math.max(0, Math.min(11, (this.degree ?? 5) + [-2, -1, -1, 1, 1, 2, 3][Math.floor(Math.random() * 7)]));
      this.#kalimba(note(this.degree, 0), at, run ? 0.085 : 0.11);
    }
  }
  #wildlife() {
    const c = this.ctx; this.nextBird = c.currentTime + 1.5 + Math.random() * 5;
    if (this.mode === 'paused') return;
    if (Math.random() < this.night) { for (let i = 0; i < 9; i++) this.#tone(4300 + Math.random() * 90, { dur: 0.035, gain: 0.009, delay: i * 0.055 }); return; }
    const f = 1700 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) this.#tone(f * (1 + Math.random() * 0.2), { dur: 0.09, gain: 0.016, to: f * (0.75 + Math.random() * 0.6), delay: i * (0.11 + Math.random() * 0.05) });
  }
  dispose() { clearInterval(this.timer); this.ctx?.close(); this.ctx = null; }
}
