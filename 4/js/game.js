// The battle made visible: turns what battle.js decides into vehicles, flashes, explosions, wrecks and sounds on the real table.
import * as THREE from 'three';
import { Field } from './field.js';
import { Battle, TYPES, JET } from './battle.js';
import { buildVehicle, wreck, chunks, TEAM } from './models.js';
import { FX, Rigid } from './fx.js';
import { World, Marks } from './render.js';

const V3 = THREE.Vector3, rand = Math.random, clamp = (v, a, b) => v < a ? a : v > b ? b : v, Y = new V3(0, 1, 0);
const hex = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const RING = TEAM.map(t => hex(t.ui));

// A heavy machine gun on a pintle, a few centimetres long at real size, built from plain solids. Returns [gun, mount].
function roofGuns(max) {
  const box = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), rod = (x0, x1, y, z, r, k = 8) => new THREE.CylinderGeometry(r, r, x1 - x0, k).rotateZ(-Math.PI / 2).translate((x0 + x1) / 2, y, z);
  const fuse = L => { const g = new THREE.BufferGeometry(), I = []; let n = 0; for (const q of L) n += q.attributes.position.count; for (const k of ['position', 'normal']) { const a = new Float32Array(n * 3); let o = 0; for (const q of L) { a.set(q.attributes[k].array, o); o += q.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(a, 3)); } let b = 0; for (const q of L) { for (const i of q.index.array) I.push(i + b); b += q.attributes.position.count; } g.setIndex(I); return g; };
  const gun = fuse([box(-.01, 0, 0, .115, .032, .026), box(-.075, .002, 0, .018, .022, .034), rod(.045, .13, .003, 0, .0105), rod(.13, .205, .003, 0, .0062), rod(.2, .222, .003, 0, .0096), box(.012, -.004, .034, .05, .04, .034), box(.05, .012, -.026, .005, .06, .026), box(.05, .012, .064, .005, .06, .026), box(.05, -.02, .019, .005, .016, .116), box(.0, .021, 0, .03, .008, .008)]);
  const mount = fuse([new THREE.CylinderGeometry(.012, .017, .062, 8).translate(0, -.031, 0), new THREE.CylinderGeometry(.034, .038, .012, 14).translate(0, -.056, 0), box(0, -.018, .016, .03, .022, .005), box(0, -.018, -.016, .03, .022, .005)]);
  const mat = new THREE.MeshStandardMaterial({ color: '#34362f', roughness: .5, metalness: .65 }); return [gun, mount].map(g => { const m = new THREE.InstancedMesh(g, mat, max); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; return m; });
}

export class Game {
  constructor({ renderer, lib, fxData, audio, external = true, onEvent = () => { } }) {
    this.r = renderer; this.lib = lib; this.fxData = fxData; this.audio = audio; this.onEvent = onEvent; this.world = new World(renderer, { external }); this.scene = this.world.scene; this.cam = this.world.cam;
    this.time = 0; this.speed = 1; this.slow = 0; this.sel = new Set(); this.vis = new Map(); this.made = []; this.wrecks = []; this.jets = new Map(); this.aim = null; this.t1 = new V3(); this.t2 = new V3(); this.t3 = new V3(); this.q = new THREE.Quaternion();
    this.tips(); this.marks = new Marks(this.scene, 90);
    const rg = new THREE.CylinderGeometry(.028, .034, .26, 8).rotateZ(-Math.PI / 2), nose = new THREE.ConeGeometry(.028, .07, 8).rotateZ(-Math.PI / 2).translate(.165, 0, 0); const n = rg.attributes.position.count + nose.attributes.position.count, g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal']) { const a = new Float32Array(n * 3); a.set(rg.attributes[k].array); a.set(nose.attributes[k].array, rg.attributes[k].array.length); g.setAttribute(k, new THREE.BufferAttribute(a, 3)); } g.setIndex([...rg.index.array, ...Array.from(nose.index.array, i => i + rg.attributes.position.count)]);
    this.ammo = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#8a8d86', roughness: .5, metalness: .4 }), 60); this.ammo.count = 0; this.ammo.frustumCulled = false; this.ammo.castShadow = true; this.scene.add(this.ammo);
    this.guns = roofGuns(26); this.scene.add(...this.guns);
    this.path = this.makePath(); this.scene.add(this.path);
    this.ring = this.makeRing(); this.scene.add(this.ring); this.zoneT = 0;
    this.objVis = null; this.hqVis = new Map();
  }
  // the true end of every barrel, for shells and flashes; and the best place on every roof for the machine gun
  tips() {
    for (const [n, M] of Object.entries(this.lib)) {
      const T = TYPES[n], cab = n === 'rocket' || !M.parts?.turret, t = cab ? M.parts?.hull : M.parts.turret; if (!T || T.air || !t) continue; const P = t.g.attributes.position, e = t.ext, b = t.g.boundingBox, X = [], N = P.count, lo = b.min, sz = b.max.clone().sub(b.min); for (let i = 0; i < N; i++) if (P.getY(i) > lo.y + sz.y * .4) X.push(P.getX(i) * e, P.getY(i) * e, P.getZ(i) * e);
      let best = null, bs = -1e9; for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const x = (lo.x + sz.x * (cab ? .70 + .022 * i : .16 + .06 * i)) * e, z = (lo.z + sz.z * (.2 + .1 * j)) * e; let h = -9, H = -9, c = 0; for (let k = 0; k < X.length; k += 3) { const d = Math.hypot(X[k] - x, X[k + 2] - z); if (d < .05) { h = Math.max(h, X[k + 1]); c++; } if (d < .15) H = Math.max(H, X[k + 1]); } if (c < 3) continue; const s = h - 2.2 * Math.max(0, H - h - .02) + Math.min(.03, Math.abs(z) * .15); if (s > bs) { bs = s; best = [x, h, z]; } }
      if (best) T.mg = cab ? [0, t.pivot[1] + best[1] + .062, 0, t.pivot[0] + best[0], t.pivot[2] + best[2], 1] : [best[0], t.pivot[1] + best[1] + .062, best[2], t.pivot[0], 0, 0];
    }
    for (const [n, M] of Object.entries(this.lib)) { const T = TYPES[n]; if (!T) continue; const g = M.parts.gun, t = M.parts.turret; if (!g || !t) continue; const b = g.g.boundingBox, e = g.ext; T.tip = { tx: t.pivot[0], gx: g.pivot[0] - t.pivot[0], y: g.pivot[1], len: b.max.x * e, cy: (b.max.y + b.min.y) / 2 * e, w: Math.max(b.max.z, -b.min.z) * e, z: (b.max.z + b.min.z) / 2 * e }; }
  }

  // ---- table ----
  setSurface(surface, tank) {
    this.clear(); this.used = false;                          // first: the pieces of the last fight are listed in the old `rigid`
    this.surface = surface; this.tank = tank; this.field = new Field(surface, tank); this.world.setField(this.field, surface, tank); this.toLocal = surface.toWorld ? new THREE.Matrix4().fromArray(surface.toWorld).invert() : null;
    if (this.fx) this.fx.reset(this.field); else this.fx = new FX({ scene: this.scene, renderer: this.r, defs: this.fxData.defs, T: this.fxData.T, field: this.field }); this.rigid = new Rigid(this.field, this.fx);
  }
  clear() {
    this.clearObjectives();
    for (const v of this.vis.values()) this.scene.remove(v.root); this.vis.clear(); for (const w of this.wrecks) this.scene.remove(w.root); this.wrecks = []; if (this.rigid) { for (const b of this.rigid.L) this.scene.remove(b.obj); this.rigid.L = []; } for (const j of this.jets.values()) this.scene.remove(j.root); this.jets.clear(); this.sel.clear(); this.aim = null; this.battle = null; this.later = [];
    for (const v of this.made) { v.mat.dispose(); v.discs?.[0].material.dispose(); } this.made = [];                   // every vehicle has its own materials; the shapes and pictures are shared
    const u = this.world.u; for (const k of ['uShock', 'uLp']) for (const q of u[k].value) q.w = 0; for (const q of u.uShade.value) q.w = 0;   // no light, shade or shock wave of the last fight stays on the camera picture
  }
  start(o = {}) {
    if (this.used) this.setSurface(this.surface, this.tank); this.used = true; this.later = []; this.slow = 0;
    const p = this.cam.position; this.battle = new Battle(this.field, { seed: o.seed ?? (rand() * 1e9 | 0), viewer: [p.x, p.z], human: 0, ...o, emit: (k, e) => this['on_' + k]?.(e) });
    let i = 0; for (const u of this.battle.units) this.addUnit(u, .15 + .07 * i++ + (u.air ? .7 : 0)); this.deploy = .15 + .07 * i + .8; this.buildObjectives(); this.world.bakeEnv(); this.r.shadowMap.needsUpdate = true; return this.battle;
  }
  // ---- campaign objective props (capture zone / command HQs) ----
  clearObjectives() {
    if (this.objVis) { this.scene.remove(this.objVis); this.objVis.traverse(o => { o.geometry?.dispose(); if (o.material) { if (Array.isArray(o.material)) o.material.forEach(m => m.dispose()); else o.material.dispose(); } }); this.objVis = null; }
    for (const g of this.hqVis.values()) this.scene.remove(g); this.hqVis.clear();
  }
  buildObjectives() {
    this.clearObjectives(); const B = this.battle; if (!B) return;
    if (B.mode === 'hold' && B.objective) {
      // capture zone: thick boundary line, four corner pylons and a tall banner pole at the centre so the point is obvious from any angle
      const O = B.objective, g = new THREE.Group(), gy = Math.max(.02, O.y ?? this.fx.floor(O.x, O.z));
      const ring = this.makeRing(); ring.scale.set(O.r, 1, O.r); ring.position.y = .03; ring.renderOrder = 4; g.add(ring);
      const lineMat = new THREE.MeshBasicMaterial({ color: '#f5f4f0', transparent: true, opacity: .95, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
      const line = new THREE.Mesh(new THREE.RingGeometry(O.r * .955, O.r * 1.015, 72).rotateX(-Math.PI / 2), lineMat); line.position.y = .05; line.renderOrder = 5; g.add(line);
      const glowMat = new THREE.MeshStandardMaterial({ color: '#f5f4f0', emissive: '#f5f4f0', emissiveIntensity: .55, roughness: .45, metalness: .1 });
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4, px = Math.cos(a) * O.r, pz = Math.sin(a) * O.r;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(.032, .048, .46, 8), glowMat); post.position.set(px, .23, pz); post.castShadow = true; g.add(post);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(.068, 10, 8), glowMat); cap.position.set(px, .5, pz); g.add(cap);
      }
      const poleMat = new THREE.MeshStandardMaterial({ color: '#d9dcdf', roughness: .38, metalness: .55 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.03, .045, 2.0, 10), poleMat); pole.position.y = 1.0; pole.castShadow = true; g.add(pole);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(.075, 10, 8), glowMat); knob.position.y = 2.03; g.add(knob);
      const flagMat = new THREE.MeshStandardMaterial({ color: '#f5f4f0', emissive: '#f5f4f0', emissiveIntensity: .6, roughness: .58, side: THREE.DoubleSide });
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(.86, .5, 8, 1), flagMat); flag.position.set(.46, 1.68, 0); flag.castShadow = true; flag.userData.base = flag.geometry.attributes.position.array.slice(); g.add(flag);
      // translucent light beam so the capture point reads from far away and through clutter
      const beamMat = new THREE.MeshBasicMaterial({ color: '#f5f4f0', transparent: true, opacity: .26, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(.035, .11, 2.35, 12, 1, true), beamMat); beam.position.y = 1.18; beam.renderOrder = 3; g.add(beam);
      g.userData = { ring, flag, beam, tint: [lineMat, glowMat, flagMat, beamMat] };
      g.position.set(O.x, gy, O.z); this.scene.add(g); this.objVis = g;
    } else if (B.mode === 'hq' && B.hq?.length) {
      for (const h of B.hq) {
        const g = new THREE.Group(), col = TEAM[h.team].ui;
        const base = new THREE.Mesh(new THREE.BoxGeometry(.9, .26, .9), new THREE.MeshStandardMaterial({ color: '#484b50', roughness: .72, metalness: .3 }));
        base.position.y = .13; base.castShadow = true; base.receiveShadow = true; g.add(base);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(.68, .14, .68), new THREE.MeshStandardMaterial({ color: col, roughness: .45, metalness: .25 }));
        roof.position.y = .32; roof.castShadow = true; g.add(roof);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(.018, .024, .55, 8), new THREE.MeshStandardMaterial({ color: '#cfd3d6', roughness: .4, metalness: .6 }));
        mast.position.set(.25, .55, .2); g.add(mast);
        const flag = new THREE.Mesh(new THREE.BoxGeometry(.26, .16, .02), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: .35 }));
        flag.position.set(.38, .72, .2); g.add(flag);
        const ring = this.makeRing(); ring.scale.set(1.15, 1, 1.15); ring.material.uniforms.col.value.set(col); ring.position.y = .03; g.add(ring);
        g.position.set(h.x, h.y, h.z); this.scene.add(g); this.hqVis.set(h.id, g);
      }
    }
  }
  addUnit(u, delay) {
    const M = this.lib[u.type], v = buildVehicle(M, u.team); v.unit = u; v.delay = delay; v.fall = u.air ? 0 : 7.5 + rand() * 1.5; v.vy = 0; v.landed = !!u.air; v.rec = 0; v.smoke = 0; v.trackS = 0; v.pow = 0; v.hot = 0; v.spun = 0; v.seed = 1 + (rand() * 2 | 0); v.root.visible = false; v.root.rotation.order = 'YZX'; this.scene.add(v.root); this.vis.set(u.id, v); this.made.push(v); return v;
  }

  // ---- helpers ----
  world3(v, node, x, y, z) { node.updateWorldMatrix(true, false); return new V3(x, y, z).applyMatrix4(node.matrixWorld); }
  tip(u, side = 0) {
    const v = this.vis.get(u.id), M = v.M; if (v.gun) { const g = M.parts.gun, b = g.g.boundingBox, e = g.ext; const z = u.type === 'flak' ? (side < 0 ? b.min.z : b.max.z) * e * .85 : u.type === 'rocket' ? (rand() - .5) * (b.max.z - b.min.z) * e * .7 : (b.max.z + b.min.z) / 2 * e; const y = u.type === 'rocket' ? (b.min.y + (b.max.y - b.min.y) * (.25 + .5 * rand())) * e : u.type === 'flak' ? (b.max.y * .6 + b.min.y * .4) * e : (v.tipY ??= this.barrelY(M)); return this.world3(v, v.gun, b.max.x * e, y, z); }
    return this.world3(v, v.body, M.size ? .42 * u.T.size : .4, -.07 * u.T.size, side * .7);
  }
  barrelY(M) { if (M.by != null) return M.by; const g = M.parts.gun, p = g.g.attributes.position, mx = g.g.boundingBox.max.x; let s = 0, n = 0; for (let i = 0; i < p.count; i++) if (p.getX(i) > mx - .04) { s += p.getY(i); n++; } return M.by = n ? s / n * g.ext : 0; }
  dir(a, p) { return new V3(Math.cos(a) * Math.cos(p), Math.sin(p), Math.sin(a) * Math.cos(p)); }
  snd(n, p, o) { this.audio?.play(n, p, this.cam, o); }

  // ---- events from the fight ----
  on_fire({ u, g, a, p }) { const v = this.vis.get(u.id), P = this.tip(u), d = this.dir(a, p); v.rec = 1; this.fx.muzzle(P, d, .95, g.big ? 'heavy' : 'shell'); this.snd(g.big ? 'heavy' : 'cannon', P); }
  on_burst({ u }) { this.snd('burst', this.vis.get(u.id).root.position, { v: u.air ? .45 : .65, rate: u.air ? 1.25 : 1 }); }
  on_round({ u, a, p, side }) { const v = this.vis.get(u.id); v.rec = .45; this.fx.muzzle(this.tip(u, side), this.dir(a, p), .75, 'round'); }
  on_launch({ u, x, y, z, missile }) {
    const P = this.tip(u, rand() - .5), a = u.a + u.tur, F = this.fx; this.vis.get(u.id).rec = .5; F.light(P.x, P.y, P.z, 1, .65, .3, 1.5, .22, 2.4); for (let i = 0; i < 7; i++) F.puffs.put(P.x, P.y, P.z, -Math.cos(a) * (1 + rand() * 2.2), .2 + rand() * .4, -Math.sin(a) * (1 + rand() * 2.2), 1 + rand(), .74, .72, .7, .42, .06, .42, .2); F.sparks(P.x, P.y, P.z, 10, { speed: 3, life: .3 }); this.snd('missile', P, { v: missile ? .6 : .5, rate: .9 + rand() * .25 });
  }
  on_beam({ u, time }) { const v = this.vis.get(u.id); v.pow = 1; this.snd('laser', v.root.position, { v: .8 }); }
  on_impact({ x, y, z, n, wall, kind, big, on, u, dx = 0, dy = -1, dz = 0 }) {
    const W = this.world, T = on === 'table' ? W.meet(x, y, z, dx, dy, dz, wall) : null; if (T) { [x, y, z] = T.p; n = T.n; } const P = new V3(x, y, z); this.fx.impact(P, n, kind, on, big);
    if (on === 'table') { if (kind === 'round') { if (rand() < .5) W.scorch(x, y, z, .09 + rand() * .05, 0, T, true); } else W.scorch(x, y, z, kind === 'bomb' ? 1.05 : big ? .8 : .42 + rand() * .12, kind === 'bomb' || big ? .8 : .35, T); }
    if (kind === 'round') { if (rand() < .3) this.snd('hit', P, { v: .2, rate: 1.4 + rand() * .5 }); return; } if (on === 'unit' && u) { const v = this.vis.get(u.id); if (v) v.hot = Math.max(v.hot, .35); this.snd('clang', P, { v: .6, rate: .85 + rand() * .3 }); }
    this.snd(kind === 'bomb' || big ? 'boom' : 'boom2', P, { v: kind === 'bomb' ? 1 : big ? .85 : .5, rate: .92 + rand() * .25 });
  }
  on_ricochet({ x, y, z, dx, dz }) { this.fx.sparks(x, y, z, 40, { dir: new V3(dx * .3, .8, dz * .3), cone: .5, speed: 6, life: .5 }); this.fx.light(x, y + .1, z, 1, .8, .5, 1.4, .1, 2); this.snd('clang', new V3(x, y, z), { v: .8, rate: 1.3 }); }
  on_bump({ x, y, z, power }) { this.fx.sparks(x, y, z, 8, { speed: 2, life: .3, size: .011 }); this.snd('clang', new V3(x, y, z), { v: Math.min(.5, power * .3), rate: .6 + rand() * .15 }); }
  on_jet({ jet }) { const M = this.lib.jet; if (!M) return; const v = buildVehicle(M, jet.team); v.jet = jet; v.root.rotation.order = 'YZX'; v.fire = 0; this.scene.add(v.root); this.jets.set(jet.id, v); this.made.push(v); this.snd('jet', this.world.center, { v: 1 }); this.onEvent('jet', jet); }
  on_jetgun({ jet }) { const v = this.jets.get(jet.id); if (!v) return; const p = this.world3(v, v.root, JET.size * .3, -.12, .16); this.fx.muzzle(p, new V3(jet.dx, -.3, jet.dz).normalize(), .8, 'round'); if ((v.gs = (v.gs || 0) + 1) % 9 === 1) this.snd('burst', p, { v: .8, rate: 1.1 }); }
  on_jetdown({ jet }) { const v = this.jets.get(jet.id); if (v) { v.burning = 1; this.fx.airburst(v.root.position.clone(), .8); this.snd('boom', v.root.position, { v: .7 }); } }
  on_jetcrash({ jet, x, y, z }) { const v = this.jets.get(jet.id); this.fx.boom(new V3(x, y, z), 1.5); this.world.scorch(x, y, z, 1.7, 1); this.snd('boom', new V3(x, y, z), { v: 1, rate: .8 }); if (v) { this.breakUp(v, new V3(jet.dx * 5, 3, jet.dz * 5), 6, 1.2); this.scene.remove(v.root); this.jets.delete(jet.id); } }
  // ---- tactical skills: visual and audio feedback ----
  on_skill({ id, team, x = 0, z = 0, y = 0, r = 2 }) {
    const F = this.fx, P = new V3(x, Math.max(.1, y || F.floor(x, z)), z);
    if (id === 'smoke') { F.dust(x, Math.max(.05, F.floor(x, z)), z, 26, { col: [.58, .6, .62], alpha: .44, speed: .8, s0: .25, s1: 1.1, life: 2.8, rise: .25 }); this.snd('boom2', P, { v: .35, rate: .55 }); }
    if (id === 'ew') { F.light(x, P.y + .4, z, .2, .7, 1, 3.2, .6, 6); F.sparks(x, P.y + .2, z, 36, { col: [.2, .8, 1], speed: 3.4, life: .8, size: .016 }); F.shock(x, P.y + .15, z, 1.1, 6); this.snd('laser', P, { v: .5, rate: .6 }); }
    if (id === 'recon') { F.light(x, P.y + 1.2, z, .2, .8, 1, 2.4, .8, 5); F.sparks(x, P.y + .3, z, 20, { col: [.2, .9, 1], speed: 2, life: 1.1, size: .012 }); this.snd('drone', P, { v: .3, rate: 1.3 }); }
    if (id === 'mine') { F.sparks(x, P.y + .1, z, 16, { col: [1, .6, .2], speed: 2, life: .5 }); this.snd('clang', P, { v: .35, rate: .8 }); }
    if (id === 'repair') { F.light(x, P.y + .3, z, .3, 1, .5, 1.8, .5, 2.4); F.sparks(x, P.y + .2, z, 24, { col: [.35, 1, .55], speed: 1.8, life: .9, size: .012 }); this.snd('clang', P, { v: .4, rate: 1.4 }); }
    if (id === 'precision') { F.light(x, P.y + .3, z, 1, .85, .35, 2.2, .35, 3.5); }
    this.onEvent('skill', { id, team, x, z });
  }
  on_cluster({ x, y, z }) { const F = this.fx; F.light(x, y, z, 1, .8, .4, 3, .3, 5); F.sparks(x, y, z, 30, { speed: 2.4, life: .7, col: [1, .7, .3] }); this.snd('boom2', new V3(x, y, z), { v: .6, rate: 1.2 }); }
  on_intercept({ x, y, z }) { const P = new V3(x, y, z); this.fx.airburst(P, .35); this.snd('clang', P, { v: .45, rate: 1.8 }); }
  on_mine({ x, y, z }) { const P = new V3(x, y, z); this.fx.boom(P, .65); this.world.scorch(x, y, z, .75, .7); this.snd('boom2', P, { v: .7, rate: 1.1 }); }
  on_hqdown({ hq }) {
    const P = new V3(hq.x, hq.y + .25, hq.z);
    this.fx.boom(P, 1.6); this.world.scorch(hq.x, hq.y, hq.z, 1.5, 1); this.snd('boom', P, { v: 1, rate: .7 });
    const g = this.hqVis.get(hq.id); if (g) { this.scene.remove(g); this.hqVis.delete(hq.id); }
    this.onEvent('hqdown', { hq });
  }
  on_start(o) { this.onEvent('start', o); }
  on_over(o) { this.slow = 2.2; this.later.push({ t: 2.6, f: () => this.onEvent('over', o) }); }
  on_kill({ u, by, dx, dz, dmg }) {
    const v = this.vis.get(u.id), p = v.root.position.clone(), S = u.T.size; this.sel.delete(u.id); v.dead = true; this.onEvent('kill', { u, by });
    if (u.air) { this.fx.airburst(p, S); this.snd('boom2', p, { v: .8 }); this.breakUp(v, new V3(u.vx * .7 + dx, 1.2, u.vz * .7 + dz), 5, 1); this.scene.remove(v.root); this.vis.delete(u.id); return; }
    this.fx.boom(p, .92 * S ** .8); this.snd('boom', p, { v: 1, rate: S > 1.2 ? .8 : .95 + rand() * .15 }); this.world.scorch(p.x, p.y, p.z, 1.0 * S, .9);
    // the turret goes up
    if (v.turret) { const high = rand() < .78, up = high ? 4.6 + rand() * 1.9 : 1.6, M = v.M, b = M.parts.turret.g.boundingBox.clone(), e = M.parts.turret.ext; b.min.multiplyScalar(e); b.max.multiplyScalar(e); if (M.parts.gun) b.max.x = Math.max(b.max.x, v.gun.position.x + M.parts.gun.g.boundingBox.max.x * M.parts.gun.ext * .45); this.loose(v.turret, b, new V3(dx * (.7 + rand()) + (rand() - .5) * 1.4, up / Math.sqrt(S), dz * (.7 + rand()) + (rand() - .5) * 1.4), new V3((rand() - .5) * 9, (rand() - .5) * 5, (rand() - .5) * 9).multiplyScalar(high ? 1 : .4), { fire: 1.1, e: .22, onHit: (q, w, x, y, z) => { if (w > 1.8) this.snd('clang', q.obj.position, { v: Math.min(.8, w * .2), rate: .62 }); } }); v.turret = null; v.gun = null; }
    // the hull tears
    const W = wreck(v.M, v.seed), hull = v.parts.hull.children[0]; hull.geometry = W.g; for (const c of W.fly) this.piece(v, v.parts.hull, c, new V3(dx * 1.3 + (rand() - .5) * 3.4, 2.4 + rand() * 2.8, dz * 1.3 + (rand() - .5) * 3.4));
    for (const w of v.spin) if (w.userData.kind === 'wheel' && rand() < .4) { const g = w.children[0].geometry.boundingBox.clone(), e = w.children[0].scale.x; g.min.multiplyScalar(e); g.max.multiplyScalar(e); this.loose(w, g, new V3((rand() - .5) * 4, 2 + rand() * 2.5, (rand() - .5) * 4), new V3(rand() * 10, rand() * 6, rand() * 10), { fire: .6 }); }
    v.mat.side = THREE.DoubleSide; v.mat.needsUpdate = true; v.u.uPower.value = 0; v.burn = 1; v.t = 0; v.hot = 1; v.seat = { r: u.roll, p: u.pitch, y: u.y }; this.vis.delete(u.id); this.wrecks.push(v);
    v.fire = this.fx.sheet('fire_loop', { pos: new V3(p.x, p.y + .12 * S, p.z), size: .95 * S, loop: true, t: rand() * 2, rate: 1, follow: q => v.t < v.burnFor }); v.burnFor = 9 + rand() * 12; if (v.fire) v.fire.t = rand() * 2;
    if (rand() < .4) this.later.push({ t: .5 + rand() * 1.6, f: () => { const q = v.root.position; this.fx.boom(new V3(q.x, q.y + .1, q.z), .5); this.snd('boom2', q, { v: .8 }); v.hot = 1; } });
  }
  loose(node, box, vel, spin, o) {
    const c = box.getCenter(new V3()), half = box.getSize(new V3()).multiplyScalar(.5); node.updateWorldMatrix(true, false); const g = new THREE.Group(), p = new V3(), q = new THREE.Quaternion(), s = new V3(); node.matrixWorld.decompose(p, q, s); g.quaternion.copy(q); g.position.copy(c).applyMatrix4(node.matrixWorld); node.parent.remove(node); node.position.copy(c).negate(); node.rotation.set(0, 0, 0); g.add(node); this.scene.add(g); return this.rigid.add(g, half, vel, spin, o);
  }
  piece(v, part, c, vel, o = {}) { const me = new THREE.Mesh(c.g, v.mat), n = new THREE.Group(); me.scale.setScalar(c.ext); me.castShadow = true; n.add(me); part.add(n); return this.loose(n, new THREE.Box3(c.center.clone().sub(c.half), c.center.clone().add(c.half)), vel, new V3((rand() - .5) * 14, (rand() - .5) * 10, (rand() - .5) * 14), { fire: .5 + rand() * .7, ...o }); }
  breakUp(v, vel, n, k) { v.mat.side = THREE.DoubleSide; v.mat.needsUpdate = true; v.u.uPower.value = 0; v.u.uBurn.value = .75; v.u.uHeat.value = .5; v.root.updateMatrixWorld(true); for (const c of chunks(v.M, 'hull', n, v.seed || 1)) this.piece(v, v.parts.hull, c, new V3(vel.x + (rand() - .5) * 3 * k, vel.y + rand() * 2 * k, vel.z + (rand() - .5) * 3 * k), { fire: 1.4 }); for (const s of v.spin) s.visible = false; for (const s of v.discs || []) s.visible = false; }

  // ---- every frame ----
  update(dtReal) {
    const F = this.fx, B = this.battle; let sp = this.speed; if (this.slow > 0) { this.slow -= dtReal; sp *= clamp(1 - Math.min(this.slow, .6) / .6 * .78, .22, 1); } const dt = Math.min(.05, dtReal) * sp; this.dt = dt; this.time += dt; if (!F) return;
    for (let i = this.later?.length - 1; i >= 0; i--) { const l = this.later[i]; if ((l.t -= dt) <= 0) { this.later.splice(i, 1); l.f(); } }
    F.beginFrame(); this.marks.begin(); if (B) {
      if (this.deploy > 0) this.deploy -= dt; else { const n = Math.max(1, Math.ceil(dt * 62)); for (let i = 0; i < n; i++) B.step(dt / n); }
      let moving = 0, rot = 0; for (const v of this.vis.values()) { this.unit(v, dt); if (v.unit.air) rot++; else moving += Math.min(1, Math.abs(v.unit.v)); } for (const w of this.wrecks) this.wreck(w, dt); for (const v of this.jets.values()) this.jet(v, dt); this.shots(B, dt); this.audio?.engines(moving, rot);
    }
    if (this.pings?.length) { const q0 = this.q.identity(); this.pings = this.pings.filter(p => (p.t += dt) < .6); for (const p of this.pings) { const k = p.t / .6, e = 1 - (1 - k) ** 3; this.marks.put(p.x, Math.max(0, this.fx.floor(p.x, p.z)), p.z, q0, .1, .1, 0, .15 + .55 * (1 - e), p.col, (1 - k * k)); } }
    if (B?.zones) this.zonesFx(B, dt);
    if (this.objVis && B?.objective) {
      const O = B.objective, V = this.objVis.userData, col = O.owner === 0 ? '#5bb8ff' : O.owner === 1 ? '#ff5a45' : O.contested ? '#ffa53a' : '#ffd166';
      const u = V.ring.material.uniforms; u.t.value += dt; u.col.value.set(col);
      for (const m of V.tint) { m.color.set(col); if (m.emissive) m.emissive.set(col); }
      V.beam.material.opacity = .2 + .1 * Math.sin(this.time * 3.2);
      const pa = V.flag.geometry.attributes.position, base = V.flag.userData.base;
      for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(base[i * 3] * 7.5 - this.time * 6) * .1 * (base[i * 3] + .43) + Math.sin(base[i * 3] * 3 + this.time * 3) * .035);
      pa.needsUpdate = true;
    }
    this.roof(dt); this.rigid.step(dt); this.order(dt); F.step(dt, this.cam.position); this.marks.end(); this.world.syncFx(F, dt); this.world.paint(dt); F.setLight(this.world.key, this.world.amb);
  }
  // the machine guns on the roofs: they turn and rise on their own, so one instanced gun and one mount for everybody
  roof(dt) {
    const [G, K] = this.guns, m = this._g ||= new THREE.Matrix4(), q = this.q, E = this._e ||= new THREE.Euler(0, 0, 0, 'YZX'), one = this._one ||= new V3(1.15, 1.15, 1.15); let n = 0;
    if (this.battle) for (const v of this.vis.values()) { const u = v.unit; if (u.air || !u.T.mg || !v.root.visible ) continue; const w = u.T.mg, on = !w[5] && v.turret, P = on ? this.world3(v, v.turret, w[0], w[1] - v.turret.position.y, w[2]) : this.world3(v, v.body, w[3], w[1], w[4]); v.mgp = P; v.mgr = (v.mgr || 0) * Math.exp(-dt * 22); const g = u.mg; E.set(0, -g.a, 0); m.compose(P, q.setFromEuler(E), one); K.setMatrixAt(n, m); E.set(0, -g.a, g.p); q.setFromEuler(E); this.t1.set(-v.mgr * .02, 0, 0).applyQuaternion(q).add(P); m.compose(this.t1, q, one); G.setMatrixAt(n++, m); if (n >= 26) break; }
    for (const g of [G, K]) { g.count = n; g.visible = n > 0; if (n) g.instanceMatrix.needsUpdate = true; }
  }
  on_mgburst({ u }) { const v = this.vis.get(u.id); if (v) this.snd('burst', v.root.position, { v: .3, rate: 1.35 + rand() * .15 }); }
  on_mground({ u, a, p }) { const v = this.vis.get(u.id); if (!v?.mgp) return; const d = this.dir(a, p); v.mgr = 1; this.fx.muzzle(v.mgp.clone().addScaledVector(d, .27), d, .4, 'round'); }
  unit(v, dt) {
    const u = v.unit, r = v.root, F = this.fx, S = u.T.size; v.delay -= dt; if (v.delay > 0) return; r.visible = true; if (v.fall > 0) { v.vy += 30 * dt; v.fall -= v.vy * dt; if (v.fall <= 0) { v.fall = 0; v.landed = true; u.vy = -2.2; u.vp = (rand() - .5) * 1.2; F.dust(u.x, u.y, u.z, 14, { speed: 2.2, s1: .5, alpha: .3 }); this.snd('clang', r.position, { v: .3, rate: .45 + rand() * .1 }); } }
    if (this.deploy > 0 && !u.air && v.landed) this.battle.level(u, 0, Math.min(dt, .02)); if (u.air && v.rise == null) v.rise = 0; if (u.air) v.rise = Math.min(1, v.rise + dt * .9); const k = u.air ? 1 - (1 - v.rise) ** 3 : 1;
    r.position.set(u.x, u.air ? u.y * k + .1 : u.y + v.fall, u.z); r.rotation.set(u.air ? u.roll : -u.roll, -u.a, u.pitch); v.rec *= Math.exp(-dt * 5.5);
    if (v.turret) v.turret.rotation.y = -u.tur; if (v.gun) { v.gun.rotation.z = u.gp; if (u.type !== 'rocket') v.gun.position.x = v.gunX - v.rec * (u.type === 'heavy' ? .12 : .075); }
    for (const s of v.spin) if (s.userData.kind === 'rot') s.rotation.y += dt * 43 * (s.position.z > 0 ? 1 : -1); else s.rotation.z -= u.v * dt / .12; v.u.uTime.value += dt; const hp = u.hp / u.max;
    v.hot = Math.max(0, v.hot - dt * .5); let hot = v.hot * .5; if (u.beam) { v.pow = 1.9; } else v.pow += (1 - v.pow) * Math.min(1, dt * 2); if (v.M.emissive) v.u.uPower.value = v.pow * (u.type === 'laser' ? 1 + .15 * Math.sin(this.time * 5 + u.id) : .8); v.u.uBurn.value += ((1 - hp) * .62 - v.u.uBurn.value) * Math.min(1, dt * 4); v.u.uHeat.value = hot;
    // wounded: smoke first, then flames
    if (hp < .5 && (v.smoke -= dt) <= 0) { const bad = clamp((.5 - hp) / .4, 0, 1), c = .34 - .26 * bad; v.smoke = .16 - .09 * bad; F.puffs.put(r.position.x - Math.cos(u.a) * .22 * S, r.position.y + (u.air ? 0 : .26 * S), r.position.z - Math.sin(u.a) * .22 * S, .1, .35, 0, 1.5 + rand(), c, c * .97, c * .94, .28 + .3 * bad, .05, .3 + .2 * bad, .5); }
    if (hp < .24 && !v.fl) { v.fl = F.sheet('fire_loop', { pos: r.position, size: .5 * S, loop: true, follow: q => { q.pos.set(r.position.x - Math.cos(u.a) * .24 * S, r.position.y + (u.air ? .02 : .2 * S), r.position.z - Math.sin(u.a) * .24 * S); return u.alive; } }) || 1; }
    if (!u.air && v.landed) {
      v.trackS += Math.abs(u.v) * dt; const w = u.T.wide * S * .56; if (v.trackS > w) { v.trackS = 0; this.world.track(u.x, u.z, u.a, w); if (rand() < .55) F.puffs.put(u.x - Math.cos(u.a) * S * .5, u.y + .03, u.z - Math.sin(u.a) * S * .5, 0, .08, 0, 1.1, .6, .56, .5, .13, .06, .26, .12); }
      const y = u.y, on = this.sel.has(u.id), mine = u.team === (this.battle.human ?? 0); this.marks.put(u.x, y, u.z, r.quaternion, .47 * S, u.T.wide * S * .46, v.fall > 1 ? .2 : .95, .66 * S, RING[u.team], on ? .95 : .34 * (mine ? 1 : .9));
    } else if (u.air) { const g = F.floor(u.x, u.z); if (g > -.5) this.marks.put(u.x, g, u.z, this.q.identity(), -.7 * S, -.7 * S, .2 * k, .42 * S, RING[u.team], this.sel.has(u.id) ? .9 : .22); }
    if (u.spotted && u.team !== (this.battle.human ?? 0)) this.marks.put(u.x, u.y + .04, u.z, this.q.identity(), .62 * S, .62 * S, 0, .09, [1, .25, .2], .85);
    if (u.repairFx > this.battle.t) this.marks.put(u.x, u.y + .04, u.z, this.q.identity(), .58 * S, .58 * S, 0, .08, [.3, 1, .5], .75);
    if (u.beam && u.beam.ex != null) this.beam(v, u, dt);
  }
  beam(v, u, dt) {
    const b = u.beam, F = this.fx, A = this.tip(u), E = new V3(b.ex, b.ey, b.ez), t = b.T - b.t, k = Math.min(1, t * 14) * Math.min(1, b.t * 9), col = u.team ? [1, .10, .04] : [.10, .50, 1]; F.beam(A, E, col, k, .034 + .014 * k); F.light(A.x, A.y, A.z, ...col, .9 * k, .05, 2); F.light(E.x, E.y + .08, E.z, ...(b.hit || b.n ? [1, .55, .25] : col), 2.1 * k, .05, 2.6);
    if (b.hit || b.n) { const N = b.n ? new V3(b.n.n[0], b.n.n[1], b.n.n[2]) : new V3(-b.dx, .5, -b.dz); v.bs = (v.bs || 0) + dt * 170; const n = v.bs | 0; v.bs -= n; F.sparks(E.x, E.y, E.z, n, { dir: N, cone: .8, speed: 4.4, life: .5, size: .013 }); if (rand() < dt * 26) F.puffs.put(E.x, E.y, E.z, N.x * .4, .5, N.z * .4, 1.1, .3, .29, .28, .3, .04, .3, .4); if (b.hit) { const q = this.vis.get(b.hit.id); if (q) q.hot = Math.min(1.3, q.hot + dt * 2.2); } }
    if (b.n) { const l = v.lb; if (!l || Math.hypot(l[0] - E.x, l[1] - E.z) > .07) { v.lb = [E.x, E.z]; this.world.scorch(E.x, E.y, E.z, .12, 1, this.world.meet(E.x, E.y, E.z, E.x - A.x, E.y - A.y, E.z - A.z, b.n.wall), true); } }
  }
  wreck(v, dt) {
    v.t += dt; const k = clamp(v.t * 7, 0, 1), u = v.unit, S = u.T.size; v.u.uBurn.value = Math.max(v.u.uBurn.value, k); v.hot = Math.max(0, v.hot - dt * .11); v.u.uHeat.value = v.hot * (.85 + .15 * Math.sin(v.t * 9 + v.seed)); const q = Math.min(1, v.t * 3); v.root.position.y = v.seat.y - .035 * S * q + Math.sin(Math.min(1, v.t * 4) * Math.PI) * .09; v.root.rotation.set(-v.seat.r + .05 * q * (v.seed > 1 ? 1 : -1), -u.a, v.seat.p - .03 * q);
    this.marks.put(u.x, v.seat.y, u.z, v.root.quaternion, .47 * S, u.T.wide * S * .46, 1, 0, null, 0); const end = v.burnFor + 14; if (v.t < end && (v.smoke = (v.smoke || 0) - dt) <= 0) { const e = 1 - v.t / end; v.smoke = .1 + .16 * (1 - e); const c = .05 + .1 * (1 - e), p = v.root.position; this.fx.puffs.put(p.x + (rand() - .5) * .2, p.y + .3 * S, p.z + (rand() - .5) * .2, .12, .5, .05, 2.6 + rand() * 1.2, c, c * .97, c * .94, .5 * e + .08, .1, .55, .75); }
    if (v.t < v.burnFor && rand() < dt * 5) { const p = v.root.position; this.fx.sparks(p.x, p.y + .25, p.z, 1, { speed: .9, life: 1.3, grav: -.7, size: .011 }); } if (v.t < v.burnFor) { const p = v.root.position; if (rand() < .5) this.fx.light(p.x, p.y + .3, p.z, 1, .45, .12, .55 + .2 * rand(), .06, 1.8); }
  }
  jet(v, dt) {
    const j = v.jet, r = v.root; if (!this.battle.jets.includes(j)) { this.scene.remove(r); this.jets.delete(j.id); return; } r.position.set(j.x, j.y, j.z); r.rotation.set(j.bank, -Math.atan2(j.dz, j.dx), j.pitch || 0); r.updateMatrixWorld();
    for (const s of [-1, 1]) { const a = this.t1.set(-JET.size * .5, 0, s * .1 * JET.size * .6).applyMatrix4(r.matrixWorld), b = this.t2.set(-JET.size * (.72 + .06 * rand()), 0, s * .1 * JET.size * .6).applyMatrix4(r.matrixWorld); this.fx.streaks.put(b, a, .02, .085, 1, .5, .22, .85); }
    const jf = this.fx.floor(j.x, j.z); if (jf > -.5) this.marks.put(j.x, jf, j.z, this.q.setFromAxisAngle(this.t1.set(0, 1, 0), -Math.atan2(j.dz, j.dx)), -1.35, -1.0, .17, 0, null, 0);
    if (!v.burning && j.hp < JET.hp * .6) { const c = .22 + .3 * j.hp / JET.hp; v.gap = (v.gap || 0) + JET.speed * dt; for (; v.gap > .17; v.gap -= .17) { const a = .7 + v.gap; this.fx.puffs.put(j.x - j.dx * a, j.y, j.z - j.dz * a, 0, .15, 0, 1.3 + rand() * .6, c, c, c, .26, .12, .42, .3); } }   // hit but still flying
    if (v.burning) { v.u.uBurn.value = Math.min(.7, v.u.uBurn.value + dt); for (let i = 0; i < 3; i++) { this.fx.puffs.put(j.x - j.dx * rand(), j.y, j.z - j.dz * rand(), 0, .2, 0, 2.2, .08, .075, .07, .6, .14, .6, .3); } this.fx.sparks(j.x, j.y, j.z, 5, { speed: 1.5, life: .7, size: .03, grav: 1, col: [1, .4, .08] }); }
  }
  shots(B, dt) {
    const F = this.fx, m = this._m ||= new THREE.Matrix4(), one = new V3(1, 1, 1); let n = 0; for (const s of B.shots) {
      const L = Math.hypot(s.vx, s.vy, s.vz) || 1, dx = s.vx / L, dy = s.vy / L, dz = s.vz / L, h = this.t1.set(s.x, s.y, s.z);
      if (s.kind === 'shell') { F.streaks.put(this.t2.set(s.x - dx * (s.big ? 1.1 : .75), s.y - dy * .75, s.z - dz * (s.big ? 1.1 : .75)), h, .008, s.big ? .052 : .034, 1, .58, .2, 1); if (s.big && rand() < .8) F.puffs.put(s.x - dx * .3, s.y - dy * .3, s.z - dz * .3, 0, .05, 0, .7, .7, .69, .68, .14, .03, .13, .03); }
      else if (s.mg) F.streaks.put(this.t2.set(s.x - dx * .3, s.y - dy * .3, s.z - dz * .3), h, .003, .011, 1, .80, .42, .9);
      else if (s.kind === 'round') F.streaks.put(this.t2.set(s.x - dx * .42, s.y - dy * .42, s.z - dz * .42), h, .005, .017, 1, .72, .32, .95);
      else {
        if (n < 60) { this.q.setFromUnitVectors(this.t3.set(1, 0, 0), this.t2.set(dx, dy, dz)); m.compose(h, this.q, s.kind === 'bomb' ? this.t3.set(1.5, 2, 2) : this.t3.set(.8, .8, .8)); this.ammo.setMatrixAt(n++, m); }
        if (s.kind !== 'bomb') { const tail = this.t2.set(s.x - dx * .1, s.y - dy * .1, s.z - dz * .1); F.streaks.put(this.t3.set(s.x - dx * (.34 + .1 * rand()), s.y - dy * .38, s.z - dz * .38), tail, .008, .042, 1, .55, .2, 1.1); s.p = (s.p || 0) + L * dt; const st = .085; while (s.p > st) { s.p -= st; F.puffs.put(s.x - dx * (.2 + s.p), s.y - dy * (.2 + s.p), s.z - dz * (.2 + s.p), (rand() - .5) * .12, .04, (rand() - .5) * .12, .9 + rand() * .7, .76, .75, .74, .27, .046, .19, .05); } if (rand() < .4) F.light(s.x, s.y, s.z, 1, .6, .25, .45, .05, 1.3); }
      }
    }
    this.ammo.count = n; this.ammo.visible = n > 0; if (n) this.ammo.instanceMatrix.needsUpdate = true;
  }

  // ---- aiming the air strike: a run of moving chevrons on the table ----
  makePath() {
    const g = new THREE.PlaneGeometry(1, 1, 60, 6).rotateX(-Math.PI / 2), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { t: { value: 0 }, k: { value: 1 }, L: { value: 8 } }, vertexShader: 'varying vec2 p; uniform float L; void main(){ p = position.xz; vec4 w = modelMatrix * vec4(position, 1.); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying vec2 p; uniform float t, k, L; void main(){ float x = p.x * L, y = abs(p.y) * 2.; float c = fract(x * 1.1 - y * .55 - t * 1.9); float ch = smoothstep(.0, .06, c) * smoothstep(.42, .36, c) * smoothstep(1., .92, y); float edge = smoothstep(.93, .97, y); float a = (ch * .75 + edge * .9 + .14) * smoothstep(.5, .36, abs(p.x)) * k; gl_FragColor = vec4(mix(vec3(1., .42, .10), vec3(1., .85, .5), ch * .5), a); }' });
    const q = new THREE.Mesh(g, m); q.visible = false; q.renderOrder = 3; q.frustumCulled = false; return q;
  }
  makeRing() {
    const g = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, polygonOffset: true, polygonOffsetFactor: -4, uniforms: { t: { value: 0 }, col: { value: new THREE.Color('#5bb8ff') } }, vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 p; uniform float t; uniform vec3 col; void main(){ float d = length(p); float ring = smoothstep(.90, .96, d) * smoothstep(1.01, .97, d); float fill = smoothstep(1., .1, d) * .12; float pulse = .78 + .22 * sin(t * 6.); gl_FragColor = vec4(col, (ring + fill) * pulse); }' });
    const q = new THREE.Mesh(g, m); q.visible = false; q.renderOrder = 3; q.frustumCulled = false; return q;
  }
  zonesFx(B, dt) {
    const Z = B.zones, M = this.marks, F = this.fx, q0 = this.q.identity();
    this.zoneT += dt; const puff = this.zoneT > .14; if (puff) this.zoneT = 0;
    for (const z of Z.smoke) {
      const y = Math.max(.02, F.floor(z.x, z.z));
      M.put(z.x, y, z.z, q0, z.r, z.r, 0, .05, [.7, .72, .74], .18 * Math.min(1, z.t));
      if (puff) for (let i = 0; i < 3; i++) { const a = rand() * 6.283, d = Math.sqrt(rand()) * z.r * .85;
        F.puffs.put(z.x + Math.cos(a) * d, y + .08, z.z + Math.sin(a) * d, (rand() - .5) * .2, .22 + rand() * .25, (rand() - .5) * .2, 1.7 + rand(), .58, .59, .6, .34, .02, .3, .3); }
    }
    for (const z of Z.jam) { const y = Math.max(.02, F.floor(z.x, z.z)); M.put(z.x, y, z.z, q0, z.r, z.r, 0, .07, [.2, .65, 1], .35 * Math.min(1, z.t)); }
    for (const z of Z.recon) { const y = Math.max(.02, F.floor(z.x, z.z)); M.put(z.x, y, z.z, q0, z.r, z.r, 0, .06, [.25, .9, 1], .3 * Math.min(1, z.t)); }
    for (const m of Z.mines) { const y = Math.max(.02, F.floor(m.x, m.z)); M.put(m.x, y, m.z, q0, .22, .22, 0, .04, m.team ? [1, .35, .25] : [.25, .7, 1], .6); }
    if (B.objective) {
      const O = B.objective, y = Math.max(.02, F.floor(O.x, O.z));
      const col = O.owner === 0 ? [.3, .72, 1] : O.owner === 1 ? [1, .35, .27] : O.contested ? [1, .65, .23] : [1, .82, .4];
      M.put(O.x, y, O.z, q0, O.r, O.r, 0, .06, col, .42);
    }
  }
  setAim(a) { this.aim = a; }
  ping(x, z, foe) { (this.pings ||= []).push({ x, z, t: 0, col: foe ? RING[1] : RING[0] }); }
  order(dt) {
    const a = this.aim, p = this.path, R = this.ring;
    p.visible = !!a && a.kind !== 'circle'; R.visible = !!a && a.kind === 'circle'; if (!a) return;
    if (a.kind === 'circle') {
      R.material.uniforms.t.value += dt; R.material.uniforms.col.value.set(a.color || '#5bb8ff');
      R.position.set(a.x, Math.max(.03, (this.field?.ground(a.x, a.z) ?? 0) + .03), a.z); R.scale.set(a.r || 2, 1, a.r || 2); return;
    }
    p.material.uniforms.t.value += dt; const L = 9; p.position.set(a.x, Math.max(.03, this.field.ground(a.x, a.z) + .03), a.z); p.rotation.y = -Math.atan2(a.dz, a.dx); p.scale.set(L, 1, 1.7);
  }

  // ---- picking ----
  ray(x01, y01) { const o = this.cam.position, d = this.t3.set(x01 * 2 - 1, 1 - y01 * 2, .5).applyMatrix4(this.cam.projectionMatrixInverse).applyMatrix4(this.cam.matrixWorld).sub(o).normalize(); return { o, d }; }
  pickTable(x01, y01) { const { o, d } = this.ray(x01, y01); if (!this.field) { if (d.y > -.02) return null; const t = -o.y / d.y; return [o.x + d.x * t, o.z + d.z * t]; } const L = 90, h = this.field.hit(o.x, o.y, o.z, o.x + d.x * L, o.y + d.y * L, o.z + d.z * L); if (h) return [h.x, h.z]; if (d.y > -.02) return null; const t = -o.y / d.y; return [o.x + d.x * t, o.z + d.z * t]; }
  screen(u, W, H) { const v = this.t1.set(u.x, u.y + (u.air ? 0 : .2), u.z).project(this.cam); return v.z > 1 ? null : [(v.x * .5 + .5) * W, (.5 - v.y * .5) * H]; }
  pickUnit(px, py, W, H, max = 40, team = null) {
    let b = null, bd = max; const L = this.battle ? this.battle.units.concat(this.battle.hq || []) : [];
    for (const u of L) { if (!u.alive || (team != null && u.team !== team)) continue; const s = this.screen(u, W, H); if (!s) continue; const d = Math.hypot(s[0] - px, s[1] - py); if (d < bd) { bd = d; b = u; } }
    return b;
  }

  // compile everything before the first shot, so nothing stutters in the fight
  async warm() {
    const S = this.scene, R = this.r, L = this.lib, keep = [], c = new V3(0, -50, 0), turn = () => new Promise(requestAnimationFrame);
    this.world.bakeEnv(); this.world.warm();      // the room's reflections are part of every vehicle's shader
    // every picture goes to the graphics chip now, one a turn: the first explosion must not wait for its own
    for (const t of new Set([...Object.values(L).flatMap(M => [M.map, M.normalMap, M.rm]), ...Object.values(this.fxData.T), ...Object.values(this.fxData.defs).map(d => d?.mvTex)].filter(t => t?.isTexture))) { if (!R.properties.get(t).__webglInit) { R.initTexture(t); await turn(); } }
    for (const n of Object.keys(L)) for (const ds of [0, 1]) { const v = buildVehicle(L[n], 0); if (ds) { v.mat.side = THREE.DoubleSide; } v.root.position.copy(c); S.add(v.root); keep.push(v); if (L[n].parts.hull && ds) for (const s of [1, 2]) { wreck(L[n], s); if (TYPES[n]?.air) chunks(L[n], 'hull', 5, s); else if (n === 'jet') chunks(L[n], 'hull', 6, s); } }
    const vis = []; S.traverse(o => { if (o.isMesh && !o.visible) { o.visible = true; vis.push(o); } }); try { await R.compileAsync(S, this.cam); } catch { }
    // drawn once for real, shapes and shadows too, and at once covered by the picture that belongs there
    const all = []; for (const v of keep) v.root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; all.push(o); } }); R.resetState(); this.world.render(); for (const o of vis) o.visible = false; for (const v of keep) S.remove(v.root); this.world.render();
  }
}
