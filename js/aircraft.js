// HSA-700 U-01 V1: Bruno's own CAD model, shown as points, drawing lines and a finished surface.
import * as THREE from 'three';
import { C, clamp, lerp, smooth, seeded, ribbons } from './lib.js';

const SCALE = .075;          // model units to scene units (about 10 units long)
const MID = [10, 0, 8];      // model-space centre used as the pivot

async function loadModel(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('model ' + r.status);
  const buf = await r.arrayBuffer();
  const len = new DataView(buf).getUint32(4, true);
  const m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len)));
  let o = 8 + len;
  const take = (T, n) => { const a = new T(buf, o, n); o += Math.ceil(a.byteLength / 4) * 4; return a; };
  const q = take(Uint16Array, m.nv * 4), n8 = take(Int8Array, m.nv * 4);
  const I = m.wide ? Uint32Array : Uint16Array;
  const index = take(I, m.ni), edges = take(I, m.ne);
  const pos = new Float32Array(m.nv * 3), nor = new Float32Array(m.nv * 3);
  for (let i = 0; i < m.nv; i++) {
    const p = [0, 1, 2].map(k => m.min[k] + q[i * 4 + k] / 65535 * (m.max[k] - m.min[k]));
    // CAD is Z-up; the scene is Y-up. Nose points down -X.
    pos[i * 3] = (p[0] - MID[0]) * SCALE; pos[i * 3 + 1] = (p[2] - MID[2]) * SCALE; pos[i * 3 + 2] = -(p[1] - MID[1]) * SCALE;
    nor[i * 3] = n8[i * 4] / 127; nor[i * 3 + 1] = n8[i * 4 + 2] / 127; nor[i * 3 + 2] = -n8[i * 4 + 1] / 127;
  }
  return { ...m, pos, nor, index, edges };
}

const NOISE = `
  float h31(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }`;

export async function createAircraft({ points = 26000 } = {}) {
  const M = await loadModel('./assets/hsa-700.bin');
  const group = new THREE.Group();
  const uni = {
    uSolid: { value: 1 },   // 0..1 how far the finished surface has swept from nose to tail
    uDraw: { value: 0 },    // 0..1 how far the drawing lines have swept
    uLines: { value: 0 },   // opacity of drawing lines
    uTime: { value: 0 },
    uX: { value: new THREE.Vector2(-5.05, 5.05) },
    uEdge: { value: C.bright.clone() },
  };

  // Finished surface -------------------------------------------------------
  const skin = new THREE.MeshPhysicalMaterial({
    color: 0x5d6871, metalness: .82, roughness: .4, clearcoat: .45, clearcoatRoughness: .34, side: THREE.DoubleSide,
  });
  const inner = new THREE.MeshPhysicalMaterial({ color: 0x2a3138, metalness: .9, roughness: .42, side: THREE.DoubleSide });
  const patch = mat => {
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vObj; uniform float uSolid; uniform vec2 uX; uniform vec3 uEdge; ${NOISE}`)
        .replace('#include <clipping_planes_fragment>', `
          float sx = (vObj.x - uX.x) / (uX.y - uX.x);
          float edgeAt = uSolid * 1.12 - .06;
          float cell = h31(floor(vObj*14.));
          float d = edgeAt - sx + (cell-.5)*.05;
          if (d < 0.) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float glow = smoothstep(.05,0.,d) * step(uSolid,.999);
          totalEmissiveRadiance += uEdge * glow * 2.6;`);
    };
    return mat;
  };
  patch(skin); patch(inner);

  const attrP = new THREE.BufferAttribute(M.pos, 3), attrN = new THREE.BufferAttribute(M.nor, 3);
  const names = ['body', 'core', 'fin', 'fin', 'wing', 'wing'];
  const parts = M.parts.map((p, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', attrP); g.setAttribute('normal', attrN);
    g.setIndex(new THREE.BufferAttribute(M.index.slice(p.start, p.start + p.count), 1));
    let z = 0; for (let k = 0; k < 6; k++) z += M.pos[M.index[p.start + k] * 3 + 2];
    const mesh = new THREE.Mesh(g, names[i] === 'core' ? inner : skin);
    mesh.frustumCulled = false;
    mesh.userData = { name: names[i], side: Math.sign(z) || 1 };
    group.add(mesh);
    return mesh;
  });

  // Drawing lines: every sharp edge in the CAD model, plus slices along the body --------------------
  const lineShader = {
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...uni, uCol: { value: C.ice } },
    vertexShader: 'varying vec3 vObj; varying vec3 vN; varying vec3 vV; void main(){ vObj=position; vN=normalMatrix*normal; vec4 mv=modelViewMatrix*vec4(position,1.); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
  };
  const front = `
    uniform float uSolid,uDraw,uLines; uniform vec2 uX; uniform vec3 uCol,uEdge; varying vec3 vObj; varying vec3 vN; varying vec3 vV;
    float sx(){ return (vObj.x-uX.x)/(uX.y-uX.x); }
    float mask(){ float s=sx(); return step(s, uDraw*1.06-.03) * step(uSolid*1.12-.06, s+.004); }`;
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', attrP); eg.setAttribute('normal', attrN); eg.setIndex(new THREE.BufferAttribute(M.edges, 1));
  const edges = new THREE.LineSegments(eg, new THREE.ShaderMaterial({
    ...lineShader,
    fragmentShader: front + `void main(){ float m=mask(); if(m<.5) discard; float head=smoothstep(.05,0.,abs(sx()-(uDraw*1.06-.03)));
      gl_FragColor=vec4(mix(uCol,uEdge,head)*(1.+head*2.), (.62+head)*uLines); }`,
  }));
  edges.frustumCulled = false; group.add(edges);

  const slices = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    ...lineShader, side: THREE.DoubleSide,
    fragmentShader: front + `void main(){ float m=mask(); if(m<.5) discard;
      float k=vObj.x*5.; float w=fwidth(k); float l=1.-smoothstep(0.,w*1.4,abs(fract(k-.5)-.5));
      float fr=pow(clamp(1.-abs(dot(normalize(vN+1e-5),normalize(vV))),.001,1.),2.2);
      float head=smoothstep(.03,0.,abs(sx()-(uDraw*1.06-.03)));
      float a=(l*.34+fr*.16+head*.8)*uLines; if(a<.004) discard; gl_FragColor=vec4(mix(uCol,uEdge,head),a); }`,
  }));
  slices.geometry.setAttribute('position', attrP); slices.geometry.setAttribute('normal', attrN);
  slices.geometry.setIndex(new THREE.BufferAttribute(M.index, 1)); slices.frustumCulled = false; group.add(slices);

  // Point cloud: sampled evenly over the surface, drifting in from an open field ----------------------
  const rnd = seeded(7), tri = M.ni / 3, cum = new Float32Array(tri);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  let total = 0;
  const get = (v, i) => v.fromArray(M.pos, M.index[i] * 3);
  for (let t = 0; t < tri; t++) { get(a, t * 3); get(b, t * 3 + 1); get(c, t * 3 + 2); total += n.crossVectors(b.sub(a), c.sub(a)).length() / 2; cum[t] = total; }
  const pp = new Float32Array(points * 3), far = new Float32Array(points * 3), rs = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const want = rnd() * total; let lo = 0, hi = tri - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < want) lo = m + 1; else hi = m; }
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    get(a, lo * 3); get(b, lo * 3 + 1); get(c, lo * 3 + 2);
    a.addScaledVector(b.sub(get(n, lo * 3)), u).addScaledVector(c.sub(n), v);
    pp.set([a.x, a.y, a.z], i * 3);
    const th = rnd() * 6.283, r = 3 + Math.pow(rnd(), .6) * 11;
    far.set([(rnd() - .5) * 26, Math.sin(th) * r * .7, Math.cos(th) * r], i * 3);
    rs[i] = rnd();
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  pg.setAttribute('aFar', new THREE.BufferAttribute(far, 3));
  pg.setAttribute('aR', new THREE.BufferAttribute(rs, 1));
  const cloud = new THREE.Points(pg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...uni, uGather: { value: 1 }, uAlpha: { value: 0 }, uPx: { value: 1 }, uCol: { value: C.ice }, uHot: { value: C.bright } },
    vertexShader: `attribute vec3 aFar; attribute float aR; uniform float uGather,uTime,uPx,uDraw,uSolid; uniform vec2 uX; varying float vA; varying float vR;
      void main(){ float g=smoothstep(aR*.45, aR*.45+.55, uGather); float s=1.-g;
        vec3 drift=vec3(sin(uTime*.23+aR*40.),cos(uTime*.19+aR*70.),sin(uTime*.17+aR*90.))*.35*s;
        float an=s*s*2.4*(aR-.5); vec3 f=aFar; f.yz=mat2(cos(an),-sin(an),sin(an),cos(an))*f.yz;
        vec3 p=mix(position,f,s)+drift;
        float sx=(position.x-uX.x)/(uX.y-uX.x);
        vA=1.-smoothstep(-.02,.05,uDraw*1.06-.03-sx)*.86; vA*=1.-smoothstep(-.02,.02,uSolid*1.12-.06-sx); vR=aR;
        vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
        gl_PointSize=uPx*(.022+.03*aR*aR)*(1.+s*.8)*560./max(1.,-mv.z); }`,
    fragmentShader: `uniform float uAlpha; uniform vec3 uCol,uHot; varying float vA,vR;
      void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.1,d)*vA*uAlpha; if(a<.01) discard;
        gl_FragColor=vec4(mix(uCol,uHot,vR*vR),a*(.45+.55*vR)); }`,
  }));
  cloud.frustumCulled = false; group.add(cloud);

  // EDF visual: a full-face ducted fan rotor, shown as a non-functional concept illustration.
  const edf = new THREE.Group();
  const edfRotor = new THREE.Group();
  const edfPosition = new THREE.Vector3((70.2 - MID[0]) * SCALE, (7.4 - MID[2]) * SCALE, 0);
  edf.position.copy(edfPosition);

  const edfBack = new THREE.Mesh(
    new THREE.CircleGeometry(.286, 64),
    new THREE.MeshBasicMaterial({ color: 0x10171d, side: THREE.DoubleSide })
  );
  edfBack.rotation.y = Math.PI / 2;
  edfBack.position.x = .055;
  edf.add(edfBack);

  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x8996a0, metalness: .82, roughness: .3, side: THREE.DoubleSide
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x3c4852, metalness: .9, roughness: .24
  });
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(.047, -.026);
  bladeShape.bezierCurveTo(.105, -.035, .205, -.09, .282, -.068);
  bladeShape.bezierCurveTo(.272, -.012, .218, .038, .112, .047);
  bladeShape.quadraticCurveTo(.065, .045, .047, .026);
  bladeShape.closePath();
  const bladeGeometry = new THREE.ShapeGeometry(bladeShape, 12);
  bladeGeometry.rotateY(Math.PI / 2);

  for (let i = 0; i < 9; i++) {
    const blade = new THREE.Mesh(bladeGeometry, bladeMat);
    blade.rotation.x = i * Math.PI * 2 / 9;
    edfRotor.add(blade);
  }

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(.052, .052, .105, 40), hubMat);
  hub.rotation.z = Math.PI / 2;
  edfRotor.add(hub);

  const hubCap = new THREE.Mesh(
    new THREE.SphereGeometry(.052, 24, 16),
    new THREE.MeshStandardMaterial({ color: 0xb2bdc5, metalness: .9, roughness: .22 })
  );
  edfRotor.add(hubCap);
  edfRotor.position.x = .018;
  edf.add(edfRotor);

  const edfLip = new THREE.Mesh(
    new THREE.TorusGeometry(.292, .012, 10, 72),
    new THREE.MeshStandardMaterial({ color: 0x687680, metalness: .88, roughness: .28 })
  );
  edfLip.rotation.y = Math.PI / 2;
  edfLip.position.x = .015;
  edf.add(edfLip);
  edf.visible = false;
  group.add(edf);

  // Illustrative airflow: lines displaced by the body, with a rolled-up vortex over each wing ----------
  const R = x => { // rough body radius along the length, from the model
    const t = (x + 5) / 9.8; if (t < 0 || t > 1) return t < 0 ? 0 : .5 * Math.exp(-(t - 1) * 3);
    return .56 * Math.pow(Math.sin(Math.min(t * 1.25, 1) * Math.PI / 2), 1.1);
  };
  const curves = [];
  const rows = 9, cols = 30;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const z0 = (i / (cols - 1) - .5) * 8.4 + (j % 2) * .14, y0 = (j - (rows - 1) / 2) * .27 + .06;
    if (Math.abs(y0) > .75 && i % 2) continue;
    const r0 = Math.hypot(z0, y0) || .01, line = [];
    for (let k = 0; k <= 70; k++) {
      const x = lerp(-8.5, 9.5, k / 70), rr = Math.sqrt(r0 * r0 + R(x) * R(x));
      let y = y0 / r0 * rr, z = z0 / r0 * rr;
      const over = smooth(x, -1.4, 1.5) * (1 - smooth(x, 5, 9)) * smooth(Math.abs(z), .5, 1) * (1 - smooth(Math.abs(z), 3.2, 4.2));
      y += Math.sign(y || 1) * over * .13;
      if (x > 4.6) y -= smooth(x, 4.6, 9.5) * .28 * Math.exp(-z * z * .08);
      line.push([x, y, z]);
    }
    curves.push(line);
  }
  const flow = ribbons(curves, { width: 1.25 });
  const vort = [];
  for (const s of [-1, 1]) for (let j = 0; j < 7; j++) {
    const line = [];
    for (let k = 0; k <= 130; k++) {
      const x = lerp(-1.55, 9.2, k / 130), t = (x + 1.55) / 6.4;
      const zc = s * (.42 + Math.min(t, 1) * 2.35), yc = .1 + Math.min(t, 1.2) * .34;
      const r = (.05 + .3 * Math.min(t, 1.25)) * (.55 + j * .075), ph = t * 17 * s + j / 7 * 6.283;
      line.push([x, yc + Math.sin(ph) * r, zc + Math.cos(ph) * r]);
    }
    vort.push(line);
  }
  const vortex = ribbons(vort, { width: 1.7 });
  vortex.material.uniforms.uBase.value = .3; vortex.material.uniforms.uHot.value.set('#ffffff');
  group.add(flow, vortex);

  const anchors = {
    nose: new THREE.Vector3(-4.1, .05, -.1), wing: new THREE.Vector3(2.9, 0, -1.75),
    fins: new THREE.Vector3(3.85, .85, 1.33), core: new THREE.Vector3(-.55, .05, -.36),
  };

  return {
    group, parts, uni, cloud, edf, edfRotor, anchors, flow, vortex, ribbons: [flow, vortex], skin, M,
    set({ gather = 1, points = 0, draw = 0, lines = 0, solid = 1, explode = 0, time = 0, flowA = 0, vortA = 0, flowHead = 1 }) {
      uni.uDraw.value = draw; uni.uLines.value = lines; uni.uSolid.value = solid;
      cloud.material.uniforms.uGather.value = gather; cloud.material.uniforms.uAlpha.value = points; cloud.visible = points > .005;
      edges.visible = slices.visible = lines > .005;
      const showSolid = solid > .002; parts.forEach(p => { p.visible = showSolid; });
      const e = clamp(explode);
      parts.forEach(p => {
        const { name, side } = p.userData, k = name === 'core' ? smooth(e, .35, 1) : smooth(e, 0, .8);
        p.position.set(0, 0, 0);
        if (name === 'wing') p.position.set(.2 * k, -.25 * k, side * 1.7 * k);
        if (name === 'fin') p.position.set(.5 * k, 1.35 * k, side * .55 * k);
        if (name === 'core') p.position.set(.1 * k, -1.75 * k, 0);
      });
      edf.visible = solid > .98; edfRotor.rotation.x = time * 18;
      flow.material.uniforms.uAlpha.value = flowA; flow.visible = flowA > .005; flow.material.uniforms.uHead.value = flowHead * 1.06;
      vortex.material.uniforms.uAlpha.value = vortA; vortex.visible = vortA > .005; vortex.material.uniforms.uHead.value = flowHead * 1.06;
    },
  };
}
