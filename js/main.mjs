import * as THREE from 'three';
import { clamp, lerp, ss, damp } from './util.mjs';
import { initFurTexture, furUniforms } from './fur.mjs';
import { Sky } from './sky.mjs';
import { Post } from './post.mjs';
import { Chips, Seeds } from './bits.mjs';
import { createGarden, disturb } from './garden.mjs';
import { HAMSTERS } from './hamster.mjs';
import { Hamster } from './brain.mjs';
import { initUI, ui } from './ui.mjs';

const $ = (s) => document.querySelector(s);
const canvas = $('#garden');
const small = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const debug = new URLSearchParams(location.search).has('debug');
const q = small
  ? { hi: false, shells: 14, moss: 11, flakes: 6500, shadow: 1536, msaa: 4, dpr: 1.6 }
  : { hi: true, shells: 16, moss: 9, flakes: 10000, shadow: 2048, msaa: 4, dpr: 1.5 };

initUI();
start().catch((e) => { console.error(e); document.body.classList.add('ready', 'nogl'); });

// กล้อง: แต่ละช่วงของหน้าคือมุมหนึ่งของสวนเดียวกัน
// w = ความกว้างของสวนที่อยากให้เห็น ณ จุดโฟกัส, st = ลานที่แฮมสเตอร์ชอบมาเดิน [x, z, rx, rz]
const WIDE = [
  { x: 0.15, z: 0.75, w: 13.6, el: 0.93, az: 0.0, hour: 6.5, st: [1.3, 3.5, 2.5, 0.7] },
  { x: -2.1, z: 5.0, w: 10.2, el: 0.8, az: -0.1, hour: 9.4, st: [-3.7, 6.8, 1.3, 0.7] },
  { x: 3.3, z: 5.0, w: 11.4, el: 0.82, az: 0.08, hour: 11, st: [5.1, 6.8, 2.7, 1.1] },
  { x: 3.7, z: 4.7, w: 10.4, el: 0.78, az: 0.14, hour: 19.2, st: [4.9, 6.4, 2.8, 1.3] },
  { x: 2.7, z: -4.5, w: 11.4, el: 0.76, az: -0.06, hour: 21.6, st: [4.4, -3.0, 2.6, 1.0] },
];
const TALL = [
  { x: 2.75, z: 1.3, w: 6.5, el: 0.95, az: 0.0, hour: 6.5, st: [2.9, 3.0, 1.7, 0.5] },
  { x: -4.0, z: 7.4, w: 5.6, el: 0.86, az: -0.1, hour: 9.4, st: [-4.1, 7.0, 1.6, 0.6] },
  { x: 5.4, z: 7.5, w: 5.9, el: 0.86, az: 0.06, hour: 11, st: [5.6, 6.1, 1.6, 0.6] },
  { x: 5.7, z: 7.5, w: 5.9, el: 0.84, az: 0.1, hour: 19.2, st: [5.8, 6.1, 1.7, 0.7] },
  { x: 4.6, z: -1.9, w: 6.4, el: 0.82, az: -0.08, hour: 21.6, st: [4.6, -3.4, 2.0, 0.8] },
];

async function start() {
 
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.info.autoReset = false;
  initFurTexture();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 2, 60);
  const sky = new Sky(scene, renderer, q), post = new Post(renderer, q);
  const garden = await createGarden(scene, q), chips = new Chips(scene, 150), seeds = new Seeds(scene, chips, garden.obstacles);
  const world = {
    scene, chips, seeds, hams: [], hour: 6.5, stage: { x: 0, z: 2, rx: 3, rz: 1.4 }, feedAt: { x: 0, z: 0 }, camYaw: 0,
    obstacles: garden.obstacles, hides: garden.hides, home: garden.home, logEnds: garden.logEnds, wheel: garden.wheel, cup: garden.cup,
  };
  HAMSTERS.forEach((s, i) => world.hams.push(new Hamster(s, i, world, q.hi, q.shells)));

 
  let keys = WIDE, tall = null, anchors = [], W = 1, H = 1, scale = 1, height = 1, focusD = 14;
  const cur = { k: 0 }, view = { d: 14 };

  function setRes() {
    const p = Math.min(devicePixelRatio || 1, q.dpr) * scale, w = Math.round(W * p), h = Math.round(H * p);
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.size(w, h); height = h;
  }
  function layout() {
    W = innerWidth; H = canvas.clientHeight || innerHeight; camera.aspect = W / H;
    const t = W / H < 1;
    if (t !== tall) {
      tall = t; keys = t ? TALL : WIDE;
      if (t) garden.placeTitle(2.85, -2.75); else garden.placeTitle(-2.95, 0.55);
    }
    camera.fov = t ? 34 : 30; camera.updateProjectionMatrix(); setRes();
    const vh = innerHeight, box = (s) => { const r = $(`[data-sec=${s}]`).getBoundingClientRect(); return [r.top + scrollY, r.height]; };
    const [a, ah] = box('story'), [b, bh] = box('tea'), end = document.documentElement.scrollHeight - vh;
    const sc = $('[data-sec=story] .copy').getBoundingClientRect().bottom + scrollY;
    anchors = [0, t ? sc - vh + 118 : a + ah / 2 - vh / 2, b, b + bh - vh, Math.max(end, b + bh - vh + 1)];
  }
  function scrollK() {
    const s = clamp(scrollY, 0, anchors[4]);
    let i = 0; while (i < 3 && s > anchors[i + 1]) i++;
    return i + clamp((s - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]));
  }
  layout(); addEventListener('resize', layout); document.fonts?.ready.then(layout);
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  if (!calm) addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mouse.x = e.clientX / W - 0.5; mouse.y = e.clientY / H - 0.5; } });

  function updateCam(dt, snap) {
    const tgt = scrollK(); cur.k = snap ? tgt : damp(cur.k, tgt, 4.2, dt);
    const i = Math.min(3, Math.floor(cur.k)), f = cur.k - i, e = ss(0.04, 0.96, f), a = keys[i], b = keys[i + 1], m = (k) => lerp(a[k], b[k], e);
    world.hour = lerp(a.hour, b.hour, f);
    mouse.sx = damp(mouse.sx, mouse.x, 2.5, dt); mouse.sy = damp(mouse.sy, mouse.y, 2.5, dt);
    const th = Math.tan((camera.fov * Math.PI) / 360);
    let d = m('w') / (2 * th * camera.aspect);
    // จอกว้างมากไม่ซูมจนล้น แท็บเล็ตไม่ใกล้เกิน
    if (!tall) d = clamp(d, m('w') / (2 * th * 2), m('w') / (2 * th * 1.35)); else d = Math.min(d, m('w') / (2 * th * 0.44));
    view.d = d;
    const el = (debug && window.garden?.cam?.el) || m('el') + mouse.sy * 0.035, az = m('az') - mouse.sx * 0.07; world.camYaw = az;
    const dbg = debug && window.garden?.cam, y = 0.25; let x = m('x'), z = m('z');
    if (dbg) { x = dbg.x; z = dbg.z; view.d = d = dbg.d; }
    camera.position.set(x + Math.sin(az) * Math.cos(el) * d, y + Math.sin(el) * d, z + Math.cos(az) * Math.cos(el) * d);
    camera.lookAt(x, y, z); camera.updateMatrixWorld();
    scene.fog.near = d + 5; scene.fog.far = d + 24; focusD = d + (tall ? 0.8 : 0);
    if (dbg) focusD = d;
    const st = keys[Math.round(cur.k)].st; world.stage.x = st[0]; world.stage.z = st[1]; world.stage.rx = st[2]; world.stage.rz = st[3];
  }
  updateCam(0, true);
  for (const h of world.hams) if (h.awakeWanted) h.spawnAwake();

  // ───── แตะพื้น / แตะตัว / ให้อาหาร ─────
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08), v2 = new THREE.Vector2(), hit = new THREE.Vector3(), pv = new THREE.Vector3();
  let tapI = 0, tagH = null, tagT = 0;
  const screen = (h, up = 0.35) => { pv.set(h.x, h.y + up * h.spec.scale, h.z).project(camera); return [(pv.x * 0.5 + 0.5) * W, (0.5 - pv.y * 0.5) * H]; };
  function tap(cx, cy) {
    let best = null, bd = 1e9;
    const unit = H / (2 * Math.tan((camera.fov * Math.PI) / 360) * view.d);
    for (const h of world.hams) {
      if (['hidden', 'house', 'flee'].includes(h.state)) continue;
      const [x, y] = screen(h, 0.28), d = Math.hypot(x - cx, y - cy);
      if (d < Math.max(24, unit * 0.42 * h.spec.scale) && d < bd) { bd = d; best = h; }
    }
    if (best) { best.greet(); tagH = best; tagT = 3.2; $('#tag b').textContent = best.spec.name; $('#tag span').textContent = best.spec.trait; return best; }
    v2.set((cx / W) * 2 - 1, 1 - (cy / H) * 2); ray.setFromCamera(v2, camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    disturb.uTap.value[tapI++ % 5].set(hit.x, hit.z, 0, 1); chips.burst(hit.x, hit.z, 44, 1.15);
    for (const h of world.hams) h.scare(hit.x, hit.z);
    return hit.clone();
  }
  addEventListener('click', (e) => {
    if (e.target.closest('a,button,input,select,label,dialog') || $('dialog[open]') || String(getSelection())) return;
    tap(e.clientX, e.clientY);
  });
  function feed() {
    const s = world.stage; world.feedAt = { x: s.x, z: s.z };
    if (seeds.drop(s.x, s.z, 15)) for (const h of world.hams) h.feedCall(s.x, s.z);
  }
  $('#feed').addEventListener('click', feed);

  // ───── วนภาพ ─────
  let last = 0, time = 0, acc = 0, frames = 0, warm = 0, uiT = 0, good = 0, raises = 0, tick = 0;
  function step(dt, snap) {
    time += dt; furUniforms.uTime.value = time; updateCam(dt, snap); sky.set(world.hour);
    for (const h of world.hams) h.update(dt, time);
    seeds.update(dt); chips.update(dt); garden.update(time, dt, sky.env);
    world.hams.forEach((h, i) => garden.blobs.value[i].set(h.x, h.z, 0.42 * h.spec.scale, 0.62 * clamp(1 - h.hop)));
  }
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sp = new THREE.Sphere();
  function draw(dt = 1 / 60) {
    fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const h of world.hams) { sp.center.set(h.x, h.y + 0.5, h.z); sp.radius = 1.3; h.rig.fur.visible = fr.intersectsSphere(sp); }
    if (q.cut) renderer.shadowMap.needsUpdate = (tick++ & 1) === 0;
    const e = sky.env, night = ss(17.6, 19.6, world.hour); renderer.info.reset();
    sky.update(time, camera, height);
    post.render(scene, camera, { focus: focusD, range: tall ? 2.6 : 2.3, fall: 7.5, ex: e.ex, night, t: time });
    if (--uiT < 0) { uiT = 8; ui.sync(world.hour, world.hams.filter((h) => h.asleep || h.state === 'stir').length, cur.k); }
    if (tagH) {
      tagT -= dt; const [x, y] = screen(tagH, 0.95), t = $('#tag'), w = t.offsetWidth / 2 + 8;
      t.classList.toggle('on', tagT > 0); t.style.transform = `translate(${clamp(x, w, W - w)}px,${Math.max(120, y)}px) translate(-50%,-100%)`;
      if (tagT < -0.5) tagH = null;
    }
  }
  function loop(now) {
    requestAnimationFrame(loop);
    const raw = (now - last) / 1000; last = now;
    if (document.hidden || (debug && window.garden?.pause)) return;
    const dt = clamp(raw, 0, 0.05); step(dt); draw(dt);
    // ปรับความละเอียดให้ลื่นตามเครื่อง
    if (raw < 0.25 && ++warm > 40) {
      acc += raw;
      if (++frames >= 50) {
        const ms = (acc / frames) * 1000;
        good = ms < 17.6 ? good + 1 : 0;
        if (good >= 5 && scale < 1 && raises < 3) { scale = Math.min(1, scale * 1.14); setRes(); good = 0; raises++; warm = 20; } // เครื่องเหลือแรง ขอภาพคมขึ้น
        else if (ms > 21 && scale > 0.65) {
          scale = Math.max(0.64, scale * (ms > 34 ? 0.78 : 0.88)); setRes(); warm = 20;
          if (scale < 0.85 && !q.cut) { q.cut = true; renderer.shadowMap.autoUpdate = false; post.lighten(); // เครื่องแรงน้อย: เงาอัปเดตเฟรมเว้นเฟรม ขนบางลง
            for (const h of world.hams) h.rig.setShells(Math.round(q.shells * 0.66)); }
        }
        acc = frames = 0;
      }
    }
  }
  for (let i = 0; i < 30; i++) step(0.05, true);
 
  // อุ่นเชดเดอร์ทั้งแบบมีโคมและไม่มีโคม จะได้ไม่สะดุดตอนพลบค่ำ
  garden.warming = true;
  for (const lit of [true, false]) { garden.lit = lit; step(0.001, true); renderer.setRenderTarget(post.main); await renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); draw(); }
  garden.warming = false; step(0.001, true); draw(); document.body.classList.add('ready'); last = performance.now(); requestAnimationFrame(loop);
  if (debug) window.garden = { world, feed, tap, step, draw, renderer, camera, view, sky, cur, screen, scene, post, setScale: (s) => { scale = s; setRes(); }, stats: () => ({ scale, w: canvas.width, h: canvas.height, tri: renderer.info.render.triangles, calls: renderer.info.render.calls }) };
}
