/**
 * Sounds for Special Delivery, made on the spot with Web Audio from noise
 * and a few oscillators shaped to sound like the real thing: a bark is a
 * growl of sawtooth dropping in pitch under a puff of breath, an engine two
 * detuned buzzes through a muffling filter. Volumes are 0 to 1; the caller
 * scales them by distance.
 */

export interface Sounds {
  /** A double bark: `size` 1 is a big dog, 0 a little yappy one. */
  bark(size: number, vol?: number): void;
  step(paw: boolean, vol?: number): void;
  /** The car being driven, by its speed, or null when nobody is driving. */
  engine(speed: number | null): void;
  /** The town's traffic, by how far the nearest car is, or null for none. */
  hum(dist: number | null): void;
  horn(vol: number): void;
  bell(): void;
  gate(): void;
  clunk(): void;
  eek(vol: number): void;
  splat(): void;
  /** A blackbird now and then, while the game is on. */
  birds(on: boolean): void;
}

export function createSounds(): Sounds {
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let engine: { a: OscillatorNode; b: OscillatorNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  let hum: { gain: GainNode } | null = null;
  let birds = false;
  let nextBird = 0;

  const wake = (): void => {
    if (ctx) return;
    try {
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = 0.8;
      out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
    }
  };
  window.addEventListener("pointerdown", wake);
  window.addEventListener("keydown", wake);

  const env = (g: GainNode, at: number, vol: number, attack: number, len: number): void => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  };
  const puff = (at: number, len: number, type: BiquadFilterType, f: number, q: number, vol: number): void => {
    const src = ctx!.createBufferSource();
    src.buffer = noise;
    const filter = ctx!.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = f;
    filter.Q.value = q;
    const g = ctx!.createGain();
    env(g, at, vol, 0.005, len);
    src.connect(filter).connect(g).connect(out!);
    src.start(at, Math.random() * 0.5, len + 0.05);
  };
  const sweep = (at: number, type: OscillatorType, from: number, to: number, len: number, vol: number, filter?: number): void => {
    const o = ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + len);
    const g = ctx!.createGain();
    env(g, at, vol, 0.01, len);
    if (filter) {
      const f = ctx!.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = filter;
      o.connect(f).connect(g).connect(out!);
    } else o.connect(g).connect(out!);
    o.start(at);
    o.stop(at + len + 0.05);
  };

  const ready = (): boolean => !!ctx && !!out && !!noise;

  window.setInterval(() => {
    if (!ready() || !birds || ctx!.currentTime < nextBird) return;
    const t = ctx!.currentTime;
    nextBird = t + 2 + Math.random() * 5;
    const base = 2400 + Math.random() * 1400;
    for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) sweep(t + i * 0.12, "sine", base * (1 + Math.random() * 0.3), base * (1.3 + Math.random() * 0.4), 0.07, 0.03);
  }, 200);

  return {
    bark(size, vol = 1) {
      if (!ready()) return;
      const t = ctx!.currentTime;
      const f0 = 420 - size * 260;
      for (const k of [0, 0.2]) {
        sweep(t + k, "sawtooth", f0 * 1.5, f0 * 0.75, 0.16, 0.22 * vol, 1400 + (1 - size) * 1200);
        puff(t + k, 0.12, "bandpass", 900 + (1 - size) * 900, 1.5, 0.35 * vol);
      }
    },
    step(paw, vol = 1) {
      if (!ready()) return;
      const t = ctx!.currentTime;
      if (paw) puff(t, 0.03, "highpass", 2500, 0.7, 0.05 * vol);
      else puff(t, 0.06, "lowpass", 500 + Math.random() * 200, 1, 0.18 * vol);
    },
    engine(speed) {
      if (!ready()) return;
      if (speed === null) {
        if (engine) engine.gain.gain.setTargetAtTime(0, ctx!.currentTime, 0.1);
        return;
      }
      if (!engine) {
        const a = ctx!.createOscillator();
        const b = ctx!.createOscillator();
        a.type = b.type = "sawtooth";
        const filter = ctx!.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 300;
        const gain = ctx!.createGain();
        gain.gain.value = 0;
        a.connect(filter);
        b.connect(filter);
        filter.connect(gain).connect(out!);
        a.start();
        b.start();
        engine = { a, b, gain, filter };
      }
      const t = ctx!.currentTime;
      const f = 32 + Math.abs(speed) * 5;
      engine.a.frequency.setTargetAtTime(f, t, 0.08);
      engine.b.frequency.setTargetAtTime(f * 1.51, t, 0.08);
      engine.filter.frequency.setTargetAtTime(250 + Math.abs(speed) * 40, t, 0.1);
      engine.gain.gain.setTargetAtTime(0.09, t, 0.1);
    },
    hum(dist) {
      if (!ready()) return;
      if (!hum) {
        const src = ctx!.createBufferSource();
        src.buffer = noise;
        src.loop = true;
        const f = ctx!.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 160;
        const gain = ctx!.createGain();
        gain.gain.value = 0;
        src.connect(f).connect(gain).connect(out!);
        src.start();
        hum = { gain };
      }
      const vol = dist === null ? 0 : Math.min(0.35, 4 / (dist + 6));
      hum.gain.gain.setTargetAtTime(vol, ctx!.currentTime, 0.2);
    },
    horn(vol) {
      if (!ready() || vol < 0.02) return;
      const t = ctx!.currentTime;
      sweep(t, "square", 415, 410, 0.35, 0.07 * vol, 2000);
      sweep(t, "square", 520, 515, 0.35, 0.06 * vol, 2000);
    },
    bell() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      sweep(t, "sine", 1320, 1318, 0.9, 0.12);
      sweep(t + 0.25, "sine", 990, 988, 1.1, 0.12);
    },
    gate() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      sweep(t, "sawtooth", 170, 260, 0.45, 0.035, 900);
      puff(t + 0.42, 0.05, "lowpass", 300, 1, 0.3);
    },
    clunk() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      sweep(t, "sine", 160, 70, 0.18, 0.4);
      sweep(t, "triangle", 1800, 1750, 0.25, 0.05);
    },
    eek(vol) {
      if (!ready() || vol < 0.02) return;
      sweep(ctx!.currentTime, "triangle", 800, 1500, 0.22, 0.12 * vol);
    },
    splat() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      puff(t, 0.35, "lowpass", 700, 1, 0.8);
      sweep(t, "sine", 120, 40, 0.3, 0.5);
    },
    birds(on) {
      birds = on;
    },
  };
}
