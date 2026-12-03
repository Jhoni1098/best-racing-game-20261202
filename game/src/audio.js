// Sound, all synthesised with WebAudio — no audio files, no network.
// A low engine drone whose pitch follows the speed, a soft whoosh while
// nitro burns, and a short beep for each start light. Everything is behind
// a first user gesture, so a headless screenshot run stays silent.

export function createAudio() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let nitroNoise = null;
  let nitroGain = null;
  let enabled = false;

  function ensure() {
    if (ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 55;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engine.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engine.start();

      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      nitroNoise = ctx.createBufferSource();
      nitroNoise.buffer = buffer;
      nitroNoise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      nitroGain = ctx.createGain();
      nitroGain.gain.value = 0;
      nitroNoise.connect(bp);
      bp.connect(nitroGain);
      nitroGain.connect(ctx.destination);
      nitroNoise.start();
      enabled = true;
    } catch {
      enabled = false;
    }
  }

  function resume() {
    ensure();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function beep(freq, when, dur) {
    if (!ctx || !enabled) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(0.12, when + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(when);
      osc.stop(when + dur + 0.05);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    resume,
    get ready() {
      return enabled;
    },
    /** Engine pitch follows speed; call every frame while racing. */
    engine(speed, nitro) {
      if (!ctx || !enabled) return;
      const t = ctx.currentTime;
      engine.frequency.setTargetAtTime(52 + (speed / 640) * 165, t, 0.06);
      engineGain.gain.setTargetAtTime(0.045 + (speed / 640) * 0.035, t, 0.1);
      nitroGain.gain.setTargetAtTime(nitro ? 0.05 : 0, t, 0.08);
    },
    engineOff() {
      if (!ctx || !enabled) return;
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      nitroGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    },
    lights(count) {
      if (!ctx || !enabled) return;
      beep(count >= 3 ? 880 : 440, ctx.currentTime, 0.16);
    },
  };
}
