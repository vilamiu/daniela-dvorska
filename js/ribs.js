// The breathing ribcage: a line drawing on a canvas, from the shape of a real one (ribdata.js). Every frame is drawn from
// v (0 = breathed out, 1 = breathed in) and a pattern that says which part of the chest does the work.
// Each rib turns about its own joint with the spine, as real ones do: the upper ribs mostly lift the breastbone forward,
// the lower ones swing out to the sides. Cartilage and breastbone follow the rib ends.
import data from './ribdata.js';

// From the logo: the ground goes from its pale blue to its lavender as the breath fills.
export const OUT = '#b4cce9', IN = '#cfcbe8', INK = '#12375a', DEEP = '#0079b3';
export const PATTERNS = {
  calm: { up: 0.45, low: 1.15, dia: 1, lift: 0 },      // diaphragm drops, lower ribs open sideways
  high: { up: 1.15, low: 0.12, dia: 0.12, lift: 0.07 },  // upper ribs lift, diaphragm barely moves
};
const PI = Math.PI, LINES = 5, HEIGHT = 2.74, TURN = 10 * PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hex = (c) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((x, i) => Math.round(lerp(x, B[i], t))).join(',')})`; };

const points = (flat) => { const out = []; for (let i = 0; i < flat.length; i += 3) out.push([flat[i], flat[i + 1], flat[i + 2]]); return out; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const between = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
function turn(p, o, k, ang) {                       // rotate p about the axis k through o
  const [x, y, z] = sub(p, o), c = Math.cos(ang), s = Math.sin(ang), d = (k[0] * x + k[1] * y + k[2] * z) * (1 - c);
  return [o[0] + x * c + (k[1] * z - k[2] * y) * s + k[0] * d, o[1] + y * c + (k[2] * x - k[0] * z) * s + k[1] * d, o[2] + z * c + (k[0] * y - k[1] * x) * s + k[2] * d];
}
const RIBS = data.ribs.map(([a, b], i) => {
  const top = points(a), low = points(b), mid = top.map((p, j) => between(p, low[j], 0.5)), o = mid[0], tip = mid[mid.length - 1];
  // Axis: from the head of the rib to where it rests on the side of the vertebra. The two floating ribs just swing outwards.
  let k = i < 10 ? sub(mid.find(p => Math.hypot(...sub(p, o)) > 0.2), o) : [0, 1, 0.25];
  const n = Math.hypot(...k); k = k.map(x => x / n);
  const moved = turn(tip, o, k, 0.1), good = i < 10 ? moved[1] < tip[1] : moved[0] > tip[0];
  return { top, low, o, k: good ? k : k.map(x => -x), tip, amount: i < 10 ? 1 : 0.55 };
});
const CARTS = data.carts.map(e => e.map(points)), STERNUM = points(data.sternum), DOME = data.dome.map(points);
const S0 = Math.min(...STERNUM.map(p => p[1])), S1 = Math.max(...STERNUM.map(p => p[1]));

export function fit(canvas) {
  const r = canvas.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(r.width * d), h = Math.round(r.height * d);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, d };
}

// Where everything is at this moment of the breath (one side; the other is its mirror image)
function pose(v, pat) {
  const ribs = RIBS.map((r, i) => {
    const t = i / 11, ang = TURN * v * lerp(pat.up, pat.low, smooth(0.1, 0.75, t)) * r.amount, lift = pat.lift * v * (1 - t);
    const go = (p, j, list) => { const q = turn(p, r.o, r.k, ang); q[1] -= lift * j / (list.length - 1); return q; };
    const tip = turn(r.tip, r.o, r.k, ang); tip[1] -= lift;
    return { top: r.top.map(go), low: r.low.map(go), move: sub(tip, r.tip) };
  });
  const up = ribs[0].move, down = between(ribs[5].move, ribs[6].move, 0.5);
  const bone = (y) => { const m = between(up, down, (y - S0) / (S1 - S0)); return [0, m[1], m[2]]; };
  const strip = [ribs[9].move, between(ribs[6].move, bone(S1), 0.6)];
  const carts = CARTS.map(([a, b], i) => {
    const from = ribs[i].move, to = i < 7 ? bone(a[a.length - 1][1]) : i === 9 ? strip[1] : between(...strip, data.joins[i - 7]);
    const go = (p, j) => add(p, between(from, to, j / (a.length - 1)));
    return { top: a.map(go), low: b.map(go) };
  });
  const wide = Math.max(...ribs[8].top.map(p => p[0])) / Math.max(...RIBS[8].top.map(p => p[0]));
  // The domes sink; the edge stays with the ribs
  const dome = DOME.map((line) => line.map(([x, y, z], j) => {
    const foot = line[j < line.length / 2 ? 0 : line.length - 1][1], w = smooth(0, 0.45, foot - y);
    return [x * wide, Math.min(foot, y + 0.27 * pat.dia * v * w) + ribs[8].move[1] * 0.5 * (1 - w) * smooth(-0.3, 0.6, z), z * (1 + (wide - 1) * 0.6)];
  }));
  return { ribs, carts, dome, sternum: STERNUM.map(p => add(p, bone(p[1]))), bone };
}

export function drawRibs(canvas, v, { pattern = PATTERNS.calm, yaw = 0, ink = INK, blood = DEEP, ground = '#ffffff', zoom = 1 } = {}) {
  const { w, h, d } = fit(canvas);
  if (!w || !h) return;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, w, h);
  const s = Math.min(w / 2.3, h / (HEIGHT + 0.14)) * zoom, cx = w / 2, cy = h / 2 - HEIGHT / 2 * s;
  const sy = Math.sin(yaw), cw = Math.cos(yaw), P = ([x, y, z]) => [cx + (x * cw + z * sy) * s, cy + y * s];
  const depth = ([x, , z]) => z * cw - x * sy;
  const body = pose(v, pattern), flip = (list) => list.map(([x, y, z]) => [-x, y, z]);
  c.lineCap = c.lineJoin = 'round';
  const trace = (list, a = 0, b = list.length - 1) => { for (let j = a; j <= b; j++) { const q = P(list[j]); j === a ? c.moveTo(q[0], q[1]) : c.lineTo(q[0], q[1]); } };
  const onward = (list, a = 0, b = list.length - 1) => { for (let j = b; j >= a; j--) { const q = P(list[j]); c.lineTo(q[0], q[1]); } };
  const paint = (style, alpha) => { c.globalAlpha = alpha; c.fillStyle = style; c.fill(); };
  const ruled = (r, a, b, n) => { c.beginPath(); for (let l = 0; l < n; l++) trace(r.top.map((p, j) => between(p, r.low[j], l / (n - 1))), a, b); c.stroke(); };

  // Both sides of each rib, cut where it turns from the back of the chest to the front
  const pairs = body.ribs.map((r, i) => [r, { top: flip(r.top), low: flip(r.low) }].map(q => {
    let cut = 0, far = -1;                             // the widest point, as seen from here
    q.top.forEach((p, j) => { const x = Math.abs(P(between(p, q.low[j], 0.5))[0] - cx); if (x > far) { far = x; cut = j; } });
    if (i === 0) cut = 7;                              // the first rib lies flat: its broad face shows almost whole
    return { ...q, cut };
  }));

  c.strokeStyle = ink; c.lineWidth = 0.9 * d; c.globalAlpha = 0.34;
  for (const pair of pairs.slice(0, 10)) for (const r of pair) ruled(r, 0, r.cut, 3);

  // Spine
  for (const [hw, top, bot, z] of data.spine) {
    const y = (k) => lerp(top, bot, k), q = (x, k) => P([x, y(k), z]);
    c.beginPath(); c.moveTo(...q(-hw, 0.06)); c.quadraticCurveTo(...q(0, -0.05), ...q(hw, 0.06)); c.quadraticCurveTo(...q(hw * 0.8, 0.5), ...q(hw, 0.94));
    c.quadraticCurveTo(...q(0, 1.05), ...q(-hw, 0.94)); c.quadraticCurveTo(...q(-hw * 0.8, 0.5), ...q(-hw, 0.06)); c.closePath();
    paint(ground, 0.9); c.globalAlpha = 0.45; c.stroke();
  }

  // The two floating ribs stay behind everything else
  c.lineWidth = 1 * d;
  for (const pair of pairs.slice(10)) for (const r of pair) {
    const end = r.top.length - 1;
    c.beginPath(); trace(r.top, 7); onward(r.low, 7); c.closePath(); paint(ground, 0.9); c.globalAlpha = 0.62; ruled(r, 7, end, LINES);
  }

  // Diaphragm: slices from back to front, each a line over its two domes
  c.strokeStyle = blood;
  body.dome.forEach((line, i) => {
    const near = i / (body.dome.length - 1), a = P(line[0]), b = P(line[line.length - 1]), peak = P(line[line.length >> 1]);
    c.beginPath(); trace(line); c.quadraticCurveTo((a[0] + b[0]) / 2, 2 * (peak[1] + 0.22 * s) - (a[1] + b[1]) / 2, a[0], a[1]); c.closePath(); paint(ground, 0.45); paint(blood, 0.09);
    c.beginPath(); trace(line); c.lineWidth = lerp(0.9, 1.5, near) * d; c.globalAlpha = lerp(0.45, 1, near); c.stroke();
  });

  // Front of the ribs, engraved over whatever lies behind them
  c.lineWidth = 1.1 * d;
  for (let i = 9; i >= 0; i--) for (const r of pairs[i]) {
    const end = r.top.length - 1; if (r.cut >= end) continue;
    c.beginPath(); trace(r.top, r.cut); onward(r.low, r.cut); c.closePath(); paint(ground, 0.93);
    c.strokeStyle = ink; c.globalAlpha = 0.95; ruled(r, r.cut, end, LINES);
    c.beginPath(); c.moveTo(...P(r.top[end])); c.lineTo(...P(r.low[end])); c.stroke();
  }

  // Costal cartilage: 8 and 9 run into the strip of the 10th, which climbs to the 7th
  for (const i of [8, 7, 9, 6, 5, 4, 3, 2, 1, 0]) for (const r of [body.carts[i], { top: flip(body.carts[i].top), low: flip(body.carts[i].low) }]) {
    c.beginPath(); trace(r.top); onward(r.low); c.closePath(); paint(ground, 1); paint(blood, 0.13);
    c.globalAlpha = 0.95; c.stroke();
    // Short strokes where bone turns into cartilage
    c.beginPath(); for (let l = 1; l < LINES - 1; l++) trace(r.top.map((p, j) => between(p, r.low[j], l / (LINES - 1))), 0, l === 2 ? 4 : 2); c.globalAlpha = 0.6; c.stroke();
  }

  // Breastbone
  c.beginPath(); trace(body.sternum); c.closePath(); paint(ground, 1); c.globalAlpha = 1; c.stroke();
  for (const y of [data.angle, 0.9, 1.12, 1.33]) {      // the angle below its handle, then the seams where its parts fused
    const m = body.bone(y), near = STERNUM.filter(p => Math.abs(p[1] - y) < 0.03), hw = Math.max(...near.map(p => p[0])) * (y === data.angle ? 0.95 : 0.6), z = near[0][2];
    c.beginPath(); c.moveTo(...P(add([-hw, y, z], m))); c.quadraticCurveTo(...P(add([0, y + 0.03, z], m)), ...P(add([hw, y, z], m))); c.globalAlpha = y === data.angle ? 0.9 : 0.45; c.stroke();
  }
  c.globalAlpha = 1;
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
