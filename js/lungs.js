// The lungs where they really are: inside the ribs, above the diaphragm, with the liver and stomach below. One still picture per
// call, painted from the farthest piece to the nearest, like ribs.js, whose moving ribs and diaphragm it shares.
import data from './lungdata.js';
import spine from './ribdata.js';
import { pose, fit, RIBS, INK } from './ribs.js';

const HEIGHT = 3.06, MID = 1.46;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

function mesh([v, f], mirror, round) {
  const V = Float32Array.from(new Int16Array(bytes(v)), (x) => x / 2000), F = new Uint16Array(bytes(f)), N = new Float32Array(V.length), side = new Map();
  if (mirror) for (let i = 0; i < V.length; i += 3) V[i] = -V[i];
  if (mirror) for (let i = 0; i < F.length; i += 3) [F[i], F[i + 1]] = [F[i + 1], F[i]];
  const next = new Int32Array(F.length).fill(-1);                       // the triangle across each edge
  for (let i = 0; i < F.length; i += 3) {
    const [a, b, c] = [F[i] * 3, F[i + 1] * 3, F[i + 2] * 3], p = [0, 1, 2].map((k) => V[b + k] - V[a + k]), q = [0, 1, 2].map((k) => V[c + k] - V[a + k]);
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    for (const at of [a, b, c]) for (let k = 0; k < 3; k++) N[at + k] += n[k];
    for (let k = 0; k < 3; k++) { const x = F[i + k], y = F[i + (k + 1) % 3], other = side.get(y * 65536 + x); if (other == null) side.set(x * 65536 + y, i + k); else { next[i + k] = Math.floor(other / 3); next[other] = i / 3; } }
  }
  for (let i = 0; i < N.length; i += 3) { const n = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= n; N[i + 1] /= n; N[i + 2] /= n; }
  if (round) for (let i = 0; i < N.length; i += 3) { const x = V[i] - round * 0.42, y = (V[i + 1] - 1.05) * 0.28, z = (V[i + 2] - 0.02) * 0.8, n = Math.hypot(x, y, z) || 1; N[i] = x / n; N[i + 1] = y / n; N[i + 2] = z / n; }
  return { V, F, N, next };
}
const LOBES = ['ru', 'rm', 'rl', 'lu', 'll'].map((k) => mesh(data[k], false, k[0] === 'r' ? -1 : 1)), AIRWAY = mesh(data.airway), HEART = mesh(data.heart), LIVER = mesh(data.liver), STOMACH = mesh(data.stomach), COLLAR = [mesh(data.clav), mesh(data.clav, true)];
const BODY = (() => { const { y0, dy, n, a, z, r } = data.body, R = new Int16Array(bytes(r)); return Array.from({ length: n }, (_, i) => ({ y: y0 + i * dy, z: z[i], r: Array.from({ length: a }, (_, j) => R[i * a + j] / 2000) })); })();
// The dome and the back of the diaphragm travel clearly further than its front (Yang et al., J Clin Med 2022;11:7276, on MRI)
const BACKWARD = (z) => lerp(1.32, 0.7, ease(-0.3, 0.55, z));
// The lower edge of each lung at rest, as a line around it: the lowest corner of the lower lobes in every direction
const EDGE = [[LOBES[2], -1], [LOBES[4], 1]].map(([m, side]) => {
  const best = new Map();
  for (let i = 0; i < m.V.length; i += 3) { const [x, y, z] = m.V.subarray(i, i + 3), a = Math.atan2(z, (x - side * 0.42) * side), k = Math.round(a / 0.2); if (y > 1.35 && (!best.has(k) || y > best.get(k)[1])) best.set(k, [x, y, z]); }
  return [...best].filter(([k]) => Math.abs(k) < 11).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
});
const REACH = RIBS.map((r) => r.c.reduce((q, p) => (Math.abs(p[0]) > Math.abs(q[0]) ? p : q)));

// v: how far into the breath, pat: as in ribs.js, belly: how far it comes forward
export function drawLungs(canvas, { v = 0, pattern, belly = 0, yaw = 0, pitch = 0.05, lung = '#d98ba3', under = '#cfd3e2', dia = '#0079b3', ground = '#ffffff', skin = '#eaf0f9', dots = false, edge = false }) {
  const { w, h, d } = fit(canvas);
  if (!w || !h) return;
  const c = canvas.getContext('2d'); c.clearRect(0, 0, w, h); c.lineCap = c.lineJoin = 'round';
  const s = Math.min(w / 3.05, h / HEIGHT), cx = w / 2, cy = h / 2, sy = Math.sin(yaw), cw = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const see = (x, y, z) => { const a = x * cw + z * sy, b = z * cw - x * sy; y -= MID; return [cx + a * s, cy + (y * cp + b * sp) * s, b * cp - y * sp]; };
  const P = pose(v, pattern), items = [], G = hex(ground);

  // How much wider the ribs are at each height, and how far the front of the chest has moved
  const wide = REACH.map((q, i) => { const j = RIBS[i].c.indexOf(q); return P.ribs[i].c[j][0] / q[0]; }), at = REACH.map((q) => q[1]);
  const widen = (y) => { if (y <= at[0]) return lerp(1, wide[0], clamp(y / at[0])); for (let i = 1; i < 10; i++) if (y < at[i]) return lerp(wide[i - 1], wide[i], (y - at[i - 1]) / (at[i] - at[i - 1])); return lerp(wide[9], 1, ease(at[9], 2.75, y)); };
  const front = (y) => P.bone(clamp(y, 0.1, 1.5));
  const drop = 0.25 * pattern.dia * v;
  const moveLung = (x, y, z) => { const m = front(y), f = ease(-0.4, 0.6, z), low = ease(0.3, 1.9, y); return [x * widen(y) * 0.995, y + drop * low * BACKWARD(z) + m[1] * f * 0.7 * (1 - low), z + m[2] * f * 0.92 - (widen(y) - 1) * 0.06 * (1 - f)]; };
  const moveOrgan = (x, y, z) => { const top = 1 - ease(1.4, 2.5, y); return [x * 0.9 * lerp(1, widen(y), 0.8), y + 0.06 + drop * lerp(0.45, 1, top), z * 0.84 + belly * 0.25 * ease(-0.2, 0.6, z)]; };
  const stay = (x, y, z) => [x, y, z];

  // The body: a filled shape with one clean outline, and dots where its front was before the breath
  const outline = (belly, on1) => BODY.map(({ y, z, r }) => {
    const n = r.length, k = on1 ? widen(y) : 1, m = on1 ? front(y) : [0, 0, 0], on = ease(0.5, 0.9, y), b = belly * ease(1.75, 2.5, y) * (1 - ease(2.75, 3.4, y)), rib = on * (1 - ease(2.0, 2.7, y));
    return r.map((q, j) => { const a = j / n * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), f = Math.max(0, sa); return see(ca * q * (1 + (k - 1) * 1.5 * on) , y, z + sa * q * (1 + b * 0.16) + b * f ** 0.8 + rib * m[2] * f * 1.15 - rib * (k - 1) * 0.5 * Math.max(0, -sa)); });
  });
  const rings = outline(belly, true);
  const shape = () => { c.beginPath(); for (let i = 1; i < rings.length; i++) { const A = rings[i - 1], B = rings[i]; let l = 0, r = 0, l2 = 0, r2 = 0; for (let j = 1; j < A.length; j++) { if (A[j][0] < A[l][0]) l = j; if (A[j][0] > A[r][0]) r = j; if (B[j][0] < B[l2][0]) l2 = j; if (B[j][0] > B[r2][0]) r2 = j; } c.moveTo(A[l][0], A[l][1]); c.lineTo(A[r][0], A[r][1]); c.lineTo(B[r2][0], B[r2][1]); c.lineTo(B[l2][0], B[l2][1]); c.closePath(); } };
  shape(); c.strokeStyle = INK; c.globalAlpha = 1; c.lineWidth = 3 * d; c.stroke(); c.fillStyle = c.strokeStyle = skin; c.lineWidth = 0.8 * d; c.fill(); c.stroke();
  if (dots && belly > 0.01) {
    const far = (R) => R.reduce((q, p) => ((p[0] - q[0]) * sy > 0 ? p : q)), rest = outline(0, false).map(far);
    items.push([9, () => { c.setLineDash([2 * d, 5 * d]); c.strokeStyle = dia; c.lineWidth = 1.7 * d; c.globalAlpha = ease(0.01, 0.06, belly); c.beginPath(); rest.forEach((p, i) => { if (BODY[i].y > 1.75) c.lineTo(p[0], p[1]); }); c.stroke(); c.setLineDash([]); }]);
  }

  function solid({ V, F, N, next }, move, col, { line = 0.8, bias = 0, light = 0.55, deep = 0.62, alpha = 1 } = {}) {
    const n = V.length / 3, Q = new Array(n), C = hex(col);
    for (let i = 0; i < n; i++) Q[i] = see(...move(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]));
    const m = F.length / 3, face = new Uint8Array(m);
    for (let i = 0; i < m; i++) { const a = Q[F[i * 3]], b = Q[F[i * 3 + 1]], e = Q[F[i * 3 + 2]]; face[i] = (b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0]) > 0 ? 1 : 0; }
    for (let i = 0; i < m; i++) {
      if (!face[i]) continue;
      const I = [F[i * 3], F[i * 3 + 1], F[i * 3 + 2]], a = Q[I[0]], b = Q[I[1]], e = Q[I[2]];
      let nx = 0, ny = 0, nz = 0; for (const k of I) { nx += N[k * 3]; ny += N[k * 3 + 1]; nz += N[k * 3 + 2]; }
      const vx = (nx * cw + nz * sy) / 3, vz = (nz * cw - nx * sy) / 3, lit = clamp(0.5 + 0.5 * (-0.45 * vx - 0.5 * ny / 3 + 0.74 * vz)), tone = lit * lit;
      items.push([(a[2] + b[2] + e[2]) / 3 + bias, () => {
        const q = (k) => (tone > 0.5 ? lerp(C[k], 255, (tone - 0.5) * 2 * light) : lerp(C[k] * deep + [18, 55, 90][k] * 0.1, C[k], tone * 2)) | 0;
        c.globalAlpha = alpha; c.fillStyle = c.strokeStyle = `rgb(${q(0)},${q(1)},${q(2)})`; c.lineWidth = 0.9 * d; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(e[0], e[1]); c.closePath(); c.fill(); if (alpha === 1) c.stroke();
        if (!line) return;
        let any = false; for (let k = 0; k < 3; k++) { const o = next[i * 3 + k]; if (o < 0 || !face[o]) { if (!any) { c.beginPath(); any = true; } const p = Q[I[k]], r = Q[I[(k + 1) % 3]]; c.moveTo(p[0], p[1]); c.lineTo(r[0], r[1]); } }
        if (any) { c.strokeStyle = INK; c.globalAlpha = line; c.lineWidth = 1.1 * d; c.stroke(); }
      }]);
    }
  }
  for (const m of LOBES) solid(m, moveLung, lung, { light: 0.4, deep: 0.8 });
  solid(HEART, (x, y, z) => [x * 0.97, y + drop * 0.55, z * 0.96], '#a596c6', { line: 0.45, light: 0.45, bias: -0.03 });
  solid(AIRWAY, stay, '#dfe6f0', { light: 0.9 });
  solid(LIVER, moveOrgan, under, { line: 0.35, bias: -0.16 }); solid(STOMACH, moveOrgan, under, { line: 0.35, bias: -0.16 });
  for (const m of COLLAR) solid(m, stay, '#eef2f8', { light: 1, bias: 0.05 });

  // Spine, plain, as a landmark
  for (const { w: hw, t, b, z } of spine.spine) {
    const q = see(0, (t + b) / 2, z), x = Math.hypot(hw * cw, 0.094 * sy) * s, y = (b - t) / 2 * s;
    items.push([q[2], () => { c.globalAlpha = 1; c.fillStyle = '#f7f9fd'; c.strokeStyle = INK; c.lineWidth = 0.9 * d; c.beginPath(); c.roundRect(q[0] - x, q[1] - y, 2 * x, 2 * y, 3 * d); c.fill(); c.globalAlpha = 0.55; c.stroke(); }]);
  }

  // Ribs: solid behind the lungs, only a see-through outline in front of them
  const bar = ({ c: C, u: W }, sign, soft) => {
    const n = C.length, A = [], B = [];
    for (let j = 0; j < n; j++) { const p = C[j], u = W[j]; A.push(see(sign * (p[0] + u[0]), p[1] + u[1], p[2] + u[2])); B.push(see(sign * (p[0] - u[0]), p[1] - u[1], p[2] - u[2])); }
    for (let j = 0; j < n - 1; j += 2) {
      const k = Math.min(n - 1, j + 2); let z = 0; for (let q = j; q <= k; q++) z += A[q][2] + B[q][2]; z /= 2 * (k - j + 1);
      items.push([z + (z < 0 ? -0.03 : 0.075), () => {
        const near = ease(-0.15, 0.2, z); c.beginPath(); for (let q = j; q <= k; q++) c.lineTo(A[q][0], A[q][1]); for (let q = k; q >= j; q--) c.lineTo(B[q][0], B[q][1]); c.closePath();
        c.fillStyle = soft ? '#dcebf7' : '#ffffff'; c.globalAlpha = lerp(0.95, 0.3, near); c.fill();
        c.strokeStyle = INK; c.globalAlpha = lerp(0.4, 0.75, near); c.lineWidth = lerp(0.8, 1.1, near) * d; c.beginPath();
        for (const E of [A, B]) for (let q = j; q <= k; q++) q === j ? c.moveTo(E[q][0], E[q][1]) : c.lineTo(E[q][0], E[q][1]); c.stroke();
      }]);
    }
  };
  for (const sign of [1, -1]) { for (const r of P.ribs) bar(r, sign); for (const r of P.carts) bar(r, sign, true); }
  { const F = P.sternum.map((p) => see(...p)), z = F.reduce((q, p) => q + p[2], 0) / F.length;
    items.push([z + 0.04 * cw, () => { c.beginPath(); for (const p of F) c.lineTo(p[0], p[1]); c.closePath(); c.fillStyle = '#ffffff'; c.globalAlpha = lerp(0.9, 0.45, ease(-0.1, 0.3, z)); c.fill(); c.strokeStyle = INK; c.globalAlpha = 0.75; c.lineWidth = 1.1 * d; c.stroke(); }]); }

  // Diaphragm
  const D = hex(dia), flat = pose(0, pattern).dome, dome = P.dome.map((r, i) => r.map(([x, y, z], j) => see(x, lerp(flat[i][j][1], y, BACKWARD(flat[i][j][2])), z))), K = dome[0].length;
  for (let i = 0; i < dome.length - 1; i++) for (let j = 0; j < K; j++) {
    const a = dome[i][j], b = dome[i][(j + 1) % K], e = dome[i + 1][(j + 1) % K], g = dome[i + 1][j], z = (a[2] + b[2] + e[2] + g[2]) / 4;
    items.push([z * 0.9, () => {
      const t = 0.5 + 0.3 * ease(-0.5, 0.5, z); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(e[0], e[1]); c.lineTo(g[0], g[1]); c.closePath();
      c.globalAlpha = 0.8; c.fillStyle = `rgb(${D.map((x, k) => lerp(G[k], x, t) | 0)})`; c.fill();
      c.strokeStyle = dia; c.globalAlpha = 0.6; c.lineWidth = 0.8 * d; c.beginPath(); if (i >= 2) { c.moveTo(a[0], a[1]); c.lineTo(g[0], g[1]); } if (i === dome.length - 2) { c.moveTo(g[0], g[1]); c.lineTo(e[0], e[1]); } c.stroke();
    }]);
  }
  // Where the lower edge of the lungs was before the breath
  if (edge && v > 0.02) items.push([9, () => {
    c.strokeStyle = '#8d2f50'; c.lineWidth = 2 * d; c.setLineDash([1.5 * d, 5 * d]); c.globalAlpha = ease(0.02, 0.25, v);
    for (const line of EDGE) { let on = false; c.beginPath(); for (const [x, y, z] of line) { const q = see(x, y, z), side = Math.sign(line[0][0]) || 1, faces = (x - side * 0.42) * -sy + z * cw > 0.02; if (faces) on ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); on = faces; } c.stroke(); }
    c.setLineDash([]);
  }]);
  items.sort((a, b) => a[0] - b[0]); for (const it of items) it[1]();
  c.globalAlpha = 1;
}
