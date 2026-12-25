// The breathing ribcage: a small 3D line drawing on a canvas. Nothing is prerecorded; every frame is drawn from
// v (0 = breathed out, 1 = breathed in) and a pattern that says which part of the chest does the work.
// From the logo: the ground goes from its pale blue to its lavender as the breath fills.
export const OUT = '#b4cce9', IN = '#cfcbe8', INK = '#12375a', DEEP = '#0079b3';
export const PATTERNS = {
  calm: { up: 0.45, low: 1.15, dia: 1, lift: 0 },      // diaphragm drops, lower ribs open sideways
  high: { up: 1.0, low: 0.1, dia: 0.12, lift: 0.11 },  // upper ribs lift, diaphragm barely moves
};
const N = 12, LINES = 5, STEPS = 44, PI = Math.PI;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const WIDTH = [0.40, 0.58, 0.71, 0.81, 0.885, 0.94, 0.98, 1.0, 0.995, 0.965, 0.90, 0.80];
const END = [1, 1, 1, 1, 1, 1, 1, 0.945, 0.9, 0.85, 0.66, 0.5];       // how far round to the front each rib reaches

const hex = (c) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((x, i) => Math.round(lerp(x, B[i], t))).join(',')})`; };

export function fit(canvas) {
  const r = canvas.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(r.width * d), h = Math.round(r.height * d);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, d };
}

export function drawRibs(canvas, v, { pattern = PATTERNS.calm, yaw = 0, ink = INK, blood = DEEP, ground = '#ffffff', zoom = 1 } = {}) {
  const { w, h, d } = fit(canvas);
  if (!w || !h) return;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, w, h);
  const s = Math.min(w / 2.24, h / 2.3) * zoom, cx = w / 2, cy = h * 0.5 - 0.99 * s;
  const sy = Math.sin(yaw), cyaw = Math.cos(yaw), pitch = 0.05, sp = Math.sin(pitch), cp = Math.cos(pitch);
  const P = (x, y, z) => [cx + (x * cyaw + z * sy) * s, cy + (y * cp - (z * cyaw - x * sy) * sp * -1) * s];
  c.lineCap = 'round'; c.lineJoin = 'round';

  const rib = (i, side, k) => {                     // k runs -1..1 across the height of the rib
    const t = i / (N - 1), e = lerp(pattern.up, pattern.low, t) * v;
    const W = WIDTH[i] * (0.94 + 0.13 * e), D = WIDTH[i] * 0.66 * (0.95 + 0.12 * lerp(pattern.up, 0.5, t) * v);
    const y0 = lerp(0, 1.50, t) - pattern.lift * v * (1 - t);
    const drop = lerp(0.40, 0.86, t ** 0.8) * (1 - 0.20 * e);
    const attach = lerp(0.30, 1.20, i / 6) - pattern.lift * v * (1 - t) - 0.05 * e;
    const pull = i < 7 ? y0 + drop - attach : i < 10 ? [0.62, 0.55, 0.40][i - 7] : 0;
    const pts = [], end = END[i] * PI;
    for (let j = 0; j <= STEPS; j++) {
      const a = lerp(0.05 * PI, end - (i < 7 ? 0.035 * PI : 0), j / STEPS);
      const body = Math.min(1, j / 5, i > 9 ? (STEPS - j) / 6 : 1);
      const thick = (0.037 + 0.008 * Math.sin(a)) * lerp(0.35, 1, Math.max(0, body)) * (1 - 0.2 * smooth(0.7 * PI, 0.95 * PI, a));
      const y = y0 + drop * (1 - Math.cos(a)) / 2 - pull * smooth(0.60 * PI, (i < 7 ? 1.06 : END[i] + 0.05) * PI, a) / (i < 7 ? smooth(0.60, 1.06, 0.965) : 1) + k * thick;
      pts.push([side * W * Math.sin(a), y, -D * Math.cos(a)]);
    }
    return pts;
  };
  const stroke = (pts, from, to) => { for (let j = from; j <= to; j++) { const p = P(...pts[j]); j === from ? c.moveTo(p[0], p[1]) : c.lineTo(p[0], p[1]); } };
  const halfway = (pts) => { let j = 0; while (j < pts.length - 1 && pts[j][2] < 0) j++; return j; };

  // Back of the ribs and the spine
  c.strokeStyle = ink; c.lineWidth = 0.9 * d; c.globalAlpha = 0.30;
  c.beginPath();
  for (let i = 0; i < N; i++) for (const side of [-1, 1]) for (let l = 0; l < LINES; l += 2) {
    const pts = rib(i, side, lerp(-1, 1, l / (LINES - 1))); stroke(pts, 0, halfway(pts));
  }
  for (let i = 0; i < 15; i++) {
    const y = -0.06 + i * 0.137, r = lerp(0.055, 0.092, i / 14), z = -0.66 * lerp(0.42, 0.96, Math.min(1, i / 7));
    for (const dy of [0, 0.035, 0.07]) for (let a = 0; a <= 16; a++) {
      const p = P(r * Math.cos(a / 8 * PI), y + dy, z + r * 0.8 * Math.sin(a / 8 * PI));
      a ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]);
    }
  }
  c.stroke();

  // Diaphragm: contour rings from the dome down to the lower ribs
  const top = lerp(0.70, 1.13, pattern.dia * v), eLow = pattern.low * v;
  c.strokeStyle = c.fillStyle = blood; c.lineWidth = 1.4 * d;
  const rings = 15;
  for (let r = 1; r <= rings; r++) {
    const f = r / rings;
    c.globalAlpha = 1;
    c.beginPath();
    for (let a = 0; a <= 72; a++) {
      const th = a / 36 * PI, front = (1 + Math.cos(th)) / 2;
      const edge = lerp(1.80, 1.36, front ** 1.5);
      const two = 0.055 * Math.sin(f * PI) * Math.abs(Math.sin(th)) ** 2;   // the dome has two gentle cupolas
      const y = lerp(top, edge, f ** 2.3) - two;
      const p = P(0.90 * (0.94 + 0.13 * eLow) * f * Math.sin(th), y, 0.60 * f * Math.cos(th));
      a ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]);
    }
    if (r % 3 === 0) { c.globalAlpha = 0.07; c.fill(); }
    c.globalAlpha = lerp(1, 0.6, f); c.stroke();
  }

  // Front of the ribs: filled first so they cover what is behind, then engraved
  c.lineWidth = 1.15 * d;
  for (let i = N - 1; i >= 0; i--) for (const side of [-1, 1]) {
    const edgeA = rib(i, side, -1), edgeB = rib(i, side, 1), h0 = halfway(edgeA);
    c.beginPath(); stroke(edgeA, h0, STEPS);
    for (let j = STEPS; j >= h0; j--) { const p = P(...edgeB[j]); c.lineTo(p[0], p[1]); }
    c.closePath(); c.globalAlpha = 0.86; c.fillStyle = ground; c.fill();
    c.globalAlpha = 0.95; c.strokeStyle = ink; c.beginPath();
    for (let l = 0; l < LINES; l++) { const pts = rib(i, side, lerp(-1, 1, l / (LINES - 1))); stroke(pts, h0, STEPS); }
    c.stroke();
  }

  // Breastbone
  const lift = pattern.lift * v, zf = (y) => 0.66 * lerp(0.60, 0.90, Math.min(1, y / 1.1)) * (0.95 + 0.12 * pattern.up * v);
  const half = (y) => y < 0.26 ? 0.10 + 0.045 * Math.sqrt((y - 0.2) / 0.06) : y < 0.46 ? lerp(0.145, 0.078, (y - 0.26) / 0.2) : y < 1.2 ? 0.078 + 0.016 * Math.sin((y - 0.46) / 0.74 * PI) : 0.078 * Math.sqrt(Math.max(0, 1 - ((y - 1.2) / 0.13) ** 1.3));
  const line = (k) => { const out = []; for (let j = 0; j <= 64; j++) { const y = 0.2 + j / 64 * 1.13; out.push(P(k * half(y), y - lift * (1 - y / 2), zf(y))); } return out; };
  const A = line(-1), B = line(1);
  c.beginPath(); A.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); B.reverse().forEach(p => c.lineTo(...p)); c.closePath();
  c.globalAlpha = 0.94; c.fillStyle = ground; c.fill(); c.globalAlpha = 1; c.stroke();
  const L = line(-0.8), Q = line(0.8), M = line(0);                     // the seams where its segments fused
  c.beginPath(); for (const j of [14, 16, 26, 36, 46, 56, 58]) { c.moveTo(...L[j]); c.quadraticCurveTo(M[j][0], M[j][1] + 0.012 * s, ...Q[j]); }
  c.globalAlpha = 0.8; c.stroke(); c.globalAlpha = 1;
}

// A strip of breath: the last few seconds of v, newest value at `pen` (0..1 of the width).
export function drawTrace(canvas, samples, now, { seconds = 24, pen = 1, color = INK, dot = DEEP, width = 2 } = {}) {
  const { w, h, d } = fit(canvas);
  if (!w || !h) return;
  const c = canvas.getContext('2d'); c.clearRect(0, 0, w, h);
  const pad = 8 * d, px = w * pen - (pen === 1 ? pad : 0), X = (t) => px - (now - t) / seconds * w, Y = (v) => h - pad - v * (h - 2 * pad);
  c.strokeStyle = color; c.lineWidth = width * d; c.lineJoin = 'round'; c.beginPath();
  let first = true;
  for (const [t, v] of samples) { const x = X(t); if (x < -40) continue; first ? c.moveTo(x, Y(v)) : c.lineTo(x, Y(v)); first = false; }
  c.stroke();
  const last = samples[samples.length - 1];
  if (last) { c.fillStyle = dot; c.beginPath(); c.arc(X(last[0]), Y(last[1]), 5 * d, 0, 7); c.fill(); }
}

// The same strip drawn like the logo's ribbon: lavender to deep blue, thin at both ends.
export function drawRibbon(canvas, samples, now, { seconds = 30, pen = 0.95 } = {}) {
  const { w, h, d } = fit(canvas);
  if (!w || !h) return;
  const c = canvas.getContext('2d'); c.clearRect(0, 0, w, h);
  const fat = Math.min(15 * d, h * 0.13), pad = fat * 0.7 + 10 * d, px = w * pen;
  const pts = samples.map(([t, v]) => [px - (now - t) / seconds * w, h - pad - v * (h - 2 * pad)]).filter(p => p[0] > -60 * d);
  if (pts.length < 3) return;
  const x0 = Math.max(0, pts[0][0]), top = [], low = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, [x, y] = pts[i];
    const r = fat / 2 * (0.06 + 0.94 * smooth(x0, x0 + w * 0.14, x) * smooth(0, w * 0.10, px - x)) * (1 + 0.35 * Math.sin(x / w * 9));
    top.push([x + dy / n * r, y - dx / n * r]); low.push([x - dy / n * r, y + dx / n * r]);
  }
  const g = c.createLinearGradient(0, 0, px, 0);
  for (const [s, col] of [[0, '#bab5da'], [0.33, '#c9c6e3'], [0.55, '#b4cae9'], [0.75, '#7eb0db'], [0.9, '#1f8fc8'], [1, '#007fba']]) g.addColorStop(s, col);
  c.fillStyle = g; c.beginPath(); top.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); low.reverse().forEach(p => c.lineTo(...p)); c.closePath(); c.fill();
  const e = pts[pts.length - 1]; c.fillStyle = '#007fba'; c.beginPath(); c.arc(e[0], e[1], 5 * d, 0, 7); c.fill();
}

// Breathing in for `a` seconds, holding for `b`, out for `o`; t in seconds.
export function wave(t, a, b, o) {
  const T = a + b + o; t = ((t % T) + T) % T;
  if (t < a) return (1 - Math.cos(t / a * PI)) / 2;
  if (t < a + b) return 1;
  return (1 + Math.cos((t - a - b) / o * PI)) / 2;
}
