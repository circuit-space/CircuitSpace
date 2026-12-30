import { create } from 'zustand';
import type { Flight, FlightSample } from '../rocket/sim';

interface Playback {
  t: number;
  playing: boolean;
  speed: 1 | 2 | 4;
  start: () => void;
  toggle: () => void;
  seek: (t: number) => void;
  tick: (dt: number, end: number) => void;
  reset: () => void;
  set: (p: Partial<Playback>) => void;
}

export const COUNTDOWN = 3;

export const usePlayback = create<Playback>((set, get) => ({
  t: -COUNTDOWN, playing: false, speed: 1,
  start: () => set({ t: -COUNTDOWN, playing: true }),
  toggle: () => set(s => ({ playing: !s.playing })),
  seek: t => set({ t, playing: false }),
  tick: (dt, end) => {
    const s = get();
    if (!s.playing) return;
    const t = s.t + dt * (s.t < 0 ? 1 : s.speed);
    set(t >= end ? { t: end, playing: false } : { t });
  },
  reset: () => set({ t: -COUNTDOWN, playing: false }),
  set,
}));

/** Flight state between two recorded samples. */
export function sampleAt(f: Flight, t: number): FlightSample {
  const s = f.samples;
  if (t <= 0 || s.length < 2) return { ...s[0], alt: 0, v: 0, a: 0, t };
  if (t >= f.durationS) return { ...s[s.length - 1], v: 0 };
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m].t <= t) lo = m; else hi = m; }
  const a = s[lo], b = s[hi], k = (t - a.t) / Math.max(1e-6, b.t - a.t), mix = (x: number, y: number) => x + (y - x) * k;
  return { t, alt: mix(a.alt, b.alt), x: mix(a.x, b.x), v: mix(a.v, b.v), a: mix(a.a, b.a), tilt: mix(a.tilt, b.tilt) };
}

export const eventAt = (f: Flight, kind: string) => f.events.find(e => e.kind === kind)?.t ?? Infinity;
