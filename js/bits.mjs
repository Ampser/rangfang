import * as THREE from 'three';
import { TAU, rng, surfaceY, lerp } from './util.mjs';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();

export function flakeGeometry() {
  const g = new THREE.PlaneGeometry(1, 0.34, 4, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), a = x * 1.9, y = p.getY(i);
    p.setXYZ(i, Math.sin(a) * 0.5, 0.5 * (1 - Math.cos(a)) * 0.8 + y * 0.1, y * (1 - Math.pow(Math.abs(x) * 2, 2) * 0.82) + x * x * 0.3);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(n, i).multiplyScalar(0.45); v.y -= 0.9; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

// เศษขี้เลื่อยที่ปลิวได้จริง
export class Chips {
  constructor(scene, n) {
    this.n = n; this.i = 0;
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(flakeGeometry(), m, n);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    const cols = ['#fbf0da', '#f0dbb4', '#e2c498', '#fdf6e8'].map((c) => new THREE.Color(c)), r = rng(5);
    this.a = Array.from({ length: n }, (_, i) => { this.mesh.setColorAt(i, cols[(r() * 4) | 0]); return { life: 0, s: 0, p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), r: [0, 0, 0], w: [0, 0, 0] }; });
    scene.add(this.mesh);
  }
  spawn(x, y, z, vx, vy, vz, size = 0.12) {
    const c = this.a[this.i]; this.i = (this.i + 1) % this.n;
    c.p.set(x, y, z); c.v.set(vx, vy, vz); c.max = c.life = 1.6 + Math.random() * 1.4; c.s = size * (0.6 + Math.random() * 0.8);
    c.r = [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU]; c.w = [0, 0, 0].map(() => (Math.random() - 0.5) * 16);
  }
  burst(x, z, n, power = 1) {
    const y = surfaceY(x, z);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, r = Math.random() * 0.35, v = (0.5 + Math.random() * 1.5) * power;
      this.spawn(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, Math.cos(a) * v, (1.1 + Math.random() * 1.9) * power, Math.sin(a) * v, 0.17);
    }
  }
  update(dt) {
    this.a.forEach((c, i) => {
      if (c.life > 0) {
        c.life -= dt;
        c.v.y -= 6.2 * dt; c.v.multiplyScalar(Math.exp(-1.7 * dt)); c.p.addScaledVector(c.v, dt);
        const y = surfaceY(c.p.x, c.p.z) + 0.03;
        if (c.p.y < y) { c.p.y = y; c.v.set(c.v.x * 0.3, 0, c.v.z * 0.3); c.w = c.w.map((w) => w * 0.3); c.r[0] = lerp(c.r[0], 0, 0.2); c.r[2] = lerp(c.r[2], 0, 0.2); }
        for (let k = 0; k < 3; k++) c.r[k] += c.w[k] * dt;
      } else c.p.y = -9;
      Q.setFromEuler(E.set(...c.r)); S.setScalar(c.s * Math.min(1, Math.max(0, c.life) * 2));
      this.mesh.setMatrixAt(i, M.compose(c.p, Q, S));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// เมล็ดทานตะวัน
function seedGeometry() {
  const g = new THREE.SphereGeometry(1, 16, 12), p = g.attributes.position, c = [], a = new THREE.Color('#2b211d'), b = new THREE.Color('#e9dcc4'), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const w = Math.pow(Math.max(0, 0.5 - z * 0.5), 0.55) * Math.sqrt(Math.max(0, 1 - z * z)) > 0 ? 0.62 + 0.38 * -z : 0.6;
    p.setXYZ(i, x * 0.055 * w, y * 0.03 * w, z * 0.11);
    const st = Math.abs(((Math.atan2(y, x) / TAU) * 8 + 8.5) % 1 - 0.5) * 2;
    k.copy(a).lerp(b, st > 0.52 ? 1 : 0).lerp(b, z > 0.86 ? 0.8 : 0); c.push(k.r, k.g, k.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
  return g;
}
export class Seeds {
  constructor(scene, chips, obstacles, n = 48) {
    this.chips = chips; this.obs = obstacles;
    this.mesh = new THREE.InstancedMesh(seedGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), n);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.a = Array.from({ length: n }, () => ({ state: 'gone', p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), r: new THREE.Euler(), w: 0, s: 1.35, by: null, wait: 0 }));
  }
  drop(cx, cz, n) {
    let k = 0;
    for (const s of this.a) {
      if (k >= n) break; if (s.state !== 'gone') continue;
      const a = k * 2.399 + Math.random(), r = 0.3 + Math.sqrt(k / n) * 1.55;
      s.state = 'fall'; s.by = null; s.s = 1.35; s.b = 0;
      s.p.set(cx + Math.cos(a) * r, 6.5 + k * 0.42 + Math.random(), cz + Math.sin(a) * r * 0.75); this.clear(s.p); s.v.set((Math.random() - 0.5) * 0.6, -1, (Math.random() - 0.5) * 0.6);
      s.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); s.w = 5 + Math.random() * 7; k++;
    }
    return k;
  }
  // กันเมล็ดตกในถ้วยหรือทะลุก้อนหิน
  clear(p) { for (const o of this.obs) { const dx = p.x - o.x, dz = p.z - o.z, q = Math.hypot(dx, dz) || 0.01, m = o.r + 0.38; if (q < m) { p.x = o.x + (dx / q) * m; p.z = o.z + (dz / q) * m; } } }
  any() { return this.a.some((s) => s.state === 'fall' || (s.state === 'ground' && !s.by)); }
  update(dt) {
    this.a.forEach((s, i) => {
      if (s.state === 'fall') {
        s.v.y -= 11 * dt; s.p.addScaledVector(s.v, dt); s.r.x += s.w * dt; s.r.z += s.w * 0.6 * dt;
        const y = surfaceY(s.p.x, s.p.z) + 0.075;
        if (s.p.y < y) {
          s.p.y = y;
          if (s.b++ < 2 && s.v.y < -1.2) { if (s.b === 1) this.chips.burst(s.p.x, s.p.z, 3, 0.55); s.v.set(s.v.x + (Math.random() - 0.5), -s.v.y * 0.3, s.v.z + (Math.random() - 0.5)); }
          else { s.state = 'ground'; this.clear(s.p); s.p.y = surfaceY(s.p.x, s.p.z) + 0.075; s.r.x = (Math.random() - 0.5) * 0.5; s.r.z = (Math.random() - 0.5) * 0.6; }
        }
      } else if (s.state === 'gone') s.p.y = -9;
      Q.setFromEuler(s.r); S.setScalar(s.s); this.mesh.setMatrixAt(i, M.compose(P.copy(s.p), Q, S));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
