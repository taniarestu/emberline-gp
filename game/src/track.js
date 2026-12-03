// Track spline: a closed Catmull-Rom through the control points, sampled densely.
// Every distance in the game (lap progress, racing line, AI targets, brake zones)
// comes from this one table, so the track, the HUD and the AI always agree.

import { clamp, lerp } from './random.js';

const SAMPLES = 900;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

export function buildTrack(def) {
  const pts = def.points;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < SAMPLES / n; k++) raw.push(catmullRom(p0, p1, p2, p3, k / (SAMPLES / n)));
  }
  // Cumulative arc length.
  const cum = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1], b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[raw.length];
  // Resample to equal arc-length spacing for stable pointAt / nearest lookups.
  const xs = [], ys = [];
  let j = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const target = (i / SAMPLES) * length;
    while (j < raw.length - 1 && cum[j + 1] < target) j++;
    const segLen = cum[j + 1] - cum[j] || 1;
    const t = (target - cum[j]) / segLen;
    const a = raw[j], b = raw[(j + 1) % raw.length];
    xs.push(lerp(a[0], b[0], t));
    ys.push(lerp(a[1], b[1], t));
  }
  // Curvature per sample (signed turn of the tangent), for brake zones + AI braking.
  const curve = new Float32Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) {
    const a = Math.atan2(ys[(i + 4) % SAMPLES] - ys[i], xs[(i + 4) % SAMPLES] - xs[i]);
    const b = Math.atan2(ys[i] - ys[(i - 4 + SAMPLES) % SAMPLES], xs[i] - xs[(i - 4 + SAMPLES) % SAMPLES]);
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    curve[i] = d;
  }
  const track = {
    def, length, halfWidth: def.halfWidth, xs, ys, curve, samples: SAMPLES,
    startIndex: 0,
  };
  // Bounding box of the centerline, expanded by road half-width + curb +
  // margin. The camera fits THIS box (not the whole world), so the cars read
  // bigger while the full circuit still stays in one frame.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < SAMPLES; i++) {
    if (xs[i] < x0) x0 = xs[i];
    if (xs[i] > x1) x1 = xs[i];
    if (ys[i] < y0) y0 = ys[i];
    if (ys[i] > y1) y1 = ys[i];
  }
  const pad = track.halfWidth + 24;
  track.bbox = { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  // Start line sits at the first control point's arc position (sample 0 = point 0).
  return track;
}

// Arc-length s -> centerline point (wraps).
export function pointAt(track, s) {
  const t = ((s % track.length) + track.length) % track.length;
  const f = (t / track.length) * track.samples;
  const i = Math.floor(f) % track.samples;
  const k = (i + 1) % track.samples;
  const u = f - Math.floor(f);
  return [lerp(track.xs[i], track.xs[k], u), lerp(track.ys[i], track.ys[k], u)];
}

export function tangentAt(track, s) {
  const a = pointAt(track, s - 4), b = pointAt(track, s + 4);
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

export function curvatureAt(track, s) {
  const t = ((s % track.length) + track.length) % track.length;
  const i = Math.floor((t / track.length) * track.samples) % track.samples;
  return track.curve[i];
}

// Nearest sample index to a world point (coarse-to-fine search around a hint).
export function nearestIndex(track, x, y, hint = 0) {
  const span = 60;
  let best = hint, bestD = Infinity;
  for (let o = -span; o <= span; o++) {
    const i = (((hint + o) % track.samples) + track.samples) % track.samples;
    const dx = track.xs[i] - x, dy = track.ys[i] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  // If the hint was stale (teleport / start), fall back to a full scan.
  if (bestD > 120 * 120) {
    for (let i = 0; i < track.samples; i += 2) {
      const dx = track.xs[i] - x, dy = track.ys[i] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return best;
}

export function indexToS(track, i) { return (i / track.samples) * track.length; }

// Signed lateral offset from the centerline: + is left of travel direction.
export function lateralOffset(track, x, y, idx) {
  const i = idx;
  const px = track.xs[i], py = track.ys[i];
  const nx = track.xs[(i + 1) % track.samples], ny = track.ys[(i + 1) % track.samples];
  const dx = nx - px, dy = ny - py;
  const len = Math.hypot(dx, dy) || 1;
  const rx = x - px, ry = y - py;
  return (rx * -dy + ry * dx) / len;
}

// Brake zones: arc positions where heavy curvature begins, for chevrons + AI braking.
export function brakeZoneS(track) {
  return track.def.brakeZones.map((ci) => {
    const f = ci / track.def.points.length;
    return f * track.length;
  });
}
