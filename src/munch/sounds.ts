/**
 * The restaurant's sounds, made on the spot with Web Audio: a fridge humming
 * in the dark, a mascot's heavy step with the whine of the thing inside it, a
 * heartbeat that quickens as one comes near, and the sting of a jump scare,
 * a sudden clash of notes, kept short and not too loud.
 */

export interface Sounds {
  step(vol: number): void;
  heart(rate: number | null): void;
  scare(): void;
  peek(): void;
  grab(): void;
  door(): void;
  rustle(): void;
  scream(vol: number): void;
  boo(): void;
  hum(on: boolean): void;
  /** Rumbles' laugh: four ha's, sliding down. */
  laugh(vol: number): void;
  /** A clown's squeeze horn. */
  honk(): void;
}

export function createSounds(): Sounds {
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let hum: GainNode | null = null;
  let beat = 0;
  let rate: number | null = null;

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
  const ready = (): boolean => !!ctx && !!out && !!noise;

  const env = (g: GainNode, at: number, vol: number, attack: number, len: number): void => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  };
  const puff = (at: number, len: number, type: BiquadFilterType, f: number, vol: number): void => {
    const src = ctx!.createBufferSource();
    src.buffer = noise;
    const filter = ctx!.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = f;
    const g = ctx!.createGain();
    env(g, at, vol, 0.005, len);
    src.connect(filter).connect(g).connect(out!);
    src.start(at, Math.random() * 0.5, len + 0.05);
  };
  const sweep = (at: number, type: OscillatorType, from: number, to: number, len: number, vol: number, attack = 0.01): void => {
    const o = ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + len);
    const g = ctx!.createGain();
    env(g, at, vol, attack, len);
    o.connect(g).connect(out!);
    o.start(at);
    o.stop(at + len + 0.05);
  };

  window.setInterval(() => {
    if (!ready() || rate === null || ctx!.currentTime < beat) return;
    const t = ctx!.currentTime;
    beat = t + 60 / rate;
    sweep(t, "sine", 70, 45, 0.12, 0.35);
    sweep(t + 0.16, "sine", 60, 40, 0.12, 0.25);
  }, 30);

  return {
    step(vol) {
      if (!ready() || vol < 0.02) return;
      const t = ctx!.currentTime;
      sweep(t, "sine", 90, 50, 0.18, 0.5 * vol);
      puff(t, 0.08, "lowpass", 400, 0.3 * vol);
      // The servo inside the costume.
      sweep(t + 0.05, "sawtooth", 600 + Math.random() * 200, 900, 0.2, 0.025 * vol);
    },
    heart(r) {
      rate = r;
    },
    scare() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      for (const f of [311, 330, 466, 622, 659]) sweep(t, "sawtooth", f * 1.05, f * 0.85, 1.1, 0.07, 0.005);
      puff(t, 0.5, "bandpass", 1500, 0.5);
      sweep(t, "sine", 120, 40, 0.6, 0.6, 0.005);
    },
    peek() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      sweep(t, "sine", 1200, 1900, 0.6, 0.05, 0.05);
      sweep(t, "sine", 1270, 2000, 0.6, 0.04, 0.05);
    },
    grab() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      puff(t, 0.15, "highpass", 3000, 0.15);
      puff(t + 0.08, 0.12, "bandpass", 1800, 0.12);
    },
    door() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      sweep(t, "sawtooth", 150, 230, 0.8, 0.04, 0.1);
      sweep(t + 0.6, "sine", 880, 878, 0.6, 0.1);
      sweep(t + 0.8, "sine", 1175, 1173, 0.8, 0.1);
    },
    rustle() {
      if (!ready()) return;
      puff(ctx!.currentTime, 0.3, "bandpass", 2400, 0.15);
    },
    scream(vol) {
      if (!ready()) return;
      const t = ctx!.currentTime;
      sweep(t, "triangle", 700, 1600, 0.35, 0.18 * vol);
      sweep(t + 0.35, "triangle", 1600, 900, 0.3, 0.12 * vol);
    },
    boo() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      sweep(t, "sawtooth", 140, 90, 0.5, 0.15);
      puff(t, 0.4, "lowpass", 600, 0.4);
    },
    laugh(vol) {
      if (!ready() || vol < 0.02) return;
      const t = ctx!.currentTime;
      for (let i = 0; i < 4; i++) {
        const at = t + i * 0.17;
        const f = 300 - i * 25;
        const o = ctx!.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(f * 1.15, at);
        o.frequency.exponentialRampToValueAtTime(f * 0.85, at + 0.12);
        const band = ctx!.createBiquadFilter();
        band.type = "bandpass";
        band.frequency.value = 900;
        band.Q.value = 2;
        const g = ctx!.createGain();
        env(g, at, 0.35 * vol, 0.01, 0.13);
        o.connect(band).connect(g).connect(out!);
        o.start(at);
        o.stop(at + 0.15);
        puff(at, 0.06, "highpass", 2500, 0.08 * vol);
      }
    },
    honk() {
      if (!ready()) return;
      const t = ctx!.currentTime;
      sweep(t, "square", 520, 440, 0.25, 0.08);
      sweep(t + 0.28, "square", 520, 440, 0.25, 0.08);
    },
    hum(on) {
      if (!ready()) return;
      if (!hum) {
        const src = ctx!.createBufferSource();
        src.buffer = noise;
        src.loop = true;
        const f = ctx!.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 120;
        hum = ctx!.createGain();
        hum.gain.value = 0;
        src.connect(f).connect(hum).connect(out!);
        src.start();
      }
      hum.gain.setTargetAtTime(on ? 0.25 : 0, ctx!.currentTime, 0.3);
    },
  };
}
