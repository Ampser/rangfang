// เครื่องมือกลาง: สุ่มแบบมี seed, noise, การหน่วงค่า และความสูงของพื้น
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash3 = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let fx = x - X, fy = y - Y, fz = z - Z;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(X, Y, Z), hash3(X + 1, Y, Z), fx), l(hash3(X, Y + 1, Z), hash3(X + 1, Y + 1, Z), fx), fy),
    l(l(hash3(X, Y, Z + 1), hash3(X + 1, Y, Z + 1), fx), l(hash3(X, Y + 1, Z + 1), hash3(X + 1, Y + 1, Z + 1), fx), fy), fz);
}
export const fbm = (x, y, z) => noise3(x, y, z) * 0.55 + noise3(x * 2.1, y * 2.1, z * 2.1) * 0.3 + noise3(x * 4.3, y * 4.3, z * 4.3) * 0.15;

// ผังสวน (หน่วยเดียวกันทั้งโลก แฮมสเตอร์ยาวราว 1.4)
export const MAP = {
  nest: { x: 3.0, z: 0.4, r: 1.5 },
  house: { x: 5.4, z: -6.2, ry: -0.28 },
  log: { x: -4.9, z: 4.7, ry: -0.62 },
  wheel: { x: 6.5, z: 4.3, ry: -0.34 },
  cup: { x: 3.7, z: 6.7 },
};

export const groundY = (x, z) =>
  0.1 * Math.sin(x * 0.45 + 1.3) * Math.cos(z * 0.38 + 0.4) + 0.045 * Math.sin(x * 0.9 - z * 0.7);

export function surfaceY(x, z) {
  const d = Math.hypot(x - MAP.nest.x, z - MAP.nest.z);
  let y = groundY(x, z);
  if (d < 2.1) y += 0.07 * ss(1.6, 1.2, d) + 0.3 * Math.exp(-Math.pow((d - 1.52) / 0.24, 2));
  return y;
}
