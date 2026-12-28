// Loads the packed vehicles and builds the pictures of them: hull > turret > gun, wheels, rotors, and the pieces they burst into.
import * as THREE from 'three';

const bytes = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
export const TEAM = [{ tint: [2.05, 1.86, 1.42], glow: [.12, .62, 1.0], ui: '#5bb8ff' }, { tint: [1.02, 1.08, 1.2], glow: [1.0, .12, .04], ui: '#ff5a45' }, { tint: [1.32, 2.2, 1.22], glow: [.18, 1.0, .3], ui: '#46d27c' }];

/** once a picture is a texture its source goes: Safari keeps a second unpacked copy of it otherwise */
export const letGo = (t) => { const i = t.image; t.onUpdate = null; t.source.data = { width: i.width, height: i.height }; i.close?.(); if (i.getContext) i.width = i.height = 1; };
/** most: the widest picture to keep (a phone shows the props small) */
export async function loadModels(base, renderer, onProgress, most = 0) {
  const phone = Math.min(screen.width, screen.height) < 600, small = (i, most) => { const c = document.createElement('canvas'), k = most / Math.max(i.width, i.height); c.width = i.width * k; c.height = i.height * k; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); return c; };
  const L = new THREE.TextureLoader(), lib = {}, data = await (await fetch(base + 'models.json')).json(), names = Object.keys(data); let done = 0;
  const tex = (f, srgb, top = most) => new Promise((ok, no) => L.load(base + f, t => { if (top && t.image.width > top) t.image = small(t.image, top); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.onUpdate = letGo; ok(t); }, undefined, no));
  await Promise.all(names.map(async n => {
    const D = data[n], [a, nn, m] = await Promise.all([tex(n + '_a.webp', true), tex(n + '_n.webp'), tex(n + '_m.webp', false, phone ? 512 : most)]), parts = {};      // how rough and how much metal: half the size is plenty where a vehicle is a finger wide
    for (const [k, p] of Object.entries(D.parts)) {
      const g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Int16Array(bytes(p.p)), 3, true);
      g.setAttribute('position', pos); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(p.nr)), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(p.uv)), 2, true));
      g.setIndex(new THREE.BufferAttribute(new (p.wide ? Uint32Array : Uint16Array)(bytes(p.i)), 1)); g.computeBoundingBox(); g.computeBoundingSphere();
      parts[k] = { g, ext: p.ext, pivot: D.pivots[k] || [0, 0, 0], tris: p.tris };
    }
    lib[n] = { name: n, parts, map: a, normalMap: nn, rm: m, size: D.size, emissive: D.emissive, meta: D.meta || {} };
    onProgress?.(++done / names.length);
  }));
  return lib;
}

const noise = new THREE.DataTexture((() => {                                 // tiling value noise, 128², 4 octaves in r, detail in g
  const N = 128, d = new Uint8Array(N * N * 4), R = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), gr = [8, 16, 32, 64].map(n => ({ n, v: Float32Array.from({ length: n * n }, R) }));
  const at = (q, x, y) => { const u = x * q.n, v = y * q.n, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), f = (p, r) => q.v[(r % q.n) * q.n + p % q.n]; return (f(i, j) * (1 - s) + f(i + 1, j) * s) * (1 - t) + (f(i, j + 1) * (1 - s) + f(i + 1, j + 1) * s) * t; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4, a = gr.map(q => at(q, x / N, y / N)); d[k] = 255 * (a[0] * .5 + a[1] * .25 + a[2] * .15 + a[3] * .1); d[k + 1] = 255 * (a[2] * .5 + a[3] * .5); d[k + 2] = 255 * R(); d[k + 3] = 255; }
  return d;
})(), 128, 128, THREE.RGBAFormat); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;
export { noise };

// One material per vehicle: same shader program, own state (team paint, soot, glowing metal, hologram while it lands).
/** where the light of the room does not reach: a map of the table (render.js) */
export const ROOM = { uLit: { value: null }, uLitBox: { value: new THREE.Vector4(0, 0, 1, 1) } };
export function vehicleMaterial(M, team) {
  const T = TEAM[team], m = new THREE.MeshStandardMaterial({ map: M.map, normalMap: M.normalMap, roughnessMap: M.rm, metalnessMap: M.rm, roughness: 1, metalness: 1, envMapIntensity: 1.0, shadowSide: THREE.DoubleSide }); if (M.meta.objN) m.normalMapType = THREE.ObjectSpaceNormalMap;
  const u = m.userData.u = { uBurn: { value: 0 }, uHeat: { value: 0 }, uTint: { value: new THREE.Vector3(...T.tint) }, uGlow: { value: new THREE.Vector3(...T.glow) }, uPower: { value: M.emissive ? 1 : 0 }, uNoise: { value: noise }, uDirt: { value: .35 }, uTime: { value: 0 }, uLow: { value: M.parts.turret ? 0 : -M.size[1] * .5 } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, ROOM);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb, vWo; varying float vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOb = position * length(modelMatrix[0].xyz); vOn = normal.y; vWo = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uBurn, uHeat, uPower, uDirt, uTime; uniform vec3 uTint, uGlow; uniform sampler2D uNoise;
      float gBurn; float gN; varying vec3 vOb, vWo; varying float vOn; uniform float uLow; uniform sampler2D uLit; uniform vec4 uLitBox;`)
      // in the shade of a real thing the room's main light is gone
      .replace('#include <lights_fragment_begin>', 'float gLit = mix(texture2D(uLit, (vWo.xz - uLitBox.xy) / uLitBox.zw).r, 1., smoothstep(.5, 2., vWo.y));\n' + THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= gLit;'))
      .replace('#include <map_fragment>', `#include <map_fragment>
        gN = texture2D(uNoise, vOb.xz * .8 + vOb.y * .55).r * .6 + texture2D(uNoise, vOb.zy * 2.6 + vOb.x * .7).r * .4;
        diffuseColor.rgb *= uTint;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .245, .18), uDirt * smoothstep(.5, .75, gN) * .55);
        gBurn = smoothstep(0., .45, uBurn * 1.45 - gN);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.012, .011, .010), vec3(.11, .085, .07), smoothstep(.45, .8, gN) * .8), gBurn);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(max(roughnessFactor, .42), .94, max(gBurn, uDirt * .25 * smoothstep(.5, .75, gN)));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metalnessFactor * (1. - gBurn * .85) * .6;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float occ = mix(.30, 1., smoothstep(uLow - .03, uLow + .24, vOb.y + .11 * vOn)) * mix(.72, 1., smoothstep(-.6, .75, vOn)); reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= occ * occ;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef USE_ROUGHNESSMAP
        float em = smoothstep(.34, .85, texture2D(roughnessMap, vRoughnessMapUv).r); totalEmissiveRadiance += uGlow * em * uPower * (1. - gBurn) * 5.5;
        #endif
        float crack = smoothstep(.030, .004, abs(gN - .47)); float hot = uHeat * uHeat * (smoothstep(.44, .26, gN) * .8 + crack * .55);
        totalEmissiveRadiance += vec3(1.9, .30, .018) * hot * hot * 1.5;`);
  };
  m.customProgramCacheKey = () => 'vehicle'; return m;
}

const DISC = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
export function buildVehicle(M, team) {
  const mat = vehicleMaterial(M, team), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const add = (k, parent, rel) => { const P = M.parts[k]; if (!P) return null; const n = new THREE.Group(), me = new THREE.Mesh(P.g, mat); me.scale.setScalar(P.ext); me.castShadow = true; me.receiveShadow = true; n.add(me); n.position.set(P.pivot[0] - rel[0], P.pivot[1] - rel[1], P.pivot[2] - rel[2]); parent.add(n); return n; };
  const v = { root, body, mat, u: mat.userData.u, M, parts: {} }; v.parts.hull = add('hull', body, [0, 0, 0]);
  if (M.parts.turret) { v.turret = v.parts.turret = add('turret', body, [0, 0, 0]); if (M.parts.gun) v.gun = v.parts.gun = add('gun', v.turret, M.parts.turret.pivot); if (v.gun) v.gunX = v.gun.position.x; }
  v.spin = []; for (const k of Object.keys(M.parts)) if (/^(rot|wheel)/.test(k)) { const n = v.parts[k] = add(k, body, [0, 0, 0]); n.userData.kind = k.startsWith('rot') ? 'rot' : 'wheel'; v.spin.push(n); }
  if (M.name === 'jet' || v.spin.some(s => s.userData.kind === 'rot')) root.traverse(o => { o.castShadow = false; });   // too high above the table for a sharp shadow: a soft patch is drawn instead
  if (v.spin.some(s => s.userData.kind === 'rot')) {                          // blurred blades
    const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: v.u.uTime }, vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 p; uniform float t; void main(){ float r = length(p), a = atan(p.y, p.x); float b = .5 + .5 * cos(a * 3. + t * 37.); gl_FragColor = vec4(vec3(.05), smoothstep(1., .93, r) * smoothstep(.12, .3, r) * (.16 + .26 * b * b)); }' });
    for (const s of v.spin) { const R = Math.max(...s.children[0].geometry.boundingBox.max.toArray().filter((_, i) => i !== 1)) * s.children[0].scale.x, d = new THREE.Mesh(DISC, bm); d.scale.setScalar(R); d.position.y = (s.children[0].geometry.boundingBox.max.y + s.children[0].geometry.boundingBox.min.y) / 2 * s.children[0].scale.x; body.add(d); d.position.add(s.position); d.renderOrder = 4; v.discs = (v.discs || []).concat(d); }
  }
  return v;
}

// Splits a part into n chunks along random planes, once per model and kind; the index is regrouped, the vertices are shared.
const chunkCache = new Map();
export function chunks(M, part, n, seed = 1) {
  const key = M.name + part + n + '_' + seed; if (chunkCache.has(key)) return chunkCache.get(key);
  const P = M.parts[part], g = P.g, pos = g.attributes.position, ix = g.index.array, bb = g.boundingBox, sz = bb.getSize(new THREE.Vector3()); let s = seed * 9301 + 49297; const R = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const C = Array.from({ length: n }, (_, i) => [bb.min.x + sz.x * (i + .2 + .6 * R()) / n, bb.min.y + sz.y * R(), bb.min.z + sz.z * (.15 + .7 * R())]), out = C.map(() => []);
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i], b = ix[i + 1], c = ix[i + 2], x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3, z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3; let q = 0, d = 1e9;
    C.forEach((p, k) => { const e = (x - p[0]) ** 2 + (y - p[1]) ** 2 * 1.4 + (z - p[2]) ** 2 + Math.sin(x * 31 + y * 17 + z * 23 + k) * .012; if (e < d) { d = e; q = k; } }); out[q].push(a, b, c);
  }
  const res = out.filter(o => o.length > 60).map(o => {
    const h = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) h.setAttribute(k, g.attributes[k]); h.setIndex(new THREE.BufferAttribute(pos.count > 65535 ? new Uint32Array(o) : new Uint16Array(o), 1));
    const b = new THREE.Box3(), v = new THREE.Vector3(); for (const i of o) b.expandByPoint(v.fromBufferAttribute(pos, i)); h.boundingBox = b; h.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); return { g: h, ext: P.ext, center: b.getCenter(new THREE.Vector3()).multiplyScalar(P.ext), half: b.getSize(new THREE.Vector3()).multiplyScalar(P.ext / 2) };
  });
  chunkCache.set(key, res); return res;
}

// The burnt-out hull: most of the chunks stay together as the wreck, a few are torn away and fly.
const wreckCache = new Map();
export function wreck(M, seed) {
  const key = M.name + seed; if (wreckCache.has(key)) return wreckCache.get(key);
  const all = chunks(M, 'hull', 9, seed), vol = c => c.half.x * c.half.y * c.half.z, by = [...all].sort((a, b) => (b.center.y + b.half.y * .5) - (a.center.y + a.half.y * .5)), big = [...all].sort((a, b) => vol(b) - vol(a)).slice(0, 2);
  const fly = by.filter(c => !big.includes(c)).slice(0, Math.min(3, all.length - 3)), keep = all.filter(c => !fly.includes(c)), g = new THREE.BufferGeometry(), P = M.parts.hull; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, P.g.attributes[k]);
  let n = 0; for (const c of keep) n += c.g.index.count; const ix = new (P.g.attributes.position.count > 65535 ? Uint32Array : Uint16Array)(n); n = 0; for (const c of keep) { ix.set(c.g.index.array, n); n += c.g.index.count; } g.setIndex(new THREE.BufferAttribute(ix, 1)); g.boundingBox = P.g.boundingBox; g.boundingSphere = P.g.boundingSphere;
  const r = { g, ext: P.ext, fly }; wreckCache.set(key, r); return r;
}
