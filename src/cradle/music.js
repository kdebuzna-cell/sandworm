// Cradle of Dust: the music of the night. Slow, quiet lofi (soft electric piano,
// round bass, brushed drums, a little tape wobble), made up as it plays, so no
// two nights sound quite the same. It fades in at dusk and out before dawn.
const BPM = 70, E8 = 30 / BPM, SWING = 0.16;   // (time is counted in eighths; every second one comes a little late)
const hz = (m) => 440 * 2 ** ((m - 69) / 12), any = (a) => a[Math.random() * a.length | 0], rnd = (a, b) => a + Math.random() * (b - a);
// Four bars each: the bass note, then the chord above it.
const VERSE = [[41, [57, 60, 64, 67]], [40, [55, 59, 62, 67]], [38, [53, 57, 60, 64]], [36, [52, 55, 59, 62]]];     // Fmaj9 Em7 Dm9 Cmaj9
const BRIDGE = [[45, [55, 60, 64, 71]], [41, [57, 60, 64, 67]], [38, [57, 60, 65, 64]], [43, [53, 57, 60, 64]]];   // Am9 Fmaj9 Dm9 G13
const TUNE = [67, 69, 72, 74, 76, 79, 81];   // (a scale without half steps; over Em7 its C becomes a B)

export class NightMusic {
  constructor(c, out) {
    this.c = c; this.n = 0; this.at = 0; this.on = false;
    this.vol = c.createGain(); this.vol.gain.value = 0; this.vol.connect(out);
    // Everything goes through an old tape: dull on top, its speed never quite steady.
    const tape = c.createDelay(0.1), wow = c.createOscillator(), deep = c.createGain(), dull = c.createBiquadFilter();
    tape.delayTime.value = 0.02; wow.frequency.value = 0.55; deep.gain.value = 0.0009; wow.connect(deep).connect(tape.delayTime); wow.start();
    dull.type = 'lowpass'; dull.frequency.value = 2300; dull.Q.value = 0.3; tape.connect(dull).connect(this.vol); this.dry = tape;
    // A big soft room for the piano and the tune.
    const len = c.sampleRate * 2.6 | 0, b = c.createBuffer(2, len, c.sampleRate), room = c.createConvolver(), wet = c.createGain();
    for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0, l = 0; i < len; i++) d[i] = l = l * 0.55 + (Math.random() * 2 - 1) * 0.45 * (1 - i / len) ** 3; }
    room.buffer = b; wet.gain.value = 0.45; room.connect(wet).connect(dull); this.room = room;
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  // An electric piano note: a sine, bent by another that dies away quickly.
  key(t, m, v, long, pan = 0) {
    const c = this.c, f = hz(m), o = c.createOscillator(), q = c.createOscillator(), bend = c.createGain(), g = c.createGain(), p = c.createStereoPanner(), end = t + long;
    o.frequency.value = f; q.frequency.value = f * 2; o.detune.value = rnd(-4, 4); p.pan.value = pan;
    bend.gain.setValueAtTime(f * 0.9, t); bend.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.018); g.gain.exponentialRampToValueAtTime(v * 0.3, t + long * 0.6); g.gain.linearRampToValueAtTime(0, end);
    q.connect(bend).connect(o.frequency); o.connect(g).connect(p); p.connect(this.dry); p.connect(this.room); o.start(t); q.start(t); o.stop(end); q.stop(end);
  }
  low(t, m, v, long) { const c = this.c, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = hz(m); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.03); g.gain.linearRampToValueAtTime(v * 0.6, t + long * 0.7); g.gain.linearRampToValueAtTime(0, t + long); o.connect(g).connect(this.dry); o.start(t); o.stop(t + long); }
  kick(t, v) { const c = this.c, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(105, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.09); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.26); o.connect(g).connect(this.dry); o.start(t); o.stop(t + 0.28); }
  brush(t, v, f, long) { const c = this.c, s = c.createBufferSource(), k = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; k.type = 'bandpass'; k.frequency.value = f; k.Q.value = 0.7; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + long); s.connect(k).connect(g).connect(this.dry); s.start(t, rnd(0, 0.6)); s.stop(t + long); }
  // One eighth note of music.
  eighth(n, t) {
    const i = n % 8, bar = n / 8 | 0, part = bar / 8 | 0, [root, notes] = (part % 4 === 2 ? BRIDGE : VERSE)[bar % 4], beat = part % 4 !== 3 && bar >= 4;   // (now and then the drums rest)
    if (i === 0) {
      notes.forEach((m, k) => this.key(t + k * 0.022, m, 0.1, E8 * 7.6, (k - 1.5) * 0.22)); this.low(t, root, 0.15, E8 * 3.2);
      if (bar % 4 === 0) this.line = Array.from({ length: 16 }, (_, k) => Math.random() < (k % 2 ? 0.22 : 0.42) ? 1 : 0);   // where the tune's notes fall, twice over
    }
    if (i === 5) { if (Math.random() < 0.6) notes.slice(1).forEach((m) => this.key(t, m, 0.04, E8 * 2.6)); this.low(t, root + (Math.random() < 0.3 ? 7 : 0), 0.115, E8 * 2.4); }
    if (bar >= 8 && part % 2 && this.line[n % 16]) { this.step = Math.max(0, Math.min(TUNE.length - 1, (this.step ?? 3) + any([-2, -1, -1, 1, 1, 2]))); const m = TUNE[this.step]; this.key(t, root === 40 && m % 12 === 0 ? m - 1 : m, rnd(0.045, 0.07), rnd(1.2, 2), rnd(-0.3, 0.3)); }
    if (beat) {
      if (i === 0 || i === 5 || (i === 3 && bar % 4 === 3)) this.kick(t, i ? 0.17 : 0.24);
      if (i === 2 || i === 6) this.brush(t + 0.012, 0.13, 1500, 0.2);
      this.brush(t, i % 2 ? 0.02 : 0.035, 6500, 0.06);
    }
    if (Math.random() < 0.5) this.brush(t + rnd(0, E8), rnd(0.01, 0.03), 3000, 0.012);   // dust on the record
  }
  // Put down every note that's due before the time `until`.
  play(now, until) {
    if (this.at < now) this.at = now + 0.05;   // (the game was asleep: go on from here)
    for (; this.at < until; this.at += E8, this.n++) this.eighth(this.n, this.at + (this.n % 2 ? E8 * SWING : 0) + rnd(0, 0.008));
  }
  // night: 0 by day … 1 when it's dark. Called every frame.
  update(night) {
    const c = this.c, on = night > 0.45; if (!on && !this.on) return;
    if (on && !this.on) { this.on = true; this.n = 0; this.off = 0; }
    const t = c.currentTime; this.vol.gain.setTargetAtTime(on ? LOUD : 0, t, 3);
    if (on) { this.off = 0; this.play(t, t + 0.7); } else { this.off = this.off || t + 14; if (t < this.off) this.play(t, t + 0.7); else this.on = false; }
  }
}
export const LOUD = 0.5;
