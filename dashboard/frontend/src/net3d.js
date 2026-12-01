import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { landDots, toVec } from './Globe.jsx';

// Website copy of the exhibition scene (src/stage/scene.js), kept separate so the stage stays unchanged.
// Adds: pause off screen, drag to turn, pick a cell, per-section framing, and a light mode for phones.
// 3D view of recorded simulation slots. It draws what setFrame() gives it and invents nothing:
// a beam is drawn only for a lit cell, its brightness follows transmit power, column height follows queued data.
// Location (open Arabian Sea), footprint size, altitude and satellite size are illustrative.
const CENTER = { lat: 15, lon: 64.5 };
const R = 10;
const C = { beam: 0x5fe3c0, rule: 0xf3c34f, bad: 0xff4b3e, emergency: 0xff9a4a, idle: 0x2d6f86, border: 0xf3c34f };

// Camera in the footprint frame: east (x), up (y), south (z); origin is the footprint centre.
const SHOTS = {
  hero: { pos: [-4, 11, 17], at: [0.3, 1.0, 0], fov: 40 },
  heroClose: { pos: [5.5, 7.0, 13.5], at: [0.1, 1.9, 0], fov: 40 },
  flood: { pos: [-6.4, 5.8, 9.2], at: [0, 2.0, 0], fov: 38 },
  trust: { pos: [-6.4, 6.4, 12.8], at: [0, 1.95, 0], fov: 40 },
};

const glowVert = 'varying vec3 vN; varying vec3 vV; void main(){ vec4 p = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix*p; }';

export function createStage(canvas, cells, { still = false, light = false, shot: first = 'flood', shift = () => 0, onFrame } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !light, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03060a);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 300);
  scene.add(new THREE.HemisphereLight(0xbfe6ff, 0x10202c, 1.5));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6); sun.position.set(-14, 12, 8); scene.add(sun);

  // Earth: rotated so the footprint centre is "up" (+y), north is -z, east is +x
  const up = toVec(CENTER.lat, CENTER.lon, 1);
  const north = toVec(CENTER.lat + 90, CENTER.lon, 1);
  const east = new THREE.Vector3().crossVectors(north, up).normalize();
  const basis = new THREE.Matrix4().makeBasis(east, up, north.clone().negate()).transpose();
  const earth = new THREE.Group(); earth.quaternion.setFromRotationMatrix(basis); earth.position.y = -R; scene.add(earth);
  earth.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.998, 128, 96), new THREE.ShaderMaterial({
    vertexShader: glowVert,
    fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.-max(dot(vN,vV),0.),3.); float l = .35+.65*max(dot(vN,normalize(vec3(-.5,.7,.5))),0.); gl_FragColor = vec4(vec3(.008,.026,.042)*l*1.8 + vec3(.04,.26,.33)*f, 1.); }',
  })));
  const dc = document.createElement('canvas'); dc.width = 32; dc.height = 32;
  const dg = dc.getContext('2d'); dg.fillStyle = '#fff'; dg.beginPath(); dg.arc(16, 16, 14, 0, Math.PI * 2); dg.fill();
  const round = new THREE.CanvasTexture(dc);
  const land = new THREE.BufferGeometry(); land.setAttribute('position', new THREE.Float32BufferAttribute(landDots().map((v) => v * R), 3));
  earth.add(new THREE.Points(land, new THREE.PointsMaterial({ color: 0xa5dce6, size: 0.1, map: round, alphaTest: 0.4, transparent: true, opacity: 0.95 })));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.055, 96, 64), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: glowVert,
    fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float f = pow(clamp(dot(-vN,vV),0.,1.),2.2); gl_FragColor = vec4(.16,.62,.78,f*1.5); }',
  }));
  halo.position.y = -R; scene.add(halo);

  // Stars (decorative; fixed seed so every run looks the same)
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const sp = []; for (let i = 0; i < 1800; i++) { const v = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(90 + rnd() * 60); sp.push(v.x, v.y, v.z); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfe4f2, size: 0.22, transparent: true, opacity: 0.8 })); scene.add(stars);

  // Cells, curved onto the Earth
  const xs = cells.map((c) => c.x); const ys = cells.map((c) => c.y);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2; const my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const k = 5.6 / (Math.max(...xs) - Math.min(...xs));
  const hexR = Math.hypot(cells[1].x - cells[0].x, cells[1].y - cells[0].y) * k * 0.577;
  // Areas from neighbouring regions overlap in the data, so pillars are sized to the closest pair of centres
  let near = Infinity; cells.forEach((a, i) => cells.forEach((b, j) => { if (j > i) near = Math.min(near, Math.hypot(a.x - b.x, a.y - b.y)); }));
  const pr = Math.min(hexR * 0.5, near * k * 0.46);
  const hexGeo = new THREE.CylinderGeometry(pr, pr, 1, 6); hexGeo.translate(0, 0.5, 0);
  const ringGeo = new THREE.RingGeometry(hexR * 0.9, hexR * 0.96, 6, 1, Math.PI / 6); ringGeo.rotateX(-Math.PI / 2);
  const satPos = new THREE.Vector3(-0.6, 5.1, -1.2);
  const Y = new THREE.Vector3(0, 1, 0);
  const beamUniforms = { uTime: { value: 0 } };
  const nodes = cells.map((c) => {
    const x = (c.x - mx) * k; const z = -(c.y - my) * k;
    const base = new THREE.Vector3(x, Math.sqrt(R * R - x * x - z * z) - R + 0.01, z);
    const g = new THREE.Group(); g.position.copy(base);
    g.quaternion.setFromUnitVectors(Y, new THREE.Vector3(x, base.y + R, z).normalize()); scene.add(g);
    const mat = new THREE.MeshStandardMaterial({ color: C.idle, emissive: C.idle, emissiveIntensity: 0.25, roughness: 0.35, metalness: 0.35, transparent: true, opacity: 0.9 });
    const col = new THREE.Mesh(hexGeo, mat); col.scale.y = 0.04; g.add(col);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: C.idle, transparent: true, opacity: 0.3, depthWrite: false })); ring.position.y = 0.015; g.add(ring);
    const beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uTime: beamUniforms.uTime, uColor: { value: new THREE.Color(C.beam) }, uA: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 p = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix*p; }',
      fragmentShader: 'uniform float uTime; uniform vec3 uColor; uniform float uA; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float core = pow(abs(dot(normalize(vN),normalize(vV))),2.); float q = fract(vUv.y*3.+uTime*.6); float s = smoothstep(.55,.95,q)*(1.-smoothstep(.95,1.,q)); gl_FragColor = vec4(uColor, uA*core*(.17+.16*s)); }',
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.015, pr * 1.5, 1, 32, 1, true), beamMat); beam.visible = false; scene.add(beam);
    return { base, normal: Y.clone().applyQuaternion(g.quaternion), col, mat, ring, beam, beamMat, h: 0.04, th: 0.04, a: 0, ta: 0, color: new THREE.Color(C.idle), glow: 0.25, ringA: 0.3, ringColor: new THREE.Color(C.idle), beamColor: new THREE.Color(C.beam) };
  });

  // Satellite
  const sat = new THREE.Group(); sat.position.copy(satPos); scene.add(sat);
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a94a, metalness: 0.75, roughness: 0.32, emissive: 0x4a3208, emissiveIntensity: 0.7 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe6edf2, metalness: 0.3, roughness: 0.4 });
  const panel = new THREE.MeshStandardMaterial({ color: 0x1c4d8f, emissive: 0x0b2c5c, emissiveIntensity: 1, metalness: 0.6, roughness: 0.25 });
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); sat.add(b); return b; };
  box(0.34, 0.4, 0.34, gold); box(0.4, 0.05, 0.4, white, 0, -0.23, 0); box(0.36, 0.04, 0.36, white, 0, 0.22, 0);
  [-1, 1].forEach((s) => {
    box(0.22, 0.03, 0.03, white, s * 0.28);
    for (let i = 0; i < 3; i++) {
      const x = s * (0.58 + i * 0.4); box(0.37, 0.016, 0.46, panel, x);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.37, 0.02, 0.46, 1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x9cd0ff })); e.position.x = x; sat.add(e);
    }
  });
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.05, 32), new THREE.MeshBasicMaterial({ color: C.beam })); lens.position.y = -0.28; sat.add(lens);
  sat.rotation.set(0.25, 0.35, 0);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.5, 0.6); composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // State
  let shot = SHOTS[first]; let running = false; let yaw = 0; let picked = -1; let composed = !light; let quality = Math.min(window.devicePixelRatio || 1, light ? 1.25 : 1.5); let disposed = false; let raf = 0;
  const pos = new THREE.Vector3(...shot.pos); const at = new THREE.Vector3(...shot.at); const want = new THREE.Vector3(); const tmpC = new THREE.Color();
  const lens0 = new THREE.Vector3(); let labels = [];

  let fovK = 1;
  function resize() {
    const w = canvas.clientWidth; const h = canvas.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(quality); renderer.setSize(w, h, false);
    composer.setPixelRatio(quality); composer.setSize(w, h);
    camera.aspect = w / h;
    // shift the subject to the right, clear of the text column
    const off = shift(w); if (off) camera.setViewOffset(w, h, -w * off, 0, w, h); else camera.clearViewOffset();
    // narrow canvases: widen the lens so the whole footprint stays in view
    fovK = Math.max(1, Math.min(1.22, 1.0 / camera.aspect));
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  /** f: { lit:Set, power:[], load:[], emergency:Set, border:Set, breach:Set, rule:boolean } */
  function setFrame(f) {
    nodes.forEach((n, i) => {
      const on = f.lit.has(i); const bad = f.breach.has(i); const em = f.emergency.has(i);
      n.th = 0.04 + Math.min(1.1, Math.sqrt(Math.max(0, f.load[i]) / (f.loadMax || 24000)) * 1.1);
      n.ta = on ? 0.45 + 0.55 * Math.min(1, f.power[i] / 60) : 0;
      const live = bad ? C.bad : f.rule ? C.rule : C.beam;
      n.beamColor.setHex(live);
      n.color.setHex(bad ? C.bad : em ? C.emergency : on ? live : C.idle);
      n.glow = bad ? 0.9 : em ? 0.5 : on ? 0.5 : 0.2;
      n.ringColor.setHex(bad ? C.bad : f.border.has(i) ? C.border : em ? C.emergency : C.idle);
      n.ringA = bad || em ? 0.95 : f.border.has(i) ? (f.capActive ? 0.95 : 0.45) : 0.3;
      if (i === picked) { n.ringColor.setHex(0xffffff); n.ringA = 1; }
    });
    lens.material.color.setHex(f.rule ? C.rule : C.beam);
  }

  let last = performance.now(); let slow = 0; let frames = 0; let windowStart = last;
  const dir = new THREE.Vector3(); const top = new THREE.Vector3();
  function tick(now) {
    if (disposed || !running) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000); last = now; const time = now / 1000;
    const ease = still ? 1 : 1 - Math.exp(-dt * 1.7); const fast = still ? 1 : 1 - Math.exp(-dt * 9);
    beamUniforms.uTime.value = still ? 0 : -time;
    const drift = still ? 0 : Math.sin(time * 0.16) * 0.11;
    want.set(...shot.pos).applyAxisAngle(Y, drift + yaw);
    pos.lerp(want, ease); want.set(...shot.at); at.lerp(want, ease);
    camera.position.copy(pos); camera.lookAt(at);
    if (Math.abs(camera.fov - shot.fov * fovK) > 0.01) { camera.fov += (shot.fov * fovK - camera.fov) * ease; camera.updateProjectionMatrix(); }
    if (!still) { sat.position.y = satPos.y + Math.sin(time * 0.7) * 0.05; stars.rotation.y = time * 0.003; }
    sat.updateMatrixWorld(); lens.getWorldPosition(lens0);
    nodes.forEach((n) => {
      n.h += (n.th - n.h) * fast; n.col.scale.y = n.h;
      n.mat.color.lerp(n.color, fast); n.mat.emissive.lerp(tmpC.copy(n.color), fast);
      n.mat.emissiveIntensity += (n.glow - n.mat.emissiveIntensity) * fast;
      n.ring.material.color.lerp(n.ringColor, fast); n.ring.material.opacity += (n.ringA - n.ring.material.opacity) * fast;
      n.a += (n.ta - n.a) * fast; n.beam.visible = n.a > 0.01;
      if (!n.beam.visible) return;
      n.beamMat.uniforms.uA.value = n.a; n.beamMat.uniforms.uColor.value.lerp(n.beamColor, fast);
      top.copy(n.base).addScaledVector(n.normal, n.h);
      dir.copy(lens0).sub(top); const len = dir.length();
      n.beam.position.copy(top).addScaledVector(dir, 0.5); n.beam.scale.set(1, len, 1);
      n.beam.quaternion.setFromUnitVectors(Y, dir.normalize());
    });
    if (composed) composer.render(dt); else renderer.render(scene, camera);
    const w = canvas.clientWidth; const h = canvas.clientHeight;
    labels.forEach(({ el, cell }) => {
      if (!el) return; const n = nodes[cell];
      top.copy(n.base).addScaledVector(n.normal, n.h + 0.12).project(camera);
      el.style.transform = `translate(${((top.x + 1) / 2) * w}px, ${((1 - top.y) / 2) * h}px)`;
    });
    onFrame?.();
    // Adaptive quality: if the laptop drops under ~40 fps for 3 windows, lower the resolution, then drop bloom
    frames += 1;
    if (now - windowStart > 1500) {
      const fps = (frames * 1000) / (now - windowStart); frames = 0; windowStart = now;
      canvas.dataset.fps = fps.toFixed(0); canvas.dataset.quality = quality.toFixed(2);
      slow = fps < 40 && document.visibilityState === 'visible' ? slow + 1 : 0;
      if (slow >= 3) { slow = 0; if (quality > 0.8) { quality = Math.max(0.75, quality - 0.25); resize(); } else composed = false; }
    }
  }

  /** Nearest cell to a point in canvas pixels, or -1 if nothing is close. */
  function pick(px, py) {
    const w = canvas.clientWidth; const h = canvas.clientHeight; let best = -1; let bd = 26 * 26;
    nodes.forEach((n, i) => {
      [0, 0.5, 1].forEach((f) => {
        top.copy(n.base).addScaledVector(n.normal, n.h * f).project(camera);
        const d = (((top.x + 1) / 2) * w - px) ** 2 + (((1 - top.y) / 2) * h - py) ** 2;
        if (d < bd) { bd = d; best = i; }
      });
    });
    return best;
  }
  const setRunning = (on) => {
    if (on === running || disposed) return;
    running = on; cancelAnimationFrame(raf);
    if (on) { last = performance.now(); windowStart = last; frames = 0; raf = requestAnimationFrame(tick); }
    canvas.dataset.running = on ? '1' : '0';
  };

  return {
    setRunning, pick, resize,
    turn: (d) => { yaw = Math.max(-1.2, Math.min(1.2, yaw + d)); },
    setPicked: (i) => { picked = i; },
    setFrame,
    setShot: (name) => { shot = SHOTS[name] || shot; },
    setLabels: (l) => { labels = l; },
    dispose: () => {
      disposed = true; cancelAnimationFrame(raf); ro.disconnect();
      scene.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
      bloom.dispose(); composer.dispose(); renderer.dispose();
    },
  };
}
