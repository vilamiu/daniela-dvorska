// The breathing ribcage: a 3D line drawing on a canvas, from the shape of a real one (ribdata.js). Every frame is drawn from
// v (0 = breathed out, 1 = breathed in), a pattern that says which part of the chest does the work, and the angle it is seen from.
// Each rib turns about its own joint with the spine, as real ones do: the upper ribs mostly lift the breastbone forward, the
// lower ones swing out to the sides, and the two floating pairs open outwards and back, like wings. Cartilage and breastbone
// follow the rib ends. Everything is cut into short pieces and painted from the farthest to the nearest.
import data from './ribdata.js';

// From the logo: the ground goes from its pale blue to its lavender as the breath fills.
export const OUT = '#b4cce9', IN = '#cfcbe8', INK = '#12375a', DEEP = '#0079b3';
// How a relaxed, deep breath is shared out: the lower ribs and the diaphragm do most of the work
export const CALM = { up: 0.45, low: 1.15, dia: 1, lift: 0 };
const PI = Math.PI, HEIGHT = 2.74, TURN = 11 * PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rgb = (c) => c[0] === '#' ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.match(/[\d.]+/g).map(Number);
const css = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const blend = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
export const mix = (a, b, t) => css(blend(rgb(a), rgb(b), t));

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
export const triples = (flat) => { const out = []; for (let i = 0; i < flat.length; i += 3) out.push([flat[i], flat[i + 1], flat[i + 2]]); return out; };
const bar = (flat) => { const c = [], u = []; triples(flat).forEach((p, i) => (i % 2 ? u : c).push(p)); return { c, u }; };
function turn(p, k, ang) {                                // rotate a vector about the axis k
  const [x, y, z] = p, c = Math.cos(ang), s = Math.sin(ang), d = (k[0] * x + k[1] * y + k[2] * z) * (1 - c);
  return [x * c + (k[1] * z - k[2] * y) * s + k[0] * d, y * c + (k[2] * x - k[0] * z) * s + k[1] * d, z * c + (k[0] * y - k[1] * x) * s + k[2] * d];
}
export const RIBS = data.ribs.map((flat, i) => {
  const { c, u } = bar(flat), o = c[0], tip = c[c.length - 1], floating = i > 9;
  // Axis: from the head of the rib to where it rests on the side of the vertebra. The floating ribs hang from one joint only.
  const rest = floating ? 0 : c.findIndex(p => Math.hypot(...sub(p, o)) > 0.2);
  let k = floating ? unit([0, 0.9, -1]) : unit(sub(c[rest], o));
  const moved = add(o, turn(sub(tip, o), k, 0.1));
  if (floating ? moved[0] < tip[0] : moved[1] > tip[1]) k = k.map(x => -x);
  return { c, u, o, k, tip, rest, amount: floating ? 1.25 : 1 };
});
const CARTS = data.carts.map(bar), DOME = data.dome.map(triples), STERNUM = triples(data.sternum).filter((_, i) => i % 2 === 0);
const S0 = Math.min(...STERNUM.map(p => p[1])), S1 = Math.max(...STERNUM.map(p => p[1]));

export function fit(canvas) {
  const r = canvas.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(r.width * d), h = Math.round(r.height * d);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, d };
}

// Where everything is at this moment of the breath (one side; the other is its mirror image)
export function pose(v, pat) {
  const ribs = RIBS.map((r, i) => {
    const t = i / 11, ang = TURN * v * lerp(pat.up, pat.low, smooth(0.1, 0.75, t)) * r.amount, lift = pat.lift * v * (1 - t), n = r.c.length - 1;
    const c = r.c.map((p, j) => { const q = add(r.o, turn(sub(p, r.o), r.k, ang)); q[1] -= lift * j / n; return q; });
    return { c, u: r.u.map(p => turn(p, r.k, ang)), move: sub(c[n], r.tip), joint: c[r.rest] };
  });
  const top = ribs[0].move, low = blend(ribs[5].move, ribs[6].move, 0.5);
  const bone = (y) => { const m = blend(top, low, (y - S0) / (S1 - S0)); return [0, m[1], m[2]]; };
  const strip = [ribs[9].move, blend(ribs[6].move, bone(S1), 0.6)];
  const carts = CARTS.map(({ c, u }, i) => {
    const n = c.length - 1, to = i < 7 ? bone(c[n][1]) : i === 9 ? strip[1] : blend(...strip, data.joins[i - 7]);
    return { c: c.map((p, j) => add(p, blend(ribs[i].move, to, j / n))), u };
  });
  const wide = Math.max(...ribs[8].c.map(p => p[0])) / Math.max(...RIBS[8].c.map(p => p[0])), hold = [1, 1, 1, 1, 1, 1, 0.92, 0.62, 0.3, 0], tuck = [1, 0.98, 0.97, 0.96, 0.95, 0.94, 0.93, 0.92, 0.91, 0.9];
  // The domes sink; the edge stays with the ribs
  const dome = DOME.map((ring, i) => ring.map(([x, y, z]) => [x * wide * tuck[i], y - 0.05 * (1 - hold[i]) + 0.27 * pat.dia * v * hold[i] + ribs[8].move[1] * (1 - hold[i]) * smooth(-0.7, 0.4, z), z * (1 + (wide - 1) * 0.6) * tuck[i]]));
  return { ribs, carts, dome, bone, sternum: STERNUM.map(p => add(p, bone(p[1]))) };
}

// Engraved lines run along each bar: these are their places around its oval section
const ROUND = []; for (const side of [1, -1]) for (const q of [-0.8, -0.4, 0, 0.4, 0.8]) ROUND.push([q, side * Math.sqrt(1 - q * q)]);

export function drawRibs(canvas, v, { pattern = CALM, yaw = 0, pitch = 0.07, ink = INK, blood = DEEP, ground = '#ffffff', bone = '#ffffff', zoom = 1, trail = false } = {}) {
  const { w, h, d } = fit(canvas);
  if (!w || !h) return;
  const c = canvas.getContext('2d'); c.clearRect(0, 0, w, h);
  const s = Math.min(w / 2.3, h / (HEIGHT + 0.2)) * zoom, cx = w / 2, cy = h / 2;
  const sy = Math.sin(yaw), cw = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const spin = ([x, y, z]) => { const a = x * cw + z * sy, b = z * cw - x * sy; return [a, y * cp + b * sp, b * cp - y * sp]; };   // right, down, towards the viewer
  const see = (p) => spin([p[0], p[1] - HEIGHT / 2, p[2]]), X = (p) => cx + p[0] * s, Y = (p) => cy + p[1] * s;
  const G = rgb(ground), B = rgb(bone), D = rgb(blood), near = (z) => clamp((z + 0.75) / 1.5);
  const body = pose(v, pattern), items = [], flip = (p) => [-p[0], p[1], p[2]];
  c.lineCap = c.lineJoin = 'round';

  // A bar of oval section: C centre line, U vector to its upper edge, thick its half depth
  function tube(C, U, thick, { step = 3, tint = 0, lines = ROUND, bias = 0, strong = 1 } = {}) {
    const n = C.length, P = C.map(see), W = U.map(spin), L = [], R = [], rows = [];
    for (let j = 0; j < n; j++) {
      const T = sub(P[Math.min(n - 1, j + 1)], P[Math.max(0, j - 1)]), u = W[j], o = unit(cross(u, T)).map(x => x * thick), m = Math.hypot(T[0], T[1]) || 1e-6;
      const nx = -T[1] / m, ny = T[0] / m, e = Math.hypot(u[0] * nx + u[1] * ny, o[0] * nx + o[1] * ny), p = P[j], hh = u[0] ** 2 + u[1] ** 2 + u[2] ** 2;
      L.push([p[0] + nx * e, p[1] + ny * e]); R.push([p[0] - nx * e, p[1] - ny * e]);
      rows.push(lines.map(([a, b]) => (j > 1 || n < 20) && (a * u[2] / hh + b * o[2] / thick ** 2 > 0.4) ? [p[0] + a * u[0] + b * o[0], p[1] + a * u[1] + b * o[1]] : null));
    }
    for (let j = 0; j < n - 1; j += step) {
      const k = Math.min(n - 1, j + step); let z = 0; for (let q = j; q <= k; q++) z += P[q][2]; z /= k - j + 1;
      items.push([z + bias, () => {
        const f = near(z); c.beginPath(); for (let q = j; q <= k; q++) c.lineTo(X(L[q]), Y(L[q])); for (let q = k; q >= j; q--) c.lineTo(X(R[q]), Y(R[q])); c.closePath();
        let col = blend(G, B, 0.55 * f); if (tint) col = blend(col, D, tint); c.globalAlpha = 1; c.fillStyle = c.strokeStyle = css(col); c.lineWidth = 0.8 * d; c.fill(); c.stroke();
        c.strokeStyle = ink; c.globalAlpha = lerp(0.3, 1, f) * strong; c.lineWidth = lerp(0.8, 1.25, f) * d; c.beginPath();
        for (const E of [L, R]) for (let q = j; q <= k; q++) q === j ? c.moveTo(X(E[q]), Y(E[q])) : c.lineTo(X(E[q]), Y(E[q]));
        if (k === n - 1) { c.moveTo(X(L[k]), Y(L[k])); c.lineTo(X(R[k]), Y(R[k])); }
        c.stroke(); c.beginPath(); c.globalAlpha *= 0.75; c.lineWidth = lerp(0.6, 0.95, f) * d;
        for (let l = 0; l < lines.length; l++) { let on = false; for (let q = j; q <= k; q++) { const a = rows[q][l]; if (a) on ? c.lineTo(X(a), Y(a)) : c.moveTo(X(a), Y(a)); on = !!a; } }
        c.stroke();
      }]);
    }
  }
  const both = (b, thick, o) => { tube(b.c, b.u, thick, o); tube(b.c.map(flip), b.u.map(flip), thick, o); };

  body.ribs.forEach((r) => {
    both(r, 0.026);
    for (const p of [r.joint, flip(r.joint)]) { const q = see(p); items.push([q[2] + 0.05, () => { c.globalAlpha = lerp(0.35, 1, near(q[2])); c.fillStyle = blood; c.beginPath(); c.arc(X(q), Y(q), 0.024 * s, 0, 7); c.fill(); }]); }
  });
  body.carts.forEach((r, i) => both(r, 0.03, { tint: 0.2, lines: [[0.45, 0.89], [-0.45, 0.89]], step: 2, bias: (i === 9 ? 0.012 : i === 6 ? 0.09 : 0) * cw }));

  // Spine: the drum of each vertebra, its arch with the two side processes, and the one at the rear
  for (const { w: hw, t, b, z, tp, sp: rear } of data.spine) {
    const dz = 0.094, mid = lerp(t, b, 0.45), arch = z - 0.2, q = see([0, (t + b) / 2, z]), rx = Math.hypot(hw * cw, dz * sy), ry = Math.hypot(hw * sy, dz * cw) * Math.abs(sp), hh = (b - t) / 2 * cp;
    items.push([q[2], () => {
      const x = X(q), y = Y(q), a = rx * s, e = ry * s, k = hh * s, f = near(q[2]);
      c.beginPath(); c.ellipse(x, y - k, a, e, 0, PI, 2 * PI); c.quadraticCurveTo(x + a * 0.8, y, x + a, y + k); c.ellipse(x, y + k, a, e, 0, 0, PI); c.quadraticCurveTo(x - a * 0.8, y, x - a, y - k); c.closePath();
      c.globalAlpha = 1; c.fillStyle = css(blend(G, B, 0.45 * f)); c.fill(); c.strokeStyle = ink; c.globalAlpha = lerp(0.35, 0.9, f); c.lineWidth = 0.95 * d; c.stroke();
      c.beginPath(); c.ellipse(x, sp > 0 ? y - k : y + k, a, e, 0, 0, 2 * PI); c.stroke();
    }]);
    const O = { lines: [], strong: 0.85 }, up = [0, -0.04, 0];
    tube([[-tp[0], tp[1], tp[2]], [-tp[0] * 0.62, lerp(tp[1], mid, 0.5), lerp(tp[2], arch, 0.55)], [-0.07, mid, arch], [0, mid, arch - 0.03], [0.07, mid, arch], [tp[0] * 0.62, lerp(tp[1], mid, 0.5), lerp(tp[2], arch, 0.55)], [tp[0], tp[1], tp[2]]], [0.034, 0.03, 0.05, 0.055, 0.05, 0.03, 0.034].map(x => [0, -x, 0]), 0.026, { ...O, step: 2 });
    for (const side of [-1, 1]) tube([[side * 0.075, mid, z - 0.06], [side * 0.075, mid, arch + 0.02]], [up, up], 0.03, O);
    const from = [0, mid + 0.02, arch - 0.03]; tube([from, blend(from, rear, 0.5), rear], [[0, -0.05, 0], [0, -0.042, 0], [0, -0.03, 0]], 0.022, { ...O, bias: 0.01 });
  }

  // Diaphragm: a shaded sheet, with its fibres running from the flat centre down to the ribs
  const dome = body.dome.map(r => r.map(see)), K = dome[0].length;
  for (let i = 0; i < dome.length - 1; i++) for (let j = 0; j < K; j++) {
    const a = dome[i][j], b = dome[i][(j + 1) % K], e = dome[i + 1][(j + 1) % K], g = dome[i + 1][j], z = (a[2] + b[2] + e[2] + g[2]) / 4;
    items.push([z * 0.84, () => {
      const m = unit(cross(sub(e, a), sub(g, b))), side = m[2] < 0 ? -1 : 1, lit = clamp((-0.35 * m[0] - 0.62 * m[1] + 0.7 * m[2]) * side), f = near(z);
      c.beginPath(); c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); c.lineTo(X(e), Y(e)); c.lineTo(X(g), Y(g)); c.closePath();
      c.globalAlpha = 1; c.fillStyle = c.strokeStyle = css(blend(blend(G, B, 0.35 * lit), D, (i < 3 ? 0.16 : 0.26) + 0.26 * (1 - lit))); c.lineWidth = d; c.fill(); c.stroke();
      c.strokeStyle = blood; c.globalAlpha = lerp(0.25, 0.8, f); c.lineWidth = 0.9 * d; c.beginPath();
      if (i >= 2) { c.moveTo(X(a), Y(a)); c.lineTo(X(g), Y(g)); }
      if (i === 2 || i === dome.length - 2) { const [p, q] = i === 2 ? [a, b] : [g, e]; c.moveTo(X(p), Y(p)); c.lineTo(X(q), Y(q)); }
      c.stroke();
    }]);
  }

  // Breastbone: a plate with a front, a back and an edge
  {
    const F = body.sternum.map(see), A = body.sternum.map(p => see([p[0], p[1], p[2] - 0.075])), n = F.length, z = F.reduce((q, p) => q + p[2], 0) / n - 0.0375 * cw, [far, close] = cw > 0 ? [A, F] : [F, A];
    const loop = (Q) => { c.beginPath(); for (const p of Q) c.lineTo(X(p), Y(p)); c.closePath(); };
    items.push([z + 0.3 * cw, () => {
      const f = near(z), col = css(blend(G, B, 0.6 * f)); c.strokeStyle = ink; c.lineWidth = lerp(0.8, 1.25, f) * d; c.fillStyle = col;
      loop(far); c.globalAlpha = 1; c.fill(); c.globalAlpha = lerp(0.35, 1, f); c.stroke(); c.globalAlpha = 1; c.strokeStyle = col;
      for (let i = 0; i < n; i++) { const k = (i + 1) % n; c.beginPath(); for (const p of [far[i], far[k], close[k], close[i]]) c.lineTo(X(p), Y(p)); c.closePath(); c.fill(); }
      loop(close); c.fill(); c.strokeStyle = ink; c.globalAlpha = lerp(0.35, 1, f); c.stroke();
      if (cw > 0.2) for (const y of [data.angle, 0.9, 1.12, 1.33]) {      // the angle below its handle, then the seams where its parts fused
        const m = body.bone(y), row = STERNUM.filter(p => Math.abs(p[1] - y) < 0.05), x = Math.max(...row.map(p => p[0])) * (y === data.angle ? 0.9 : 0.6), q = [-x, 0, x].map((k, i) => see(add([k, y + (i === 1 ? 0.03 : 0), row[0][2]], m)));
        c.beginPath(); c.moveTo(X(q[0]), Y(q[0])); c.quadraticCurveTo(X(q[1]), Y(q[1]), X(q[2]), Y(q[2])); c.globalAlpha = y === data.angle ? 0.8 : 0.4; c.stroke();
      }
    }]);
  }

  items.sort((a, b) => a[0] - b[0]);
  for (const it of items) it[1]();

  // Where the lower ribs were before the breath, so their opening can be seen
  const behind = smooth(-0.35, 0.3, -cw);
  if (trail && v > 0.02 && behind) {
    c.setLineDash([2 * d, 5 * d]); c.strokeStyle = blood; c.lineWidth = 1.6 * d; c.globalAlpha = 0.9 * smooth(0.02, 0.4, v) * behind;
    for (let i = 8; i < 12; i++) for (const side of [1, -1]) {
      const P = RIBS[i].c.map(p => see([p[0] * side, p[1], p[2]])); let on = false; c.beginPath();
      P.forEach((p, j) => { const ok = p[2] > -0.12 && j > 2; if (ok) on ? c.lineTo(X(p), Y(p)) : c.moveTo(X(p), Y(p)); on = ok; }); c.stroke();
    }
    c.setLineDash([]);
  }
  c.globalAlpha = 1;
}

// Chest and belly side by side over the last few seconds, as two sensors would record them. The dotted line is the level
// the body rests at after a calm breath out. samples: [time, chest, belly]
export function drawPair(canvas, samples, now, { seconds = 16, chest = '#cfcbe8', belly = '#7cc4f2', rest = '#ffffff' } = {}) {
  const { w, h, d } = fit(canvas);
  if (!w || !h) return;
  const c = canvas.getContext('2d'); c.clearRect(0, 0, w, h);
  const pad = 8 * d, px = w - pad, X = (t) => px - (now - t) / seconds * w, Y = (v) => h - pad - (v + 0.66) / 2.0 * (h - 2 * pad);
  c.strokeStyle = rest; c.globalAlpha = 0.5; c.lineWidth = d; c.setLineDash([2 * d, 6 * d]); c.beginPath(); c.moveTo(0, Y(0)); c.lineTo(w, Y(0)); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
  c.lineWidth = 2.5 * d; c.lineJoin = 'round';
  for (const [k, col] of [[2, belly], [1, chest]]) {
    c.strokeStyle = c.fillStyle = col; c.beginPath(); let on = false;
    for (const q of samples) { const x = X(q[0]); if (x < -20) continue; on ? c.lineTo(x, Y(q[k])) : c.moveTo(x, Y(q[k])); on = true; }
    c.stroke(); const e = samples[samples.length - 1]; c.beginPath(); c.arc(X(e[0]), Y(e[k]), 4.5 * d, 0, 7); c.fill();
  }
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
  for (const [s, col] of [[0, '#9a92cc'], [0.33, '#8f8fd0'], [0.58, '#6f9cd6'], [0.78, '#3f95cf'], [0.92, '#0d84c0'], [1, '#0079b3']]) g.addColorStop(s, col);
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
