/**
 * Music made on the spot with Web Audio, so no game ships a sound file: a
 * song is three lines of notes on a grid of sixteenth notes (a buzzy lead, an
 * oom-pah bass, and drums), and the player loops it. `intensity` speeds it up,
 * for when the chase is on. The funny bits are the instruments: a kazoo-ish
 * lead that bends into its notes, a tuba bass, woodblocks, and a slide whistle
 * at the end of every loop.
 */

export interface Song {
  bpm: number;
  /** Notes like `C5`, `F#4`, `Bb3`, or `.` to rest, one per sixteenth, separated by spaces; `|` is only for reading. */
  lead: string;
  bass: string;
  /** `k` kick, `s` snare, `h` hat, `w` woodblock, `.` nothing. */
  drums: string;
  /** Whistle up or down at the end of each loop. */
  whistle?: "up" | "down";
  /** The lead's sound: the buzzy kazoo, or a tinkling music box for something creepy. */
  voice?: "kazoo" | "musicbox";
}

const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The frequency of a note name, A4 being 440 Hz. */
export function freq(note: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(note);
  if (!m) throw new Error(`not a note: ${note}`);
  const semis = NOTE[m[1]!]! + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * 2 ** ((semis - 69) / 12);
}

/** A line of a song as one entry per sixteenth note, null for a rest. */
export function steps(line: string): Array<string | null> {
  return line
    .split(/\s+/)
    .filter((t) => t && t !== "|")
    .map((t) => (t === "." ? null : t));
}

export interface Music {
  play(song: Song | null): void;
  /** 0 calm to 1 flat out: up to a third quicker. */
  intensity(k: number): void;
  muted(): boolean;
  toggle(): void;
}

const LOOKAHEAD = 0.12;
const MUTE_KEY = "music:muted";

export function createMusic(): Music {
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let song: Song | null = null;
  let lines: { lead: Array<string | null>; bass: Array<string | null>; drums: Array<string | null> } | null = null;
  let step = 0;
  let next = 0;
  let speed = 1;
  let off = false;
  try {
    off = localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    // no storage: music on
  }

  const wake = (): void => {
    if (ctx) return;
    try {
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = off ? 0 : 0.5;
      out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      next = ctx.currentTime + 0.1;
    } catch {
      ctx = null;
    }
  };
  window.addEventListener("pointerdown", wake);
  window.addEventListener("keydown", wake);

  const tone = (f: number, at: number, len: number, type: OscillatorType, vol: number, bend = 0): void => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.type = type;
    // Scooping up into the note from a little below is what makes it sound like a kazoo.
    o.frequency.setValueAtTime(f * (1 - bend), at);
    o.frequency.exponentialRampToValueAtTime(f, at + 0.04);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(out!);
    o.start(at);
    o.stop(at + len + 0.02);
  };
  const hiss = (at: number, len: number, cutoff: number, vol: number): void => {
    const src = ctx!.createBufferSource();
    src.buffer = noise;
    const f = ctx!.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = cutoff;
    const g = ctx!.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(f).connect(g).connect(out!);
    src.start(at, Math.random() * 0.3, len);
  };
  const drum = (k: string, at: number): void => {
    if (k === "k") {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.frequency.setValueAtTime(140, at);
      o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
      g.gain.setValueAtTime(0.5, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.15);
      o.connect(g).connect(out!);
      o.start(at);
      o.stop(at + 0.16);
    } else if (k === "s") hiss(at, 0.12, 1200, 0.25);
    else if (k === "h") hiss(at, 0.04, 6000, 0.12);
    else if (k === "w") tone(900 + Math.random() * 200, at, 0.05, "sine", 0.25);
  };
  const whistle = (at: number, up: boolean, len: number): void => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(up ? 600 : 1800, at);
    o.frequency.exponentialRampToValueAtTime(up ? 1800 : 600, at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.12, at + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(out!);
    o.start(at);
    o.stop(at + len + 0.02);
  };

  const tick = (): void => {
    if (!ctx || !song || !lines) return;
    const sixteenth = 60 / (song.bpm * speed) / 4;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.02;
    while (next < ctx.currentTime + LOOKAHEAD) {
      const len = lines.lead.length;
      const i = step % len;
      const lead = lines.lead[i];
      if (lead && song.voice === "musicbox") {
        // A plucked tine: a sine with a faint octave above it, ringing on.
        tone(freq(lead), next, sixteenth * 6, "sine", 0.12);
        tone(freq(lead) * 2, next, sixteenth * 3, "sine", 0.03);
      } else if (lead) tone(freq(lead), next, sixteenth * 1.6, "square", 0.07, 0.06);
      const bass = lines.bass[i % lines.bass.length];
      if (bass) tone(freq(bass), next, sixteenth * 1.8, "triangle", 0.32, 0.02);
      const d = lines.drums[i % lines.drums.length];
      if (d) drum(d, next);
      if (i === len - 4 && song.whistle) whistle(next, song.whistle === "up", sixteenth * 4);
      next += sixteenth;
      step++;
    }
  };
  window.setInterval(tick, 25);

  return {
    play(s) {
      if (s === song) return;
      song = s;
      lines = s ? { lead: steps(s.lead), bass: steps(s.bass), drums: steps(s.drums) } : null;
      step = 0;
      if (ctx) next = ctx.currentTime + 0.05;
    },
    intensity(k) {
      speed = 1 + Math.max(0, Math.min(1, k)) / 3;
    },
    muted: () => off,
    toggle() {
      off = !off;
      if (out) out.gain.value = off ? 0 : 0.5;
      try {
        localStorage.setItem(MUTE_KEY, off ? "1" : "0");
      } catch {
        // no storage: it lasts until the page closes
      }
    },
  };
}

/** The 🎵 button beside the menu, to turn the music off and on. */
export function musicButton(music: Music): void {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "music-btn";
  const show = (): void => {
    b.textContent = music.muted() ? "🔇" : "🎵";
    b.setAttribute("aria-label", music.muted() ? "Music off" : "Music on");
  };
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    music.toggle();
    show();
  });
  show();
  document.body.append(b);
}
