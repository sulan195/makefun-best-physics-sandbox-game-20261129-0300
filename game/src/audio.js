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

  function noiseBuffer(seconds) {
    const c = ensure();
    if (!c) return null;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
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

  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume().catch(() => {}); },
    play(name, opts = {}) {
      if (muted) return;
      const fn = players[name];
      if (!fn) return;
      try { fn({ volume: opts.volume ?? 1, pitch: opts.pitch ?? 1 }); } catch { /* never break the game for sound */ }
    },
    setMuted(m) { muted = !!m; },
    isMuted() { return muted; },
  };
}
