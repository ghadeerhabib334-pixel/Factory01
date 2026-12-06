// Synthesized WebAudio soundscape: ventilation hum, spatialized pneumatic valve exhaust, button clicks,
// gate latch clack, E-stop / P-stop alarm beep, and concrete footsteps. Starts on first user gesture; toggle with M.

export function createAudio(getListenerPos) {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let muted = false;
  let started = false;

  function ensureStarted() {
    if (started) {
      if (ctx?.state === "suspended") ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.45;
      master.connect(ctx.destination);

      // Shared white-noise buffer (1 s)
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

      // Subtle low ventilation / shop-floor ambience
      const humOsc = ctx.createOscillator();
      humOsc.type = "triangle"; humOsc.frequency.value = 54;
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = "lowpass"; humFilter.frequency.value = 110;
      const humGain = ctx.createGain(); humGain.gain.value = 0.045;
      humOsc.connect(humFilter).connect(humGain).connect(master);
      humOsc.start();

      // Filtered air-handling hiss
      const amb = ctx.createBufferSource();
      amb.buffer = noiseBuf; amb.loop = true;
      const ambF = ctx.createBiquadFilter();
      ambF.type = "bandpass"; ambF.frequency.value = 340; ambF.Q.value = 0.7;
      const ambG = ctx.createGain(); ambG.gain.value = 0.018;
      amb.connect(ambF).connect(ambG).connect(master);
      amb.start();

      started = true;
    } catch { /* headless / blocked */ }
  }

  function attenuation(worldPos) {
    if (!worldPos || !getListenerPos) return 1;
    const p = getListenerPos();
    const dist = Math.hypot((worldPos.x ?? 0) - p.x, (worldPos.z ?? 0) - p.z);
    return Math.max(0.05, Math.min(1, 2.2 / (dist + 1.2)));
  }

  function play(kind, worldPos) {
    if (muted || !ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const vol = attenuation(worldPos);

    if (kind === "pneumatic") {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const flt = ctx.createBiquadFilter(); flt.type = "bandpass"; flt.frequency.value = 2600; flt.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.11 * vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      src.connect(flt).connect(g).connect(master);
      src.start(t); src.stop(t + 0.17);
    } else if (kind === "click") {
      const o = ctx.createOscillator(); o.type = "square"; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.035);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.14 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.045);
    } else if (kind === "beep_err") {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = 320;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.12 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.17);
    } else if (kind === "alarm") {
      for (let i = 0; i < 2; i++) {
        const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = i === 0 ? 780 : 620;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.14 * vol, t + i * 0.16);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.16 + 0.13);
        o.connect(g).connect(master); o.start(t + i * 0.16); o.stop(t + i * 0.16 + 0.14);
      }
    } else if (kind === "latch") {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const flt = ctx.createBiquadFilter(); flt.type = "bandpass"; flt.frequency.value = 720; flt.Q.value = 2.0;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.22 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      src.connect(flt).connect(g).connect(master); src.start(t); src.stop(t + 0.08);
    } else if (kind === "step") {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const flt = ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = 260;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.075, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      src.connect(flt).connect(g).connect(master); src.start(t); src.stop(t + 0.07);
    }
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.45;
    return muted;
  }

  return { ensureStarted, play, toggleMute, get muted() { return muted; } };
}
