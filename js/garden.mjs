import * as THREE from 'three';
import { TAU, MAP, rng, lerp, ss, clamp, fbm, noise3, groundY, surfaceY } from './util.mjs';
import { shellGeometry, furMaterial } from './fur.mjs';
import { flakeGeometry } from './bits.mjs';

const C = (h) => new THREE.Color(h);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), O = new THREE.Object3D();

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function woodTex(a, b, planks, seed) {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(seed), A = C(a), B = C(b), pw = w / planks;
    for (let p = 0; p < planks; p++) {
      const k = A.clone().lerp(B, r() * 0.5); g.fillStyle = '#' + k.getHexString(); g.fillRect(p * pw, 0, pw, h);
      for (let i = 0; i < 34; i++) {
        const x = p * pw + r() * pw, l = r(); g.strokeStyle = `rgba(${l > 0.5 ? '255,236,200' : '88,48,20'},${0.05 + r() * 0.13})`; g.lineWidth = 0.6 + r() * 2.4; g.beginPath(); g.moveTo(x, 0);
        g.bezierCurveTo(x + (r() - 0.5) * 12, h * 0.33, x + (r() - 0.5) * 12, h * 0.66, x + (r() - 0.5) * 5, h); g.stroke();
      }
      if (r() > 0.45) { const x = (p + 0.3 + r() * 0.4) * pw, y = r() * h; for (let i = 5; i > 0; i--) { g.strokeStyle = `rgba(80,42,18,${0.16})`; g.lineWidth = 1.4; g.beginPath(); g.ellipse(x, y, i * 1.9, i * 3.2, 0, 0, TAU); g.stroke(); } }
      g.fillStyle = 'rgba(58,30,12,.6)'; g.fillRect(p * pw, 0, 2.6, h); g.fillStyle = 'rgba(255,240,210,.25)'; g.fillRect(p * pw + 3, 0, 1.6, h);
    }
  });
}
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.82, ...o });
function mesh(g, m, cast = true, recv = true) { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = recv; return o; }
function merge(list) {
  const p = [], n = [], u = [], c = [], idx = []; let b = 0;
  for (const g of list) {
    const a = g.attributes; p.push(...a.position.array); n.push(...a.normal.array); u.push(...(a.uv ? a.uv.array : new Array(a.position.count * 2).fill(0))); if (a.color) c.push(...a.color.array);
    const ix = g.index ? g.index.array : [...Array(a.position.count).keys()]; for (const i of ix) idx.push(i + b); b += a.position.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); if (c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); return g;
}

export const disturb = { uTap: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 99, 0)) }, uWind: { value: 0 } };

export async function createGarden(scene, q) {
  const r = rng(77), out = {}, hi = q.hi;
  const L = MAP.log, H = MAP.house, W = MAP.wheel, CP = MAP.cup, N = MAP.nest;
  CP.r0 = 0.82;

  // ───── ผ้าใบบันทึกเงาสัมผัสของของตกแต่งบนพื้น ─────
  const AO = 40, stones = [
    [-1.4, 5.0 - 7.9, 0.62], [-0.75, -3.35, 0.36], [8.3, 1.0, 0.72], [7.6, 1.75, 0.38], [-7.9, 1.9, 0.8], [-7.1, 2.6, 0.42], [0.35, 7.7, 0.55], [2.0, -7.4, 0.6], [-6.4, -4.6, 0.9],
  ];
  const aoTex = canvasTex(1024, 1024, (g, w) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); const s = w / AO;
    const blob = (x, z, rx, rz, a, k) => { g.save(); g.translate((x + AO / 2) * s, (z + AO / 2) * s); g.rotate(-a); g.scale(rx * s, rz * s); const gr = g.createRadialGradient(0, 0, 0.45, 0, 0, 1); gr.addColorStop(0, `rgba(70,38,18,${k})`); gr.addColorStop(1, 'rgba(70,38,18,0)'); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore(); };
    for (const [x, z, k] of stones) blob(x, z, k * 1.75, k * 1.55, 0, 0.75);
    blob(H.x, H.z, 2.3, 2.1, H.ry, 0.8); blob(L.x, L.z, 2.6, 1.35, L.ry, 0.8); blob(CP.x, CP.z, 1.2, 1.2, 0, 0.7); blob(W.x, W.z, 1.8, 1.1, W.ry, 0.55); blob(N.x, N.z, 2.45, 2.45, 0, 0.6);
  }, false);
  aoTex.wrapS = aoTex.wrapT = THREE.ClampToEdgeWrapping; aoTex.flipY = false;

  const MOSS = [[-1.5, -3.2, 1.15, 0.26, 1.5], [-7.7, 2.2, 1.5, 0.4, 1.2], [8.3, 1.5, 1.35, 0.3, 1.1], [0.2, 7.9, 1.2, 0.3, 1.5], [1.9, -7.4, 1.4, 0.35, 1.3], [7.9, -5.2, 1.2, 0.3, 1], [-6.6, -4.4, 2.0, 0.5, 1.3], [-7.4, 7.3, 1.0, 0.26, 1.2], [9.7, 6.5, 1.2, 0.35, 1], [5.6, 1.9, 0.5, 0.12, 1.4]];

  // ───── พื้นขี้เลื่อย ─────
  const cols = ['#fbf0da', '#f4e3c2', '#ecd4aa', '#e0c196', '#fdf6e8', '#d8b688'];
  const gt = canvasTex(1024, 1024, (g, w) => {
    g.fillStyle = '#dcc094'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 9500; i++) {
      const x = r() * w, y = r() * w, a = r() * TAU, l = 9 + r() * 22, t = 3 + r() * 7;
      for (const ox of [-w, 0, w]) for (const oy of [-w, 0, w]) {
        if (x + ox < -40 || x + ox > w + 40 || y + oy < -40 || y + oy > w + 40) continue;
        g.save(); g.translate(x + ox, y + oy); g.rotate(a); g.fillStyle = 'rgba(110,74,40,.2)'; g.beginPath(); g.ellipse(1.6, 2.6, l * 0.52, t * 0.6, 0, 0, TAU); g.fill();
        g.fillStyle = cols[i % 6]; g.beginPath(); g.moveTo(-l / 2, 0); g.quadraticCurveTo(0, -t, l / 2, -t * 0.2); g.quadraticCurveTo(0, t * 0.7, -l / 2, 0); g.fill(); g.restore();
      }
    }
  });
  gt.repeat.set(60 / 6.5, 60 / 6.5);
  const gg = new THREE.PlaneGeometry(60, 60, 170, 170); gg.rotateX(-Math.PI / 2); const gp = gg.attributes.position;
  for (let i = 0; i < gp.count; i++) gp.setY(i, surfaceY(gp.getX(i), gp.getZ(i))); gg.computeVertexNormals();
  const gm = new THREE.MeshLambertMaterial({ map: gt });
  out.blobs = { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 0.1, 0)) };
  gm.onBeforeCompile = (s) => {
    s.uniforms.uAO = { value: aoTex }; s.uniforms.uB = out.blobs;
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = position;');
    s.fragmentShader = 'varying vec3 vW; uniform sampler2D uAO; uniform vec4 uB[10];\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= texture2D(uAO, vW.xz / ${AO.toFixed(1)} + .5).rgb;
      float big = sin(vW.x*.7+sin(vW.z*.5)*1.4)*sin(vW.z*.6+.7); diffuseColor.rgb *= 1. + big*.07;
      float o = 1.; for (int i=0;i<10;i++){ vec2 e=(vW.xz-uB[i].xy)/uB[i].z; o *= 1.-uB[i].w*exp(-dot(e,e)*1.5); } diffuseColor.rgb *= mix(vec3(.42,.27,.17), vec3(1.), o);`);
  };
  scene.add(mesh(gg, gm, false, true));

  // เกล็ดขี้เลื่อยสามมิติ
  const nF = q.flakes, fm = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  fm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, disturb);
    s.vertexShader = 'uniform vec4 uTap[5];\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position; vec3 ic = instanceMatrix[3].xyz; vec3 push = vec3(0.);
      for (int i=0;i<5;i++){ vec2 d = ic.xz-uTap[i].xy; float q=length(d); float t=uTap[i].z-q*.09; float f=exp(-q*q*1.5)*uTap[i].w; if(t>0.&&t<9.){ float j=clamp(t/.55,0.,1.); push.y+=f*j*(1.-j)*2.6; push.xz+=normalize(d+.001)*f*.62*(1.-exp(-t*7.))*(1.-smoothstep(2.5,8.,t)); } }
      transformed *= 1. + clamp(length(push),0.,.5)*.2;`).replace('#include <project_vertex>', `
      vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0); mvPosition.xyz += push; mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`);
  };
  // แบ่งเป็นแปลงย่อย แปลงที่กล้องไม่เห็นจะไม่ถูกวาด
  const GX = 6, GZ = 6, plots = Array.from({ length: GX * GZ }, () => []); let k = 0, guard = 0;
  while (k < nF && guard++ < nF * 6) {
    const x = -11 + r() * 23.5, z = -11.5 + r() * 23; const dN = Math.hypot(x - N.x, z - N.z);
    if (dN < 1.75 || Math.hypot(x - CP.x, z - CP.z) < 0.7 || Math.hypot(x - H.x, z - H.z) < 1.1 || MOSS.some((m) => Math.hypot((x - m[0]) / m[4], z - m[1]) < m[2] * 0.72)) continue;
    const s = 0.1 + Math.pow(r(), 2.5) * 0.12; O.position.set(x, surfaceY(x, z) + 0.012 + r() * 0.03, z); O.rotation.set((r() - 0.5) * 1.1, r() * TAU, (r() - 0.5) * 1.1); O.scale.set(s, s, s); O.updateMatrix();
    plots[Math.min(GX - 1, Math.floor(((x + 11) / 23.5) * GX)) + GX * Math.min(GZ - 1, Math.floor(((z + 11.5) / 23) * GZ))].push([O.matrix.clone(), C(cols[(r() * 6) | 0]).multiplyScalar(0.92 + r() * 0.16)]); k++;
  }
  const fg = flakeGeometry();
  for (const pl of plots) if (pl.length) { const m = new THREE.InstancedMesh(fg, fm, pl.length); pl.forEach((e, i) => { m.setMatrixAt(i, e[0]); m.setColorAt(i, e[1]); }); m.receiveShadow = true; m.computeBoundingSphere(); m.boundingSphere.radius += 0.8; scene.add(m); }

  // ───── ฟาง ─────
  const strawG = new THREE.CylinderGeometry(1, 0.8, 1, 4, 3, true); strawG.rotateZ(Math.PI / 2); { const p = strawG.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 1 + 0), p.setZ(i, p.getZ(i)); }
  const strawM = new THREE.MeshLambertMaterial();
  strawM.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position; float bk = fract(instanceMatrix[3].x*7.3+instanceMatrix[3].z*3.1)-.5; transformed.y += (position.x*position.x*4.-.33)*bk*7.; transformed.z += position.x*position.x*bk*9.;'); };
  const sc = ['#f3d487', '#e6bb62', '#d9a64c', '#f8e3a8', '#c99642'].map(C), list = [];
  const straw = (x, y, z, yaw, tilt, len, rad, roll = 0) => { O.position.set(x, y, z); O.rotation.set(roll, yaw, tilt, 'YXZ'); O.scale.set(len, rad, rad); O.updateMatrix(); list.push([O.matrix.clone(), sc[(r() * 5) | 0].clone().multiplyScalar(0.85 + r() * 0.3)]); };
  for (let i = 0; i < (hi ? 1050 : 720); i++) {
    const a = r() * TAU, u = (r() + r() + r()) / 1.5 - 1, rr = 1.52 + u * 0.33, h = Math.sqrt(Math.max(0, 1 - u * u)) * 0.34 * Math.sqrt(r());
    straw(N.x + Math.cos(a) * rr, groundY(N.x, N.z) + 0.05 + h, N.z + Math.sin(a) * rr, -a + Math.PI / 2 + (r() - 0.5) * 0.75, (r() - 0.5) * 0.42, 0.75 + r() * 0.7, 0.013 + r() * 0.011);
  }
  for (let i = 0; i < (hi ? 420 : 260); i++) { const a = r() * TAU, rr = Math.sqrt(r()) * 1.35, x = N.x + Math.cos(a) * rr, z = N.z + Math.sin(a) * rr; straw(x, surfaceY(x, z) + 0.01 + r() * 0.04, z, r() * TAU, (r() - 0.5) * 0.16, 0.5 + r() * 0.7, 0.012 + r() * 0.008); }
  for (let i = 0; i < 210; i++) { const cl = i % 14, a = cl * 2.4, bx = Math.cos(a) * (3 + cl * 0.5) + 0.6, bz = Math.sin(a) * (2.8 + cl * 0.45) + 0.4; const x = bx + (r() - 0.5) * 2.4, z = bz + (r() - 0.5) * 2.4; if (Math.hypot(x - H.x, z - H.z) < 2.2 || Math.hypot(x - CP.x, z - CP.z) < 1.3 || Math.hypot(x - L.x, z - L.z) < 1.9) continue; straw(x, surfaceY(x, z) + 0.04 + r() * 0.03, z, a + (r() - 0.5) * 1.6, (r() - 0.5) * 0.12, 0.5 + r() * 0.8, 0.012 + r() * 0.008); }
  const nest = hi ? 1050 : 720;
  for (const [part, cast] of [[list.slice(0, nest), true], [list.slice(nest), false]]) { const m = new THREE.InstancedMesh(strawG, strawM, part.length); part.forEach((e, i) => { m.setMatrixAt(i, e[0]); m.setColorAt(i, e[1]); }); m.castShadow = cast; m.receiveShadow = true; scene.add(m); }

  // ───── ชื่อร้านปลูกด้วยมอส ─────
  try { await Promise.race([document.fonts.load('400 200px Itim', 'รังฟาง'), new Promise((s) => setTimeout(s, 3500))]); } catch (e) { /* ใช้ฟอนต์สำรอง */ }
  const tw = 1024, th = 560; let maskData;
  const mask = canvasTex(tw, th, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, tw, th); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 13; g.lineJoin = g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    let fs = 400; g.font = `400 ${fs}px Itim, "Leelawadee UI", Thonburi, sans-serif`; fs *= (tw * 0.88) / g.measureText('รังฟาง').width; g.font = `400 ${fs}px Itim, "Leelawadee UI", Thonburi, sans-serif`;
    g.fillText('รังฟาง', tw / 2, th * 0.74); g.strokeText('รังฟาง', tw / 2, th * 0.74);
    const im = g.getImageData(0, 0, tw, th), a = new Float32Array(tw * th), b = new Float32Array(tw * th); for (let i = 0; i < a.length; i++) a[i] = im.data[i * 4];
    const R = 7; for (let p = 0; p < 2; p++) {
      for (let y = 0; y < th; y++) { let s = 0; for (let x = -R; x < tw; x++) { s += (x + R < tw ? a[y * tw + x + R] : 0) - (x - R - 1 >= 0 ? a[y * tw + x - R - 1] : 0); if (x >= 0) b[y * tw + x] = s / (2 * R + 1); } }
      for (let x = 0; x < tw; x++) { let s = 0; for (let y = -R; y < th; y++) { s += (y + R < th ? b[(y + R) * tw + x] : 0) - (y - R - 1 >= 0 ? b[(y - R - 1) * tw + x] : 0); if (y >= 0) a[y * tw + x] = s / (2 * R + 1); } }
    }
    maskData = a; for (let i = 0; i < a.length; i++) im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = a[i]; g.putImageData(im, 0, 0);
  }, false);
  mask.wrapS = mask.wrapT = THREE.ClampToEdgeWrapping;
  const mossC = (x, y, z, c = new THREE.Color()) => { const n = fbm(x * 1.7, y * 1.7 + 5, z * 1.7), m = noise3(x * 6, y * 6, z * 6); return c.set('#66783f').lerp(C('#8f9760'), ss(0.35, 0.7, n)).lerp(C('#46572f'), ss(0.62, 0.85, m) * 0.6); };
  const TW = 6.6, TD = (TW * th) / tw * 1.22, sg = new THREE.PlaneGeometry(TW, TD, hi ? 130 : 96, hi ? 70 : 52); sg.rotateX(-Math.PI / 2);
  out.titleSize = [TW, TD];
  const title = new THREE.Mesh(sg, furMaterial({ freq: 0.72, root: 0.42, tip: 1.08, mask, rim: 0.6 })); title.receiveShadow = true;
  const tShadow = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x4a2c12, transparent: true, opacity: 0.5, alphaMap: mask, depthWrite: false })); tShadow.renderOrder = -1;
  out.placeTitle = (x, z) => {
    const p = sg.attributes.position, uv = sg.attributes.uv, n = p.count, c = new Float32Array(n * 3), f = new Float32Array(n), cb = new Float32Array(n * 3), col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const lx = p.getX(i), lz = p.getZ(i), m = maskData[Math.min(th - 1, Math.floor((1 - uv.getY(i)) * th)) * tw + Math.min(tw - 1, Math.floor(uv.getX(i) * tw))] / 255, d = ss(0.3, 1, m);
      p.setY(i, surfaceY(x + lx, z + lz) + 0.03 + d * 0.11); f[i] = 0.13; mossC(x + lx, 0, z + lz, col); c.set([col.r, col.g, col.b], i * 3); cb.set([noise3(lx * 3, 1, lz * 3) - 0.5, 0, noise3(lx * 3, 9, lz * 3) - 0.3], i * 3);
    }
    p.needsUpdate = true; sg.setAttribute('color', new THREE.BufferAttribute(c, 3)); sg.setAttribute('aFur', new THREE.BufferAttribute(f, 1)); sg.setAttribute('aComb', new THREE.BufferAttribute(cb, 3)); sg.computeVertexNormals();
    title.geometry = shellGeometry(sg, q.moss, 0); title.position.set(x, 0, z); title.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4.2); tShadow.position.set(x + 0.05, 0.0, z + 0.09);
  };
  scene.add(tShadow, title);

  // ───── เนินมอส ─────
  const mossGeo = [], disc = (x, z, R0, h, sx = 1, yf = surfaceY) => {
    const rings = hi ? 9 : 7, seg = hi ? 30 : 22, p = [], c = [], f = [], cb = [], id = [], uv = [], col = new THREE.Color();
    for (let i = 0; i <= rings; i++) for (let j = 0; j < seg; j++) {
      const t = i / rings, a = (j / seg) * TAU, rr = R0 * t * (0.72 + 0.5 * noise3(Math.cos(a) * 1.6 + x, Math.sin(a) * 1.6 + z, 3)), wx = x + Math.cos(a) * rr * sx, wz = z + Math.sin(a) * rr;
      p.push(wx, yf(wx, wz) + h * Math.pow(1 - t * t, 0.8) * (0.75 + 0.5 * noise3(wx * 2, 0, wz * 2)) - 0.01, wz); mossC(wx, 0, wz, col); c.push(col.r, col.g, col.b); f.push(0.15 * ss(1, 0.72, t)); cb.push(noise3(wx * 3, 1, wz * 3) - 0.5, 0, 0.1); uv.push(0, 0);
      if (i < rings) { const A = i * seg + j, B = i * seg + ((j + 1) % seg); id.push(A, B, A + seg, B, B + seg, A + seg); }
    }
    const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', p, 3], ['color', c, 3], ['aFur', f, 1], ['aComb', cb, 3], ['uv', uv, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); g.setIndex(id); g.computeVertexNormals(); mossGeo.push(g);
  };
  for (const [x, z, s, h, sx] of MOSS) disc(x, z, s, h, sx);
  const mossM = furMaterial({ freq: 0.72, root: 0.42, tip: 1.08, rim: 0.6 });
  for (const g of mossGeo) { const m = new THREE.Mesh(shellGeometry(g, q.moss, 0), mossM); g.computeBoundingSphere(); m.geometry.boundingSphere = g.boundingSphere.clone(); m.receiveShadow = true; scene.add(m); }

  const tick = () => new Promise((s) => setTimeout(s));
  await tick();
  // ───── ก้อนหิน ─────
  const sG = [];
  stones.forEach(([x, z, s], i) => {
    const g = new THREE.IcosahedronGeometry(1, 9), p = g.attributes.position, c = [], v = new THREE.Vector3(), a = C(['#8f877b', '#847c71', '#9a9182'][i % 3]), col = new THREE.Color(); const o = i * 7.3;
    const f = (u) => 1 + (noise3(u.x * 1.2 + o, u.y * 1.2, u.z * 1.2) - 0.5) * 0.55 + (noise3(u.x * 3.4 + o, u.y * 3.4, u.z * 3.4) - 0.5) * 0.12;
    const nn = [], t1 = V(), t2 = V();
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j).normalize(); const at = (u) => { const k = f(u); return V(u.x * k * s * 1.12, u.y * k * s * 0.72, u.z * k * s); };
      const P0 = at(v), e = 0.02; t1.set(-v.z, 0, v.x); if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0); t1.normalize(); t2.crossVectors(v, t1);
      const nrm = at(v.clone().addScaledVector(t1, e).normalize()).sub(P0).cross(at(v.clone().addScaledVector(t2, e).normalize()).sub(P0)).normalize(); if (nrm.dot(v) < 0) nrm.negate(); nn.push(nrm.x, nrm.y, nrm.z);
      const sp = noise3(P0.x * 22 + o, P0.y * 22, P0.z * 22); col.copy(a).multiplyScalar(0.82 + 0.3 * fbm(P0.x * 3 + o, P0.y * 3, P0.z * 3) + (sp > 0.76 ? 0.1 : sp < 0.2 ? -0.1 : 0)); col.lerp(C('#76824f'), ss(0.8, 1.1, nrm.y + (fbm(P0.x * 3, 2, P0.z * 3) - 0.5) * 1.2) * 0.6); c.push(col.r, col.g, col.b);
      p.setXYZ(j, P0.x + x, P0.y + surfaceY(x, z) + s * 0.25, P0.z + z);
    }
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); sG.push(g);
  });
  const spk = canvasTex(256, 256, (g, w) => { g.fillStyle = '#e8e4dc'; g.fillRect(0, 0, w, w); for (let i = 0; i < 2600; i++) { g.fillStyle = r() > 0.5 ? `rgba(60,48,38,${r() * 0.35})` : `rgba(255,252,244,${r() * 0.5})`; g.beginPath(); g.arc(r() * w, r() * w, 0.5 + r() * 1.9, 0, TAU); g.fill(); } }); spk.repeat.set(5, 3);
  for (const g of sG) scene.add(mesh(g, std({ map: spk, bumpMap: spk, bumpScale: 1.5, vertexColors: true, roughness: 0.9 })));

  // ───── ใบไม้: ใบร่วง ต้นเล็ก และพุ่มรอบขอบ ─────
  const leafG = (bend, fold) => {
    const g = new THREE.PlaneGeometry(1, 1, 4, 8), p = g.attributes.position, c = [];
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2, t = p.getY(i) + 0.5, w = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.85) * 0.26 + 0.008, a = t * bend;
      const x = u * w, y = (bend ? Math.sin(a) / bend : t), z = bend ? (1 - Math.cos(a)) / bend : 0; p.setXYZ(i, x, y, z - Math.abs(u) * w * fold + Math.sin(t * 22) * 0.006 * Math.abs(u));
      const vein = Math.abs(u) < 0.1 ? 1.25 : 1 - 0.12 * Math.abs(Math.sin((t - Math.abs(u) * 0.22) * 34)); const k = vein * (0.62 + 0.45 * t); c.push(k, k, k);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
  };
  const leafM = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true });
  leafM.onBeforeCompile = (s) => { s.uniforms.uWind = disturb.uWind; s.vertexShader = 'uniform float uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float wp = instanceMatrix[3].x*1.7+instanceMatrix[3].z; transformed.x += sin(uWind*1.1+wp)*.05*position.y*position.y; transformed.z += sin(uWind*.8+wp*1.6)*.06*position.y*position.y;'); };
  const plants = [], greens = ['#8a9a5c', '#6d8148', '#a3ae72', '#586e3e', '#b7bc82'];
  const rosette = (x, z, n, s, open, y = surfaceY(x, z)) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r() * 0.5; O.position.set(x + Math.sin(a) * s * 0.05, y - 0.02, z + Math.cos(a) * s * 0.05); O.rotation.set(open + (r() - 0.5) * 0.4, a, (r() - 0.5) * 0.3, 'YXZ'); O.scale.setScalar(s * (0.7 + r() * 0.5)); O.updateMatrix(); plants.push([O.matrix.clone(), C(greens[(r() * 5) | 0]).multiplyScalar(0.8 + r() * 0.35)]); } };
  for (const [x, z, n, s] of [[-2.35, -3.0, 7, 0.75], [-7.4, 3.3, 8, 0.85], [7.4, 0.9, 7, 0.8], [1.15, 7.8, 8, 0.8], [3.0, -7.7, 8, 0.95], [7.6, -6.6, 8, 1.1], [-7.6, 7.0, 7, 0.8], [9.6, 6.4, 7, 0.8]]) rosette(x, z, n, s, 0.5);
  const inner = plants.length;
  for (let i = 0; i < 34; i++) { const a = (i / 34) * TAU + r() * 0.12, x = 0.6 + Math.cos(a) * (10.8 + r() * 1.8), z = 0 + Math.sin(a) * (10.9 + r() * 1.6); if (z > 3) { rosette(x * 1.16, z + 1.6, 6, 1.2 + r() * 0.5, 0.75); continue; } rosette(x, z, 8, 2.2 + r() * 1.7, 0.4); }
  for (let i = 0; i < 30; i++) { const a = r() * TAU, d = 14 + r() * 5; rosette(Math.cos(a) * d, Math.sin(a) * d, 7, 3 + r() * 2, 0.45); }
  const inst = (g, m, l, cast) => { const o = new THREE.InstancedMesh(g, m, l.length); l.forEach((e, i) => { o.setMatrixAt(i, e[0]); o.setColorAt(i, e[1]); }); o.castShadow = cast; o.receiveShadow = true; o.computeBoundingSphere(); o.boundingSphere.radius += 0.5; scene.add(o); return o; };
  const pg = leafG(0.95, 0.35); inst(pg, leafM, plants.slice(0, inner), true); const rim = plants.slice(inner); for (const qx of [-1, 1]) for (const qz of [-1, 1]) inst(pg.clone(), leafM, rim.filter(([m]) => (m.elements[12] >= 0 ? 1 : -1) === qx && (m.elements[14] >= 0 ? 1 : -1) === qz), false);
  const fallen = [], fc = ['#c98a3c', '#b56a2e', '#d9a94f', '#94853c', '#a8582c'];
  for (let i = 0; i < 46; i++) { const a = i * 2.399, d = 2.4 + Math.sqrt(i / 46) * 7.4, x = 0.6 + Math.cos(a) * d, z = 0.3 + Math.sin(a) * d; if (Math.hypot(x - N.x, z - N.z) < 2.1 || (Math.abs(x + 2.8) < 3.3 && Math.abs(z - 0.9) < 2)) continue; O.position.set(x, surfaceY(x, z) + 0.05, z); O.rotation.set(Math.PI / 2 - 0.06 - r() * 0.1, r() * TAU, (r() - 0.5) * 0.4, 'YXZ'); O.scale.setScalar(0.55 + r() * 0.4); O.updateMatrix(); fallen.push([O.matrix.clone(), C(fc[(r() * 5) | 0]).multiplyScalar(1.05)]); }
  inst(leafG(0.4, 0.14), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true }), fallen, true);

  // ───── บ้านไม้ ─────
  const house = new THREE.Group(); house.position.set(H.x, groundY(H.x, H.z) - 0.04, H.z); house.rotation.y = H.ry; scene.add(house);
  const hw = 1.32, hd = 1.2, wh = 1.2, rise = 1.12, wood = woodTex('#e0b27a', '#c48a52', 7, 3), woodM = std({ map: wood }), darkM = std({ map: woodTex('#a8703f', '#8a5630', 4, 9) });
  wood.repeat.set(1 / 2.6, 1 / 2.6);
  const face = new THREE.Shape(); face.moveTo(-hw, 0); face.lineTo(hw, 0); face.lineTo(hw, wh); face.lineTo(0, wh + rise); face.lineTo(-hw, wh); face.closePath();
  const back = new THREE.ExtrudeGeometry(face, { depth: 0.1, bevelEnabled: false }); const dw = 0.56, dh = 0.62;
  const door = new THREE.Path(); door.moveTo(-dw, 0.02); door.lineTo(-dw, dh); door.absarc(0, dh, dw, Math.PI, 0, true); door.lineTo(dw, 0.02); door.closePath(); const win = new THREE.Path(); win.absarc(0, 1.7, 0.17, 0, TAU, false); face.holes.push(door, win);
  const front = mesh(new THREE.ExtrudeGeometry(face, { depth: 0.1, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 20 }), woodM); front.position.z = hd - 0.1; const bk = mesh(back, woodM); bk.position.z = -hd; house.add(front, bk);
  for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.1, wh, hd * 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.4, uv.getY(i) * 1.2); const m = mesh(g, woodM); m.position.set(s * (hw - 0.05), wh / 2, 0); house.add(m); }
  
  const arch = new THREE.Shape(); arch.moveTo(-dw - 0.1, 0); arch.lineTo(-dw - 0.1, dh); arch.absarc(0, dh, dw + 0.1, Math.PI, 0, true); arch.lineTo(dw + 0.1, 0); arch.lineTo(dw, 0); arch.lineTo(dw, dh); arch.absarc(0, dh, dw, 0, Math.PI, false); arch.lineTo(-dw, 0); arch.closePath();
  const am = mesh(new THREE.ExtrudeGeometry(arch, { depth: 0.09, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 20 }), std({ color: '#8f5a32' })); am.position.z = hd; house.add(am);
  const wr = mesh(new THREE.TorusGeometry(0.18, 0.035, 10, 30), std({ color: '#8f5a32' })); wr.position.set(0, 1.7, hd + 0.03); house.add(wr);
  out.glow = new THREE.MeshBasicMaterial({ color: 0x000000 }); const pane = new THREE.Mesh(new THREE.CircleGeometry(0.18, 24), out.glow); pane.position.set(0, 1.7, hd - 0.05); house.add(pane);
  out.inner = new THREE.MeshBasicMaterial({ color: 0x1a0d06 }); const fl = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 - 0.1, 0.05, hd * 2 - 0.12), out.inner); fl.position.y = 0.09; house.add(fl); const inn = new THREE.Mesh(new THREE.PlaneGeometry(hw * 1.9, wh * 1.3), out.inner); inn.position.set(0, wh * 0.6, -hd * 0.55); house.add(inn);
  const sl = Math.hypot(hw + 0.22, (rise * (hw + 0.22)) / hw), an = Math.atan2(rise, hw), sh = [], shC = ['#a9643a', '#bb7746', '#94552f', '#c98a55', '#86502f'];
  for (const s of [-1, 1]) {
    const slab = mesh(new THREE.BoxGeometry(sl, 0.06, hd * 2 + 0.34), darkM); slab.position.set(s * (hw + 0.22) / 2, wh + rise - (rise * (hw + 0.22)) / hw / 2 + 0.05, 0); slab.rotation.z = -s * an; house.add(slab);
    for (let a = 0; a < 7; a++) for (let b = 0; b < 9; b++) { const t = ((a + 0.55) / 7) * sl, y = wh + rise - Math.sin(an) * t, x = s * Math.cos(an) * t; O.position.set(x + s * Math.sin(an) * 0.11, y + Math.cos(an) * 0.11 + 0.02, -hd - 0.12 + ((b + (a % 2 ? 0.75 : 0.25)) / 9) * (hd * 2 + 0.2)); O.rotation.set((r() - 0.5) * 0.05, (r() - 0.5) * 0.06, -s * (an - 0.13), 'XYZ'); O.scale.set(0.36, 0.045, 0.27 + r() * 0.035); O.updateMatrix(); sh.push([O.matrix.clone(), C(shC[(r() * 5) | 0]).multiplyScalar(0.95 + r() * 0.3)]); }
  }
  const box = new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1); const rb = new THREE.BoxGeometry(1, 1, 1, 3, 1, 4); { const p = rb.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) > 0.4) p.setX(i, 0.5 - Math.pow(Math.abs(p.getZ(i)) * 2, 2.5) * 0.18); rb.computeVertexNormals(); }
  // แผ่นมุงหลังคาฝั่งซ้ายต้องกลับด้านให้ปลายมนชี้ลง
  sh.forEach((e, i) => { if (i < 63) e[0].multiply(M.makeRotationY(Math.PI)); });
  const shm = new THREE.InstancedMesh(rb, std({ roughness: 0.9 }), sh.length); sh.forEach((e, i) => { shm.setMatrixAt(i, e[0]); shm.setColorAt(i, e[1]); }); shm.castShadow = shm.receiveShadow = true; house.add(shm);
  const ridge = mesh(new THREE.CylinderGeometry(0.085, 0.085, hd * 2 + 0.44, 12), darkM); ridge.rotation.x = Math.PI / 2; ridge.position.y = wh + rise + 0.14; house.add(ridge);
  const step = mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.07, 28, 1, false, -Math.PI / 2, Math.PI), std({ color: '#b98a5a' })); step.position.set(0, 0.03, hd + 0.02); house.add(step);

  // ───── อุโมงค์ขอนไม้ ─────
  const log = new THREE.Group(); const Lr = 0.84, Li = 0.69, Ll = 3.3; log.position.set(L.x, groundY(L.x, L.z) + Li - 0.06, L.z); log.rotation.y = L.ry; scene.add(log);
  const tube = (rad, inner) => {
    const seg = hi ? 84 : 60, ln = hi ? 44 : 30, p = [], c = [], id = [], uv = [], col = new THREE.Color();
    for (let i = 0; i <= ln; i++) for (let j = 0; j <= seg; j++) {
      const a = ((j % seg) / seg) * TAU, x = (i / ln - 0.5) * Ll, nx = Math.cos(a), ny = Math.sin(a), rg = noise3(nx * 9 + 4, ny * 9, x * 1.5), rg2 = noise3(nx * 22, ny * 22 + 7, x * 3.4);
      const rr = inner ? rad : rad + (rg - 0.5) * 0.12 + (rg2 - 0.5) * 0.05 + 0.03 * Math.sin(x * 2); p.push(x + (inner ? 0 : (i === 0 || i === ln ? (noise3(nx * 3, ny * 3, i) - 0.5) * 0.0 : 0)), ny * rr, nx * rr); uv.push(j / seg * 4, i / ln * 1.6);
      if (inner) col.set('#7a4c2a').multiplyScalar(0.55 + rg * 0.5); else { col.set('#7d5636').lerp(C('#b98d5f'), ss(0.35, 0.75, rg)).multiplyScalar(0.7 + rg2 * 0.6); col.lerp(C('#6b7a42').multiplyScalar(0.8 + rg2 * 0.5), ss(0.75, 1.05, ny + (fbm(x * 2.2, nx * 2.5, 3) - 0.5) * 1.9) * 0.8); } c.push(col.r, col.g, col.b);
      if (i < ln && j < seg) { const A = i * (seg + 1) + j, B = A + 1, D = A + seg + 1; inner ? id.push(A, D, B, B, D, D + 1) : id.push(A, B, D, B, D + 1, D); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); return g;
  };
  const bark = canvasTex(512, 512, (g, w) => { g.fillStyle = '#e4d6c6'; g.fillRect(0, 0, w, w); for (let i = 0; i < 520; i++) { const x = r() * w, y = r() * w, l = 40 + r() * 170, d = r() > 0.4; g.strokeStyle = d ? `rgba(58,34,18,${0.12 + r() * 0.4})` : `rgba(255,246,228,${0.1 + r() * 0.3})`; g.lineWidth = 1 + r() * (d ? 5 : 3); for (const oy of [-w, 0, w]) { g.beginPath(); g.moveTo(x, y + oy); g.quadraticCurveTo(x + (r() - 0.5) * 16, y + oy + l / 2, x + (r() - 0.5) * 9, y + oy + l); g.stroke(); } } });
  log.add(mesh(tube(Lr, false), std({ map: bark, bumpMap: bark, bumpScale: 3, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })), mesh(tube(Li, true), std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), false));
  const ringT = canvasTex(256, 256, (g, w) => { g.fillStyle = '#e3bd88'; g.fillRect(0, 0, w, w); for (let i = 4; i < 128; i += 3 + r() * 3) { g.strokeStyle = `rgba(130,78,38,${0.25 + r() * 0.35})`; g.lineWidth = 0.8 + r() * 1.4; g.beginPath(); for (let a = 0; a <= 60; a++) { const t = (a / 60) * TAU, q = i + noise3(Math.cos(t) * 2, Math.sin(t) * 2, i * 0.03) * 8; g.lineTo(w / 2 + Math.cos(t) * q, w / 2 + Math.sin(t) * q); } g.stroke(); } });
  for (const s of [-1, 1]) { const m = mesh(new THREE.RingGeometry(Li - 0.01, Lr + 0.015, 60, 2), std({ map: ringT, side: THREE.DoubleSide })); m.rotation.y = (s * Math.PI) / 2; m.position.x = s * Ll * 0.5; log.add(m); }

  // ───── วงล้อ ─────
  const wg = new THREE.Group(), WR = 1.22, wd = 0.86; wg.position.set(W.x, groundY(W.x, W.z), W.z); wg.rotation.y = W.ry; scene.add(wg);
  const rotor = (out.rotor = new THREE.Group()); rotor.position.y = WR + 0.16; wg.add(rotor); const lw = std({ map: woodTex('#eac592', '#d8a869', 1, 14), roughness: 0.7 }), lw2 = std({ color: '#c08a55', roughness: 0.7 });
  const slats = 34, sm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.035, wd), lw, slats); for (let i = 0; i < slats; i++) { const a = (i / slats) * TAU; O.position.set(Math.cos(a) * WR, Math.sin(a) * WR, 0); O.rotation.set(0, 0, a + Math.PI / 2); O.scale.setScalar(1); O.updateMatrix(); sm.setMatrixAt(i, O.matrix); } sm.castShadow = sm.receiveShadow = true; rotor.add(sm);
  for (const z of [-wd / 2, wd / 2]) { const t = mesh(new THREE.TorusGeometry(WR + 0.03, 0.045, 10, 72), lw2); t.position.z = z; rotor.add(t); }
  for (let i = 0; i < 3; i++) { const b = mesh(new THREE.BoxGeometry(WR * 2, 0.11, 0.05), lw); b.position.z = -wd / 2; b.rotation.z = (i / 3) * Math.PI; rotor.add(b); }
  const hub = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.2, 24), lw2); hub.rotation.x = Math.PI / 2; hub.position.z = -wd / 2 - 0.02; rotor.add(hub);
  for (const s of [-1, 1]) { const l = mesh(new THREE.BoxGeometry(0.12, 1.75, 0.09), lw2); l.position.set(s * 0.5, 0.74, -wd / 2 - 0.16); l.rotation.z = s * 0.62; wg.add(l); }
  const ft = mesh(new THREE.BoxGeometry(2.3, 0.1, 0.34), lw2); ft.position.set(0, 0.05, -wd / 2 - 0.12); wg.add(ft); const ft2 = mesh(new THREE.BoxGeometry(0.22, 0.08, 1.2), lw2); ft2.position.set(0, 0.04, 0); wg.add(ft2);

  // ───── ถ้วยน้ำเซรามิก ─────
  const prof = [[0, 0.03], [0.4, 0.03], [0.44, 0], [0.5, 0], [0.52, 0.06], [0.68, 0.16], [0.79, 0.32], [0.83, 0.47], [0.815, 0.5], [0.785, 0.48], [0.74, 0.33], [0.62, 0.19], [0.4, 0.12], [0, 0.1]].map((p) => new THREE.Vector2(...p));
  const cv = new THREE.SplineCurve(prof).getPoints(70); const cg = new THREE.LatheGeometry(cv, 72), cc = [], gpz = cg.attributes.position;
  for (let i = 0; i < gpz.count; i++) { const y = gpz.getY(i), x = gpz.getX(i), z = gpz.getZ(i); const c = C('#a8b39c').lerp(C('#d9d9c4'), ss(0.2, 0.46, y)).lerp(C('#b98f62'), ss(0.475, 0.5, y) * 0.75); c.multiplyScalar(0.94 + 0.1 * noise3(x * 9, y * 9, z * 9)); c.lerp(C('#c9a077'), ss(0.05, 0.02, y)); cc.push(c.r, c.g, c.b); }
  cg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); const cup = mesh(cg, std({ vertexColors: true, roughness: 0.16, side: THREE.DoubleSide })); cup.position.set(CP.x, groundY(CP.x, CP.z), CP.z); scene.add(cup);
  out.waterU = { t: { value: 0 }, lap: { value: 0 } }; const wm = std({ color: '#8b988a', roughness: 0.04, transparent: true, opacity: 0.5 });
  wm.onBeforeCompile = (s) => { s.uniforms.wt = out.waterU.t; s.uniforms.wl = out.waterU.lap; s.vertexShader = 'varying vec2 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position.xy;'); s.fragmentShader = 'varying vec2 vP; uniform float wt,wl;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', 'float wr=length(vP); vec2 wn=normalize(vP+.0001)*sin(wr*46.-wt*8.)*(.015+.11*wl)+vec2(sin(vP.y*13.+wt*1.3),cos(vP.x*11.-wt))*.025; normal=normalize(normal+vec3(wn,0.));'); };
  const water = mesh(new THREE.CircleGeometry(0.775, 48), wm, false); water.rotation.x = -Math.PI / 2; water.position.set(CP.x, cup.position.y + 0.42, CP.z); scene.add(water);

  // ───── โคมไฟ ─────
  out.lamps = []; const paper = canvasTex(256, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d98b45'); gr.addColorStop(0.5, '#fff0cc'); gr.addColorStop(1, '#e59a50'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(120,60,20,.4)'; g.lineWidth = 1.6; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(0, (i + 0.5) * h / 9); g.lineTo(w, (i + 0.5) * h / 9); g.stroke(); } });
  const lampM = std({ map: paper, emissive: '#ffb055', emissiveMap: paper, emissiveIntensity: 0, roughness: 0.7 }); out.lampM = lampM; const bam = std({ color: '#8d6a3c', roughness: 0.7 });
  const lamp = (x, z, a, h) => {
    const g = new THREE.Group(); g.position.set(x, groundY(x, z), z); g.rotation.y = a; scene.add(g);
    const c = new THREE.CatmullRomCurve3([V(0, -0.1, 0), V(-0.05, h * 0.5, 0), V(0.05, h * 0.92, 0), V(0.38, h * 1.06, 0), V(0.72, h * 0.96, 0)]); g.add(mesh(new THREE.TubeGeometry(c, 30, 0.036, 8), bam));
    const sw = new THREE.Group(); sw.position.set(0.72, h * 0.96, 0); g.add(sw); const st = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 5), bam, false); st.position.y = -0.12; const s = mesh(new THREE.SphereGeometry(0.29, 32, 20), lampM, false, false); s.scale.y = 0.86; s.position.y = -0.46;
    for (const y of [-0.215, -0.705]) { const k = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.045, 20), bam, false); k.position.y = y; sw.add(k); } sw.add(st, s);
    const p = new THREE.PointLight('#ffab5e', 0, 9, 1.8); p.position.y = -0.62; sw.add(p); out.lamps.push({ sw, p, k: r() * 9 });
  };
  lamp(2.55, -5.1, 0.3, 1.95); lamp(8.75, 3.4, 2.7, 2.2); lamp(-1.2, 7.4, 0.3, 1.75);

  // ───── ข้อมูลให้แฮมสเตอร์ใช้เดินและหลบ ─────
  const w2 = (o, a, x, z) => ({ x: o.x + Math.cos(a) * x + Math.sin(a) * z, z: o.z - Math.sin(a) * x + Math.cos(a) * z });
  out.obstacles = stones.map(([x, z, s]) => ({ x, z, r: s * 1.05 })); out.obstacles.push({ x: H.x, z: H.z, r: 1.55 }, { x: CP.x, z: CP.z, r: 0.85 }, { ...w2(W, W.ry, 0, -0.3), r: 1.05 }, { x: N.x, z: N.z, r: 1.45 });
  for (const s of [-1.15, 0, 1.15]) out.obstacles.push({ ...w2(L, L.ry, s, 0), r: 0.82 });
  const hd2 = (o, a, m, i, p, yaw, cap) => ({ mouth: w2(o, a, ...m), inside: w2(o, a, ...i), peek: w2(o, a, ...p), out: yaw, cap });
  out.home = hd2(H, H.ry, [0, hd + 0.85], [0, 0.1], [0, hd - 0.18], H.ry, 9);
  out.logEnds = [hd2(L, L.ry, [Ll / 2 + 0.75, 0], [0.75, 0], [Ll / 2 - 0.12, 0], L.ry + Math.PI / 2, 2), hd2(L, L.ry, [-Ll / 2 - 0.75, 0], [-0.75, 0], [-Ll / 2 + 0.12, 0], L.ry - Math.PI / 2, 2)];
  const sh2 = (i, s) => { const [x, z, R0] = stones[i]; return { mouth: { x: x + s * (R0 + 0.65), z: z - 0.1 }, inside: { x: x + s * 0.1, z: z - R0 - 0.5 }, peek: { x: x + s * (R0 * 0.75 + 0.1), z: z - R0 - 0.28 }, out: 0, cap: 1 }; };
  out.hides = [out.home, ...out.logEnds, sh2(0, -1), sh2(0, 1), sh2(2, -1), sh2(4, 1), sh2(6, 1), sh2(6, -1)];
  out.wheel = { c: w2(W, W.ry, 0, 0), front: w2(W, W.ry, 0, 1.35), yaw: W.ry + Math.PI / 2, floor: wg.position.y + 0.19, v: 0, by: null, R: WR };
  out.cup = { lap: 0, l: 0 };
  out.lit = true;
  out.update = (t, dt, e) => {
    if (!out.warming) out.lit = e.lamp > 0.004; // กลางวันไม่ต้องคิดแสงโคม
    disturb.uWind.value = t; for (const v of disturb.uTap.value) v.z += dt; out.waterU.t.value = t; out.cup.l = lerp(out.cup.l, out.cup.lap, 1 - Math.exp(-4 * dt)); out.cup.lap = 0; out.waterU.lap.value = out.cup.l;
    const w = out.wheel; if (!w.by || w.by.state !== 'wheel') w.v *= Math.exp(-1.1 * dt); rotor.rotation.z -= (w.v / WR) * dt;
    lampM.emissiveIntensity = e.lamp * 2.1; out.glow.color.setRGB(1.9, 0.95, 0.36).multiplyScalar(e.lamp).add(C('#2a170b')); out.inner.color.setRGB(0.75, 0.33, 0.1).multiplyScalar(e.lamp).add(C('#1c0f07'));
    for (const l of out.lamps) { l.p.intensity = e.lamp * 8.5 * (0.94 + 0.06 * Math.sin(t * 7 + l.k) * Math.sin(t * 3.1 + l.k)); l.p.visible = out.lit; l.sw.rotation.z = Math.sin(t * 0.9 + l.k) * 0.06; l.sw.rotation.x = Math.sin(t * 0.7 + l.k * 2) * 0.05; }
  };
  return out;
}
