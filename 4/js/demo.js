// A virtual oak table for devices without a camera: the same interface as ar.js, but the "camera picture" is a rendered room.
import * as THREE from 'three';
import { loadModels } from './models.js';

const TW = 1.24, TD = .8, V3 = THREE.Vector3, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const SET = [ // prop, x, z, turn
  ['laptop', -.36, -.17, .42], ['mug', .30, .17, -.5], ['books', .33, -.21, -.25], ['plant', -.12, .24, .3],
];

export async function createDemo({ renderer, base, onStatus = () => { } }) {
  const r = renderer, lib = await loadModels(base + 'props/', r, null, Math.min(screen.width, screen.height) < 600 ? 1024 : 0), L = new THREE.TextureLoader(), load = f => new Promise((ok, no) => L.load(base + 'props/' + f, ok, undefined, no));
  const [wood, room] = await Promise.all([load('wood.webp'), load('room.webp')]); for (const t of [wood, room]) t.colorSpace = THREE.SRGBColorSpace; wood.anisotropy = 8;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(56, 1, .03, 40), rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  // the room: a soft backdrop all round (the picture and its mirror image) and a floor
  room.wrapS = THREE.MirroredRepeatWrapping; room.repeat.set(2, 1);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 4.85, 64, 1, true), new THREE.MeshBasicMaterial({ map: room, side: THREE.BackSide })); back.position.y = .72; scene.add(back);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3.7, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: floorMap(), color: new THREE.Color(.46, .40, .36) })); floor.position.y = -.75; scene.add(floor);
  const top = new THREE.Mesh(new THREE.CircleGeometry(3.7, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(.86, .82, .76) })); top.position.y = 2.6; scene.add(top);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 9.6, 10.5) })); win.position.set(-2.6, 1.25, 1.1); win.lookAt(0, 0, 0); scene.add(win);
  const pm = new THREE.PMREMGenerator(r), env = pm.fromScene(scene, .02).texture; pm.dispose(); scene.remove(win, top); scene.environment = env; scene.environmentIntensity = .85;
  const sun = new THREE.DirectionalLight('#fff4e4', 1.5); sun.position.set(-1.0, 2.2, .5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.normalBias = .003; Object.assign(sun.shadow.camera, { left: -.8, right: .8, top: .8, bottom: -.8, near: .5, far: 5 }); scene.add(sun);
  // props
  const props = new THREE.Group(); scene.add(props);
  for (const [n, x, z, a] of SET) { const M = lib[n]; if (!M) continue; const P = M.parts.hull, m = new THREE.Mesh(P.g, new THREE.MeshStandardMaterial({ map: M.map, normalMap: M.normalMap, roughnessMap: M.rm, metalnessMap: M.rm, roughness: 1, metalness: 1 })); if (M.meta.objN) m.material.normalMapType = THREE.ObjectSpaceNormalMap; if (n === 'mug') m.material.onBeforeCompile = q => { q.fragmentShader = q.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = max(roughnessFactor, .62);'); }; m.scale.setScalar(P.ext); m.position.set(x, 0, z); m.rotation.y = a; m.castShadow = m.receiveShadow = true; props.add(m); }
  scene.updateMatrixWorld(true);

  // the height map: looked at from straight above
  const cell = .005, nx = Math.round(TW / cell), nz = Math.round(TD / cell), oc = new THREE.OrthographicCamera(-TW / 2, TW / 2, TD / 2, -TD / 2, .01, 3); oc.position.set(0, 2, 0); oc.up.set(0, 0, -1); oc.lookAt(0, 0, 0); oc.updateMatrixWorld();
  const hr = new THREE.WebGLRenderTarget(nx, nz, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), hm = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float y; void main(){ vec4 w = modelMatrix * vec4(position, 1.); y = w.y; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying float y; void main(){ gl_FragColor = vec4(y, 0., 0., 1.); }' });
  const hs = new THREE.Scene(); hs.overrideMaterial = hm; scene.remove(props); hs.add(props); r.setRenderTarget(hr); r.setClearColor(0, 0); r.clear(); r.render(hs, oc); const px = new Float32Array(nx * nz * 4); r.readRenderTargetPixels(hr, 0, 0, nx, nz, px); r.setRenderTarget(null); hr.dispose(); hs.remove(props); scene.add(props);
  const height = new Float32Array(nx * nz), mask = new Uint8Array(nx * nz).fill(1), confidence = new Float32Array(nx * nz).fill(1); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const y = px[((nz - 1 - j) * nx + i) * 4]; height[j * nx + i] = y > .004 ? y : 0; }
  const surface = { cell, nx, nz, origin: [-TW / 2 + cell / 2, -TD / 2 + cell / 2], height, mask, confidence, unitsPerMetre: 1, toWorld: new THREE.Matrix4().toArray(), light: { dir: [-.405, .891, .2025], key: .4 } };
  // soft contact light for the table top, traced over the height map
  const BW = nx, BH = nz, bk = new Uint8Array(BW * BH * 4), H = (x, z) => { const i = Math.floor((x + TW / 2) / cell), j = Math.floor((z + TD / 2) / cell); return i < 0 || j < 0 || i >= nx || j >= nz ? 0 : height[j * nx + i]; };
  for (let j = 0; j < BH; j++) for (let i = 0; i < BW; i++) { const x = (i + .5) / BW * TW - TW / 2, z = (j + .5) / BH * TD - TD / 2; let s = 0, q = 0; const inside = H(x, z) > 0; for (let k = 0; k < 14; k++) { const a = (k + .5) / 14 * 6.283, w = 1 + 1.1 * Math.max(0, Math.cos(a - 2.68)); let h = 0; for (let d = .006; d < .34; d *= 1.32) h = Math.max(h, H(x + Math.cos(a) * d, z + Math.sin(a) * d) / d); const e = h / Math.hypot(1, h); s += w * (1 - e); q += w; } const v = inside ? .3 : s / q; let lit = 0; const RAYS = 26;
    for (let k = 0; k < RAYS; k++) { const r = Math.sqrt((k + .5) / RAYS) * .42, a = k * 2.39996, lx = -.455 + r * Math.cos(a), lz = .227 + r * Math.sin(a); let t = .008, free = 1; for (; t < .3; t *= 1.24) if (H(x + lx * t, z + lz * t) > t + .003) { free = 0; break; } lit += free; }
    bk.set([v * 255, inside ? 140 : lit / RAYS * 255, 0, 255], (j * BW + i) * 4); }
  const bake = new THREE.DataTexture(bk, BW, BH); bake.magFilter = bake.minFilter = THREE.LinearFilter; bake.needsUpdate = true;
  const wm = new THREE.MeshStandardMaterial({ map: wood, roughness: .52, metalness: 0, bumpMap: wood, bumpScale: .6 }); wm.onBeforeCompile = s => { s.uniforms.bake = { value: bake }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvB = vec2(position.x / ${TW.toFixed(3)} + .5, position.z / ${TD.toFixed(3)} + .5);`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; uniform sampler2D bake;').replace('#include <opaque_fragment>', 'vec2 bl = texture2D(bake, vB).rg; outgoingLight *= mix(.40, 1., bl.r) * mix(.74, 1., bl.g);\n#include <opaque_fragment>'); };
  const plate = new THREE.Mesh(roundedTop(TW, TD, .036, .012), wm); plate.receiveShadow = false; plate.castShadow = true; scene.add(plate); wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.05, .71, .05), new THREE.MeshStandardMaterial({ color: '#5b3a22', roughness: .6 })); l.position.set(x * (TW / 2 - .06), -.39, z * (TD / 2 - .06)); scene.add(l); }

  const orb = { az: .55, el: .72, d: 1.12, x: 0, z: .02, taz: .55, tel: .72, td: 1.12, tx: 0, tz: .02, idle: 0 }; let W = 4, HH = 4, running = false, raf = 0, last = null, t0 = 0, manual = false, shadowed = 0;
  const f = { position: [0, 0, 0], quaternion: [0, 0, 0, 1], projection: new Float32Array(16), texture3: rt.texture, textureSize: [4, 4], uv: [1, 0, 0, 0, 1, 0, 0, 0, 1], tracking: 'normal', light: { intensity: .4, r: 1.03, g: 1, b: .95 } };
  const aim = (o) => { const asp = W / HH, fit = asp < .8 ? 1.5 : asp < 1.2 ? 1.12 : .95, d = o.d * fit; cam.aspect = asp; cam.fov = asp < 1 ? 58 : 44; cam.position.set(o.x + Math.cos(o.az) * Math.cos(o.el) * d, Math.sin(o.el) * d, o.z + Math.sin(o.az) * Math.cos(o.el) * d); cam.lookAt(o.x, .01, o.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
  // the closest view that keeps every point inside the free part of the screen (margins as shares of it: left, top, right, bottom)
  function frameAll(pts, m, azs, now) {
    let best = null; const v = new THREE.Vector3(), L = m[0] * 2 - 1, R = 1 - m[2] * 2, T = 1 - m[1] * 2, B = m[3] * 2 - 1; let cx = 0, cz = 0; for (const q of pts) { cx += q.x / pts.length; cz += q.z / pts.length; }
    for (const az of azs) for (const el of W < HH ? [1.02, .8] : HH / W < .62 ? [.6, .8] : [.72, .9]) for (let d = .6; d < 2.4 && (!best || d < best.d - .05); d += .04) {
      const o = { az, el, d, x: cx, z: cz }; let ok = false; for (let k = 0; k < 7; k++) {
        aim(o); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const q of pts) { v.copy(q).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
        ok = x0 >= L && x1 <= R && y0 >= B && y1 <= T; if (ok || x1 - x0 > R - L + .02 || y1 - y0 > T - B + .02) break; const h = Math.tan(cam.fov * Math.PI / 360) * cam.position.distanceTo(v.set(o.x, .01, o.z)), ex = ((x0 + x1) - (L + R)) / 2 * h * cam.aspect, ey = ((y0 + y1) - (T + B)) / 2 * h / Math.sin(el), c = Math.cos(az), n = Math.sin(az); o.x += n * ex - c * ey; o.z += -c * ex - n * ey;
      }
      if (ok) { best = o; break; }
    }
    if (best) { let t = best.az; while (t - orb.taz > Math.PI) t -= 2 * Math.PI; while (t - orb.taz < -Math.PI) t += 2 * Math.PI; orb.taz = t; orb.tel = best.el; orb.td = best.d; orb.tx = best.x; orb.tz = best.z; if (now) { orb.az = orb.taz; orb.el = orb.tel; orb.d = orb.td; orb.x = orb.tx; orb.z = orb.tz; } } return best;
  }
  function draw(dt) {
    orb.idle += dt; if (orb.idle > 3 && !manual && api.drift) orb.taz += dt * .035; const k = 1 - Math.exp(-dt * 9); orb.az += (orb.taz - orb.az) * k; orb.el += (orb.tel - orb.el) * k; orb.d += (orb.td - orb.d) * k; orb.x += (orb.tx - orb.x) * k; orb.z += (orb.tz - orb.z) * k;
    aim(orb);
    const sm = r.shadowMap.autoUpdate, tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = false; if (shadowed < 2) { r.shadowMap.needsUpdate = true; shadowed++; } const ac = r.autoClear; r.autoClear = true; r.setRenderTarget(rt); r.render(scene, cam); r.setRenderTarget(null); r.autoClear = ac; r.shadowMap.autoUpdate = sm; r.toneMapping = tm;
    cam.position.toArray(f.position); cam.quaternion.toArray(f.quaternion); cam.projectionMatrix.toArray(f.projection); last = f; api.onFrame(f);
  }
  const loop = t => { if (!running) return; raf = requestAnimationFrame(loop); const dt = Math.min(.05, (t - t0) / 1000 || .016); t0 = t; draw(dt); };
  const api = {
    kind: 'demo', virtual: true, drift: false, frameAll, env, orb, onFrame: () => { }, unitsPerMetre: 1, table: { found: true, point: [0, 0, 0], normal: [0, 1, 0] }, get frame() { return last; },
    async start(o = {}) { running = true; manual = !!o.stepped; onStatus({ state: 'table' }); if (!manual) raf = requestAnimationFrame(loop); else draw(.016); }, async step(dt = 1 / 60) { draw(dt); return f; },
    turn(dx, dy) { orb.idle = 0; orb.taz -= dx * 3.4; orb.tel = clamp(orb.tel + dy * 2.4, .2, 1.38); }, zoom(k) { orb.idle = 0; orb.td = clamp(orb.td * k, .38, 2.4); }, pan(dx, dy) { orb.idle = 0; const c = Math.cos(orb.az), s = Math.sin(orb.az); orb.tx = clamp(orb.tx + (s * -dx - c * dy) * orb.td * -1, -.5, .5); orb.tz = clamp(orb.tz + (c * dx - s * dy) * orb.td * -1, -.32, .32); },
    hitTable() { return null; }, startScan(cb) { cb?.({ progress: 1, keyframes: 12, hint: 'done' }); }, async finishScan() { return surface; }, lockTable() { }, recenter() { orb.taz = .55; orb.tel = .72; orb.td = 1.12; orb.tx = 0; orb.tz = .02; }, pause() { running = false; cancelAnimationFrame(raf); }, resume() { if (!running && !manual) { running = true; t0 = performance.now(); raf = requestAnimationFrame(loop); } },
    resize(w, h) { W = w; HH = h; rt.setSize(w, h); f.textureSize = [w, h]; }, 
    /** gives all of the room back (about 200 MB of pictures) before the camera starts; the light `env` stays, the game may still use it */
    stop() { running = false; cancelAnimationFrame(raf); rt.dispose(); sun.dispose(); const T = new Set([bake]); scene.traverse(o => { o.geometry?.dispose(); if (!o.material) return; for (const v of Object.values(o.material)) if (v?.isTexture) T.add(v); o.material.dispose(); }); T.forEach(t => t.dispose()); },
  };
  return api;
}

// parquet far below the table, out of focus, darker towards the walls
function floorMap() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#8a5c3c'; g.fillRect(0, 0, 512, 512); let s = 9; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let y = 0; y < 512; y += 26) for (let x = -(R() * 160); x < 512;) { const w = 110 + R() * 130, k = .72 + R() * .5; g.fillStyle = `rgb(${138 * k},${92 * k},${60 * k})`; g.fillRect(x, y, w, 25); x += w + 1.5; } g.filter = 'blur(5px)'; g.drawImage(c, 0, 0); g.filter = 'none'; const v = g.createRadialGradient(256, 256, 60, 256, 256, 262); v.addColorStop(0, 'rgba(10,6,4,.62)'); v.addColorStop(.42, 'rgba(10,6,4,.12)'); v.addColorStop(1, 'rgba(10,6,4,.55)'); g.fillStyle = v; g.fillRect(0, 0, 512, 512); const e = g.createRadialGradient(256, 256, 120, 256, 256, 255); e.addColorStop(0, '#000'); e.addColorStop(.45, 'rgba(0,0,0,.92)'); e.addColorStop(1, 'rgba(0,0,0,0)'); g.globalCompositeOperation = 'destination-in'; g.fillStyle = e; g.fillRect(0, 0, 512, 512); g.globalCompositeOperation = 'source-over'; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// table plate with a softly rounded edge; the grain runs along x
function roundedTop(w, d, t, r) {
  const s = new THREE.Shape(), a = w / 2 - r, b = d / 2 - r; s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: t - 2 * r, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 5, curveSegments: 1 }); g.rotateX(-Math.PI / 2); g.translate(0, -(t - r), 0); g.computeVertexNormals(); const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (w + .02) + .5, p.getZ(i) / (w + .02) + .5 + p.getY(i)); return g;
}
