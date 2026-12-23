import * as THREE from 'three';
import { TAU, clamp, lerp, ss, damp, noise3, fbm } from './util.mjs';
import { shellGeometry, furMaterial, furUniforms } from './fur.mjs';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Z = V(0, 0, 1), Y = V(0, 1, 0);

// ───────── รูปทรง: ผสมทรงรีหลายก้อนให้เนียนเป็นผิวเดียว แล้วยิงรังสีออกมาหาผิว ─────────
const BONES = ['hip', 'spine', 'chest', 'head', 'snout', 'cheekL', 'cheekR', 'earL', 'earR', 'eyeL', 'eyeR',
  'armL', 'armR', 'handL', 'handR', 'legL', 'legR', 'footL', 'footR', 'glL', 'glR', 'lidL', 'lidR'];
const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));

function makeSDF(s) {
  const f = s.fat, h = s.head;
  const E = [
    [0, 0.265, -0.2, 0.245 * f, 0.24 * f, 0.25],
    [0, 0.245, 0.0, 0.232 * f, 0.215 * f, 0.26],
    [0, 0.25, 0.17, 0.185 * f, 0.185, 0.18],
    [0, 0.325, 0.35, 0.185 * h, 0.168 * h, 0.168 * h],
    [0, 0.285, 0.475, 0.088, 0.066, 0.075 * s.snout],
    [0.1, 0.268, 0.4, 0.085 * h, 0.078 * h, 0.09],
    [-0.1, 0.268, 0.4, 0.085 * h, 0.078 * h, 0.09],
    [0.155 * f, 0.17, -0.2, 0.1, 0.13, 0.15],
    [-0.155 * f, 0.17, -0.2, 0.1, 0.13, 0.15],
  ];
  return (x, y, z) => {
    let d = 1e3;
    for (const e of E) {
      const a = (x - e[0]) / e[3], b = (y - e[1]) / e[4], c = (z - e[2]) / e[5];
      const k0 = Math.sqrt(a * a + b * b + c * c);
      const k1 = Math.hypot(a / e[3], b / e[4], c / e[5]) || 1e-6;
      const q = k0 < 1e-4 ? -Math.min(e[3], e[4], e[5]) : (k0 * (k0 - 1)) / k1;
      const k = 0.075, m = Math.max(k - Math.abs(d - q), 0) / k;
      d = Math.min(d, q) - m * m * k * 0.25;
    }
    return d;
  };
}
function trace(sdf, o, d) {
  let t = 0.02;
  for (let i = 0; i < 40; i++) {
    const q = sdf(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
    if (Math.abs(q) < 0.0004) break;
    t += -q * 0.8;
    if (t < 0.005) t = 0.005;
  }
  return o.clone().addScaledVector(d, t);
}
function grad(sdf, p) {
  const e = 0.004;
  return V(
    sdf(p.x + e, p.y, p.z) - sdf(p.x - e, p.y, p.z),
    sdf(p.x, p.y + e, p.z) - sdf(p.x, p.y - e, p.z),
    sdf(p.x, p.y, p.z + e) - sdf(p.x, p.y, p.z - e)).normalize();
}

class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.si = []; this.sw = []; this.fur = []; this.comb = []; this.re = []; this.idx = []; }
  vert(p, n, c, w, fur = 0, rough = 0.8, em = 0) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b);
    const e = w.filter((q) => q[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const s = e.reduce((a, q) => a + q[1], 0) || 1;
    while (e.length < 4) e.push([0, 0]);
    this.si.push(...e.map((q) => q[0])); this.sw.push(...e.map((q) => q[1] / s));
    this.fur.push(fur);
    const cb = V(0, -0.42, -1); cb.addScaledVector(n, -cb.dot(n)).multiplyScalar(0.75);
    this.comb.push(cb.x, cb.y, cb.z);
    this.re.push(rough, em);
    return this.p.length / 3 - 1;
  }
  grid(rows, cols, wrap, base) {
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < (wrap ? cols : cols - 1); j++) {
      const a = base + i * cols + j, b = base + i * cols + ((j + 1) % cols), c = a + cols, d = b + cols;
      this.idx.push(a, c, b, b, c, d);
    }
  }
  ball(center, r, color, bone, { rows = 6, cols = 9, rough = 0.7, em = 0, fur = 0, q = null, fn = null, colFn = null } = {}) {
    const base = this.p.length / 3;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const th = Math.PI * lerp(0.02, 0.98, i / (rows - 1)), ph = (j / cols) * TAU;
      // เดินตามแกน z ให้ทิศสามเหลี่ยมตรงกับ grid ของลำตัว
      const u = V(Math.sin(th) * Math.sin(ph), Math.sin(th) * Math.cos(ph), -Math.cos(th));
      const p = V(u.x * r.x, u.y * r.y, u.z * r.z);
      const n = V(u.x / r.x, u.y / r.y, u.z / r.z).normalize();
      if (fn) fn(p, u);
      const col = colFn ? colFn(u) : color;
      if (q) { p.applyQuaternion(q); n.applyQuaternion(q); }
      this.vert(p.add(center), n, col, [[bone, 1]], fur, rough, em);
    }
    this.grid(rows, cols, true, base);
  }
  tube(a, b, ra, rb, colorFn, bone, fur) {
    const base = this.p.length / 3, rows = 7, cols = 9;
    const d = b.clone().sub(a), L = d.length(); d.normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(Z, d);
    for (let i = 0; i < rows; i++) {
      const t = i / (rows - 1), rr = lerp(ra, rb, t) * (i === 0 || i === rows - 1 ? 0.45 : 1);
      for (let j = 0; j < cols; j++) {
        const ph = (j / cols) * TAU;
        const n = V(Math.sin(ph), Math.cos(ph), 0).applyQuaternion(q);
        const p = a.clone().addScaledVector(d, t * L).addScaledVector(n, rr);
        this.vert(p, n, colorFn(p, n), [[bone, 1]], fur * (1 - 0.5 * t), 0.9, 0);
      }
    }
    this.grid(rows, cols, true, base);
  }
  build(furOnly) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    if (furOnly) {
      g.setAttribute('aFur', new THREE.Float32BufferAttribute(this.fur, 1));
      g.setAttribute('aComb', new THREE.Float32BufferAttribute(this.comb, 3));
    } else g.setAttribute('aRE', new THREE.Float32BufferAttribute(this.re, 2));
    g.setIndex(this.idx);
    return g;
  }
}

// ───────── ลวดลายขน ─────────
function coat(spec) {
  const C = (h) => new THREE.Color(h);
  const base = C(spec.base), belly = C(spec.belly), a1 = C(spec.a1 || spec.base), a2 = C(spec.a2 || spec.base);
  const seed = spec.seed * 13.7;
  return (p, n) => {
    const c = base.clone();
    const nz = fbm(p.x * 9 + seed, p.y * 9, p.z * 9 + seed) - 0.5;
    c.multiplyScalar(1 + nz * 0.22);
    const w = nz * 0.09;
    if (spec.type === 'band') c.lerp(a1, ss(0.13, 0.085, Math.abs(p.z + 0.02 + w)));
    if (spec.type === 'stripe') {
      c.lerp(a1, ss(0.045, 0.012, Math.abs(p.x + w * 0.4)) * ss(0.26, 0.34, p.y) * ss(0.44, 0.36, p.z));
      c.lerp(a2, ss(0.22, 0.12, p.y + w) * 0.5);
    }
    if (spec.type === 'patch' || spec.type === 'calico') {
      const q = noise3(p.x * 5.2 + seed, p.y * 5.2 + 3, p.z * 5.2);
      c.lerp(a1, ss(0.5, 0.56, q));
      if (spec.type === 'calico') c.lerp(a2, ss(0.56, 0.62, noise3(p.x * 5 + 40, p.y * 5, p.z * 5 + seed)));
    }
    if (spec.type === 'hood') c.lerp(a1, ss(0.16, 0.24, p.z + w));
    if (spec.type === 'brows') {
      const d = Math.hypot(Math.abs(p.x) - 0.105, p.y - 0.445, p.z - 0.425);
      c.lerp(a1, ss(0.05, 0.022, d));
    }
    if (spec.type === 'agouti') c.lerp(a1, ss(0.3, 0.5, p.y + w) * 0.6);
    // ท้องและปลายจมูกสีอ่อน
    c.lerp(belly, clamp(ss(0.2, 0.1, p.y + w) * 0.95 + ss(-0.2, -0.75, n.y) * 0.8));
    const mz = Math.hypot(p.x * 0.9, (p.y - 0.262) * 1.25, p.z - 0.5);
    c.lerp(belly, ss(0.13, 0.06, mz) * 0.9);
    return c;
  };
}

function buildGeometry(spec, hi) {
  const sdf = makeSDF(spec), col = coat(spec);
  const A = V(0, 0.255, -0.2), B = V(0, 0.315, 0.35);
  const hc = V(0, 0.325, 0.35);
  const eyeP = [1, -1].map((s) => trace(sdf, hc, V(s * 0.7, 0.36, 0.62).normalize()));
  const eyeN = eyeP.map((p) => grad(sdf, p));
  const earP = [1, -1].map((s) => trace(sdf, hc, V(s * 0.66, 0.8, -0.18).normalize()));
  const noseP = trace(sdf, V(0, 0.29, 0.4), V(0, 0.09, 1).normalize());

  const body = new Builder(), skin = new Builder();
  const nr = hi ? 34 : 26, nc = hi ? 26 : 20;
  const h1 = Math.round(nr * 0.24), h2 = Math.round(nr * 0.37);
  const f0 = spec.fur;
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
    const ph = (j / nc) * TAU;
    let o, el;
    if (i < h1) { o = A; el = -Math.PI / 2 * (1 - i / h1); }
    else if (i > nr - 1 - h2) { o = B; el = Math.PI / 2 * ((i - (nr - 1 - h2)) / h2); }
    else { const t = (i - h1) / (nr - 1 - h2 - h1); o = A.clone().lerp(B, t); el = 0; }
    el = clamp(el, -1.555, 1.555);
    const d = V(Math.sin(ph) * Math.cos(el), Math.cos(ph) * Math.cos(el), Math.sin(el)).normalize();
    const p = trace(sdf, o, d), n = grad(sdf, p);
    const a = ss(-0.2, 0.04, p.z), b = ss(0.02, 0.19, p.z), c = ss(0.17, 0.31, p.z);
    const hd = a * b * c;
    const sn = ss(0.41, 0.51, p.z) * ss(0.13, 0.06, Math.abs(p.x)) * hd;
    const ck = Math.exp(-Math.pow(Math.hypot(Math.abs(p.x) - 0.13, p.y - 0.255, p.z - 0.38) / 0.085, 2)) * hd * (1 - sn);
    const w = [[BI.hip, 1 - a], [BI.spine, a * (1 - b)], [BI.chest, a * b * (1 - c)], [BI.head, hd * (1 - sn) - ck],
      [BI.snout, sn], [p.x > 0 ? BI.cheekL : BI.cheekR, ck]];
    // ความยาวขน: สั้นที่หน้า ฟูที่แก้มและลำตัว
    let fl = lerp(f0, f0 * 0.62, ss(0.2, 0.42, p.z));
    fl *= lerp(1, 0.24, ss(0.47, 0.53, p.z));
    fl *= lerp(1, 0.6, ss(0.12, 0.05, p.y));
    for (const e of eyeP) fl *= lerp(0.12, 1, ss(0.036, 0.085, p.distanceTo(e)));
    fl *= lerp(0.1, 1, ss(0.02, 0.05, p.distanceTo(noseP)));
    const cc = col(p, n);
    // เงารอบตาบางๆ ให้ตาดูฝังในขน
    for (const e of eyeP) cc.multiplyScalar(lerp(0.74, 1, ss(0.034, 0.05, p.distanceTo(e))));
    body.vert(p, n, cc, w, fl);
    skin.vert(p, n, cc.clone().multiplyScalar(0.62), w, 0, 0.95, 0);
  }
  body.grid(nr, nc, true, 0); skin.grid(nr, nc, true, 0);

  const pink = new THREE.Color('#eda894'), pinkD = new THREE.Color('#d98575'), eyeC = new THREE.Color('#0d0605');
  const rest = {};
  [1, -1].forEach((s, k) => {
    const S = k ? 'R' : 'L';
    // หู
    const eq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.38, s * 0.42, -s * 0.5, 'YXZ'));
    const ec = earP[k].clone().add(V(s * 0.012, 0.032, 0).multiplyScalar(spec.ear));
    const er = V(0.062, 0.068, 0.015).multiplyScalar(spec.ear);
    const earBack = new THREE.Color(spec.earC || spec.base).multiplyScalar(0.8);
    const cup = (p, u) => { p.z -= (1 - u.x * u.x - u.y * u.y) * (u.z > 0 ? 0.026 : 0.012); };
    skin.ball(ec, er, pink, BI['ear' + S], { rows: 9, cols: 14, q: eq, fn: cup, rough: 0.75, colFn: (u) => (u.z > 0.15 && Math.hypot(u.x, u.y) < 0.86 ? pink : earBack) });
    rest['ear' + S] = earP[k].clone();
    // ตา + ประกายในตา
    const er2 = 0.0345 * spec.eye, ep = eyeP[k].clone().addScaledVector(eyeN[k], -er2 * 0.3);
    rest['eye' + S] = ep; rest['gl' + S] = ep.clone(); rest['lid' + S] = ep.clone();
    skin.ball(ep, V(er2, er2, er2), eyeC, BI['eye' + S], { rows: 10, cols: 14, rough: 0.06 });
    const gl = eyeN[k].clone().multiplyScalar(0.8).add(V(-s * 0.05, 0.62, 0.12)).normalize();
    skin.ball(ep.clone().addScaledVector(gl, er2 * 0.84), V(1, 1, 1).multiplyScalar(er2 * 0.27), new THREE.Color(1, 1, 1), BI['gl' + S], { rows: 5, cols: 7, em: 1 });
    const gl2 = eyeN[k].clone().add(V(s * 0.2, -0.25, 0.3)).normalize();
    skin.ball(ep.clone().addScaledVector(gl2, er2 * 0.92), V(1, 1, 1).multiplyScalar(er2 * 0.12), new THREE.Color(1, 1, 1), BI['gl' + S], { rows: 4, cols: 6, em: 0.6 });
    // เส้นเปลือกตาตอนหลับพริ้ม
    {
      const N = eyeN[k], Rr = V(0, 1, 0).cross(N).normalize(), U = N.clone().cross(Rr), base = skin.p.length / 3, n = 9, m = 5;
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1)) * 2 - 1, th = er2 * 0.13 * Math.sqrt(1.04 - u * u * 0.9);
        const c = ep.clone().addScaledVector(N, er2 * (1.05 - 0.3 * u * u)).addScaledVector(Rr, u * er2 * 1.05).addScaledVector(U, -er2 * 0.42 * (1 - u * u) + er2 * 0.05);
        for (let j = 0; j < m; j++) { const a = (j / m) * TAU, nn = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(U, Math.sin(a)); skin.vert(c.clone().addScaledVector(nn, th), nn, new THREE.Color('#2a1710'), [[BI['lid' + S], 1]], 0, 0.8, 0); }
      }
      skin.grid(n, m, true, base);
    }
    // หนวด
    for (let w = 0; w < 5; w++) {
      const o = V(s * (0.05 + w * 0.004), 0.272 + (w % 3) * 0.012, 0.5 - w * 0.008);
      const d = V(s * (0.9 + w * 0.05), 0.34 - w * 0.17, 0.32 - w * 0.17).normalize();
      const len = 0.17 + 0.03 * (w % 2), base = skin.p.length / 3, side = V(0, 1, 0).cross(d).normalize().multiplyScalar(0.0023);
      const wc = new THREE.Color('#fff6e6').multiplyScalar(0.85);
      for (let i = 0; i < 5; i++) {
        const t = i / 4, p = o.clone().addScaledVector(d, len * t); p.y -= t * t * 0.045;
        const sd = side.clone().multiplyScalar(1 - t * 0.85);
        skin.vert(p.clone().add(sd), Y, wc, [[BI.snout, 1]], 0, 0.6, 0.12);
        skin.vert(p.clone().sub(sd), Y, wc, [[BI.snout, 1]], 0, 0.6, 0.12);
      }
      skin.grid(5, 2, false, base);
    }
    // ขาหน้า ขาหลัง อุ้งเท้า
    const sh = V(s * 0.105 * spec.fat, 0.19, 0.2), wr = V(s * 0.1, 0.045, 0.255);
    const hp = V(s * 0.15 * spec.fat, 0.16, -0.17), an = V(s * 0.155 * spec.fat, 0.045, -0.12);
    rest['arm' + S] = sh; rest['hand' + S] = wr; rest['leg' + S] = hp; rest['foot' + S] = an;
    const lc = (p, n) => col(V(p.x, Math.max(p.y, 0.13), p.z), n);
    const dark = (f) => (p, n) => f(p, n).multiplyScalar(0.62);
    body.tube(sh, wr, 0.05, 0.03, lc, BI['arm' + S], f0 * 0.42); skin.tube(sh, wr, 0.05, 0.03, dark(lc), BI['arm' + S], 0);
    body.tube(hp, an, 0.08, 0.042, lc, BI['leg' + S], f0 * 0.5); skin.tube(hp, an, 0.08, 0.042, dark(lc), BI['leg' + S], 0);
    const paw = (c, L, W, b, toes) => {
      skin.ball(V(c.x, 0.022, c.z + L * 0.3), V(W, 0.019, L), pink, b, { rough: 0.6 });
      for (let i = 0; i < toes; i++) {
        const t = i / (toes - 1) - 0.5;
        skin.ball(V(c.x + t * W * 2.1, 0.015, c.z + L * 1.22 - Math.abs(t) * L * 0.5), V(0.0095, 0.0105, 0.024), pinkD, b, { rows: 5, cols: 6, rough: 0.6 });
      }
    };
    paw(wr, 0.036, 0.029, BI['hand' + S], 4);
    paw(an, 0.056, 0.036, BI['foot' + S], 5);
  });
  skin.ball(noseP.clone().add(V(0, 0.003, 0.0)), V(0.0215, 0.0145, 0.013), new THREE.Color('#e58f86'), BI.snout, { rough: 0.35 });
  skin.ball(V(0, 0.2, -0.455), V(0.016, 0.014, 0.035), pink, BI.hip);
  return { furG: body.build(true), skinG: skin.build(false), rest };
}

let skinMat, furMat;
function materials() {
  if (skinMat) return;
  skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  skinMat.onBeforeCompile = (s) => {
    s.uniforms.uGlint = furUniforms.uGlint;
    s.vertexShader = 'attribute vec2 aRE; varying vec2 vRE;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRE = aRE;');
    s.fragmentShader = 'varying vec2 vRE; uniform float uGlint;\n' + s.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRE.x;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vRE.y * uGlint;');
  };
  furMat = furMaterial({ freq: 2.6, root: 0.52, tip: 1.1, rim: 1 });
}

// ───────── โครงกระดูกและท่าทาง ─────────
const tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), tv = V(0, 0, 0), tv2 = V(0, 0, 0), tv3 = V(0, 0, 0);
const mHip = new THREE.Matrix4(), mSpine = new THREE.Matrix4(), mChest = new THREE.Matrix4(), mHead = new THREE.Matrix4();

export const POSE0 = {
  stand: 0, hunch: 0, curl: 0, headX: 0, headY: 0, headZ: 0, up: 0, groom: 0, eat: 0, dig: 0, crouch: 0,
  eyes: 1, ear: 0, nose: 0.45, stretch: 0, yaw: 0, lookUp: 0, lap: 0,
};

export class Rig {
  constructor(spec, hi, shells) {
    materials();
    this.spec = spec;
    const { furG, skinG, rest } = buildGeometry(spec, hi);
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ';
    const b = (this.b = {});
    const abs = { hip: V(0, 0.25, -0.2), spine: V(0, 0.27, -0.02), chest: V(0, 0.26, 0.15), head: V(0, 0.3, 0.27), snout: V(0, 0.285, 0.46), cheekL: V(0.09, 0.27, 0.38), cheekR: V(-0.09, 0.27, 0.38), ...rest };
    this.abs = abs;
    const parent = { spine: 'hip', chest: 'spine', head: 'chest', snout: 'head', cheekL: 'head', cheekR: 'head', earL: 'head', earR: 'head', eyeL: 'head', eyeR: 'head', glL: 'head', glR: 'head', lidL: 'head', lidR: 'head' };
    const list = BONES.map((n) => {
      const o = new THREE.Bone(); o.rotation.order = 'YXZ'; b[n] = o;
      const pr = parent[n];
      o.position.copy(abs[n]); if (pr) { o.position.sub(abs[pr]); b[pr].add(o); } else this.root.add(o);
      o.userData.p0 = o.position.clone();
      return o;
    });
    for (const S of ['L', 'R']) for (const [u, l] of [['arm', 'hand'], ['leg', 'foot']]) {
      const d = abs[l + S].clone().sub(abs[u + S]); b[u + S].userData.len = d.length();
      b[u + S].quaternion.setFromUnitVectors(Z, d.normalize());
    }
    this.root.updateMatrixWorld(true);
    const sk = (this.skeleton = new THREE.Skeleton(list));
    this.skin = new THREE.SkinnedMesh(skinG, skinMat);
    this.furSrc = furG;
    this.fur = new THREE.SkinnedMesh(shellGeometry(furG, shells), furMat);
    for (const m of [this.skin, this.fur]) { this.root.add(m); m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; }
    this.skin.castShadow = true; this.skin.receiveShadow = true; this.fur.receiveShadow = true;
    this.root.scale.setScalar(spec.scale);
    this.P = { ...POSE0 }; this.T = { ...POSE0 };
    this.phase = Math.random(); this.blink = Math.random() * 4; this.blinkV = 0; this.cheek = 0; this.curlSide = spec.seed % 2 ? 1 : -1;
    this.tOff = Math.random() * 100; this.amp = 0; this.gal = 0; this.squash = 0; this.squashV = 0; this.lag = 0;
    this.seedAnchor = new THREE.Vector3();
  }
  setShells(n) { this.fur.geometry.dispose(); this.fur.geometry = shellGeometry(this.furSrc, n); }
  kick(v) { this.squashV += v; }

  // speed = ความเร็วจริง, yawRate = อัตราเลี้ยว
  update(dt, time, speed, yawRate, quick) {
    const P = this.P, T = this.T, b = this.b, t = time + this.tOff, sc = this.spec.scale;
    for (const k in T) P[k] = damp(P[k], T[k], k === 'eyes' ? 16 : k === 'curl' ? 2.6 : quick ? 16 : 7.5, dt);
    // สปริงยืดหดของก้อนตัว
    this.squashV += (-this.squash * 190 - this.squashV * 13) * dt; this.squash += this.squashV * dt;
    const sq = clamp(this.squash, -0.25, 0.25);
    this.lag = damp(this.lag, clamp(yawRate * 0.09, -0.5, 0.5), 9, dt);

    // จังหวะก้าว: รอบขาผูกกับระยะทางจริง เท้าที่แตะพื้นจึงไม่ไถล
    const v = speed / sc, run = ss(1.3, 2.4, v);
    this.gal = damp(this.gal, run, 6, dt);
    const st = lerp(0.6, 0.42, this.gal);
    const turn = Math.min(Math.abs(yawRate) * 0.12, 0.5);
    let f = 1.6 + v * 1.7 + turn * 2; f = Math.max(f, (v * st) / 0.3);
    const move = ss(0.04, 0.25, v + turn);
    this.amp = damp(this.amp, move, 12, dt);
    this.phase = (this.phase + f * dt * (move > 0.01 ? 1 : 0)) % 1;
    const A = Math.min(0.15, (0.5 * v * st) / f), ph = this.phase * TAU;
    const g = this.gal * this.amp, wk = this.amp * (1 - this.gal);

    const breathe = Math.sin(t * lerp(5.2, 1.9, P.curl)) * lerp(0.011, 0.034, P.curl);
    const upr = Math.max(P.stand, P.hunch * 0.72);
    const S = P.stretch + g * 0.07 * Math.sin(ph) + 0.05 * this.gal;
    const hip = b.hip;
    hip.position.set(0, 0.25 + wk * 0.008 * Math.sin(ph * 2) + g * 0.035 * (0.5 + 0.5 * Math.sin(ph + 0.6)) - P.crouch * 0.045 - P.curl * 0.045 + upr * 0.012 + sq * 0.1, -0.2 + upr * 0.06);
    hip.rotation.set(-1.12 * P.stand - 0.72 * P.hunch * (1 - P.stand) - g * 0.13 * Math.sin(ph) + P.crouch * 0.1,
      -this.lag * 0.5 + wk * 0.05 * Math.sin(ph) + this.curlSide * -0.5 * P.curl, wk * 0.045 * Math.sin(ph) + this.curlSide * 0.16 * P.curl);
    hip.scale.set((1 - S * 0.45) * (1 + breathe * 0.8 - sq * 0.55 + P.curl * 0.05), (1 - S * 0.4) * (1 + breathe + sq), (1 + S) * (1 - sq * 0.3) * (1 - P.curl * 0.05));
    b.spine.rotation.set(0.12 * P.stand + 0.26 * P.hunch + g * 0.16 * Math.sin(ph + 0.4), this.lag * 0.45 + this.curlSide * 0.5 * P.curl + P.yaw * 0.25 - wk * 0.05 * Math.sin(ph), 0);
    b.chest.rotation.set(0.1 * P.stand + 0.28 * P.hunch + g * 0.1 * Math.sin(ph) + P.crouch * 0.12, this.lag * 0.5 + this.curlSide * 0.42 * P.curl + P.yaw * 0.3 - wk * 0.03 * Math.sin(ph), 0);
    const nib = P.eat * Math.sin(t * 27) * 0.022 + P.groom * Math.sin(t * 15) * 0.07 + P.lap * Math.sin(t * 20) * 0.03;
    b.head.rotation.set(
      P.headX + 0.62 * P.stand + 0.3 * P.hunch - P.lookUp * 0.75 + P.curl * 0.22 + nib - g * 0.12 * Math.sin(ph) + P.dig * 0.3,
      P.headY + this.lag * 0.7 + this.curlSide * 0.36 * P.curl + P.groom * Math.sin(t * 2.2) * 0.2,
      P.headZ + P.groom * Math.sin(t * 2.2) * 0.16);
    b.head.scale.setScalar(1 / lerp(1, hip.scale.z, 0.6));
    b.chest.position.z = b.chest.userData.p0.z * (1 - 0.35 * P.curl); b.head.position.z = b.head.userData.p0.z * (1 - 0.45 * P.curl); b.head.position.y = b.head.userData.p0.y - 0.035 * P.curl;

    // จมูกขยุกขยิกเป็นช่วงๆ
    const burst = P.nose * (0.35 + 0.65 * ss(0.1, 0.6, Math.sin(t * 1.9) + Math.sin(t * 3.1) * 0.6));
    const sn = b.snout, s0 = sn.userData.p0;
    sn.position.set(s0.x + Math.sin(t * 31) * 0.0016 * burst, s0.y + Math.sin(t * 43) * 0.0052 * burst, s0.z + Math.sin(t * 43 + 1) * 0.0045 * burst);
    sn.scale.set(1 + 0.07 * burst * Math.sin(t * 43), 1 + 0.05 * burst * Math.sin(t * 43 + 2), 1);

    // แก้มตุง
    const ck = this.cheek, munch = P.eat * 0.07 * Math.sin(t * 27);
    for (const [n, s] of [['cheekL', 1], ['cheekR', -1]]) {
      const c = b[n], p0 = c.userData.p0;
      c.scale.set(1 + ck * 1.25 + munch, 1 + ck * 0.95, 1 + ck * 0.85);
      c.position.set(p0.x + s * ck * 0.028, p0.y - ck * 0.006, p0.z - ck * 0.03);
    }
    // หูกระดิก
    const tw = Math.pow(Math.max(0, Math.sin(t * 0.9 + 2)), 40) * Math.sin(t * 34) * 0.3;
    b.earL.rotation.set(-P.ear * 0.75 - P.curl * 0.35, 0, -P.ear * 0.35 + tw);
    b.earR.rotation.set(-P.ear * 0.75 - P.curl * 0.35, 0, P.ear * 0.35 + tw * 0.4);
    // กะพริบตา
    this.blink -= dt; if (this.blink < 0) { this.blink = 1.5 + Math.random() * 4.5; this.blinkV = 1; }
    this.blinkV = Math.max(0, this.blinkV - dt * 7);
    const ey = Math.max(0.1, P.eyes * (1 - Math.sin(this.blinkV * Math.PI)) * (1 - P.groom * 0.75 * (0.5 + 0.5 * Math.sin(t * 15))));
    const sink = 1 - 0.2 * (1 - ey);
    for (const n of ['eyeL', 'eyeR']) { const p0 = b[n].userData.p0; b[n].scale.set(1, ey * ey, 1); b[n].position.set(p0.x * sink, p0.y - 0.004 * (1 - ey), p0.z - 0.012 * (1 - ey)); }
    const gs = Math.max(0.001, ss(0.35, 0.8, ey)); b.glL.scale.setScalar(gs); b.glR.scale.setScalar(gs);
    const ls = Math.max(0.001, ss(0.4, 0.15, ey)); b.lidL.scale.setScalar(ls); b.lidR.scale.setScalar(ls);

    // เมทริกซ์ลำตัวในพิกัดของตัวเอง ใช้หาตำแหน่งไหล่และมือ
    for (const n of ['hip', 'spine', 'chest', 'head']) b[n].updateMatrix();
    mHip.copy(hip.matrix); mSpine.multiplyMatrices(mHip, b.spine.matrix); mChest.multiplyMatrices(mSpine, b.chest.matrix); mHead.multiplyMatrices(mChest, b.head.matrix);

    const abs = this.abs;
    let k = 0;
    for (const [S2, s] of [['L', 1], ['R', -1]]) {
      // เท้าหลัง
      const pB = (this.phase + (k ? 0.5 : 0) * (1 - this.gal) + (k ? 0.07 : 0) * this.gal) % 1;
      const pF = (this.phase + (k ? 0 : 0.5) * (1 - this.gal) + (0.5 + (k ? 0.08 : 0)) * this.gal) % 1;
      const step = (p) => (p < st ? [lerp(A, -A, p / st), 0] : [lerp(-A, A, ss(0, 1, (p - st) / (1 - st))), Math.sin(((p - st) / (1 - st)) * Math.PI)]);
      const foot = b['foot' + S2], hand = b['hand' + S2], fr = abs['foot' + S2], hr = abs['hand' + S2];
      const [bz, by] = step(pB), [fz, fy] = step(pF);
      const digK = P.dig * Math.max(0, Math.sin(t * 24 + k * Math.PI));
      foot.position.set(fr.x * (1 - P.curl * 0.6) * (1 + P.crouch * 0.1), fr.y + by * 0.055 * this.amp + P.curl * 0.1, fr.z + bz * this.amp + P.curl * 0.02);
      foot.rotation.set(by * 0.7 * this.amp, s * 0.16, 0);
      // มือ: พื้น → อก / หน้า / ปาก
      tv.set(hr.x * (1 - P.curl * 0.55), hr.y + fy * 0.06 * this.amp + digK * 0.06, hr.z + fz * this.amp + S * 0.25 + P.crouch * 0.05 - P.curl * 0.1 + P.dig * (0.05 + 0.07 * Math.cos(t * 24 + k * Math.PI)));
      if (P.up > 0.01) {
        tv2.set(s * 0.062, -0.225, 0.12).applyMatrix4(mChest);
        const w = t * 15, c = Math.cos(w), circ = Math.sin(w);
        tv3.set(s * (0.075 + 0.025 * circ), -0.015 + 0.075 * c, 0.235 - 0.05 * c).applyMatrix4(mHead);
        tv2.lerp(tv3, P.groom);
        tv3.set(s * 0.036, -0.1 + Math.sin(t * 27) * 0.003, 0.222).applyMatrix4(mHead);
        tv2.lerp(tv3, P.eat);
        tv.lerp(tv2, P.up);
      }
      hand.position.copy(tv);
      tq.identity(); tq2.setFromRotationMatrix(mChest);
      hand.quaternion.copy(tq.slerp(tq2, P.up)); 
      hand.rotateX(fy * 0.8 * this.amp + digK * 0.8 - P.up * 0.5); hand.rotateY(-s * 0.7 * Math.max(P.eat, P.groom * 0.6));
      // แขนขายืดหาอุ้งเท้า
      tv2.copy(abs['arm' + S2]).sub(abs.chest).applyMatrix4(mChest);
      this.limb(b['arm' + S2], tv2, tv);
      tv2.copy(abs['leg' + S2]).sub(abs.hip).applyMatrix4(mHip);
      tv2.y = lerp(tv2.y, 0.15, 0.6); tv2.z = lerp(tv2.z, -0.17, 0.6 * upr);
      this.limb(b['leg' + S2], tv2, foot.position);
      const lk = 1 - 0.7 * P.curl; b['leg' + S2].scale.x *= lk; b['leg' + S2].scale.y *= lk;
      k++;
    }
    this.seedAnchor.set(0, -0.09, 0.246).applyMatrix4(mHead);
  }
  limb(bone, a, to) {
    bone.position.copy(a); tv3.copy(to).sub(a); const L = tv3.length() || 1e-4; tv3.multiplyScalar(1 / L);
    bone.quaternion.setFromUnitVectors(Z, tv3); bone.scale.set(1, 1, clamp(L / bone.userData.len, 0.35, 2.1));
  }
}

export const HAMSTERS = [
  { name: 'ข้าวพอง', trait: 'ขี้เซาที่สุดในบ้าน', base: '#f0d5a4', belly: '#fff6e4', a1: '#fff3dc', type: 'hood', scale: 1.52, fat: 1.12, head: 1.02, snout: 0.95, ear: 0.95, eye: 1, fur: 0.066, wake: 17.6, p: { sleepy: 1, bold: 0.5, greed: 0.6, speed: 0.8, like: 'groom' } },
  { name: 'งาดำ', trait: 'ขี้อาย ชอบโผล่แค่ครึ่งหน้า', base: '#4a3f3d', belly: '#e9dccb', a1: '#2e2726', type: 'agouti', scale: 1.36, fat: 1, head: 1, snout: 1, ear: 1.05, eye: 1.08, fur: 0.055, wake: 16.2, p: { bold: 0.1, greed: 0.5, speed: 1.05, like: 'tunnel' } },
  { name: 'น้ำผึ้ง', trait: 'แก้มไม่เคยว่าง', base: '#dfa866', belly: '#fff4e0', a1: '#f7ddb2', type: 'solid', scale: 1.5, fat: 1.1, head: 1.06, snout: 1, ear: 1, eye: 1, fur: 0.06, wake: 6, p: { bold: 0.9, greed: 1, speed: 1, like: 'sniff' } },
  { name: 'เผือก', trait: 'นักวิ่งประจำสวน', base: '#a99da3', belly: '#f6efe9', a1: '#4e444c', a2: '#d9cfd0', type: 'stripe', scale: 1.18, fat: 0.96, head: 1.04, snout: 0.88, ear: 0.86, eye: 1.12, fur: 0.056, wake: 12.6, p: { bold: 0.7, greed: 0.5, speed: 1.3, like: 'wheel' } },
  { name: 'กะทิ', trait: 'รักสะอาด ล้างหน้าวันละร้อยรอบ', base: '#f5ebdc', belly: '#ffffff', type: 'solid', earC: '#e8cdbb', scale: 1.3, fat: 1.02, head: 1.04, snout: 0.9, ear: 0.92, eye: 1.05, fur: 0.064, wake: 8.2, p: { bold: 0.5, greed: 0.5, speed: 0.95, like: 'groom' } },
  { name: 'ขนมผิง', trait: 'ขุดเก่ง หาของไม่เคยเจอ', base: '#bd8455', belly: '#fff0d6', a1: '#fff0d8', type: 'band', scale: 1.45, fat: 1.06, head: 1, snout: 1.05, ear: 1.02, eye: 1, fur: 0.058, wake: 10.4, p: { bold: 0.7, greed: 0.7, speed: 1, like: 'dig' } },
  { name: 'บัวลอย', trait: 'ตัวใหญ่ใจดี เดินช้า', base: '#fbeed6', belly: '#fffaf0', a1: '#d9a765', type: 'patch', scale: 1.62, fat: 1.16, head: 1.02, snout: 1, ear: 0.95, eye: 0.98, fur: 0.07, wake: 18.0, p: { bold: 0.8, greed: 0.8, speed: 0.7, like: 'sniff' } },
  { name: 'สาคู', trait: 'ตัวเล็กสุด เร็วสุด', base: '#cda26a', belly: '#fffaf0', a1: '#fff8ea', type: 'brows', scale: 1.02, fat: 0.98, head: 1.1, snout: 0.82, ear: 0.98, eye: 1.2, fur: 0.054, wake: 6, p: { bold: 0.4, greed: 0.4, speed: 1.5, like: 'tunnel' } },
  { name: 'ถั่วแปบ', trait: 'ช่างสงสัย ยืนดูทุกอย่าง', base: '#8f6a48', belly: '#f4e3c8', a1: '#5a3d28', type: 'agouti', scale: 1.38, fat: 1, head: 1.02, snout: 1.04, ear: 1.1, eye: 1.04, fur: 0.056, wake: 14.6, p: { bold: 1, greed: 0.6, speed: 1.1, like: 'stand' } },
  { name: 'ลูกชุบ', trait: 'สามสี ชอบแวะจิบน้ำ', base: '#fff1dc', belly: '#fffaf2', a1: '#d9965a', a2: '#5b4238', type: 'calico', scale: 1.34, fat: 1.04, head: 1.03, snout: 0.95, ear: 1, eye: 1.04, fur: 0.06, wake: 17.1, p: { bold: 0.6, greed: 0.7, speed: 1, like: 'drink' } },
].map((h, i) => ({ ...h, seed: i + 1 }));
