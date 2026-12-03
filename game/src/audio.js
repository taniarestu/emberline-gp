// Audio: everything synthesized with WebAudio, no files. Music is a driving
// A-minor bass pulse at 128 BPM; the engine is a sawtooth that follows speed.
// Lazy: the context is created on the first user gesture; screenshot mode never
// touches it, so a headless render cannot fail on audio.

export function makeAudio() {
  let ctx = null, master = null, musicGain = null, engineOsc = null, engineGain = null,
    engineFilter = null, noiseBuf = null, driftSrc = null, driftGain = null, driftFilter = null,
    musicTimer = null, beat = 0, muted = false, bpm = 128;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
      musicGain = ctx.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
      // Engine: sawtooth through a lowpass, pitch follows speed.
      engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 60;
      engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 700;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(engineFilter); engineFilter.connect(engineGain); engineGain.connect(master);
      engineOsc.start();
      // Shared noise buffer for drift / gravel / scrape.
      const len = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      driftSrc = ctx.createBufferSource(); driftSrc.buffer = noiseBuf; driftSrc.loop = true;
      driftFilter = ctx.createBiquadFilter(); driftFilter.type = 'bandpass'; driftFilter.frequency.value = 1200; driftFilter.Q.value = 0.8;
      driftGain = ctx.createGain(); driftGain.gain.value = 0;
      driftSrc.connect(driftFilter); driftFilter.connect(driftGain); driftGain.connect(master);
      driftSrc.start();
      startMusic();
      return true;
    } catch (e) { ctx = null; return false; }
  }

  function note(freq, when, dur, type, vol, dest) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    o.connect(g); g.connect(dest || master);
    o.start(when); o.stop(when + dur + 0.05);
  }

  function startMusic() {
    if (musicTimer) return;
    const stepMs = 60000 / bpm / 2; // 8th notes
    const bass = [55, 0, 55, 0, 65.41, 0, 55, 0, 49, 0, 49, 0, 58.27, 0, 65.41, 0];
    musicTimer = setInterval(() => {
      if (!ctx || ctx.state !== 'running') return;
      const f = bass[beat % bass.length];
      if (f) note(f, ctx.currentTime, 0.22, 'triangle', 0.5, musicGain);
      if (beat % 2 === 0) note(880, ctx.currentTime, 0.03, 'square', 0.05, musicGain);
      beat++;
    }, stepMs);
  }

  function beep(freq, dur, type, vol) {
    if (!ctx) return;
    note(freq, ctx.currentTime, dur, type || 'sine', vol || 0.5);
  }

  return {
    unlock() { if (ensure() && ctx.state === 'suspended') ctx.resume(); },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
    },
    isMuted() { return muted; },
    setFinalLap() {
      bpm = 136;
      if (musicTimer) { clearInterval(musicTimer); musicTimer = null; startMusic(); }
    },
    setNormalTempo() {
      bpm = 128;
      if (musicTimer) { clearInterval(musicTimer); musicTimer = null; startMusic(); }
    },
    engine(speed01, throttle) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(60 + speed01 * 170, t, 0.05);
      engineFilter.frequency.setTargetAtTime(500 + speed01 * 1800, t, 0.08);
      engineGain.gain.setTargetAtTime(throttle > 0 ? 0.05 + speed01 * 0.06 : 0.02, t, 0.1);
    },
    drift(on, speed01) {
      if (!ctx) return;
      const t = ctx.currentTime;
      driftFilter.frequency.setTargetAtTime(800 + speed01 * 1600, t, 0.05);
      driftGain.gain.setTargetAtTime(on ? 0.10 : 0, t, 0.06);
    },
    countBeep(final) { beep(final ? 880 : 440, final ? 0.5 : 0.18, 'sine', 0.55); },
    scrape() {
      if (!ctx) return;
      const s = ctx.createBufferSource(); s.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(); s.stop(ctx.currentTime + 0.2);
      beep(180, 0.12, 'sawtooth', 0.18);
    },
    gravel() {
      if (!ctx) return;
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      const g = ctx.createGain(); g.gain.value = 0.10;
      s.connect(f); f.connect(g); g.connect(master);
      s.start(); s.stop(ctx.currentTime + 0.3);
    },
    lap() { beep(660, 0.12, 'sine', 0.5); setTimeout(() => beep(880, 0.22, 'sine', 0.5), 110); },
    finish() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.3, 'triangle', 0.5), i * 130));
    },
    click() { beep(700, 0.06, 'square', 0.2); },
  };
}
