// Cradle of Dust: the music of the night. Slow, quiet lofi (soft electric piano,
// round bass, brushed drums, a little tape wobble), made up as it plays, so no
// two nights sound quite the same. It fades in at dusk and out before dawn.
const BPM = 70, E8 = 30 / BPM, SWING = 0.16;   // (time is counted in eighths; every second one comes a little late)
const hz = (m) => 440 * 2 ** ((m - 69) / 12), any = (a) => a[Math.random() * a.length | 0], rnd = (a, b) => a + Math.random() * (b - a);
// Four bars each: the bass note, then the chord above it.
const VERSE = [[41, [57, 60, 64, 67]], [40, [55, 59, 62, 67]], [38, [53, 57, 60, 64]], [36, [52, 55, 59, 62]]];     // Fmaj9 Em7 Dm9 Cmaj9
const BRIDGE = [[45, [55, 60, 64, 71]], [41, [57, 60, 64, 67]], [38, [57, 60, 65, 64]], [43, [53, 57, 60, 64]]];   // Am9 Fmaj9 Dm9 G13
const DREAM = [[41, [57, 60, 64, 67]], [43, [59, 62, 64, 69]], [40, [55, 59, 62, 67]], [45, [55, 60, 64, 71]]];    // Fmaj9 G6/9 Em7 Am9
// A night's music, eight bars (27 seconds) at a time, then round again from the second line. drums: 0 none, 1 only the brushes, 2 all.
const NIGHT = [
  { chords: VERSE, drums: 0 },
  { chords: VERSE, drums: 2, tune: 1 },
  { chords: BRIDGE, drums: 2, pad: 1, bells: 1 },
  { chords: VERSE, drums: 2, tune: 1, pad: 1 },
  { chords: DREAM, drums: 0, pad: 1, bells: 1 },
  { chords: DREAM, drums: 1, tune: 1, pad: 1 },
  { chords: VERSE, drums: 2, tune: 1, bells: 1 },
  { chords: BRIDGE, drums: 2, tune: 1, pad: 1 },
  { chords: DREAM, drums: 2, tune: 1, pad: 1, bells: 1 },
  { chords: VERSE, drums: 1, pad: 1, bells: 1 },
];
const TUNE = [67, 69, 72, 74, 76, 79, 81];   // (a scale without half steps; where the chord has a B in it, over E and G, its C becomes one too)

export class NightMusic {
  constructor(c, out) {
    this.c = c; this.n = 0; this.at = 0; this.on = false;
    this.vol = c.createGain(); this.vol.gain.value = 0; this.vol.connect(out);
    // Everything goes through an old tape: dull on top, its speed never quite steady.
    const tape = c.createDelay(0.1), wow = c.createOscillator(), deep = c.createGain(), dull = c.createBiquadFilter();
    tape.delayTime.value = 0.02; wow.frequency.value = 0.55; deep.gain.value = 0.0009; wow.connect(deep).connect(tape.delayTime); wow.start();
    dull.type = 'lowpass'; dull.frequency.value = 2300; dull.Q.value = 0.3; tape.connect(dull).connect(this.vol); this.dry = tape;
    // A soft room for the piano and the tune. (Its length is most of what the music costs.)
    const len = c.sampleRate * 1.5 | 0, b = c.createBuffer(2, len, c.sampleRate), room = c.createConvolver(), wet = c.createGain();
    for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0, l = 0; i < len; i++) d[i] = l = l * 0.55 + (Math.random() * 2 - 1) * 0.45 * (1 - i / len) ** 2; }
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
  // A far-off music box, mostly echo.
  bell(t, m, v) { const c = this.c, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.frequency.value = hz(m); p.pan.value = rnd(-0.6, 0.6); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.5); o.connect(g).connect(p); p.connect(this.room); o.start(t); o.stop(t + 1.5); }
  // Warm air under the chord: it swells and sinks with each bar.
  pad(t, m, v, long, pan) { const c = this.c, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = 'triangle'; o.frequency.value = hz(m); o.detune.value = rnd(-7, 7); p.pan.value = pan; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + long * 0.4); g.gain.linearRampToValueAtTime(0, t + long); o.connect(g).connect(p).connect(this.dry); o.start(t); o.stop(t + long); }
  // One eighth note of music.
  eighth(n, t) {
    const i = n % 8, bar = n / 8 | 0, k = bar / 8 | 0, part = NIGHT[k < NIGHT.length ? k : 1 + (k - 1) % (NIGHT.length - 1)], [root, notes] = part.chords[bar % 4], drums = bar === 6 || bar === 7 ? 1 : part.drums;
    if (i === 0) {
      notes.forEach((m, k) => this.key(t + k * 0.022, m, 0.1, E8 * 7.6, (k - 1.5) * 0.22)); this.low(t, root, 0.15, E8 * 3.2);
      if (part.pad) notes.forEach((m, k) => this.pad(t, m, 0.03, E8 * 11, (k - 1.5) * 0.4));
      if (bar % 8 === 0) { let s = 3; this.line = Array.from({ length: 16 }, (_, k) => Math.random() < (k % 2 ? 0.25 : 0.45) ? (s = Math.max(0, Math.min(TUNE.length - 1, s + any([-2, -1, -1, 1, 1, 2])))) : -1); }   // a new tune: two bars, sung again and again with small changes
    }
    if (i === 5) { if (Math.random() < 0.6) notes.slice(1).forEach((m) => this.key(t, m, 0.04, E8 * 2.6)); this.low(t, root + (Math.random() < 0.3 ? 7 : 0), 0.115, E8 * 2.4); }
    const s = this.line[n % 16];
    if (part.tune && s >= 0 && Math.random() < 0.88) { const m = TUNE[bar % 4 > 1 && Math.random() < 0.35 ? Math.max(0, s - 1) : s]; this.key(t, notes.includes(59) && root !== 36 && m % 12 === 0 ? m - 1 : m, rnd(0.045, 0.07), rnd(1.2, 2), rnd(-0.3, 0.3)); }
    if (part.bells && bar % 2 && (i === 2 || i === 3 || i === 6)) this.bell(t, any(notes) + 24, rnd(0.03, 0.05));   // it answers in every second bar
    if (i === 7 && Math.random() < 0.3) this.low(t, root + 2, 0.08, E8 * 0.9);   // the bass steps over to the next bar
    if (drums) {
      if (drums > 1 && (i === 0 || i === 5 || (i === 3 && bar % 4 === 3))) this.kick(t, i ? 0.17 : 0.24);
      if (drums > 1 && (i === 2 || i === 6)) this.brush(t + 0.012, 0.13, 1500, 0.2);
      if (drums > 1 && bar % 8 === 7 && i === 7) for (let k = 0; k < 3; k++) this.brush(t + k * E8 / 3, 0.04 + k * 0.02, 1500, 0.1);   // a little roll into the next part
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
