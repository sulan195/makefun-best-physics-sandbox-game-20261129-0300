// Tumbleforge — synthesized sound effects (WebAudio, no audio files, no network).
// Every effect is built from oscillators and filtered noise at play time.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
    return ctx;
  }

  // One shared noise buffer, built once — rebuilding (and refilling) a
  // buffer per effect made collision-heavy moments allocate in bursts
  // (Luna review, total-polish pass).
  let _noiseBuf = null;
  function noiseBuffer(seconds) {
    const c = ensure();
    if (!c) return null;
    if (_noiseBuf && _noiseBuf.duration >= (seconds || 0)) return _noiseBuf;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * Math.max(2, seconds || 0)), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    _noiseBuf = buf;
    return buf;
  }

  function tone(freq, dur, type, vol, slideTo) {
    const c = ensure();
    if (!c || !master) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, type = 'lowpass') {
    const c = ensure();
    if (!c || !master) return;
    const buf = noiseBuffer(dur);
    if (!buf) return;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
    src.stop(t + dur);
  }

  const players = {
    thunk: (o) => { tone(90, 0.14, 'sine', 0.5 * o.volume, 45); noise(0.08, 0.25 * o.volume, 500); },
    creak: (o) => { tone(180, 0.35, 'sawtooth', 0.12 * o.volume, 90); },
    boom: (o) => { noise(0.7, 0.8 * o.volume, 320); tone(70, 0.6, 'sine', 0.7 * o.volume, 28); },
    click: (o) => { tone(660, 0.06, 'square', 0.18 * o.volume); },
    snap: (o) => { noise(0.12, 0.5 * o.volume, 2400, 'highpass'); tone(320, 0.08, 'triangle', 0.2 * o.volume, 120); },
    fanfare: (o) => { [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'square', 0.16 * o.volume), i * 110)); },
    pop: (o) => { tone(420, 0.09, 'sine', 0.35 * o.volume, 900); },
    whoosh: (o) => { noise(0.4, 0.3 * o.volume, 900, 'bandpass'); },
  };

  // ---- Background music -----------------------------------------------------
  // A slow desert progression (Dm – Bb – F – C) played by the synth itself:
  // crossfaded triad pads, a root bass, and a sparse plucked melody through
  // a feedback delay. Scheduled ahead on a timer; loops forever.
  const CHORDS = [
    { pad: [146.83, 174.61, 220.0], bass: 73.42 },
    { pad: [116.54, 146.83, 174.61], bass: 58.27 },
    { pad: [174.61, 220.0, 261.63], bass: 87.31 },
    { pad: [130.81, 164.81, 196.0], bass: 65.41 },
  ];
  const MELODY = [
    [293.66, 0, 0, 349.23, 0, 440.0, 0, 0],
    [0, 0, 293.66, 0, 0, 0, 349.23, 0],
    [440.0, 0, 0, 0, 523.25, 0, 440.0, 0],
    [0, 392.0, 0, 329.63, 0, 0, 0, 0],
  ];
  let musicBus = null;
  let delaySend = null;
  let musicOn = false;
  let musicTimer = null;
  let nextChordAt = 0;
  let chordIdx = 0;

  function buildMusicBus() {
    const c = ensure();
    if (!c || musicBus) return;
    musicBus = c.createGain();
    musicBus.gain.value = muted ? 0 : 0.9;
    musicBus.connect(master);
    const delay = c.createDelay(1);
    delay.delayTime.value = 0.38;
    const fb = c.createGain(); fb.gain.value = 0.32;
    const wet = c.createGain(); wet.gain.value = 0.22;
    delaySend = c.createGain(); delaySend.gain.value = 1;
    delaySend.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(musicBus);
  }

  function padVoice(freq, t, dur) {
    const c = ensure();
    for (const det of [-5, 5]) {
      const osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = det;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.045, t + 1.4);
      g.gain.setValueAtTime(0.045, t + dur - 1.2);
      g.gain.linearRampToValueAtTime(0, t + dur + 0.6);
      osc.connect(g).connect(musicBus);
      osc.start(t);
      osc.stop(t + dur + 0.7);
    }
  }

  function pluck(freq, t) {
    const c = ensure();
    const osc = c.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(0.13, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    osc.connect(g);
    g.connect(musicBus);
    g.connect(delaySend);
    osc.start(t);
    osc.stop(t + 0.75);
  }

  function playChord(chord, t, idx) {
    const c = ensure();
    for (const f of chord.pad) padVoice(f, t, 4);
    const bass = c.createOscillator();
    bass.type = 'sine';
    bass.frequency.value = chord.bass;
    const bg = c.createGain();
    bg.gain.setValueAtTime(0, t);
    bg.gain.linearRampToValueAtTime(0.085, t + 0.4);
    bg.gain.setValueAtTime(0.085, t + 3.4);
    bg.gain.linearRampToValueAtTime(0, t + 4.4);
    bass.connect(bg).connect(musicBus);
    bass.start(t);
    bass.stop(t + 4.5);
    MELODY[idx].forEach((f, i) => { if (f) pluck(f, t + i * 0.5); });
  }

  function scheduleMusic() {
    const c = ensure();
    if (!c || !musicOn) return;
    while (nextChordAt < c.currentTime + 0.7) {
      playChord(CHORDS[chordIdx], nextChordAt, chordIdx);
      nextChordAt += 4;
      chordIdx = (chordIdx + 1) % CHORDS.length;
    }
  }

  function musicStart() {
    const c = ensure();
    if (!c || musicOn) return;
    buildMusicBus();
    musicOn = true;
    nextChordAt = c.currentTime + 0.08;
    chordIdx = 0;
    scheduleMusic();
    musicTimer = setInterval(scheduleMusic, 240);
  }

  // ---- Continuous loops: truck engine + rocket roar -------------------------
  let eng = null;
  function buildEngine() {
    const c = ensure();
    if (!c || eng) return;
    const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 48;
    const sub = c.createOscillator(); sub.type = 'square'; sub.frequency.value = 24;
    const subGain = c.createGain(); subGain.gain.value = 0.5;
    const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 260; filt.Q.value = 2;
    const g = c.createGain(); g.gain.value = 0;
    osc.connect(filt);
    sub.connect(subGain).connect(filt);
    filt.connect(g).connect(master);
    osc.start(); sub.start();
    eng = { osc, sub, filt, g };
  }

  function setEngine(on, speed = 0) {
    const c = ensure();
    if (!c) return;
    if (!eng) { if (!on || c.state !== 'running') return; buildEngine(); }
    const t = c.currentTime;
    eng.g.gain.setTargetAtTime(on && !muted ? 0.085 + speed * 0.05 : 0, t, 0.12);
    if (on) {
      const f = 46 + speed * 58;
      eng.osc.frequency.setTargetAtTime(f, t, 0.1);
      eng.sub.frequency.setTargetAtTime(f / 2, t, 0.1);
      eng.filt.frequency.setTargetAtTime(240 + speed * 320, t, 0.15);
    }
  }

  let rkt = null;
  function buildRocket() {
    const c = ensure();
    if (!c || rkt) return;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(2);
    src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 620; bp.Q.value = 0.7;
    const g = c.createGain(); g.gain.value = 0;
    const rumble = c.createOscillator(); rumble.type = 'sine'; rumble.frequency.value = 36;
    const rg = c.createGain(); rg.gain.value = 0;
    src.connect(bp).connect(g).connect(master);
    rumble.connect(rg).connect(master);
    src.start(); rumble.start();
    rkt = { bp, g, rg };
  }

  function setRocket(burning, level = 0) {
    const c = ensure();
    if (!c) return;
    if (!rkt) { if (!burning && level <= 0) return; if (c.state !== 'running') return; buildRocket(); }
    const t = c.currentTime;
    rkt.g.gain.setTargetAtTime(muted ? 0 : burning ? 0.3 : level * 0.055, t, burning ? 0.08 : 0.25);
    rkt.rg.gain.setTargetAtTime(muted ? 0 : burning ? 0.16 : 0, t, 0.1);
    rkt.bp.frequency.setTargetAtTime(burning ? 950 : 1500, t, 0.2);
  }

  return {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume().catch(() => {});
      if (c) musicStart();
    },
    setEngine,
    setRocket,
    debug() {
      return {
        ctx: ctx ? ctx.state : 'none',
        musicOn,
        engine: eng ? +eng.g.gain.value.toFixed(3) : 0,
        rocket: rkt ? +rkt.g.gain.value.toFixed(3) : 0,
      };
    },
    play(name, opts = {}) {
      if (muted) return;
      const fn = players[name];
      if (!fn) return;
      try { fn({ volume: opts.volume ?? 1, pitch: opts.pitch ?? 1 }); } catch { /* never break the game for sound */ }
    },
    setMuted(m) {
      muted = !!m;
      if (ctx && musicBus) musicBus.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.1);
      if (ctx && eng) eng.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      if (ctx && rkt) {
        rkt.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        rkt.rg.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      }
    },
    isMuted() { return muted; },
  };
}
