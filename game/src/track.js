// The Teluk Hujan coast road: a closed loop built from a Catmull-Rom spline
// through 13 control points — a long sea-front straight, an east sweeper, a
// top straight, a west hairpin and a set of S-curves back to the line. The
// spline is sampled once at boot; everything else (cars, laps, the minimap)
// works in "s", distance along the loop, plus a lateral offset from the
// centreline. Puddles sit at fixed places on the loop so the wet line is
// the same every race; the seed only shuffles which corner gets the
// standing water first.

import { TRACK_HALF } from './config.js';

/** Control points, clockwise from the start straight. The start/finish line
 * sits mid-way along the sea-front straight (not at the hairpin: a standing
 * start 60 px before a 150-degree turn is a pile-up, not a race). */
const CONTROL = [
  [1050, 1500], [1750, 1470], [2320, 1330], [2560, 980],
  [2440, 620], [2080, 400], [1500, 350], [980, 380],
  [620, 520], [480, 820], [560, 1120], [760, 1300], [420, 1420],
];

const SAMPLES_PER_SEGMENT = 64;

/** Standing-water zones, as fractions of the lap, each ~120 px long. */
const PUDDLE_FRACTIONS = [0.16, 0.38, 0.61, 0.83];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

function buildSamples() {
  const points = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k += 1) {
      points.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  // Cumulative length and heading per sample; curvature from heading change.
  const samples = [];
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const seg = Math.hypot(dx, dy);
    samples.push({ x: a[0], y: a[1], s: total, angle: Math.atan2(dy, dx), curvature: 0 });
    total += seg;
  }
  for (let i = 0; i < samples.length; i += 1) {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const next = samples[(i + 1) % samples.length];
    let d = next.angle - prev.angle;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    samples[i].curvature = d;
  }
  return { samples, length: total };
}

export function createTrack() {
  const { samples, length } = buildSamples();
  const count = samples.length;
  const gates = [];
  for (let g = 0; g < 8; g += 1) gates.push((g * length) / 8);
  const puddles = PUDDLE_FRACTIONS.map((f) => ({ start: f * length, end: f * length + 130 }));

  const wrapS = (s) => {
    let v = s % length;
    if (v < 0) v += length;
    return v;
  };

  /** Sample at distance s along the loop (wraps). */
  function at(s) {
    const w = wrapS(s);
    // Binary search on the cumulative lengths.
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (samples[mid].s <= w) lo = mid;
      else hi = mid - 1;
    }
    const a = samples[lo];
    const b = samples[(lo + 1) % count];
    const span = (b.s - a.s + length) % length || 1;
    const t = Math.min(1, Math.max(0, (w - a.s) / span));
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: a.angle,
      curvature: a.curvature,
      index: lo,
    };
  }

  /**
   * Nearest centreline point to (x, y). The search starts in a window
   * around `hint`, the sample the car was nearest last step: the road
   * doubles back on itself at the hairpin, and a blind scan across the
   * whole loop can snap the car onto the wrong leg, which corrupts its
   * lap. Only when nothing near the hint is close does it scan the loop.
   */
  function nearest(x, y, hint = -1) {
    let best = -1;
    let bestD2 = Infinity;
    const consider = (i) => {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    };
    if (hint >= 0) {
      for (let k = -48; k <= 48; k += 1) consider((hint + k + count) % count);
      if (bestD2 < 200 * 200) {
        const p = samples[best];
        const nx = Math.cos(p.angle + Math.PI / 2);
        const ny = Math.sin(p.angle + Math.PI / 2);
        return { s: p.s, index: best, dist: Math.sqrt(bestD2), lateral: (x - p.x) * nx + (y - p.y) * ny, angle: p.angle };
      }
    }
    best = 0;
    bestD2 = Infinity;
    for (let i = 0; i < count; i += 1) consider(i);
    const p = samples[best];
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    return { s: p.s, index: best, dist: Math.sqrt(bestD2), lateral: (x - p.x) * nx + (y - p.y) * ny, angle: p.angle };
  }

  function inPuddle(s) {
    const w = wrapS(s);
    for (const z of puddles) {
      if (w >= z.start && w <= z.end) return true;
    }
    return false;
  }

  /** Grid slots: two abreast, just behind the start line. */
  function gridSlot(i) {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -1 : 1;
    const s = wrapS(length - 60 - row * 62);
    const p = at(s);
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    return {
      x: p.x + nx * side * 42,
      y: p.y + ny * side * 42,
      angle: p.angle,
      s,
      index: p.index,
    };
  }

  return {
    samples, length, gates, puddles,
    halfWidth: TRACK_HALF,
    at, nearest, inPuddle, gridSlot, wrapS,
  };
}
