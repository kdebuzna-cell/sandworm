// Sound, all made in code (no recordings), from soft pink and brown noise: wind that howls in a sandstorm,
// sand hissing past as you swim, a deep rumble under the sand, the drone of a
// working harvester, the beat of thumpers, and one-off sounds for bites,
// rams, roars, crunches and gulps. Starts on the first click (browsers only
// allow sound after one). M mutes.
const rnd = (a, b) => a + Math.random() * (b - a);

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.vol = 1; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    // Everything goes through a gentle top cut (no fizz) and a compressor that
    // rounds off loud peaks when many sounds pile up.
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8 * this.vol;
    const top = c.createBiquadFilter(); top.type = 'lowpass'; top.frequency.value = 6500; top.Q.value = 0.5;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.25;
    this.master.connect(top); top.connect(comp); comp.connect(c.destination);
    // Four seconds of noise, looped. Pink noise (softer, more like real sand
    // and wind than white noise's fizz) and brown noise (deep, for weight).
    const n = c.sampleRate * 4;
    const pink = c.createBuffer(1, n, c.sampleRate), pd = pink.getChannelData(0);
    const brown = c.createBuffer(1, n, c.sampleRate), bd = brown.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      last = (last + 0.02 * w) / 1.02; bd[i] = last * 3.5;
    }
    this.noise = pink; this.brown = brown;
    const loop = (buf, type, freq, q) => {
      const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
      const g = c.createGain(); g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(this.master); s.start(0, Math.random() * 3);
      return { g, f, s };
    };
    this.wind = loop(pink, 'lowpass', 500);
    // Swimming through sand: a soft 'shhh' (pink noise with its lowest and
    // highest parts cut) over a deep pour of brown noise, swelling and easing
    // slowly as the body pushes through, instead of a steady hiss.
    this.hiss = loop(pink, 'lowpass', 900, 0.6);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160;
    this.hiss.s.disconnect(); this.hiss.s.connect(hp); hp.connect(this.hiss.f);
    this.pour = loop(brown, 'lowpass', 420, 0.5);
    this.swell = c.createGain(); this.swell.gain.value = 0.75;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.9; const lg = c.createGain(); lg.gain.value = 0.25;
    lfo.connect(lg); lg.connect(this.swell.gain); lfo.start(); this.swellLfo = lfo;
    for (const l of [this.hiss, this.pour]) { l.g.disconnect(); l.g.connect(this.swell); }
    this.swell.connect(this.master);
    this.rumble = loop(brown, 'lowpass', 110);
    // Harvester: two low saw tones beating against each other.
    const dg = c.createGain(); dg.gain.value = 0;
    const df = c.createBiquadFilter(); df.type = 'lowpass'; df.frequency.value = 260;
    for (const f of [46, 69.5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(df); o.start(); }
    df.connect(dg); dg.connect(this.master);
    this.drone = { g: dg };
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8 * this.vol, this.ctx.currentTime, 0.05);
    return this.muted;
  }
  // Volume, 0 … 1 (the pause menu's slider).
  setVol(v) {
    this.vol = v;
    if (this.master && !this.muted) this.master.gain.setTargetAtTime(0.8 * v, this.ctx.currentTime, 0.05);
  }

  // Steady sounds, 0 … 1 each; called every frame.
  levels(o) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.wind.g.gain.setTargetAtTime(0.03 + 0.27 * o.storm, t, 0.4);
    this.wind.f.frequency.setTargetAtTime(400 + 900 * o.storm + 150 * Math.sin(t * 0.7), t, 0.5);
    this.hiss.g.gain.setTargetAtTime(0.17 * o.hiss, t, 0.25);
    this.hiss.f.frequency.setTargetAtTime(900 + 1100 * o.hiss, t, 0.3);
    this.pour.g.gain.setTargetAtTime(0.09 * o.hiss, t, 0.3);
    this.swellLfo.frequency.setTargetAtTime(0.5 + 0.8 * o.hiss, t, 0.5);
    this.rumble.g.gain.setTargetAtTime(0.7 * o.rumble, t, 0.2);
    this.drone.g.gain.setTargetAtTime(0.12 * o.drone, t, 0.3);
  }

  // A short burst of filtered noise.
  burst(type, freq, dur, vol, q = 1, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rnd(0.9, 1.1);
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, rnd(0, 1.5)); s.stop(t + dur + 0.05);
  }
  // A tone sliding from f0 to f1.
  tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  play(name, vol = 1) {
    if (!this.ctx || this.muted || vol < 0.01) return;
    switch (name) {
      case 'thump':   // a thumper's beat
        this.tone('sine', 90, 38, 0.28, 0.55 * vol); this.burst('lowpass', 300, 0.08, 0.25 * vol); break;
      case 'hit':     // something bit or slammed into you
        this.tone('sine', 85, 35, 0.45, 0.8 * vol); this.burst('lowpass', 500, 0.35, 0.6 * vol); break;
      case 'ram':     // you ram something
        this.tone('sine', 70, 30, 0.5, 0.9 * vol); this.burst('lowpass', 350, 0.45, 0.7 * vol); break;
      case 'roar': {  // a rival rears up
        const c = this.ctx, t = c.currentTime;
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(75, t); o.frequency.linearRampToValueAtTime(52, t + 1.8);
        const lfo = c.createOscillator(); lfo.frequency.value = 9; const lg = c.createGain(); lg.gain.value = 6; lfo.connect(lg); lg.connect(o.frequency);
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
        const g = c.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.5 * vol, t + 0.25); g.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
        o.connect(f); f.connect(g); g.connect(this.master); o.start(t); lfo.start(t); o.stop(t + 2); lfo.stop(t + 2);
        this.burst('bandpass', 380, 1.6, 0.35 * vol, 0.8);
        break;
      }
      case 'crunch':  // chewing up wreckage
        for (let i = 0; i < 5; i++) this.burst('bandpass', rnd(450, 1100), 0.07, 0.4 * vol, 1.1, i * rnd(0.04, 0.07));
        break;
      case 'gulp':    // swallowing someone
        this.tone('sine', 260, 110, 0.22, 0.4 * vol); this.burst('lowpass', 600, 0.15, 0.2 * vol); break;
      case 'boom':    // a harvester blows apart
        this.tone('sine', 60, 22, 1.6, 0.9 * vol); this.burst('lowpass', 260, 2.2, 0.9 * vol); this.burst('bandpass', 900, 0.4, 0.4 * vol, 0.6, 0.05); break;
      case 'shot':    // a rifle or a mounted gun, some way off
        this.burst('bandpass', rnd(800, 1300), 0.09, 0.45 * vol, 0.9); this.tone('sine', 140, 60, 0.14, 0.3 * vol); break;
      case 'tick':    // an explosive charge ticking in the sand
        this.tone('triangle', 1250, 1150, 0.04, 0.09 * vol); break;
      case 'rumble':  // a rocket truck about to fire: a low, building rumble
        this.tone('sine', 38, 55, 2.4, 0.7 * vol); this.burst('lowpass', 140, 2.4, 0.6 * vol); break;
      case 'launch':  // a rocket leaving its tube
        this.burst('lowpass', 900, 1.4, 0.35 * vol, 0.7); this.tone('triangle', 160, 520, 0.9, 0.14 * vol); this.burst('lowpass', 300, 0.5, 0.5 * vol); break;
      case 'click':   // menu
        this.tone('triangle', 520, 380, 0.08, 0.15 * vol); break;
    }
  }
}
