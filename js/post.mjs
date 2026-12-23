import * as THREE from 'three';
// ระยะชัดตื้น + แสงฟุ้ง + เกรดสี
const VS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  constructor(renderer, q) {
    this.r = renderer; this.q = q;
    const hf = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.msaa });
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.half = new THREE.WebGLRenderTarget(4, 4, hf); this.dof = new THREE.WebGLRenderTarget(4, 4, hf); this.b1 = new THREE.WebGLRenderTarget(4, 4, hf); this.b2 = new THREE.WebGLRenderTarget(4, 4, hf);
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const mk = (u, fs) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false });
    this.f = { focus: { value: 14 }, range: { value: 2.4 }, fall: { value: 6 }, near: { value: 1 }, far: { value: 60 } };
    const COC = 'uniform float focus,range,fall,near,far; float coc(float z){ float n=z*2.-1.; float d=2.*near*far/(far+near-n*(far-near)); float c=(abs(d-focus)-range)/fall; if(d<focus) c*=1.35; return clamp(c,0.,1.); }';
    this.mDown = mk({ c: { value: this.main.texture }, d: { value: this.main.depthTexture }, px: { value: new THREE.Vector2() }, ...this.f }, `uniform sampler2D c,d; uniform vec2 px; varying vec2 v; ${COC}
      void main(){ vec3 s=vec3(0.); float k=0.; for(int i=0;i<4;i++){ vec2 o=(vec2(float(i&1),float(i>>1))-.5)*px; s+=min(texture2D(c,v+o).rgb,vec3(12.)); k=max(k,coc(texture2D(d,v+o).r)); } gl_FragColor=vec4(s*.25,k); }`);
    this.mDof = mk({ c: { value: this.half.texture }, px: { value: new THREE.Vector2() }, rad: { value: 12 } }, `uniform sampler2D c; uniform vec2 px; uniform float rad; varying vec2 v;
      void main(){ vec4 m=texture2D(c,v); vec3 s=m.rgb; float w=1.; float K=max(m.a,.12); for(int i=1;i<${q.hi ? 34 : 20};i++){ float f=float(i); float r=sqrt(f/${q.hi ? '34.' : '20.'}); float a=f*2.39996; vec4 t=texture2D(c,v+vec2(cos(a),sin(a))*r*rad*K*px);
        float k=smoothstep(0.,.25,t.a+.02)*(1.+.25*dot(t.rgb,vec3(.33))); s+=t.rgb*k; w+=k; } gl_FragColor=vec4(s/w,m.a); }`);
    this.mBright = mk({ c: { value: this.dof.texture }, th: { value: 1 } }, 'uniform sampler2D c; uniform float th; varying vec2 v; void main(){ vec3 s=texture2D(c,v).rgb; float l=max(s.r,max(s.g,s.b)); gl_FragColor=vec4(s*smoothstep(th,th*2.2,l),1.); }');
    this.mBlur = mk({ c: { value: null }, d: { value: new THREE.Vector2() } }, 'uniform sampler2D c; uniform vec2 d; varying vec2 v; void main(){ vec3 s=vec3(0.); float w=0.; for(int i=-6;i<=6;i++){ float f=float(i); float k=exp(-f*f/14.); s+=texture2D(c,v+d*f).rgb*k; w+=k; } gl_FragColor=vec4(s/w,1.); }');
    this.mOut = mk({ c: { value: this.main.texture }, b: { value: this.dof.texture }, g: { value: this.b1.texture }, d: { value: this.main.depthTexture }, ex: { value: 1 }, night: { value: 0 }, t: { value: 0 }, ...this.f }, `uniform sampler2D c,b,g,d; uniform float ex,night,t; varying vec2 v; ${COC}
      vec3 tone(vec3 x){ float s=.76; float mn=min(x.r,min(x.g,x.b)); float o=mn<.08?mn-6.25*mn*mn:.04; x-=o; float p=max(x.r,max(x.g,x.b)); if(p<s) return x; float dd=1.-s; float np=1.-dd*dd/(p+dd-s); x*=np/p; float gg=1.-1./(.15*(p-np)+1.); return mix(x,vec3(np),gg); }
      void main(){ vec3 s=texture2D(c,v).rgb; vec4 bl=texture2D(b,v); float k=max(coc(texture2D(d,v).r),bl.a*.0); s=mix(s,bl.rgb,smoothstep(.02,.32,k)); s+=texture2D(g,v).rgb*mix(.32,.62,night);
        vec2 q=v-.5; float vg=1.-smoothstep(.35,.95,length(q*vec2(1.,.92)))*mix(.26,.55,night); s*=ex*vg;
        float l=dot(s,vec3(.21,.72,.07)); s=mix(vec3(l),s,mix(.95,1.,night)); s=mix(s,s*vec3(.93,.98,1.12)+vec3(.0,.002,.012),night);
        s=tone(s); s=pow(s,vec3(1./2.2)); s=mix(s,s*s*(3.-2.*s),.22); s+=(fract(sin(dot(gl_FragCoord.xy+t,vec2(12.9898,78.233)))*43758.5453)-.5)*.014; gl_FragColor=vec4(s,1.); }`);
  }
  size(w, h) {
    this.main.setSize(w, h); const a = Math.ceil(w / 2), b = Math.ceil(h / 2); this.half.setSize(a, b); this.dof.setSize(a, b);
    const c = Math.ceil(w / 6), d = Math.ceil(h / 6); this.b1.setSize(c, d); this.b2.setSize(c, d);
    this.mDown.uniforms.px.value.set(1 / w, 1 / h); this.mDof.uniforms.px.value.set(1 / a, 1 / b); this.mDof.uniforms.rad.value = Math.min(w, h * 1.4) / 62; this.bs = [1 / c, 1 / d];
  }
  lighten() { this.main.dispose(); this.main.samples = 2; }
  pass(m, t) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, this.cam); }
  render(scene, camera, o) {
    this.f.focus.value = o.focus; this.f.range.value = o.range; this.f.fall.value = o.fall; this.f.near.value = camera.near; this.f.far.value = camera.far;
    this.r.setRenderTarget(this.main); this.r.render(scene, camera);
    this.pass(this.mDown, this.half); this.pass(this.mDof, this.dof);
    this.mBright.uniforms.th.value = o.night > 0.5 ? 0.75 : 1.15; this.pass(this.mBright, this.b1);
    for (const s of [1, 2]) { this.mBlur.uniforms.c.value = this.b1.texture; this.mBlur.uniforms.d.value.set(this.bs[0] * s, 0); this.pass(this.mBlur, this.b2); this.mBlur.uniforms.c.value = this.b2.texture; this.mBlur.uniforms.d.value.set(0, this.bs[1] * s); this.pass(this.mBlur, this.b1); }
    const u = this.mOut.uniforms; u.ex.value = o.ex; u.night.value = o.night; u.t.value = o.t % 10; this.pass(this.mOut, null);
  }
}
