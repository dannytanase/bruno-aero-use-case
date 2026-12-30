// Director: one camera, one world, moved by the scroll position.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { clamp, lerp, smooth, track, window4, C } from './lib.js';
import { makeEnv, createWorld } from './world.js';
import { createAircraft } from './aircraft.js';
import { createDrone } from './drone.js';
import { createSwarm } from './swarm.js';

// Chapters, in page order. Inside a chapter 0-.8 is the pinned part and .8-1 is the hand-over to the next.
export const CH = { launch: 0, promise: 1, projects: 2, hsa: 3, hsaFile: 4, drone: 5, system: 6, droneFile: 7, milestone: 8, socials: 9, contact: 10 };
const L = 0, P = 1, G = 2, H = 3, HF = 4, D = 5, S = 6, DF = 7, M = 8, SO = 9, CT = 10;
const at = (c, p) => c + p * .8;

// Camera: [x, y, z, targetX, targetY, targetZ, fov, shiftX, shiftY]. Shift moves the subject across the screen.
const camWide = track([
  [L, [-8.6, 1.5, -9.4, -.2, .1, 0, 33, .1, .13]],
  [at(L, 1), [-12.6, .9, -5.2, -.4, .1, 0, 31, .12, .08]],
  [at(P, .06), [-2, 2.2, -14.5, 0, .1, 0, 36, .16, 0]],
  [at(P, .45), [-6.5, 4.2, -11, 0, 0, 0, 34, .17, 0]],
  [at(P, .95), [-10.5, 2.6, -7.2, 0, 0, 0, 34, .17, 0]],
  [at(G, .08), [-2.5, 2.1, -15.4, .6, .1, 0, 37, 0, .03]],
  [at(G, .95), [-3.6, 1.7, -14.2, .4, .1, 0, 37, 0, .03]],
  [at(H, .02), [-10.6, 2.3, -9.8, -.4, 0, 0, 35, .25, 0]],
  [at(H, .22), [-9, 3.6, -11.6, -.2, 0, 0, 35, .25, 0]],
  [at(H, .38), [-6.2, 5.8, -14, .4, -.1, 0, 38, .1, -.03]],
  [at(H, .58), [-4, 6.5, -14.6, .5, -.1, 0, 38, .1, -.03]],
  [at(H, .76), [8.2, 5, -11.4, .8, 0, 0, 35, .23, 0]],
  [at(H, 1), [11.4, 3.7, -9, 1, .1, 0, 35, .24, 0]],
  [HF + .1, [-10, 7.6, -15, 0, 0, 0, 36, .27, 0]],
  [HF + .72, [-13, 5.4, -13, 0, 0, 0, 36, .27, 0]],
  [HF + .96, [-6.4, 1, -8.6, 0, .1, 0, 34, .1, 0]],
  [at(D, .06), [-5, .75, -4.2, -.1, .02, 0, 34, .25, 0]],
  [at(D, .26), [-4.1, -.2, -2.7, -.35, -.06, -.1, 34, .29, 0]],
  [at(D, .44), [-7.6, 3, -6.8, 0, .26, 0, 32, .04, 0]],
  [at(D, .74), [-6.4, 3.4, -8, 0, .28, 0, 32, .04, 0]],
  [at(D, 1), [-3.2, 1.4, -7.6, 0, .1, 0, 36, .1, 0]],
  [at(S, .1), [-1, 5.2, -21, 0, -1.6, 0, 42, .13, -.02]],
  [at(S, .42), [3, 8.8, -20, 0, -1.8, 0, 42, .13, -.02]],
  [at(S, .66), [1.2, 2.5, -17.4, 1.2, .2, -8.4, 34, .15, 0]],
  [at(S, 1), [-.4, 2.2, -17, 1.4, .3, -8.8, 34, .15, 0]],
  [DF + .1, [-4.3, 1.9, -5, 0, 0, 0, 34, .26, 0]],
  [DF + .85, [-5.2, 1.2, -4, 0, 0, 0, 34, .26, 0]],
  [at(M, .06), [3.5, -2.6, -24, 0, -.4, 0, 42, 0, .05]],
  [at(M, .5), [0, -3.4, -23, 0, .5, 0, 42, 0, .09]],
  [at(M, 1), [-1.6, -3.1, -22, 0, .6, 0, 42, 0, .09]],
  [SO + .22, [0, -1.4, -24, 0, .6, 0, 42, .22, .04]],
  [SO + .8, [2.4, .2, -24, 0, .8, 0, 42, .22, .04]],
  [CT + .1, [-9.5, 1.7, -13, -.4, .3, 0, 34, .2, .04]],
  [CT + 1, [-12.5, 1.1, -7.4, -.4, .4, 0, 32, .05, .12]],
]);
// Phones: subject in the upper half of the screen.
const phoneShift = track([
  [L, [0, .13]], [at(L, 1), [0, .13]], [at(P, .06), [0, .2]], [at(P, 1), [0, .2]], [at(G, .06), [-.045, .03]], [at(G, 1), [-.045, .03]], [at(H, .04), [0, .2]], [at(H, 1), [0, .2]],
  [HF + .06, [.04, .24]], [HF + .9, [0, .2]], [at(D, 1), [0, .2]], [at(S, .06), [0, .19]], [at(S, 1), [0, .19]], [DF + .06, [.04, .24]], [DF + .9, [0, .24]], [at(M, .06), [0, .14]], [at(M, 1), [0, .14]], [SO + .1, [0, .25]], [SO + .9, [0, .25]], [CT + .2, [0, .2]], [CT + 1, [0, .06]],
]);
// Phones: how far the camera steps back so the whole subject fits a narrow screen.
const phoneBack = track([
  [L, [1.5]], [at(L, 1), [1.4]], [at(P, .2), [1.3]], [at(P, 1), [1.3]], [at(G, .06), [1.52]], [at(G, 1), [1.52]], [at(H, .04), [1.32]], [at(H, .3), [1.32]], [at(H, .4), [1.2]], [at(H, .6), [1.2]], [at(H, .78), [1.36]], [at(H, 1), [1.36]],
  [HF + .1, [1]], [HF + .9, [1.1]], [at(D, .06), [1.2]], [at(D, .3), [1.2]], [at(D, .44), [1.06]], [at(D, 1), [1.1]], [at(S, .1), [1]], [at(M, 0), [1]], [at(M, .2), [1.24]], [at(M, 1), [1.24]], [SO + .2, [1]], [CT, [1]], [CT + .2, [1.36]], [CT + 1, [1.36]],
]);

export async function createScene({ canvas, lite, reduced, onReady }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, .1, 420);
  scene.environment = makeEnv(renderer); scene.environmentIntensity = .85;

  const key = new THREE.DirectionalLight('#dcebf4', 1.9); key.position.set(-5, 8, -7); scene.add(key);
  const rim = new THREE.DirectionalLight('#ffc78a', 1.1); rim.position.set(9, 1.2, 4.5); scene.add(rim);
  scene.add(new THREE.HemisphereLight('#7f98a8', '#0a0f14', .35));

  const world = createWorld({ lite }); scene.add(world.group);
  const [craft, swarm] = await Promise.all([createAircraft({ points: lite ? 11000 : 26000 }), createSwarm(lite ? { count: 420, active: 64 } : { count: 820, active: 96 })]);
  const drone = createDrone();
  const craftRig = new THREE.Group(), droneRig = new THREE.Group();
  craftRig.add(craft.group); droneRig.add(drone.group); scene.add(craftRig, droneRig, swarm.group);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: lite ? 2 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c=texture2D(tDiffuse,vUv); bvec3 bad=notEqual(c.rgb,c.rgb); if(any(bad)) c.rgb=vec3(0.); gl_FragColor=vec4(min(max(c.rgb,0.),vec3(2.6)),1.); }' }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .42, .62, .82); composer.addPass(bloom); composer.addPass(new OutputPass());

  let W = 1, Hh = 1, dpr = 1, maxDpr = lite ? 1.6 : 1.75;
  const ribs = [...craft.ribbons, swarm.tracks];
  function resize() {
    W = canvas.clientWidth || innerWidth; Hh = canvas.clientHeight || innerHeight;
    dpr = Math.min(devicePixelRatio || 1, maxDpr);
    renderer.setPixelRatio(dpr); renderer.setSize(W, Hh, false); composer.setPixelRatio(dpr); composer.setSize(W, Hh);
    ribs.forEach(r => r.material.uniforms.uRes.value.set(W, Hh));
    world.starU.uPx.value = dpr; craft.cloud.material.uniforms.uPx.value = dpr * Hh / 800; swarm.lights.material.uniforms.uPx.value = dpr * Hh / 800;
  }

  const st = { T: 0, want: 0, time: 0, drag: 0, dragV: 0, mx: 0, my: 0, px: 0, py: 0, decision: null, dec: 0, settle: 0, watch: 0 };
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), hit = new THREE.Vector3(), nrm = new THREE.Vector3(), tmp = new THREE.Vector3();

  const craftX = track([[at(P, 1), 0], [at(G, .08), -1.9], [at(G, .95), -1.7], [at(H, .02), 0], [HF + .74, 0], [HF + .86, -3], [HF + 1, -70]]);
  const craftYaw = track([[at(P, 1), 0], [at(G, .08), -.16], [at(G, .95), .1], [at(H, .02), 0], [HF, 0], [HF + .72, .5], [HF + .78, 0]]);

  function pose(T, dt) {
    const t = st.time, wide = W / Hh > .95;
    // Aircraft ---------------------------------------------------------------
    const dissolve = smooth(T, at(L, .82), at(P, .04)), gather = smooth(T, at(P, .08), at(P, .38));
    const draw = smooth(T, at(P, .34), at(P, .62)), build = smooth(T, at(P, .64), at(P, .92));
    const inPromise = T > at(L, .8) && T < at(P, 1.2);
    let solid = inPromise ? (T < at(P, .05) ? 1 - dissolve : build) : 1, lines = inPromise ? smooth(draw, 0, .1) : 0, dr = draw, pts = inPromise ? dissolve * (1 - smooth(build, .8, 1)) : 0;
    let ga = inPromise ? (T < at(P, .05) ? 1 - dissolve * dissolve : gather) : 1;
    if (T > at(H, 1) && T < HF + .8) { // drawing view behind the project file
      const inn = smooth(T, at(H, 1.04), HF + .08), out = smooth(T, HF + .6, HF + .74);
      solid = Math.max(1 - inn, out); lines = Math.max(inn * (1 - out), 0); dr = 1; lines = solid < 1 ? 1 : 0;
    }
    const explode = window4(T, at(H, .22), at(H, .4), at(H, .56), at(H, .7));
    const flowIn = smooth(T, at(H, .66), at(H, .84)), flowOut = 1 - smooth(T, at(H, 1.02), at(H, 1.16));
    const go = smooth(T, HF + .66, HF + .84), end = T > CT - .15;
    const cruise = T < at(L, 1) ? .34 * (1 - dissolve) : 0;
    const shown = T < HF + 1 || end; craftRig.visible = shown;
    if (shown) {
      craft.set({ gather: ga, points: pts, draw: dr, lines, solid, explode, time: t,
        flowA: Math.max(flowIn * flowOut * .8, (T < at(L, .9) ? .16 * (1 - dissolve) : 0), end ? .14 : 0), vortA: smooth(T, at(H, .76), at(H, .9)) * flowOut, flowHead: T > H && T < HF ? flowIn : 1 });
      const calm = 1 - Math.max(explode, inPromise ? 1 : 0);
      craftRig.position.set(end ? 0 : craftX(T), Math.sin(t * .5) * .07 * calm + (T > G - .1 && T < H ? smooth(T, G - .1, at(G, .08)) * (1 - smooth(T, at(G, .95), at(H, .02))) * .75 : 0), T > G - .2 && T < H ? smooth(T, G - .1, at(G, .08)) * (1 - smooth(T, at(G, .95), at(H, .02))) * 2.4 : 0);
      craftRig.rotation.set(Math.sin(t * .37) * .028 * calm - go * .5 * (1 - smooth(T, HF + .9, HF + 1)), craftYaw(end ? CT : T) + (T < HF + .6 || end ? st.drag : 0), Math.sin(t * .31) * .012 * calm + go * .04);
      craft.uni.uTime.value = t; craft.ribbons.forEach(r => { r.material.uniforms.uTime.value = t * .8; });
    }
    // Feature drone ------------------------------------------------------------
    const inG = T > at(P, .98) && T < at(H, .12), inD = T > HF + .78 && T < at(S, .12), inF = T > at(S, 1.02) && T < M + .02;
    droneRig.visible = inG || inD || inF;
    if (droneRig.visible) {
      const ex = window4(T, at(D, .28), at(D, .46), at(D, .7), at(D, .9)), hov = 1 - ex;
      drone.set(inD ? ex : 0, dt, 1);
      let p = [0, 0, 0], sc = 1, yaw = 0, roll = 0;
      if (inG) { const a = smooth(T, at(P, .98), at(G, .1)), b = smooth(T, at(G, .96), at(H, .1)); p = [lerp(9, wide ? 3.9 : 2.2, a) + b * 7, lerp(3, wide ? -.15 : -1.5, a) + b * 3, -3.6]; sc = wide ? 1.12 : .95; yaw = lerp(1, -.35, a) - b; roll = (1 - a) * .5 - b * .4; }
      if (inD) { const a = smooth(T, HF + .8, at(D, .06)), b = smooth(T, at(D, .98), at(S, .1)); p = [lerp(7, 0, a), lerp(2.6, 0, a) + b * 3, lerp(4, 0, a) + b * 8]; yaw = lerp(1.4, 0, a) + st.drag; roll = (1 - a) * .6; sc = 1 - b * .86; }
      if (inF) { yaw = t * .16 + st.drag; }
      droneRig.position.set(p[0], p[1] + Math.sin(t * .9) * .045 * hov, p[2]);
      droneRig.rotation.set(Math.sin(t * .7) * .03 * hov + roll * .4, yaw, Math.cos(t * .8) * .03 * hov + roll); droneRig.scale.setScalar(sc);
      drone.eye.rotation.set(0, Math.sin(t * .5) * .3 * hov, Math.sin(t * .33) * .16 * hov);
    }
    // Drone system -----------------------------------------------------------------
    const sIn = smooth(T, at(D, .96), at(S, .06)), sOut = smooth(T, at(S, 1.02), at(S, 1.16)), mIn = smooth(T, M - .1, at(M, .06));
    const alpha = T < DF ? sIn * (1 - sOut) : mIn;
    const show = smooth(T, at(M, .04), at(M, .42)), toMark = smooth(T, at(M, 1.02), SO + .16), drift = smooth(T, SO + .82, CT + .1);
    st.settle += ((st.decision === 'routine' ? 1 : 0) - st.settle) * (1 - Math.exp(-dt * 1.7)); st.watch += ((st.decision === 'review' ? 1 : 0) - st.watch) * (1 - Math.exp(-dt * 1.7));
    const dev = smooth(T, at(S, .48), at(S, .64));
    swarm.update(t, dt, { alpha: alpha * (1 - smooth(T, CT + .1, CT + .3)), organise: T > DF ? 1 : smooth(T, at(S, .2), at(S, .44)), dev: T > DF ? 0 : dev, watch: st.watch, settle: st.settle, dim: T > DF ? 0 : dev * (1 - st.settle), show, toMark, drift, pointer: st.pointer });
    const dv = T > DF ? 0 : dev * (1 - st.settle) * alpha;
    world.terrU.uMark.value.set(swarm.flagPos.x, swarm.flagPos.z, 1.7 + .12 * Math.sin(t * 2), dv);
    // World -------------------------------------------------------------------
    world.time.value = t; world.cloudU.uSpeed.value = t * .12;
    const cl = Math.max(1 - smooth(T, at(L, .7), at(P, .05)), smooth(T, at(H, .7), at(H, .95)) * (1 - smooth(T, at(H, 1), at(H, 1.15))) * .8, smooth(T, CT - .05, CT + .3), smooth(T, HF + .64, HF + .8) * (1 - smooth(T, HF + .9, D + .02)) * .8);
    const te = Math.max(sIn * (1 - smooth(T, at(S, 1.04), at(S, 1.18))), mIn * (1 - smooth(T, SO + .7, CT)));
    const gl = Math.max(cl, te * .75, .12);
    world.set({ cloud: cl, terr: te, glow: gl, warm: cl * 1.1 + te * .25, star: lerp(.5, 1, Math.max(cl, te)), scan: smooth(T, at(S, .18), at(S, .4)) * (T < DF ? 1 : .5) });
    rim.intensity = .35 + cl * .5;
    // Camera -------------------------------------------------------------------------
    const k = camWide(T), ph = !wide; let [x, y, z, tx, ty, tz, fov, sx, sy] = k;
    if (ph) { [sx, sy] = phoneShift(T); fov = Math.min(74, fov * lerp(1.95, 1.3, clamp((W / Hh - .45) / .5))); if (T > at(M, 0) - .1 && T < CT) fov = Math.min(80, fov * 1.05);
      const [b0] = phoneBack(T), b = lerp(b0, 1, clamp((W / Hh - .5) / .35)); x = tx + (x - tx) * b; if (y > 0) y = ty + (y - ty) * b; z = tz + (z - tz) * b; }
    else if (W / Hh < 1.45) fov *= lerp(1.32, 1, (W / Hh - .95) / .5);
    const par = reduced ? 0 : 1; x += st.px * .5 * par; y += -st.py * .3 * par;
    camera.position.set(x, y, z); camera.fov = fov; camera.lookAt(tx, ty, tz);
    camera.setViewOffset(W, Hh, -sx * W, sy * Hh, W, Hh); camera.updateMatrixWorld();
  }

  function project(vec, group, out) {
    tmp.copy(vec); if (group) group.localToWorld(tmp); tmp.project(camera);
    out.x = (tmp.x * .5 + .5) * W; out.y = (-tmp.y * .5 + .5) * Hh; out.behind = tmp.z > 1; return out;
  }

  let last = performance.now(), slow = 0, seen = 0, frozen = false;
  function frame(now) {
    const dt = Math.min(.05, Math.max(.001, (now - last) / 1000)), raw = now - last; last = now;
    if (!reduced) st.time += dt;
    if (reduced) st.T = st.want; else st.T += (st.want - st.T) * (1 - Math.exp(-Math.min(raw / 1000, 1) * 7.5));
    if (Math.abs(st.want - st.T) < .00002) st.T = st.want;
    st.drag += st.dragV * dt; st.dragV *= Math.exp(-dt * 2.4); if (!st.holding) st.drag *= Math.exp(-dt * .55);
    st.px += (st.mx - st.px) * (1 - Math.exp(-dt * 3)); st.py += (st.my - st.py) * (1 - Math.exp(-dt * 3));
    pose(st.T, dt);
    if (st.hover && st.T > S && st.T < DF && !reduced) {
      ray.setFromCamera({ x: st.mx, y: -st.my }, camera); camera.getWorldDirection(nrm); plane.setFromNormalAndCoplanarPoint(nrm, tmp.set(0, -1, st.T > at(S, .5) ? -6 : -3)); st.pointer = ray.ray.intersectPlane(plane, hit);
    } else st.pointer = null;
    composer.render(dt);
    // Lower the resolution if this device cannot keep up.
    if (raw < 200) { seen++; slow = slow * .96 + raw * .04; if (seen > 90 && slow > 25 && maxDpr > .8) { maxDpr = Math.max(.8, maxDpr * .82); seen = 0; resize(); } }
  }

  resize(); pose(0, .016);
  await renderer.compileAsync(scene, camera).catch(() => {});
  onReady && onReady();
  const anchors = {
    'hsa:nose': [craft.group, craft.anchors.nose], 'hsa:wing': [craft.parts.find(p => p.userData.name === 'wing' && p.userData.side < 0), craft.anchors.wing],
    'hsa:fins': [craft.parts.find(p => p.userData.name === 'fin' && p.userData.side < 0), craft.anchors.fins], 'hsa:core': [craft.parts.find(p => p.userData.name === 'core'), craft.anchors.core],
    'drone:rotor': [drone.body, drone.anchors.rotor], 'drone:board': [drone.body, drone.anchors.board], 'drone:battery': [drone.body, drone.anchors.battery], 'drone:cam': [drone.body, drone.anchors.cam],
    flag: [null, swarm.flagPos],
  };
  const anchor = (id, out) => project(anchors[id][1], anchors[id][0], out);
  return { st, frame, anchor, resize, project, craft, drone, craftRig, droneRig, swarm, renderer, camera, pose, composer, at, get size() { return [W, Hh]; }, get dpr() { return dpr; } };
}
