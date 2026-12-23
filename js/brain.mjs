import * as THREE from 'three';
import { TAU, MAP, clamp, lerp, ss, damp, angDiff, surfaceY } from './util.mjs';
import { Rig, POSE0 } from './hamster.mjs';

const R = (a, b) => a + Math.random() * (b - a);
const pick = (o) => { let s = 0; for (const k in o) s += o[k]; let r = Math.random() * s; for (const k in o) { r -= o[k]; if (r <= 0) return k; } return Object.keys(o)[0]; };
const CALM = new Set(['wander', 'sniff', 'stand', 'groom', 'dig', 'drink', 'idle', 'pet', 'wheelGo', 'tunnel']);
const tmp = new THREE.Vector3();

// ที่นอน: หกตัวในรังฟาง สองตัวข้างขอนไม้
const N = MAP.nest;
const around = (i, r = 0.8) => { const a = (i / 5) * TAU + 0.5; return { x: N.x + Math.cos(a) * r, z: N.z + Math.sin(a) * r, yaw: -a + 0.25 }; };
const BEDS = {
  0: around(1), 6: around(0), 4: around(2), 5: around(3), 9: around(4), 3: { x: N.x - 0.02, z: N.z - 0.05, yaw: 0.6, up: 0.2 },
  1: { x: -5.55, z: 7.05, yaw: 0.9 }, 8: { x: -4.72, z: 7.15, yaw: -0.9 },
  2: { x: N.x - 2.2, z: N.z + 0.9, yaw: 0.8 }, 7: { x: N.x - 2.6, z: N.z + 0.4, yaw: 0.3 },
};

export class Hamster {
  constructor(spec, i, world, hi, shells) {
    this.spec = spec; this.i = i; this.w = world; this.p = spec.p;
    this.rig = new Rig(spec, hi, shells); world.scene.add(this.rig.root);
    this.bed = BEDS[i]; this.r = 0.3 * spec.scale;
    this.x = this.bed.x; this.z = this.bed.z; this.yaw = this.bed.yaw; this.y = surfaceY(this.x, this.z);
    this.speed = 0; this.yawRate = 0; this.hop = 0; this.hopV = 0; this.pitch = 0;
    this.cheek = 0; this.extra = 0; this.fear = 0; this.notice = -1; this.lift = 0; this.stuck = 0; this.anchor = null;
    this.set('sleep');
  }
  get awakeWanted() { return this.w.hour >= this.spec.wake || this.extra > 0 || this.cheek > 0; }
  get asleep() { return this.state === 'sleep'; }
  set(s, o = {}) { this.state = s; this.t = 0; this.step = 0; this.dur = o.dur ?? R(1.4, 3.4); this.o = o; this.stuck = 0; this.burst = R(0.5, 1.4); this.ignore = false; }

  spawnAwake() {
    const p = this.spot(); this.x = p.x; this.z = p.z; this.yaw = R(-2, 2); this.set('sniff');
    this.rig.T = { ...POSE0 }; this.rig.P = { ...POSE0 };
  }
  spot() {
    const s = this.w.stage, wide = this.i > 5 ? 1.5 : 1; // บางตัวเดินวงนอก จะได้ไม่กระจุก
    for (let k = 0; k < 24; k++) {
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * wide, x = s.x + Math.cos(a) * r * s.rx, z = s.z + Math.sin(a) * r * s.rz;
      if (this.w.obstacles.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + this.r + 0.25) && this.w.hams.every((h) => h === this || Math.hypot((h.o?.to || h).x - x, (h.o?.to || h).z - z) > 1.45)) return { x, z };
    }
    return { x: s.x, z: s.z };
  }

  go(tx, tz, max, dt, { ignore = false, stop = true, arrive = 0.16 } = {}) {
    this.ignore = ignore;
    let dx = tx - this.x, dz = tz - this.z; const d = Math.hypot(dx, dz);
    if (d < arrive) { if (stop) this.want = 0; return true; }
    dx /= d; dz /= d;
    if (!ignore) {
      for (const o of this.w.obstacles) {
        const ox = o.x - this.x, oz = o.z - this.z, q = Math.hypot(ox, oz), lim = o.r + this.r + 0.55;
        if (q < lim && Math.hypot(o.x - tx, o.z - tz) > o.r * 0.6) {
          const ahead = (ox * dx + oz * dz) / q;
          if (ahead > -0.15 && d > q - o.r - this.r) {
            const side = ox * dz - oz * dx > 0 ? 1 : -1, k = ss(lim, o.r + this.r, q);
            dx += (-oz / q) * side * k * 1.5 - (ox / q) * k * 0.6; dz += (ox / q) * side * k * 1.5 - (oz / q) * k * 0.6;
          }
        }
      }
      for (const h of this.w.hams) if (h !== this && !h.ignore) {
        const ox = h.x - this.x, oz = h.z - this.z, q = Math.hypot(ox, oz), lim = (h.r + this.r) * 1.5;
        if (q < lim && q > 0.01 && (ox * dx + oz * dz) > 0) { const k = 1 - q / lim, sd = ox * dz - oz * dx > 0 ? 1 : -1; dx += (-oz / q) * sd * k * 1.4; dz += (ox / q) * sd * k * 1.4; }
      }
    }
    const da = angDiff(this.yaw, Math.atan2(dx, dz)), tr = 4.5 + max * 1.9;
    this.turn = clamp(da * 7, -tr, tr);
    this.want = max * clamp(1 - Math.abs(da) / 1.5, 0.06, 1) * (stop ? clamp(d / (0.25 + max * 0.12), 0.22, 1) : 1);
    if (this.speed < 0.12) this.stuck += dt;
    return false;
  }
  face(yaw, rate = 5) { this.turn = clamp(angDiff(this.yaw, yaw) * 5, -rate, rate); return Math.abs(angDiff(this.yaw, yaw)) < 0.15; }
  camYaw(j = 0.6) { return (this.w.camYaw || 0) + ((this.i * 1.7) % 2 - 1) * j; }

  think() {
    if (!this.awakeWanted) return this.set('goBed');
    const w = this.w;
    if (this.cheek > 0 && (this.cheek >= 1 || !w.seeds.any())) return this.set('haul');
    if (w.seeds.any() && this.cheek < 1) return this.set('seek');
    const s = w.stage, far = Math.hypot((this.x - s.x) / (s.rx * 1.5 + 1.2), (this.z - s.z) / (s.rz * 1.5 + 1.2)) > 1;
    if (far) return this.set('wander', { to: this.spot(), rush: true });
    const night = ss(16.5, 19, w.hour), L = this.p.like;
    const o = { wander: 2.6 + night * 1.6, sniff: 1.6 - night * 0.6, stand: 0.9, groom: 1, dig: 0.7 };
    if (Math.hypot(s.x - MAP.cup.x, s.z - MAP.cup.z) < 3.9 && this.near(MAP.cup, 4)) o.drink = 0.7;
    if (Math.hypot(s.x - MAP.log.x, s.z - MAP.log.z) < 4.5 && this.near(MAP.log, 5.5)) o.tunnel = 1.1;
    if (Math.hypot(s.x - MAP.wheel.x, s.z - MAP.wheel.z) < 4 && !w.wheel.by) o.wheelGo = 1.6 + night * 2.5;
    if (L in o) o[L] *= 3;
    const st = pick(o);
    this.set(st, st === 'wander' ? { to: this.spot(), dur: 9 } : st === 'dig' || st === 'groom' ? { dur: R(2.5, 5) } : {});
  }
  near(o, d) { return Math.hypot(this.x - o.x, this.z - o.z) < d; }

  scare(x, z) {
    const d = Math.hypot(this.x - x, this.z - z);
    if (d > 6.5) return;
    if (this.state === 'sleep' || this.state === 'stir') { if (d < 3.4) this.set('stir', { dur: R(2, 3.4), delay: d * 0.09 }); return; }
    if (['flee', 'hidden', 'peek', 'wheel', 'wheelIn', 'wheelOut', 'house'].includes(this.state)) { if (d < 3 && this.state === 'peek') this.set('hidden', { h: this.o.h, dur: R(1, 2) }); if (d < 2.6 && this.state === 'wheel') this.set('wheelOut', { then: true }); return; }
    if (d > 3.9 && this.p.bold > 0.35) { this.set('alert', { x, z, dur: R(1.4, 2.4), delay: d * 0.05 }); return; }
    this.releaseSeed(); this.releaseWheel();
    this.set('flinch', { x, z, delay: 0.04 + d * 0.035, dur: 0.3 });
  }
  releaseSeed() { if (this.seed) { if (this.seed.state === 'held') { this.seed.state = 'fall'; this.seed.v.set(0, 0.5, 0); this.seed.b = 1; } this.seed.by = null; this.seed = null; } }
  releaseWheel() { if (this.w.wheel.by === this) this.w.wheel.by = null; }
  chooseHide(x, z) {
    let best = null, bs = 1e9;
    for (const h of this.w.hides) {
      const occ = this.w.hams.filter((q) => q !== this && q.o?.h === h).length; if (occ >= h.cap) continue;
      const d = Math.hypot(h.mouth.x - this.x, h.mouth.z - this.z), c = d + occ * 1.8 + (Math.hypot(h.mouth.x - x, h.mouth.z - z) < 1.4 ? 3 : 0) + Math.random();
      if (c < bs) { bs = c; best = h; }
    }
    return best;
  }
  feedCall(cx, cz) {
    const d = Math.hypot(this.x - cx, this.z - cz);
    if (this.state === 'sleep') { if (Math.random() < 0.35 + this.p.greed * 0.5) { this.extra = 26; this.notice = 1.1 + Math.random() * 2.4; } } else this.notice = 0.35 + d * 0.07 + (1 - this.p.greed) * 0.9 + Math.random() * 0.4;
  }
  greet() {
    if (this.state === 'sleep') return this.set('stir', { dur: 2.6, delay: 0 });
    if (CALM.has(this.state) && this.state !== 'wheelGo') { this.releaseWheel(); this.hopV = 1.5; this.rig.kick(-3); this.set('pet', { dur: 2.8 }); }
  }

  update(dt, time) {
    const T = this.rig.T; Object.assign(T, POSE0);
    this.t += dt; this.want = 0; this.turn = 0; this.ignore = false; this.visible = true; this.fixedY = null; this.quick = false; this.gaitSpeed = null;
    if (this.extra > 0 && !this.w.seeds.any()) this.extra -= dt;
    if (this.notice > 0) { this.notice -= dt; if (this.notice <= 0) { if (this.state === 'sleep') this.set('waking', { quick: true }); else if (CALM.has(this.state) || this.state === 'peek' || this.state === 'goBed') { this.releaseWheel(); this.think(); } } }
    this[this.state](dt, T, time);

    this.speed = damp(this.speed, this.want, this.want > this.speed ? 7 : 11, dt);
    this.yawRate = damp(this.yawRate, this.turn, 14, dt);
    this.yaw += this.yawRate * dt;
    this.x += Math.sin(this.yaw) * this.speed * dt; this.z += Math.cos(this.yaw) * this.speed * dt;
    // ดันออกจากของและเพื่อน
    if (!this.ignore && !['sleep', 'stir', 'waking'].includes(this.state)) {
      for (const o of this.w.obstacles) { const dx = this.x - o.x, dz = this.z - o.z, q = Math.hypot(dx, dz), m = o.r + this.r * 0.7; if (q < m && q > 0.001) { const k = (m - q) * Math.min(1, dt * 14); this.x += (dx / q) * k; this.z += (dz / q) * k; } }
      for (const h of this.w.hams) if (h !== this && !h.ignore && h.state !== 'wheel') {
        // แต่ละตัวเป็นวงกลมสองวง หัวกับก้น จะได้ไม่จมเข้าหากัน
        if (Math.hypot(this.x - h.x, this.z - h.z) > 2) continue;
        const a = 0.27 * this.spec.scale, b = 0.27 * h.spec.scale, m = this.r + h.r, k = Math.min(1, dt * 9);
        for (const s of [1, -0.8]) for (const u of [1, -0.8]) {
          const dx = this.x + Math.sin(this.yaw) * a * s - h.x - Math.sin(h.yaw) * b * u, dz = this.z + Math.cos(this.yaw) * a * s - h.z - Math.cos(h.yaw) * b * u, q = Math.hypot(dx, dz);
          if (q < m && q > 0.001) { this.x += (dx / q) * (m - q) * k; this.z += (dz / q) * (m - q) * k; }
        }
      }
    }
    this.hopV -= 13 * dt; this.hop += this.hopV * dt;
    if (this.hop < 0) { if (this.hopV < -1) { this.rig.kick(this.hopV * 1.3); this.w.chips.burst(this.x, this.z, 3, 0.4); } this.hop = 0; this.hopV = 0; }
    const sy = this.fixedY ?? surfaceY(this.x, this.z) + this.lift;
    this.y = damp(this.y, sy, 18, dt);
    const e = 0.4, sl = this.fixedY != null ? 0 : Math.atan2(surfaceY(this.x + Math.sin(this.yaw) * e, this.z + Math.cos(this.yaw) * e) - surfaceY(this.x - Math.sin(this.yaw) * e, this.z - Math.cos(this.yaw) * e), 2 * e);
    this.pitch = damp(this.pitch, -sl * (1 - T.curl), 8, dt);
    if (this.speed > 2.4 && Math.random() < dt * 9) this.w.chips.spawn(this.x, this.y + 0.05, this.z, -Math.sin(this.yaw) * 0.8 + R(-0.5, 0.5), R(0.6, 1.4), -Math.cos(this.yaw) * 0.8 + R(-0.5, 0.5), 0.1);
    this.rig.cheek = damp(this.rig.cheek, this.cheek, 6, dt);
    const g = this.rig.root; g.visible = this.visible;
    g.position.set(this.x, this.y + this.hop, this.z); g.rotation.set(this.pitch, this.yaw, 0);
    this.rig.update(dt, time, this.gaitSpeed ?? this.speed, this.yawRate, this.quick);
    if (this.seed?.state === 'held') {
      g.updateMatrixWorld(); this.seed.p.copy(tmp.copy(this.rig.seedAnchor).applyMatrix4(g.matrixWorld));
      this.seed.r.set(-0.9 + Math.sin(time * 27) * 0.08, this.yaw, 0, 'YXZ'); this.seed.s = damp(this.seed.s, this.seedS ?? 1.2, 6, dt);
    }
  }

  // ───── สถานะ ─────
  sleep(dt, T) {
    T.curl = 1; T.eyes = 0; T.nose = 0.05;
    this.x = damp(this.x, this.bed.x, 2, dt); this.z = damp(this.z, this.bed.z, 2, dt); this.lift = damp(this.lift, this.bed.up || 0, 3, dt); this.face(this.bed.yaw, 1.5);
    if (Math.random() < dt * 0.05) this.rig.kick(0.5);
    if (this.awakeWanted && this.t > 0.4 + this.i * 0.25 && this.notice <= 0) this.set('waking');
  }
  stir(dt, T) {
    if (this.t < this.o.delay) { T.curl = 1; T.eyes = 0; return; }
    if (!this.step) { this.step = 1; this.rig.kick(2.2); }
    const k = this.t / this.dur; T.curl = 0.72; T.eyes = k < 0.75 ? 0.85 : 0.3; T.headX = -0.5; T.headY = Math.sin(this.t * 2.2) * 0.5; T.nose = 1;
    if (this.t > this.dur) this.set('sleep');
  }
  waking(dt, T) {
    const D = this.o.quick ? 1.1 : 2.6, k = this.t / D; this.lift = damp(this.lift, 0, 3, dt);
    if (k < 0.35) { T.curl = 0.4; T.eyes = 0.4; } else if (k < 0.8) { T.crouch = 1; T.stretch = 0.2; T.headX = -0.45; T.eyes = 0.15; } else { T.eyes = 0.8; }
    if (k > 1) this.think();
  }
  goBed(dt, T) {
    const b = this.bed, d = Math.hypot(b.x - this.x, b.z - this.z);
    if (this.awakeWanted) return this.think();
    if (this.go(b.x, b.z, d > 5 ? 2.4 : 1.1 * this.p.speed, dt, { ignore: d < 2.1, arrive: 0.2 })) this.set('sleep');
    if (this.t > 14) { this.x = b.x; this.z = b.z; this.set('sleep'); }
  }
  wander(dt, T) {
    const o = this.o, sp = this.p.speed * (o.rush ? 2.5 : 1.15);
    this.burst -= dt;
    if (!o.rush && this.burst < 0) { T.nose = 1; T.headX = 0.12; T.headY = Math.sin(this.t * 3) * 0.35; T.crouch = 0.3; if (this.burst < -0.9) this.burst = R(0.7, 2); return; }
    T.headY = Math.sin(this.t * 2.3 + this.i) * 0.12;
    if (this.go(o.to.x, o.to.z, sp, dt) || this.stuck > 1.2 || this.t > 11) this.set(pick({ sniff: 2, stand: 1, groom: 1 }));
  }
  idle(dt) { if (this.t > this.dur) this.think(); }
  sniff(dt, T) {
    T.nose = 1; T.headX = 0.28 + 0.14 * Math.sin(this.t * 2.6); T.headY = 0.42 * Math.sin(this.t * 1.7 + this.i); T.crouch = 0.45; T.stretch = 0.05 * Math.sin(this.t * 1.7);
    if (this.t < 1.5) this.face(this.camYaw(0.9), 2.6);
    if (this.t > this.dur) this.think();
  }
  stand(dt, T) {
    this.face(this.camYaw(), 3); T.stand = 1; T.up = 1; T.nose = 1; T.headY = 0.55 * Math.sin(this.t * 1.5) * ss(0.4, 1, this.t); T.headX = -0.1; T.yaw = 0.3 * Math.sin(this.t * 0.8);
    if (this.t > this.dur) this.think();
  }
  pet(dt, T) { this.face(this.w.camYaw || 0, 7); T.stand = 1; T.up = 1; T.lookUp = 0.35; T.nose = 1; T.headZ = 0.16 * Math.sin(this.t * 3); if (this.t > this.dur) this.think(); }
  groom(dt, T) {
    this.face(this.camYaw(0.8), 3); T.hunch = 1; T.up = 1; T.groom = ss(0.2, 0.5, this.t); T.nose = 0.1;
    const seg = this.t % 1.9; if (seg > 1.5) { T.groom = 0; T.nose = 0.8; }
    if (this.t > this.dur) this.think();
  }
  dig(dt, T) {
    T.dig = 1; T.crouch = 1; T.headX = 0.25; T.nose = 0.6; this.quick = true;
    const pause = this.t % 1.7 > 1.25; if (pause) { T.dig = 0; T.headX = 0.45; T.nose = 1; } else if (Math.random() < dt * 24) {
      const f = 0.45 * this.spec.scale, sx = Math.sin(this.yaw), cz = Math.cos(this.yaw);
      this.w.chips.spawn(this.x + sx * f * 0.4, this.y + 0.08, this.z + cz * f * 0.4, -sx * R(1, 2.4) + R(-0.7, 0.7), R(1, 2.3), -cz * R(1, 2.4) + R(-0.7, 0.7), 0.11);
    }
    if (this.t > this.dur) this.think();
  }
  alert(dt, T) {
    if (this.t < this.o.delay) return;
    this.quick = true; this.face(Math.atan2(this.o.x - this.x, this.o.z - this.z), 8); T.stand = 0.9; T.up = 1; T.ear = -0.25; T.nose = this.t > 0.8 ? 1 : 0;
    if (this.t > this.dur) this.think();
  }
  flinch(dt, T) {
    if (this.t < this.o.delay) return;
    if (!this.step) { this.step = 1; this.hopV = 2.3; this.rig.kick(3.4); this.w.chips.burst(this.x, this.z, 4, 0.7); }
    this.quick = true; T.crouch = 0.8; T.ear = 0.8; T.nose = 0;
    if (this.t > this.o.delay + this.dur) { const h = this.chooseHide(this.o.x, this.o.z); this.set(h ? 'flee' : 'alert', { h, x: this.o.x, z: this.o.z, delay: 0 }); }
  }
  flee(dt, T) {
    const h = this.o.h; T.ear = 1; T.crouch = 0.35; T.nose = 0; this.quick = true; const v = 4.1 + this.p.speed * 0.9;
    if (this.step === 0) { if (this.go(h.mouth.x, h.mouth.z, v, dt, { stop: false, arrive: 0.42 })) this.step = 1; } else if (this.go(h.inside.x, h.inside.z, v * 0.8, dt, { ignore: true, arrive: 0.2 })) return this.set('hidden', { h, dur: 1.1 + (1 - this.p.bold) * 2.6 + Math.random() });
    if (this.t > 5) { this.x = h.inside.x; this.z = h.inside.z; this.set('hidden', { h, dur: 2 }); }
  }
  hidden(dt, T) {
    const h = this.o.h; this.ignore = true; T.crouch = 1; T.ear = 0.5; T.nose = 0.3;
    if (Math.hypot(this.x - h.inside.x, this.z - h.inside.z) > 0.3) this.go(h.inside.x, h.inside.z, 1.6, dt, { ignore: true }); else this.face(h.out, 6);
    if (this.t > this.dur && !this.w.hams.some((q) => q !== this && q.state === 'peek' && q.o.h === h)) this.set('peek', { h, dur: 2 + (1 - this.p.bold) * 2 });
  }
  peek(dt, T) {
    // โผล่หน้าออกมาช้าๆ ดมๆ แล้วหยุดดู
    const h = this.o.h; this.ignore = true; T.nose = 1; T.crouch = 0.7; T.stretch = 0.12; T.headX = -0.12; T.headY = 0.5 * Math.sin(this.t * 1.6) * ss(0.8, 1.6, this.t); T.ear = -0.1;
    if (this.step === 0) { if (this.go(h.peek.x, h.peek.z, 0.42, dt, { ignore: true, arrive: 0.1 }) || this.t > 4) { this.step = 1; this.t = 0; } } else {
      this.face(h.out, 3); if (this.t > this.dur) this.set('emerge', { h });
    }
  }
  emerge(dt, T) { T.nose = 0.8; T.crouch = 0.4; const h = this.o.h; if (this.go(h.mouth.x, h.mouth.z, 0.9, dt, { ignore: true }) || this.t > 5) this.think(); }
  seek(dt, T) {
    let s = this.seed;
    if (!s || s.state !== 'ground' || s.by !== this) {
      this.seed = null; let bd = 1e9;
      for (const q of this.w.seeds.a) if (q.state === 'ground' && !q.by) { const d = Math.hypot(q.p.x - this.x, q.p.z - this.z) + Math.random() * 0.5; if (d < bd) { bd = d; s = q; } }
      if (bd < 1e9) { s.by = this; this.seed = s; this.stuck = 0; this.t = 0; } else {
        if (!this.w.seeds.any()) return this.think();
        T.nose = 1; T.headX = -0.4; const c = this.w.feedAt; this.go(c.x + Math.cos(this.i * 2.1) * 1.4, c.z + Math.sin(this.i * 2.1) * 1.1, 2.6 * this.p.speed, dt, { arrive: 0.5 }); return;
      }
    }
    const reach = 0.42 * this.spec.scale, d = Math.hypot(s.p.x - this.x, s.p.z - this.z);
    T.nose = 1; if (d < 0.9) T.headX = 0.3;
    this.go(s.p.x, s.p.z, (1.6 + this.p.greed * 1.4) * this.p.speed, dt, { arrive: 0.05 });
    if (d < reach + 0.08 && Math.abs(angDiff(this.yaw, Math.atan2(s.p.x - this.x, s.p.z - this.z))) < 0.7 || d < 0.2) { s.state = 'held'; this.set('munch', { first: this.cheek === 0 }); } else if (this.t > 7 || this.stuck > 1.8) { s.by = null; this.seed = null; this.t = 0; this.stuck = 0; this.think(); }
  }
  munch(dt, T) {
    const D = this.o.first ? 2.7 : 0.95; T.hunch = 1; T.up = 1; T.eat = 1; T.nose = 0.5; T.headX = 0.05;
    this.face(this.camYaw(0.9), 4); this.seedS = this.t < D * 0.6 ? 1.15 : 0.35;
    if (this.o.first && this.t > 0.6 && Math.random() < dt * 5) { const s = this.seed; if (s) this.w.chips.spawn(s.p.x, s.p.y, s.p.z, R(-0.5, 0.5), R(0.2, 0.7), R(-0.5, 0.5), 0.035); }
    if (this.t > D) {
      if (this.seed) { this.seed.state = 'gone'; this.seed.by = null; this.seed = null; }
      this.cheek = Math.min(1, this.cheek + (this.o.first ? 0.3 : 0.36)); this.rig.kick(1); this.think();
    }
  }
  haul(dt, T) {
    // แก้มเต็มแล้ว ขนกลับบ้าน
    const h = this.w.home; T.headX = -0.1;
    if (this.step === 0) { if (this.go(h.mouth.x, h.mouth.z, 2.3 * this.p.speed + 0.3, dt, { stop: false, arrive: 0.45 }) || this.t > 14) this.step = 1; } else if (this.go(h.inside.x, h.inside.z, 1.8, dt, { ignore: true })) this.set('house', { h, dur: R(1, 2) });
  }
  house(dt, T) {
    const h = this.o.h; this.ignore = true; T.hunch = 0.6; T.up = 0.8; this.face(h.out, 6); if (this.t > 0.4) this.cheek = damp(this.cheek, 0, 5, dt);
    if (this.t > this.dur) { this.cheek = 0; this.set('emerge', { h }); }
  }
  drink(dt, T) {
    const c = MAP.cup, a = Math.atan2(this.z - c.z, this.x - c.x);
    if (this.step === 0) {
      if (this.a0 === undefined || this.t < dt * 1.5) this.a0 = a;
      const rr = c.r0 + this.r * 0.55 + 0.42;
      if (this.go(c.x + Math.cos(this.a0) * rr, c.z + Math.sin(this.a0) * rr, 1.2 * this.p.speed, dt, { ignore: true }) || this.stuck > 1) { this.step = 1; this.t = 0; } if (this.t > 8) this.think(); return;
    }
    if (this.face(Math.atan2(c.x - this.x, c.z - this.z), 4)) { T.lap = 1; T.stand = 0.42; T.up = 0.75; T.headX = 0.5; T.stretch = 0.1; T.nose = 0.3; this.w.cup.lap = 1; }
    this.ignore = true;
    if (this.t > 3.6) this.think();
  }
  tunnel(dt, T) {
    const [a, b] = this.w.logEnds;
    if (!this.o.path) { const f = Math.hypot(a.mouth.x - this.x, a.mouth.z - this.z) < Math.hypot(b.mouth.x - this.x, b.mouth.z - this.z); const A = f ? a : b, B = f ? b : a; this.o.path = [A.mouth, A.inside, B.peek, B.mouth]; }
    const q = this.o.path[this.step]; T.crouch = this.step ? 0.4 : 0; T.nose = 0.8;
    if (this.step === 3 && this.t < 1.8) { this.ignore = true; T.headY = 0.4 * Math.sin(this.t * 3); return; }
    if (this.go(q.x, q.z, (this.step === 0 ? 1.7 : 1.1) * this.p.speed, dt, { ignore: this.step > 0, stop: this.step > 1, arrive: this.step === 0 ? 0.35 : 0.14 })) { this.step++; this.t = 0; if (this.step > 3) this.think(); } else if (this.t > 9) this.think();
  }
  wheelGo(dt, T) {
    const w = this.w.wheel; if (w.by && w.by !== this) return this.think(); w.by = this;
    if (this.go(w.front.x, w.front.z, 2 * this.p.speed, dt)) { this.set('wheelIn'); } else if (this.t > 9 || this.stuck > 2) { w.by = null; this.set('sniff'); }
  }
  wheelIn(dt, T) {
    const w = this.w.wheel, k = ss(0, 0.55, this.t); this.ignore = true;
    if (!this.o.x0) { this.o.x0 = this.x; this.o.z0 = this.z; this.hopV = 1.7; }
    this.x = lerp(this.o.x0, w.c.x, k); this.z = lerp(this.o.z0, w.c.z, k); this.fixedY = lerp(surfaceY(this.x, this.z), w.floor, k); this.face(w.yaw, 9);
    if (this.t > 0.75) this.set('wheel', { dur: R(9, 20) });
  }
  wheel(dt, T, time) {
    const w = this.w.wheel; this.ignore = true; w.by = this; this.quick = true;
    const v = 3.4 * this.p.speed * ss(0, 1.4, this.t) * ss(this.dur, this.dur - 1.2, this.t) * (0.85 + 0.15 * Math.sin(this.t * 1.1)); w.v = v; this.gaitSpeed = v;
    const off = 0.14 * Math.sin(this.t * 0.9); this.x = damp(this.x, w.c.x + Math.sin(w.yaw) * off, 8, dt); this.z = damp(this.z, w.c.z + Math.cos(w.yaw) * off, 8, dt); this.fixedY = w.floor + off * off; this.face(w.yaw, 9);
    T.headX = -0.12; T.ear = 0.2; if (this.t > this.dur) this.set('wheelOut');
  }
  wheelOut(dt) {
    const w = this.w.wheel, k = ss(0, 0.5, this.t); this.ignore = true;
    if (!this.o.x0) { this.o.x0 = this.x; this.o.z0 = this.z; this.hopV = 1.6; }
    this.x = lerp(this.o.x0, w.front.x, k); this.z = lerp(this.o.z0, w.front.z, k); this.fixedY = lerp(w.floor, surfaceY(this.x, this.z), k); this.face(w.yaw - Math.PI / 2, 9);
    if (this.t > 0.6) { w.by = null; if (this.o.then) { const h = this.chooseHide(this.x, this.z); if (h) return this.set('flee', { h }); } this.set('sniff'); }
  }
}
