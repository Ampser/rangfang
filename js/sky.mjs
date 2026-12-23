import * as THREE from 'three';
import { TAU, rng, lerp, ss, clamp } from './util.mjs';
import { furUniforms } from './fur.mjs';

// ───────── เงาใบไม้: วาดใบไม้จริงๆ ที่ไหวตามลม แล้วฉายผ่านโคมไฟดวงอาทิตย์ ─────────
class Dapple {
  constructor(size) {
    const o = { type: THREE.UnsignedByteType, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(size, size, o); this.b = new THREE.WebGLRenderTarget(size / 2, size / 2, o);
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    const s = new THREE.Shape(); s.moveTo(0, -1); s.bezierCurveTo(0.62, -0.5, 0.5, 0.5, 0, 1); s.bezierCurveTo(-0.5, 0.5, -0.62, -0.5, 0, -1);
    const g = new THREE.ShapeGeometry(s, 6), n = 330, r = rng(21);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 } }, side: THREE.DoubleSide, depthTest: false,
      vertexShader: `uniform float t; attribute float ph; varying float vS;
        void main(){ vec4 p = instanceMatrix * vec4(position,1.); vec2 c = instanceMatrix[3].xy; vS = fract(ph*7.);
          float a = sin(t*1.3+ph*6.28)*.22 + sin(t*.5+c.x*4.)*.12; vec2 q = p.xy-c; q = mat2(cos(a),sin(a),-sin(a),cos(a))*q; q.x *= .72+.28*sin(t*1.9+ph*12.);
          vec2 g = vec2(sin(t*.42+c.y*3.)*.02+sin(t*1.1+ph*3.)*.006, cos(t*.37+c.x*3.)*.014);
          gl_Position = vec4(c+q+g,0.,1.); }`,
      fragmentShader: 'varying float vS; void main(){ gl_FragColor = vec4(vec3(mix(.02,.16,vS)),1.); }',
    });
    const m = new THREE.InstancedMesh(g, this.mat, n), M = new THREE.Matrix4(), ph = new Float32Array(n);
    const cl = Array.from({ length: 19 }, () => [r() * 2 - 1, r() * 2 - 1, r() * TAU]);
    for (let i = 0; i < n; i++) {
      const c = cl[i % cl.length], k = (Math.floor(i / cl.length) / (n / cl.length)) * 0.62 - 0.31, side = i % 2 ? 1 : -1;
      const x = c[0] + Math.cos(c[2]) * k + (r() - 0.5) * 0.16, y = c[1] + Math.sin(c[2]) * k + (r() - 0.5) * 0.16, sc = 0.036 + r() * 0.034;
      M.makeRotationZ(c[2] + side * 1 + r() * 0.8).scale(new THREE.Vector3(sc, sc * 1.25, 1)).setPosition(x, y, 0); m.setMatrixAt(i, M); ph[i] = r();
    }
    g.setAttribute('ph', new THREE.InstancedBufferAttribute(ph, 1)); m.frustumCulled = false; this.scene.add(m);
    this.blur = new THREE.Scene();
    this.bm = new THREE.ShaderMaterial({
      uniforms: { m: { value: this.a.texture }, k: { value: 1 } }, depthTest: false,
      vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `uniform sampler2D m; uniform float k; varying vec2 v; void main(){ vec3 c=vec3(0.); float w=0.;
        for(int i=0;i<20;i++){ float f=float(i); float r=sqrt((f+.5)/20.)*.0085; float a=f*2.39996; c+=texture2D(m,v+vec2(cos(a),sin(a))*r).rgb; w+=1.; }
        c/=w; vec2 e=abs(v-.5)*2.; float ed=smoothstep(.98,.78,max(e.x,e.y)); gl_FragColor=vec4(mix(vec3(1.),c,ed*k),1.); }`,
    });
    this.blur.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bm));
  }
  render(r, t, k) {
    this.mat.uniforms.t.value = t; this.bm.uniforms.k.value = k;
    const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    r.setClearColor(0xffffff, 1); r.setRenderTarget(this.a); r.clear(); r.render(this.scene, this.cam);
    r.setRenderTarget(this.b); r.render(this.blur, this.cam); r.setRenderTarget(null); r.setClearColor(cc, ca);
  }
}

// ───────── ค่าบรรยากาศตามเวลา ─────────
const K = [
  { h: 6.4, az: -2.35, el: 0.62, sun: '#ffdfb6', si: 5.6, sky: '#fff6ec', gnd: '#e4c9a4', hi: 1.3, fog: '#efe0c4', rim: '#ffc987', ri: 1.5, lamp: 0.0, shaft: 0.95, dust: 1, fly: 0, ex: 1.0, env: 0.55 },
  { h: 9.5, az: -2.2, el: 0.85, sun: '#ffebcc', si: 5.7, sky: '#fffaf2', gnd: '#e4caa6', hi: 1.45, fog: '#f1e4c8', rim: '#ffdcaa', ri: 1.2, lamp: 0, shaft: 0.6, dust: 0.9, fly: 0, ex: 1.0, env: 0.7 },
  { h: 13, az: -1.8, el: 1.02, sun: '#fff1da', si: 5.7, sky: '#fffbf4', gnd: '#e2caa8', hi: 1.5, fog: '#f0e6cd', rim: '#ffe4b8', ri: 1.0, lamp: 0, shaft: 0.35, dust: 0.7, fly: 0, ex: 1.0, env: 0.7 },
  { h: 16.4, az: -0.95, el: 0.68, sun: '#ffd3a0', si: 5.4, sky: '#ffeeda', gnd: '#b98f64', hi: 1.15, fog: '#ecc997', rim: '#ffb565', ri: 1.6, lamp: 0.12, shaft: 0.85, dust: 1, fly: 0, ex: 1.0, env: 0.55 },
  { h: 17.9, az: -0.75, el: 0.46, sun: '#ffab78', si: 2.9, sky: '#e6c6cc', gnd: '#8f7478', hi: 1.15, fog: '#b99391', rim: '#ff9a62', ri: 1.4, lamp: 0.65, shaft: 0.45, dust: 0.6, fly: 0.25, ex: 1.02, env: 0.35 },
  { h: 18.7, az: -0.7, el: 0.4, sun: '#c0705c', si: 0.6, sky: '#a39bc8', gnd: '#403d62', hi: 1.2, fog: '#4d4a78', rim: '#a08cc0', ri: 0.7, lamp: 1, shaft: 0, dust: 0.2, fly: 0.7, ex: 1.05, env: 0.22 },
  { h: 18.75, az: -2.5, el: 0.95, sun: '#8fb0ff', si: 0.5, sky: '#a19bca', gnd: '#3e3c62', hi: 1.2, fog: '#4b4978', rim: '#9a90c8', ri: 0.7, lamp: 1, shaft: 0, dust: 0.2, fly: 0.7, ex: 1.05, env: 0.22 },
  { h: 20.2, az: -2.35, el: 0.95, sun: '#93b4ff', si: 2.5, sky: '#7080c4', gnd: '#20244e', hi: 1.05, fog: '#1d2450', rim: '#a8c2ff', ri: 0.75, lamp: 1, shaft: 0.16, dust: 0.25, fly: 1, ex: 1.12, env: 0.16 },
  { h: 22, az: -2.2, el: 1.0, sun: '#9dbbff', si: 2.7, sky: '#6a7cc6', gnd: '#1c2048', hi: 1.0, fog: '#182046', rim: '#b0c8ff', ri: 0.85, lamp: 1, shaft: 0.2, dust: 0.25, fly: 1, ex: 1.14, env: 0.15 },
].map((k) => ({ ...k, sun: new THREE.Color(k.sun), sky: new THREE.Color(k.sky), gnd: new THREE.Color(k.gnd), fog: new THREE.Color(k.fog), rim: new THREE.Color(k.rim) }));

export class Sky {
  constructor(scene, renderer, q) {
    this.scene = scene; this.r = renderer; this.env = {}; for (const k in K[0]) this.env[k] = K[0][k].isColor ? K[0][k].clone() : K[0][k];
    this.dir = new THREE.Vector3(); this.c = new THREE.Vector3(0.6, 0, 0.3);
    const l = (this.sun = new THREE.SpotLight(0xffffff, 5, 0, 0.5, 0, 0));
    l.castShadow = true; l.shadow.mapSize.setScalar(q.shadow); l.shadow.focus = 0.72; l.shadow.radius = q.hi ? 4.5 : 3; l.shadow.bias = -0.0006; l.shadow.normalBias = 0.035; l.shadow.camera.near = 18; l.shadow.camera.far = 62;
    this.dapple = new Dapple(512); l.map = this.dapple.b.texture; l.target.position.copy(this.c); scene.add(l, l.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xffffff, 18, 38); scene.background = new THREE.Color();
    // สภาพแวดล้อมจำลองให้เซรามิกและดวงตาสะท้อน
    const es = new THREE.Scene(); es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p; void main(){ vec3 c=mix(vec3(.35,.24,.13),vec3(1.,.93,.8),smoothstep(-.3,.5,p.y)); c+=vec3(9.,8.,6.4)*smoothstep(.93,.97,dot(p,normalize(vec3(-.5,.75,-.25)))); c+=vec3(2.4,2.2,1.9)*smoothstep(.9,.96,dot(p,normalize(vec3(.6,.6,.5)))); gl_FragColor=vec4(c,1.);}' })));
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.02).texture;

    // ลำแสง
    const n = 6, sg = new THREE.InstancedBufferGeometry(), pg = new THREE.PlaneGeometry(1, 1, 1, 12); sg.index = pg.index; sg.setAttribute('position', pg.attributes.position); sg.setAttribute('uv', pg.attributes.uv);
    const o = new Float32Array(n * 4), r = rng(8); const px = [-5.5, -2.2, 1.6, 4.4, 7.4, -7.5], pz = [-1.5, 3.6, 0.4, 5.5, -3.5, 6];
    for (let i = 0; i < n; i++) o.set([px[i], pz[i], 1.3 + r() * 1.5, r()], i * 4);
    sg.setAttribute('o', new THREE.InstancedBufferAttribute(o, 4)); sg.instanceCount = n;
    this.shaft = new THREE.Mesh(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { d: { value: this.dir }, c: { value: new THREE.Color() }, t: { value: 0 }, k: { value: 1 } },
      vertexShader: `attribute vec4 o; uniform vec3 d; varying vec2 v; varying float s; void main(){ v=uv; s=o.w; vec3 b=vec3(o.x,0.,o.y); vec3 a=normalize(d); vec3 p=b+a*uv.y*11.;
        vec3 sd=normalize(cross(a,cameraPosition-p)); p+=sd*position.x*o.z*(1.+uv.y*.25); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `uniform vec3 c; uniform float t,k; varying vec2 v; varying float s; void main(){ float e=pow(clamp(sin(clamp(v.x,0.,1.)*3.14159),0.,1.),2.); float st=.65+.35*sin(v.x*17.+s*20.+t*.25)*sin(v.x*7.-t*.17+s*9.);
        float a=e*st*smoothstep(0.,.22,v.y)*smoothstep(1.,.35,v.y)*(.7+.3*sin(t*.4+s*12.)); gl_FragColor=vec4(c*max(a,0.)*k*.1,1.); }`,
    }));
    this.shaft.frustumCulled = false; this.shaft.renderOrder = 5; scene.add(this.shaft);

    // ละอองฝุ่นและหิ่งห้อย
    const pts = (n, fs, vs, seed) => {
      const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n), r = rng(seed);
      for (let i = 0; i < n; i++) { p.set([-9 + r() * 19, 0.4 + r() * 4.6, -10 + r() * 19], i * 3); s[i] = r(); }
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1));
      const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, k: { value: 1 }, c: { value: new THREE.Color() }, h: { value: 900 } }, vertexShader: 'attribute float s; uniform float t,h,k; varying float a; varying float w;' + vs, fragmentShader: 'uniform vec3 c; uniform float k; varying float a; varying float w; void main(){ float d=length(gl_PointCoord-.5)*2.;' + fs + '}' }));
      m.frustumCulled = false; m.renderOrder = 6; scene.add(m); return m;
    };
    this.dust = pts(q.hi ? 420 : 200, 'gl_FragColor=vec4(c*a*k*smoothstep(1.,.1,d)*.75,1.);', `void main(){ vec3 p=position; p.x+=sin(t*.13+s*40.)*.9; p.z+=cos(t*.11+s*50.)*.8; p.y+=sin(t*.17+s*30.)*.6;
      float b=smoothstep(.1,.8,sin(p.x*.9+p.y*.5)*.5+.5); a=(.25+.75*b)*(.4+.6*sin(t*.8+s*70.)*sin(t*.8+s*70.)); w=0.; vec4 m=viewMatrix*vec4(p,1.); gl_PointSize=h*(.022+.03*s*s)/-m.z; gl_Position=projectionMatrix*m; }`, 3);
    this.fly = pts(q.hi ? 46 : 30, 'float g=exp(-d*d*5.)*.55+smoothstep(.2,.05,d)*2.6; gl_FragColor=vec4(c*a*k*g*smoothstep(1.,.75,d),1.);', `void main(){ vec3 p=position; p.y=.45+p.y*.42; p.x+=sin(t*.31+s*40.)*1.3+sin(t*.9+s*9.)*.3; p.z+=cos(t*.27+s*50.)*1.1; p.y+=sin(t*.6+s*30.)*.35;
      float b=.5+.5*sin(t*(1.1+s)+s*60.); a=.08+b*b*b*1.5; w=0.; vec4 m=viewMatrix*vec4(p,1.); gl_PointSize=h*.42/-m.z; gl_Position=projectionMatrix*m; }`, 17);
    this.fly.material.uniforms.c.value.set('#ffd86a');
    this.f = 0;
  }
  set(h) {
    let i = 0; while (i < K.length - 2 && h > K[i + 1].h) i++;
    const a = K[i], b = K[i + 1], t = clamp((h - a.h) / (b.h - a.h)), e = this.env;
    for (const k in a) { if (a[k].isColor) e[k].copy(a[k]).lerp(b[k], t); else e[k] = lerp(a[k], b[k], t); }
  }
  update(t, camera, height) {
    const e = this.env; this.dir.set(Math.sin(e.az) * Math.cos(e.el), Math.sin(e.el), Math.cos(e.az) * Math.cos(e.el));
    this.sun.position.copy(this.c).addScaledVector(this.dir, 40); this.sun.color.copy(e.sun); this.sun.intensity = e.si;
    this.hemi.color.copy(e.sky); this.hemi.groundColor.copy(e.gnd); this.hemi.intensity = e.hi;
    this.scene.fog.color.copy(e.fog); this.scene.background.copy(e.fog); this.scene.environmentIntensity = e.env;
    furUniforms.uRim.value.copy(e.rim).multiplyScalar(e.ri); furUniforms.uGlint.value = lerp(1.4, 0.42, e.lamp);
    this.shaft.material.uniforms.c.value.copy(e.sun); this.shaft.material.uniforms.k.value = e.shaft; this.shaft.material.uniforms.t.value = t; this.shaft.visible = e.shaft > 0.01;
    const d = this.dust.material.uniforms; d.t.value = t; d.k.value = e.dust; d.c.value.copy(e.sun); d.h.value = height;
    const f = this.fly.material.uniforms; f.t.value = t; f.k.value = e.fly; f.h.value = height; this.fly.visible = e.fly > 0.01;
    if (this.f++ % 2 === 0) this.dapple.render(this.r, t, 0.86);
  }
}
