import * as THREE from 'three';
// ขนแบบ shell: วาดผิวซ้อนกันหลายชั้น แต่ละชั้นเหลือเฉพาะปลายเส้นขนที่ยาวถึง
export const furUniforms = {
  uFurTex: { value: null },
  uRim: { value: new THREE.Color(1, 0.8, 0.55) },
  uTime: { value: 0 },
  uGlint: { value: 1.4 },
};

export function initFurTexture() {
  const n = 64, d = new Uint8Array(n * n * n);
  let s = 1234567;
  for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) | 0; d[i] = (s >>> 16) & 255; }
  const t = new THREE.Data3DTexture(d, n, n, n);
  t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
  furUniforms.uFurTex.value = t;
}

export function shellGeometry(src, shells, from = 1) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = src.index;
  for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
  const a = new Float32Array(shells);
  for (let i = 0; i < shells; i++) a[i] = (i + from) / (shells - 1 + from);
  g.setAttribute('aShell', new THREE.InstancedBufferAttribute(a, 1));
  g.instanceCount = shells;
  return g;
}

export function furMaterial({ freq = 2.3, root = 0.5, tip = 1.12, mask = null, rim = 1, soft = 0.16 } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: true });
  m.defines = { ...(mask ? { USE_FMASK: '' } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, furUniforms, { uMask: { value: mask } });
    s.vertexShader = `
      attribute float aShell; attribute float aFur; attribute vec3 aComb;
      varying float vH; varying vec3 vRest; varying float vLen; varying vec2 vMuv;
      uniform float uTime;
    ` + s.vertexShader.replace('#include <begin_vertex>', `
      vH = aShell; vRest = position; vLen = aFur; vMuv = uv;
      float hh = aShell * aShell;
      vec3 transformed = position + normal * aFur * aShell * (1.0 - 0.18 * aShell) + aComb * aFur * hh
        + vec3(sin(uTime * 1.7 + position.z * 9.0), 0.0, cos(uTime * 1.3 + position.x * 9.0)) * aFur * hh * 0.07;
    `);
    s.fragmentShader = `
      precision highp sampler3D;
      uniform sampler3D uFurTex; uniform vec3 uRim; uniform sampler2D uMask;
      varying float vH; varying vec3 vRest; varying float vLen; varying vec2 vMuv;
    ` + s.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      if (vLen < 0.0025) discard;
      float n = texture(uFurTex, vRest * ${freq.toFixed(3)}).r;
      float n2 = texture(uFurTex, vRest * ${(freq * 0.23).toFixed(3)}).r;
      float len = 0.62 + 0.5 * n2;
      #ifdef USE_FMASK
        float mk = texture2D(uMask, vMuv).r;
        if (mk < 0.36) discard;
        len *= smoothstep(0.3, 0.75, mk);
      #endif
      float hN = vH / len;
      float th = mix(0.1, 0.8, hN);
      float fa = vH < 0.001 ? 1.0 : smoothstep(th - ${soft.toFixed(2)}, th + ${soft.toFixed(2)}, n) * smoothstep(1.12, 0.8, hN);
      if (fa < 0.06) discard;
      diffuseColor.a = fa;
      diffuseColor.rgb *= mix(${root.toFixed(2)}, ${tip.toFixed(2)}, pow(vH, 0.8)) * (0.86 + 0.28 * n);
    `).replace('#include <opaque_fragment>', `
      float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.4);
      outgoingLight += uRim * fres * (0.25 + 0.75 * vH) * (diffuseColor.rgb * 0.8 + 0.12) * ${rim.toFixed(2)};
      #include <opaque_fragment>
    `);
  };
  m.customProgramCacheKey = () => `fur${freq}|${root}|${tip}|${!!mask}|${rim}|${soft}`;
  return m;
}
