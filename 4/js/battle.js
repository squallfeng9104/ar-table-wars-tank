// The fight itself, without any drawing: driving, collisions, tactics, weapons, air strikes. 1 unit = one main battle tank.
// Heading a: forward = (cos a, sin a) in (x, z); three.js draws it with rotation.y = -a.
// Tactical Command extension: alternating activation, dispersion, focus fire, stances, limited-charge skills,
// 5 s pre-battle deployment window, and campaign objectives (hold point / destroy HQ).
import { useSkill, aiSkills, refreshZones, smokeBlocks, freshCharges, preplaceMines, CHARGE_MAX } from './skills.js';

/** Clone a unit's stat block with modifiers applied (keeps global TYPES pristine for the other side). */
export function moddedType(base, m = {}) {
  const hpAdd = m.hpAdd || 0, dmgMul = m.dmgMul || 1, rldAdd = m.reloadAdd || 0, spdAdd = m.speedAdd || 0;
  if (!hpAdd && dmgMul === 1 && !rldAdd && !spdAdd) return base;
  const gun = { ...base.gun };
  if (gun.dmg != null) gun.dmg = +(gun.dmg * dmgMul).toFixed(3);
  if (gun.dps != null) gun.dps = +(gun.dps * dmgMul).toFixed(3);
  if (gun.reload != null) gun.reload = +(gun.reload / (1 + rldAdd)).toFixed(4);
  const T = { ...base, hp: +(base.hp * (1 + hpAdd)).toFixed(2), speed: +(base.speed * (1 + spdAdd)).toFixed(4), turn: +(base.turn * (1 + spdAdd * .6)).toFixed(4), gun, arm: base.arm ? [...base.arm] : base.arm, range: base.range ? [...base.range] : base.range };
  if (base.alt) T.alt = { ...base.alt, dmg: base.alt.dmg ? +(base.alt.dmg * dmgMul).toFixed(3) : base.alt.dmg };
  return T;
}

export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const wrap = a => { a %= 6.283185307; return a > Math.PI ? a - 6.283185307 : a < -Math.PI ? a + 6.283185307 : a; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// arm = damage taken from the front / side / rear
export const TYPES = {
  centauro: { name: 'Wheeled tank', cost: 8, size: 1.02, wide: .4, hp: 104, speed: 1.75, turn: 2.0, mass: .7, arm: [.8, 1.05, 1.3], slew: 2.4, range: [3.2, 9.5], gun: { kind: 'shell', dmg: 30, reload: 2.5, v: 17, spread: .022, splash: .32 } },
  segol: { name: 'Main battle tank', cost: 10, size: 1.08, wide: .5, hp: 135, speed: 1.15, turn: 1.45, mass: 1.2, arm: [.58, 1, 1.4], slew: 1.6, range: [3, 8.5], gun: { kind: 'shell', dmg: 31, reload: 3.1, v: 17, spread: .018, splash: .36 }, alt: { kind: 'missile', dmg: 26, reload: 13, n: 2, gap: .35, v: 5.2, splash: .4 } },
  heavy: { name: 'Superheavy tank', cost: 14, size: 1.42, wide: .62, hp: 220, speed: .72, turn: .8, mass: 2.6, arm: [.55, .9, 1.25], slew: .85, range: [3.5, 10], gun: { kind: 'shell', big: 1, dmg: 45, reload: 5.2, v: 14, spread: .02, splash: .8 } },
  laser: { name: 'Laser tank', cost: 11, size: 1.06, wide: .48, hp: 105, speed: 1.4, turn: 1.9, mass: .9, arm: [.8, 1, 1.25], slew: 2.0, range: [2.6, 7.5], gun: { kind: 'beam', dps: 92, time: .95, reload: 3.6 } },
  rocket: { name: 'Rocket carrier', cost: 9, size: 1.0, wide: .46, hp: 74, speed: 1.05, turn: 1.4, mass: .85, arm: [.95, 1.1, 1.35], slew: 1.2, range: [5.5, 13], gun: { kind: 'rocket', dmg: 30, reload: 9.5, n: 6, gap: .17, spread: .055, splash: .55 } },
  flak: { name: 'Flak tank', cost: 8, size: .98, wide: .46, hp: 88, speed: 1.3, turn: 1.6, mass: .85, arm: [.85, 1.05, 1.3], slew: 3.2, range: [2.4, 6.8], gun: { kind: 'round', dmg: 2.7, air: 2.1, reload: 1.7, n: 10, gap: .07, v: 21, spread: .035, splash: 0 } },
  hornet: { name: 'Hornet drone', cost: 6, air: 1, size: .72, wide: .5, hp: 92, speed: 2.7, turn: 3.2, alt0: 1.75, range: [2.2, 5.5], gun: { kind: 'round', dmg: 2.5, reload: 1.9, n: 8, gap: .075, v: 20, spread: .04, splash: 0 } },
  manta: { name: 'Manta drone', cost: 8, air: 1, size: .95, wide: .7, hp: 112, speed: 2.0, turn: 2.2, alt0: 2.15, range: [2.5, 6.5], gun: { kind: 'missile', dmg: 16, reload: 5.8, n: 2, gap: .28, v: 6, splash: .42 } },
};
const GROUND = ['centauro', 'segol', 'heavy', 'laser', 'rocket', 'flak'], AIR = ['hornet', 'manta'];
export const JET = { speed: 13, alt: 3.1, size: 2.5, hp: 70 };
// every ground vehicle carries a roof machine gun: it picks its own target in the air and wears it down, burst by burst
export const MG = { range: 6.6, jet: 9, dmg: .62, jetDmg: 3.2, n: 7, gap: .085, reload: 1.7, v: 22, spread: .05, slew: 5.5 };
const HURT = .52;                                         // one number for how long a fight lasts
const G = 2.6;                                            // gravity for shells and rockets: slow enough to read at this scale

export const TANKS = 6;                                   // tanks a side on a table with enough room; a small table gets fewer
// Two different random armies worth the same number of points; each side always has a laser tank.
export function armies(rand, count = TANKS, drones = 2) {
  const roll = () => {
    const a = count > 3 ? ['segol', 'laser', 'flak'] : ['segol', 'laser']; const cap = { heavy: 2, rocket: 2, flak: 2, laser: 3, segol: 4, centauro: 4 };
    while (a.length < count) { const t = GROUND[rand() * GROUND.length | 0]; if (a.filter(q => q === t).length < cap[t]) a.push(t); }
    for (let i = 0; i < drones; i++) a.push(AIR[rand() * 2 | 0]);
    return a;
  };
  const cost = a => a.reduce((s, t) => s + TYPES[t].cost, 0), key = a => [...a].sort().join();
  const want = Math.round(count * 9.7 + drones * 7); let A, B, k = 0;
  const ok = () => cost(B) === cost(A) && key(A) !== key(B);
  for (let j = 0; j < 60; j++) {                          // some small armies have no different one of the same worth: then both are drawn again
    k = 0; do A = roll(); while (Math.abs(cost(A) - want) > 3 && k++ < 400);
    k = 0; do B = roll(); while (!ok() && k++ < 120); if (ok()) break;
  }
  if (!ok()) B = [...A];
  return [A, B, cost(A), cost(B)];
}

/** Build an enemy force worth roughly the same deployment points as a player-chosen loadout. */
export function balanceArmy(rand, points, count = TANKS, drones = 2) {
  const capG = Math.max(2, count), capA = Math.max(0, drones);
  let best = null, bd = 1e9;
  for (let k = 0; k < 700; k++) {
    const a = ['segol', 'laser']; let ng = 2, na = 0;
    while (ng < capG || na < capA) {
      const pool = [];
      if (ng < capG) pool.push(...GROUND);
      if (na < capA) pool.push(...AIR);
      const fit = pool.filter(t => costOf(a) + TYPES[t].cost <= points + 2);
      if (!fit.length) break;
      const t = fit[rand() * fit.length | 0];
      a.push(t); TYPES[t].air ? na++ : ng++;
    }
    const d = Math.abs(costOf(a) - points);
    if (d < bd) { bd = d; best = a; }
    if (!d) break;
  }
  return best;
}
const costOf = a => a.reduce((s, t) => s + TYPES[t].cost, 0);

let UID = 0;
export class Battle {
  constructor(field, { seed = 1, count = TANKS, drones = 2, viewer = null, human = 0, emit = () => { }, strikes = 2, army = null, hp = [1, 1], mode = 'annihilation', prep = 5, rules = null, teamCount = 2, humanTeams = null, uidBase = null, spawnAnchors = null, aiSkillTeams = null } = {}) {
    if (uidBase != null) UID = uidBase;
    this.aiSkillTeams = aiSkillTeams ? new Set(aiSkillTeams) : null;   // hero mode: AI fires skills/airstrikes for these teams too
    this.manual = null;                                                 // legacy single manual unit { id, fwd, turn, aimX, aimY, aimZ, fire }
    this.manualUnits = new Map();                                       // hero mode: unitId -> manual control state (supports multiple players/drones)
    this.teamCount = Math.max(2, Math.min(3, teamCount | 0));
    this.explicitHumans = Array.isArray(humanTeams);
    this.humanTeams = new Set(this.explicitHumans ? humanTeams : (human >= 0 ? [human] : []));
    this.aiTeams = new Set(Array.from({ length: this.teamCount }, (_, t) => t).filter(t => !this.humanTeams.has(t)));
    this.f = field; this.rand = rng(seed); this.emit = emit; this.human = human; this.t = 0; this.over = null;
    this.rules = rules || {}; this.fightStart = Math.max(0, prep);
    this.units = []; this.shots = []; this.jets = []; this.beams = []; this.queue = [];
    const TC = this.teamCount;
    this.nextStrike = Array.from({ length: TC }, () => 14 + this.rand() * 10);
    this.crowd = new Float32Array(field.nx * field.nz);
    // --- tactical command state ---
    this.charges = Array.from({ length: TC }, () => freshCharges());
    for (let t = 0; t < TC; t++) this.charges[t].airstrike = strikes;
    if (this.rules.playerCharges) Object.assign(this.charges[0], this.rules.playerCharges);
    if (this.rules.enemyCharges && this.charges[1]) Object.assign(this.charges[1], this.rules.enemyCharges);
    for (let t = 0; t < TC; t++) for (const k of Object.keys(CHARGE_MAX)) this.charges[t][k] = Math.min(CHARGE_MAX[k], Math.max(0, this.charges[t][k] ?? 0));
    if (this.rules.enemyFirstStrike != null && this.nextStrike[1] != null) this.nextStrike[1] = this.rules.enemyFirstStrike;
    this.zones = { smoke: [], jam: [], recon: [], mines: [] };
    this.activation = TC === 2 && !this.explicitHumans ? ['simultaneous', this.rules.enemyActivation || 'alternate']
      : Array.from({ length: TC }, (_, t) => this.humanTeams.has(t) ? 'simultaneous' : (this.rules.enemyActivation || 'alternate'));
    this.activeGroup = Array.from({ length: TC }, () => 0); this.swapAt = Array.from({ length: TC }, (_, t) => this.activation[t] === 'alternate' ? 6 + this.rand() * 3 : 1e9);
    this.stance = Array.from({ length: TC }, () => 'assault'); this.groupStance = Array.from({ length: TC }, () => ({}));
    // --- deployment window & campaign mode ---
    this.mode = ['annihilation', 'hold', 'hq'].includes(mode) ? mode : 'annihilation';
    this.prep = Math.max(0, prep); this.phase = this.prep > 0 ? 'prep' : 'fight';
    this.objective = null; this.hq = [];
    this.useSkill = (team, id, aim) => useSkill(this, team, id, aim);
    const pair = army || armies(this.rand, count, drones);
    const A = pair[0], B = pair[1] || pair[0];
    this.army = TC === 2 ? [A, B] : [A, [...A], [...A]]; // 3-way default: identical point-cost composition for fairness
    if (army && army.length === 3 && TC === 3) this.army = army;
    const spots = TC > 2 || spawnAnchors ? field.spawnsForTeams(TC, count, spawnAnchors) : field.spawns(count, viewer);
    const order = t => ({ heavy: 1, segol: 0, laser: 1, centauro: 0, flak: 2, rocket: 3 }[t] ?? 4);
    const c = s => s && s.length ? s.reduce((a, q) => [a[0] + q[0] / s.length, a[1] + q[1] / s.length], [0, 0]) : [0, 0];
    this.army.forEach((arm, team) => {
      const me = spots[team] || spots[0], others = spots.filter((_, k) => k !== team).flat(), [ox, oz] = c(others), [mx, mz] = c(me);
      const a0 = Math.atan2(oz - mz, ox - mx);
      // spots nearest to the enemy go to the strong ones
      const sp = [...me].sort((p, q) => Math.hypot(p[0] - ox, p[1] - oz) - Math.hypot(q[0] - ox, q[1] - oz));
      const gr = arm.filter(t => !TYPES[t].air).sort((p, q) => order(p) - order(q)), ar = arm.filter(t => TYPES[t].air);
      const tFor = t => {
        if (team === 0 && this.rules.unitMods?.[t]) { const m = this.rules.unitMods[t]; return moddedType(TYPES[t], { hpAdd: m.hp || 0, dmgMul: 1 + (m.dmg || 0), reloadAdd: m.reload || 0, speedAdd: m.speed || 0 }); }
        if (team === 1 && ((this.rules.enemyHpMul || 1) !== 1 || (this.rules.enemyDmgMul || 1) !== 1)) return moddedType(TYPES[t], { hpAdd: (this.rules.enemyHpMul || 1) - 1, dmgMul: this.rules.enemyDmgMul || 1 });
        return TYPES[t];
      };
      gr.forEach((t, i) => { const s = sp[i % sp.length] || [mx, mz]; this.add(t, team, s[0], s[1], a0, tFor(t)); });
      ar.forEach((t, i) => this.add(t, team, mx + (i - .5) * 1.4 * -Math.sin(a0) - Math.cos(a0), mz + (i - .5) * 1.4 * Math.cos(a0) - Math.sin(a0), a0, tFor(t)));
    });
    this.units.forEach(u => { u.hp *= (hp[u.team] ?? 1); u.max = u.hp; });
    this.setupObjectives();
  }

  /** Switch a faction between human command and AI takeover (used when a player disconnects mid-match). */
  setTeamControl(team, isHuman) {
    if (team < 0 || team >= this.teamCount) return;
    if (isHuman) { this.humanTeams.add(team); this.aiTeams.delete(team); }
    else { this.humanTeams.delete(team); this.aiTeams.add(team); }
  }

  centerOf(team) {
    const L = this.units.filter(u => u.team === team); if (!L.length) return [0, 0];
    return [L.reduce((s, u) => s + u.x, 0) / L.length, L.reduce((s, u) => s + u.z, 0) / L.length];
  }

  setupObjectives() {
    if (this.mode === 'hold') {
      const c0 = this.centerOf(0), c1 = this.centerOf(1);
      const mid = [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2];
      const o = this.rules.holdPoint ? (this.f.nearestOpen(this.rules.holdPoint[0], this.rules.holdPoint[1], .65, 7) || [this.rules.holdPoint[0], this.rules.holdPoint[1]]) : (this.f.nearestOpen(mid[0], mid[1], .65, 4.5) || mid);
      const d = Math.min(2.8, Math.max(1.6, Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) * .22));
      this.objective = { x: o[0], z: o[1], y: this.f.ground(o[0], o[1]), r: d, goal: this.rules.holdGoal || 45, progress: [0, 0], owner: -1, contested: false, count: [0, 0] };
    } else if (this.mode === 'hq') {
      const c0 = this.centerOf(0), c1 = this.centerOf(1);
      const dx = c1[0] - c0[0], dz = c1[1] - c0[1], L = Math.hypot(dx, dz) || 1, ax = dx / L, az = dz / L;
      const spot = (c, s) => {
        const x = c[0] + ax * s, z = c[1] + az * s;
        const o = this.f.nearestOpen(x, z, .8, 5.5) || this.f.nearestOpen(c[0], c[1], .8, 5.5) || [x, z];
        return o;
      };
      // HQ sits slightly behind its own spearhead (toward its spawn, -0.5) so it is reachable and visible, not buried at the back edge
      const p0 = spot(c0, -0.5), p1 = spot(c1, 0.5);
      this.hq = [0, 1].map(team => {
        const [x, z] = team === 0 ? p0 : p1;
        const maxHp = (team === 1 ? this.rules.enemyHqHp : this.rules.ownHqHp) || 360;
        return { id: ++UID, kind: 'hq', team, x, z, y: this.f.ground(x, z), a: team ? Math.PI : 0, v: 0, vx: 0, vz: 0, air: false,
          hp: maxHp, max: maxHp, alive: true, T: { size: 1.6, wide: 1.6, arm: [1, 1, 1], gun: null, mass: 10 }, len: .44, rad: .85,
          spotted: false, jammed: false, dispUntil: 0, stance: 'hold', group: 0, hurt: 0, repairFx: 0 };
      });
    }
  }

  /** All damageable entities: vehicles plus enemy HQs in campaign mode. */
  victims() { return this.mode === 'hq' ? this.units.concat(this.hq) : this.units; }
  enemiesOf(team) {
    const E = this.units.filter(u => u.alive && u.team !== team);
    if (this.mode === 'hq' && this.hq[1 - team]?.alive) E.push(this.hq[1 - team]);
    return E;
  }

  updateObjectives(dt) {
    const O = this.objective; if (!O) return;
    let a = 0, b = 0;
    for (const u of this.units) if (u.alive && !u.air && Math.hypot(u.x - O.x, u.z - O.z) < O.r) (u.team === 0 ? a++ : b++);
    O.count = [a, b]; O.contested = a > 0 && b > 0; O.owner = a && !b ? 0 : b && !a ? 1 : -1;
    if (O.owner === 0) { O.progress[0] = Math.min(O.goal, O.progress[0] + dt * (1 + .12 * (a - 1))); O.progress[1] = Math.max(0, O.progress[1] - dt * .45); }
    else if (O.owner === 1) { O.progress[1] = Math.min(O.goal, O.progress[1] + dt * (1 + .12 * (b - 1))); O.progress[0] = Math.max(0, O.progress[0] - dt * .45); }
  }

  add(type, team, x, z, a, tOverride = null) {
    const T = tOverride || TYPES[type], r = this.rand;
    const u = { id: ++UID, type, T, team, x, z, y: T.air ? T.alt0 : this.f.ground(x, z), a, v: 0, w: 0, tur: 0, gp: 0, hp: T.hp, max: T.hp, r: T.wide * T.size * .62, len: T.size * .27, rad: T.size * .5,
      cool: 1 + r() * 2.5, cool2: 6 + r() * 6, think: r() * .5, tgt: null, path: null, pi: 0, goal: null, order: null, hold: 0, stuck: 0, alive: true, air: !!T.air, vx: 0, vz: 0, vy: 0, phase: r() * 6.28, side: r() < .5 ? -1 : 1,
      mg: { a, p: .25, tgt: null, look: r() * .3, cool: .6 + r() * 1.6, side: 1 }, pitch: 0, roll: 0, vp: 0, vr: 0, bob: 0, seen: 0, hurt: 0, kills: 0, ready: false,
      group: this.units.filter(q => q.team === team && !q.air).length % 2, stance: null, dispUntil: 0, jammed: false, spotted: false, sam: false, repairFx: 0 };
    if (!u.air) this.level(u, 1); this.units.push(u); return u;
  }

  alive(team) { return this.units.filter(u => u.alive && u.team === team); }
  counts() { return Array.from({ length: this.teamCount }, (_, t) => { let g = 0, a = 0; for (const u of this.units) if (u.alive && u.team === t) u.air ? a++ : g++; return { ground: g, air: a }; }); }

  // ---- tactical command & orders from the player ----
  nextId() { return ++UID; }

  // activation: 'simultaneous' (classic) or 'alternate' (bounding overwatch: Alpha moves while Bravo covers)
  setActivation(team, mode, group = null) {
    this.activation[team] = mode;
    if (mode === 'alternate') { if (group != null) this.activeGroup[team] = group; this.swapAt[team] = this.t + 6; }
    return this.activation[team];
  }
  activate(team, group) { this.activation[team] = 'alternate'; this.activeGroup[team] = group; this.swapAt[team] = this.t + 6; }
  isActive(u) { return this.activation[u.team] === 'simultaneous' || u.group === this.activeGroup[u.team]; }
  assignGroup(ids, group) { for (const u of this.units) if (u.alive && ids.includes(u.id)) u.group = group; }

  // stance: 'assault' | 'hold' | 'spread' | 'overwatch'; null = follow army default
  setStance(team, stance, group = null) {
    if (!['assault', 'hold', 'spread', 'overwatch'].includes(stance)) return;
    if (group == null) this.stance[team] = stance;
    else this.groupStance[team][group] = stance;
    for (const u of this.units) if (u.alive && u.team === team && (group == null || u.group === group)) u.stance = stance;
  }
  unitStance(u) { return u.stance || this.groupStance[u.team]?.[u.group] || this.stance[u.team] || 'assault'; }

  orderMove(ids, x, z, formation = 'wedged') {
    const L = this.units.filter(u => u.alive && ids.includes(u.id)); const n = L.length; if (!n) return false;
    const cx = L.reduce((s, u) => s + u.x, 0) / n, cz = L.reduce((s, u) => s + u.z, 0) / n, a = Math.atan2(z - cz, x - cx);
    const spread = formation === 'spread';
    const gap = spread ? 2.3 : formation === 'line' || formation === 'column' ? 1.7 : 1.15;
    const depth = spread ? 2.5 : formation === 'line' || formation === 'column' ? 1.7 : 1.35;
    const cols = formation === 'column' ? 1 : formation === 'line' ? n : Math.ceil(Math.sqrt(n * 1.6));
    L.sort((p, q) => (Math.cos(a) * (q.x - p.x) + Math.sin(a) * (q.z - p.z)));
    const spots = [];
    L.forEach((u, i) => {
      const row = i / cols | 0, inRow = Math.min(cols, n - row * cols), s = (i % cols - (inRow - 1) / 2) * gap, d = -row * depth;
      let gx = x + Math.cos(a) * d - Math.sin(a) * s, gz = z + Math.sin(a) * d + Math.cos(a) * s;
      // spread formation actively avoids stacking on the same piece of cover
      if (spread) {
        const o = this.f.nearestOpen(gx, gz, .55, 3.2);
        if (o) { gx = o[0]; gz = o[1]; }
        for (let pass = 0; pass < 4; pass++) for (const p of spots) {
          const dx = gx - p[0], dz = gz - p[1], dd = Math.hypot(dx, dz);
          if (dd < 2.0 && dd > 1e-3) { gx += dx / dd * (2.0 - dd) * .6; gz += dz / dd * (2.0 - dd) * .6; }
        }
        const o2 = this.f.nearestOpen(gx, gz, .55, 2.5); if (o2) { gx = o2[0]; gz = o2[1]; }
      }
      spots.push([gx, gz]);
      u.order = { kind: 'move', x: gx, z: gz, t: this.t }; u.goal = null; u.path = null; u.think = i * .03; u.hold = 0;
      if (spread) u.dispUntil = this.t + 14;
    });
    return true;
  }

  /** Scatter selected units into nearby cover, maximising separation (air-strike / cluster counter). */
  orderDisperse(ids) {
    const L = this.units.filter(u => u.alive && ids.includes(u.id) && !u.air); if (!L.length) return false;
    const E = this.units.filter(u => u.alive && u.team !== L[0].team);
    const tgt = E[0] || { x: L[0].x + 1, z: L[0].z, a: 0 };
    const taken = [];
    L.forEach((u, i) => {
      let best = null, bs = -1e9;
      for (let k = 0; k < 34; k++) {
        const a = this.rand() * 6.283, r = 1.4 + this.rand() * 4.5, x = u.x + Math.cos(a) * r, z = u.z + Math.sin(a) * r;
        if (!this.f.open(x, z, .5)) continue;
        let s = -Math.abs(r - 3) * .3 + (this.f.coverDist[this.f.idx(x, z)] < 1.7 ? 2.2 : 0);
        for (const p of taken) { const d = Math.hypot(x - p[0], z - p[1]); if (d < 2.4) s -= (2.4 - d) * 8; }
        for (const q of this.units) if (q !== u && q.alive && !q.air && !taken.includes(q)) { const d = Math.hypot(x - q.x, z - q.z); if (d < 2.2) s -= (2.2 - d) * 4; }
        if (s > bs) { bs = s; best = [x, z]; }
      }
      if (best) { taken.push(best); u.order = { kind: 'move', x: best[0], z: best[1], t: this.t }; u.goal = null; u.path = null; u.think = i * .03; u.hold = 0; }
      u.dispUntil = this.t + 16;
    });
    this.emit('command', { kind: 'disperse', ids });
    return true;
  }

  /** Soft focus (existing behaviour): prefer the marked target, keep autonomous movement. */
  orderAttack(ids, target) { for (const u of this.units) if (u.alive && ids.includes(u.id)) { u.order = { kind: 'attack', target, t: this.t }; u.tgt = this.canHit(u, target) ? target : u.tgt; u.think = 0; } }

  /** Strict single-unit / squad fire control: lock the target, manoeuvre for a firing line, never switch. */
  orderFocus(ids, target) {
    if (!target || !target.alive) return false;
    for (const u of this.units) if (u.alive && ids.includes(u.id)) {
      u.order = { kind: 'focus', target, t: this.t };
      if (this.canHit(u, target)) u.tgt = target;
      u.think = 0;
    }
    this.emit('command', { kind: 'focus', ids, target });
    return true;
  }
  /** Hold position in cover, fire only at targets in range. */
  orderHold(ids) {
    for (const u of this.units) if (u.alive && ids.includes(u.id)) { u.order = { kind: 'hold', t: this.t }; u.path = null; u.goal = null; u.think = 0; }
    this.emit('command', { kind: 'hold', ids });
    return true;
  }
  cancelOrder(ids) {
    for (const u of this.units) if (u.alive && ids.includes(u.id)) { u.order = null; u.path = null; u.goal = null; u.think = 0; u.hold = 0; }
  }

  strike(team, x, z, dx, dz) {
    if (this.over || this.phase === 'prep' || (this.charges[team].airstrike || 0) <= 0) return false;
    this.charges[team].airstrike--; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const lead = 20; this.jets.push({ id: ++UID, team, x: x - dx * lead, z: z - dz * lead, y: JET.alt + 2.2, dx, dz, tx: x, tz: z, s: -lead, hp: JET.hp, fired: 0, bombs: 0, bank: 0, alive: true, size: JET.size });
    this.emit('jet', { team, jet: this.jets.at(-1), x, z }); return true;
  }

  canHit(u, e) { const k = u.T.gun.kind; if (e.air) return k === 'round' || k === 'beam' || (k === 'missile'); return true; }
  eye(u) { return u.y + (u.air ? 0 : .36 * u.T.size); }
  mid(u) { return u.y + (u.air ? 0 : .2 * u.T.size); }
  sees(u, e) {
    if (smokeBlocks(this, u.x, u.z, e.x, e.z)) return false;
    return this.f.see(u.x, this.eye(u), u.z, e.x, this.mid(e) + .08, e.z);
  }

  // ---- main step ----
  step(dt) {
    this.t += dt; const { units } = this;
    for (let k = this.queue.length - 1; k >= 0; k--) { const q = this.queue[k]; if ((q.t -= dt) <= 0) { this.queue.splice(k, 1); q.f(); } }
    // Pre-battle deployment: tanks stay put and silent; only mine pre-placement is allowed.
    if (this.phase === 'prep') {
      refreshZones(this, dt);
      if (!this._aiPrep) {
        this._aiPrep = true;
        if (this.human >= 0 && this.teamCount === 2 && this.rules.enemyMines !== 0) {
          const aiTeam = [...this.aiTeams][0] ?? (1 - this.human);
          const c0 = this.centerOf(this.human), c1 = this.centerOf(aiTeam), mid = [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2];
          const vx = c1[0] - mid[0], vz = c1[1] - mid[1], vl = Math.hypot(vx, vz) || 1;
          const n = this.rules.enemyMines != null ? this.rules.enemyMines : 1;
          for (let i = 0; i < n; i++) {
            const side = n === 1 ? 0 : (i / (n - 1) - .5) * 2.2;
            const p = this.f.nearestOpen(mid[0] + vx * .25 - vz / vl * side, mid[1] + vz * .25 + vx / vl * side, .5, 3.5) || mid;
            this.queue.push({ t: 1.8 + i * .8, f: () => !this.over && preplaceMines(this, aiTeam, p[0], p[1]) });
          }
        }
      }
      if ((this.prep -= dt) <= 1e-4) { this.prep = 0; this.phase = 'fight'; this.fightStart = this.t; this.emit('start', { t: this.t }); }
      return;
    }
    if (!this.over) {
      if ((this._cr = (this._cr || 0) - dt) <= 0) { this._cr = .5; this.fillCrowd(); }
      refreshZones(this, dt);
      this.commander();
    }
    for (const u of units) if (u.alive) {
      const m = this.manualOf(u);
      if (m) { u.think = 0; if (u.air) this.manualFly(u, m, dt); else this.manualDrive(u, m, dt); continue; }
      if (!this.over && (u.think -= dt) <= 0) { u.think = .35 + this.rand() * .25; this.brain(u); } u.air ? this.fly(u, dt) : this.drive(u, dt);
    }
    this.collide(dt);
    for (const u of units) if (u.alive) {
      if (!u.air) this.level(u, 0, dt);
      const m = this.manualOf(u);
      if (m) this.manualGun(u, m, dt); else this.gunner(u, dt);
      if (!u.air) this.roofGun(u, dt);
    }
    this.fly_shots(dt); this.fly_jets(dt);
    if (!this.over) {
      this.updateObjectives(dt);
      const g = Array.from({ length: this.teamCount }, (_, t) => units.some(u => u.alive && u.team === t));
      let winner = null, reason = null;
      if (this.mode === 'hq') {
        // HQ mode is decided ONLY by destroying a command post (or timeout); wiping escorts does not end the battle early.
        if (!this.hq[1].alive) { winner = 0; reason = 'hq'; }
        else if (!this.hq[0].alive) { winner = 1; reason = 'hq'; }
      } else if (this.teamCount > 2) {
        const aliveT = g.map((ok, t) => ok ? t : -1).filter(t => t >= 0);
        if (aliveT.length <= 1) { winner = aliveT.length === 1 ? aliveT[0] : -1; reason = 'annihilation'; }
      } else if (!g[0] || !g[1]) { winner = g[0] ? 0 : g[1] ? 1 : -1; reason = 'annihilation'; }
      else if (this.mode === 'hold') {
        if (this.objective.progress[0] >= this.objective.goal) { winner = 0; reason = 'hold'; }
        else if (this.objective.progress[1] >= this.objective.goal) { winner = 1; reason = 'hold'; }
      }
      let timeout = false;
      if (winner == null && this.rules.timeLimit && this.t - this.fightStart > this.rules.timeLimit) {
        timeout = true; reason = 'timeout';
        if (this.teamCount > 2) {
          const score = Array.from({ length: this.teamCount }, (_, t) => units.filter(u => u.alive && u.team === t).reduce((s, u) => s + u.hp, 0));
          const best = Math.max(...score), top = score.map((v, t) => v === best ? t : -1).filter(t => t >= 0);
          winner = top.length === 1 ? top[0] : -1;
        } else if (this.mode === 'hq') {
          const r0 = this.hq[0].hp / this.hq[0].max, r1 = this.hq[1].hp / this.hq[1].max;
          winner = r1 - r0 > .02 ? 0 : 1;               // timeout compares remaining HQ integrity; tie favours defender
        } else winner = 1;
      }
      if (winner != null) { this.over = { winner, t: this.t, reason, timeout }; this.emit('over', this.over); }
    }
  }

  fillCrowd() {
    const { f, crowd } = this; crowd.fill(0);
    for (const u of this.units) if (u.alive && !u.air && Math.abs(u.v) < .2) {
      const c = 3, i0 = Math.floor((u.x - f.x0) / f.cell), j0 = Math.floor((u.z - f.z0) / f.cell);
      for (let j = -c; j <= c; j++) for (let i = -c; i <= c; i++) { const a = i0 + i, b = j0 + j; if (a >= 0 && b >= 0 && a < f.nx && b < f.nz) crowd[b * f.nx + a] += 3.5; }
    }
  }

  // each side's commander: rotates bounding overwatch, plots CP skills, calls the plane when enemies bunch up
  commander() {
    if (this.phase !== 'fight') return;
    for (let team = 0; team < this.teamCount; team++) {
      if (this.activation[team] === 'alternate' && this.t >= this.swapAt[team]) {
        this.activeGroup[team] = 1 - this.activeGroup[team]; this.swapAt[team] = this.t + 6;
        this.emit('activation', { team, group: this.activeGroup[team] });
      }
    }
    const skillAi = this.aiSkillTeams ? [...this.aiSkillTeams] : (this.explicitHumans ? [...this.aiTeams] : (this.human >= 0 ? [1 - this.human] : []));
    for (const t of skillAi) aiSkills(this, t);
    for (let team = 0; team < this.teamCount; team++) {
      if ((this.aiSkillTeams ? !this.aiSkillTeams.has(team) : (this.explicitHumans ? !this.aiTeams.has(team) : team === this.human)) || (this.charges[team].airstrike || 0) <= 0 || this.t < this.nextStrike[team]) continue;
      const E = this.units.filter(u => u.alive && u.team !== team && !u.air); if (E.length < 2) { this.nextStrike[team] = 1e9; continue; }
      let best = null, bs = 0;
      for (const e of E) for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 4 + (this.rand() - .5) * .3, dx = Math.cos(a), dz = Math.sin(a); let s = 0;
        for (const q of this.units) { if (!q.alive || q.air) continue; const al = (q.x - e.x) * dx + (q.z - e.z) * dz, ac = Math.abs(-(q.x - e.x) * dz + (q.z - e.z) * dx); if (ac < .9 && Math.abs(al) < 3) s += q.team !== team ? 1 : -1.6; }
        if (s > bs) { bs = s; best = [e.x, e.z, dx, dz]; }
      }
      if (best && (bs >= 3 || (this.t > this.nextStrike[team] + 14 && bs >= 2) || this.t > this.nextStrike[team] + 30)) {
        const s = this.rand() < .5 ? 1 : -1; this.strike(team, best[0], best[1], best[2] * s, best[3] * s); this.nextStrike[team] = this.t + 22 + this.rand() * 18;
      } else this.nextStrike[team] += .5;
    }
  }

  // ---- tactics of one vehicle ----
  brain(u) {
    const E = this.enemiesOf(u.team);
    if (!E.length) return;
    const stance = this.unitStance(u), active = this.isActive(u), ord = u.order;
    const disp = u.dispUntil > this.t || stance === 'spread';
    const sep = disp ? 2.3 : 1.5;
    const aggro = u.team === 1 && this.rules.aiAggro ? this.rules.aiAggro : 1;
    const push = clamp((this.t - 45) / 70, 0, 1) * aggro + (stance === 'assault' ? .3 : stance === 'hold' ? -.4 : 0);
    // strict focus: lock one target, manoeuvre into a firing lane, never switch until it dies
    if (ord?.kind === 'focus') {
      const t = ord.target;
      if (!t.alive) u.order = null;
      else {
        u.tgt = t; u.seen = 0;
        if (!active || stance === 'hold' || stance === 'overwatch') { u.path = null; u.goal = null; return; }
        const d = Math.hypot(t.x - u.x, t.z - u.z), see = d < 16 && this.sees(u, t);
        if (!u.air) {
          const [near, far] = u.T.range;
          if ((see || u.T.gun.kind === 'rocket') && d < far * .95 && d > near * .8) { u.path = null; u.goal = null; }
          else if (this.t >= (u.busy || 0)) {
            const s = this.spot(u, t, E, false, clamp(d * .5, 3, 8), t, sep);
            if (s) this.go(u, s[0], s[1]); else this.go(u, t.x, t.z);
            u.busy = this.t + 1.8;
          }
        }
        if (u.air) return;
      }
    }
    // target
    let best = null, bs = 1e9; const ot = ord?.kind === 'attack' && ord.target.alive ? ord.target : (ord?.kind === 'attack' && (u.order = null), null);
    let threats = 0; const vis = new Map();
    for (const e of E) {
      const isHQ = e.kind === 'hq';
      const d = Math.hypot(e.x - u.x, e.z - u.z), v = d < (isHQ ? 20 : 14) && this.sees(u, e); vis.set(e, v); if (v && d < 9 && !e.air && !isHQ) threats++;
      if (!this.canHit(u, e)) continue;
      let s = d + (v ? 0 : u.T.gun.kind === 'rocket' ? 1 : isHQ ? 3 : 7) - (1 - e.hp / e.max) * 1.8 - (e === u.tgt ? 1 : 0) - (e === ot ? 40 : 0);
      if (u.type === 'flak' && !isHQ) s += e.air ? -6 : 3; else if (e.air) s += u.air ? 1 : 11;
      if (u.air && e.type === 'flak') s += 2;
      if (isHQ) {
        // In HQ mode command posts are the win condition: engage them whenever within firing reach or no close threat blocks the lane.
        const inReach = d < u.T.range[1] * 1.12;
        s += inReach ? -11 : v ? -4 : 3.5;
      }
      if (s < bs) { bs = s; best = e; }
    }
    u.tgt = best; u.seen = threats; if (!best) best = E[0]; const d = Math.hypot(best.x - u.x, best.z - u.z), see = vis.get(best);
    if (u.air) return;
    // bounding overwatch: the resting group holds ground and covers the moving group
    if (!active || stance === 'overwatch' || stance === 'hold' || ord?.kind === 'hold') { u.path = null; u.goal = null; return; }
    // movement
    if (ord?.kind === 'move') {
      if (!u.path && !u.goal) this.go(u, ord.x, ord.z);
      if (Math.hypot(ord.x - u.x, ord.z - u.z) < .7 || (!u.path && u.goal) || this.t - ord.t > 40) { u.hold = this.t + 7; u.order = null; u.path = null; u.goal = null; }
      return;
    }
    const [near, far] = u.T.range, want = far * (1 - .35 * push), weak = u.hp / u.max < .38;
    const waiting = u.cool > .9 && u.T.gun.kind !== 'round';
    if (u.path && this.t < (u.busy || 0)) return;
    if (this.t < u.hold && see) { u.path = null; return; }
    const hideBias = stance === 'spread' ? .25 : stance === 'hold' ? .4 : stance === 'assault' ? -.45 : 0;
    const hide = !ot && this.rand() > clamp(push * .9 - hideBias, 0, 1) && ((waiting && threats >= 2) || (weak && threats));
    if (hide) { const s = this.spot(u, best, E, true, 5, null, sep); if (s) { this.go(u, s[0], s[1]); u.busy = this.t + 2.2; return; } }
    // dispersion: peel away from friendly vehicles to survive air strikes and cluster munitions
    if (disp && this.t >= (u.busy || 0)) {
      let crowded = false;
      for (const q of this.units) if (q !== u && q.alive && !q.air && q.team === u.team && Math.hypot(q.x - u.x, q.z - u.z) < 2.1) { crowded = true; break; }
      if (crowded) { const s = this.spot(u, best, E, false, 4.5, null, 2.4); if (s) { this.go(u, s[0], s[1]); u.busy = this.t + 1.8; return; } }
    }
    const indirect = u.T.gun.kind === 'rocket';
    if ((see || indirect) && d < want && d > near * .8) {
      if (this.rand() < .22 && threats) { const s = this.spot(u, best, E, false, 2.6, null, sep); if (s) { this.go(u, s[0], s[1]); u.busy = this.t + 1.6; } }
      else if (u.path && this.rand() < .6) u.path = null;
      return;
    }
    const s = this.spot(u, best, E, false, 0, null, sep);
    if (s) this.go(u, s[0], s[1]); else this.go(u, best.x, best.z);
    u.busy = this.t + 2.4;
  }

  // look for a good place: with a clear shot (attack) or out of sight, close to something tall (cover)
  spot(u, tgt, E, cover, reach, aim = null, minSep = 1.5) {
    const f = this.f, [near, far] = u.T.range, push = clamp((this.t - 45) / 70, 0, 1), D = Math.hypot(tgt.x - u.x, tgt.z - u.z), T = aim || tgt; let best = null, bs = -1e9;
    const R = reach || (cover ? 5 : clamp(D * .8, 3, 9)), eh = .36 * u.T.size, mh = .24 * u.T.size, foe = E.filter(e => !e.air).sort((a, b) => Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z)).slice(0, 5);
    for (let k = 0; k < 26; k++) {
      const a = this.rand() * 6.283, r = Math.sqrt(this.rand()) * R + .4, toward = cover ? 0 : .35;
      const x = u.x + Math.cos(a) * r + (tgt.x - u.x) * toward, z = u.z + Math.sin(a) * r + (tgt.z - u.z) * toward;
      if (!f.open(x, z, .45)) continue;
      const y = f.ground(x, z), d = Math.hypot(T.x - x, T.z - z), p = f.idx(x, z); let s = -Math.hypot(x - u.x, z - u.z) * (cover ? .8 : .28);
      let ex = 0; for (const e of foe) if (Math.hypot(e.x - x, e.z - z) < 10 && f.see(e.x, this.eye(e), e.z, x, y + mh, z)) ex++;
      const cd = f.coverDist[p];
      if (cover) { s -= ex * 4; if (cd < 1.6) s += 2.5; if (!ex) s += 4; }
      else {
        const clear = f.see(x, y + eh, z, T.x, this.mid(T) + .08, T.z) && !smokeBlocks(this, x, z, T.x, T.z), ideal = (near + far * (1 - .4 * push)) / 2;
        s += (clear || u.T.gun.kind === 'rocket' ? 5 : 0) - Math.abs(d - ideal) * .7 - ex * .7 * (1 - push); if (cd < 1.4) s += 1.6;
        const ta = Math.atan2(z - T.z, x - T.x); if (Math.abs(wrap(ta - T.a)) > 1.1) s += .9 * (u.T.speed > 1.3 ? 1.6 : 1);   // from the flank
      }
      if (this.mode === 'hold' && this.objective) {
        const od = Math.hypot(x - this.objective.x, z - this.objective.z);
        s += Math.max(0, this.objective.r + 1.5 - od) * .9;
      } else if (this.mode === 'hq') {
        const ehq = this.hq[1 - u.team];
        if (ehq?.alive) { const hd = Math.hypot(x - ehq.x, z - ehq.z); s += Math.max(0, 12 - hd) * .45; }
      }
      for (const q of this.units) if (q !== u && q.alive && !q.air) { const w = Math.hypot((q.goal ? q.goal[0] : q.x) - x, (q.goal ? q.goal[1] : q.z) - z); if (w < minSep) s -= (minSep - w) * (minSep > 2 ? 7 : 4); }
      if (s > bs) { bs = s; best = [x, z]; }
    }
    return best;
  }

  go(u, x, z) { const p = this.f.route(u.x, u.z, x, z, Math.max(.4, u.r + .12), this.crowd); u.goal = [x, z]; u.path = p && p.length ? p : null; u.pi = 0; u.stuck = 0; }

  // ---- driving ----
  // Direct player control for one vehicle in hero mode: W/S throttle, A/D steering, muzzle converges on crosshair point.
  manualOf(u) { return this.manualUnits?.get(u.id) || (this.manual && this.manual.id === u.id ? this.manual : null); }
  manualDrive(u, m, dt) {
    const T = u.T; u.path = null; u.goal = null; u.order = null;
    const fwd = m.fwd || 0, wantV = fwd * T.speed * (fwd < 0 ? .68 : 1.25), wantW = (m.turn || 0) * T.turn * 1.15;
    const acc = 3.2 / Math.sqrt(T.mass || 1);
    u.v += clamp(wantV - u.v, -acc * 2.2 * dt, acc * dt); u.w += clamp(wantW - u.w, -11 * dt, 11 * dt);
    u.acc = (u.v - (u.pv || 0)) / dt; u.pv = u.v; u.a = wrap(u.a + u.w * dt);
    u.vx *= Math.exp(-5 * dt); u.vz *= Math.exp(-5 * dt);
    this.place(u, u.x + (Math.cos(u.a) * u.v + u.vx) * dt, u.z + (Math.sin(u.a) * u.v + u.vz) * dt);
  }
  // Helicopter-style drone control: nose follows crosshair heading, W/S forward/back, A/D strafe, R/C climb/dive with terrain clearance.
  manualFly(u, m, dt) {
    const T = u.T, f = this.f, b = f.bounds;
    // m.alt tracks physical y so altitude never lags behind or overshoots after key release
    const face = m.aimYaw != null ? m.aimYaw : u.a;
    u.a = wrap(u.a + clamp(wrap(face - u.a) * 5, -T.turn * 1.35, T.turn * 1.35) * dt);
    u.path = null; u.goal = null; u.order = null;
    const fwd = m.fwd || 0, st = m.strafe || 0, c = Math.cos(face), s = Math.sin(face), sp = T.speed * 1.08;
    let wx = (c * fwd - s * st) * sp, wz = (s * fwd + c * st) * sp;
    const wl = Math.hypot(wx, wz); if (wl > sp) { wx *= sp / wl; wz *= sp / wl; }
    u.vx += clamp(wx - u.vx, -5.5 * dt, 5.5 * dt); u.vz += clamp(wz - u.vz, -5.5 * dt, 5.5 * dt);
    let floor = f.solid(u.x, u.z);
    for (let k = 1; k <= 4; k++) { const fl = f.solid(u.x + u.vx * k * .16, u.z + u.vz * k * .16); if (fl > floor) floor = fl; }
    u.x = clamp(u.x + u.vx * dt, b.minx - .4, b.maxx + .4); u.z = clamp(u.z + u.vz * dt, b.minz - .4, b.maxz + .4);
    const minY = Math.max(1.05, floor + .85), maxY = 5.4, climb = m.climb || 0;
    const wantVy = climb ? climb * 2.05 : 0;
    u.vy = (u.vy || 0) + clamp(wantVy - (u.vy || 0), -14 * dt, 14 * dt);
    u.y += u.vy * dt;
    if (u.y < minY) { u.y = minY; if (u.vy < 0) u.vy = 0; }
    if (u.y > maxY) { u.y = maxY; if (u.vy > 0) u.vy = 0; }
    m.alt = u.y;
    u.v = Math.hypot(u.vx, u.vz); u.phase += dt;
    const fv = u.vx * Math.cos(u.a) + u.vz * Math.sin(u.a), sv = -u.vx * Math.sin(u.a) + u.vz * Math.cos(u.a);
    u.pitch += (-fv * .065 - u.pitch) * Math.min(1, dt * 6); u.roll += (sv * .08 - u.roll) * Math.min(1, dt * 6);
  }
  manualGun(u, m, dt) {
    const T = u.T, g = T.gun;
    u.cool -= dt * (u.jammed ? .8 : 1); u.cool2 -= dt;
    if (u.beam) this.beam(u, dt);
    // Independent manual missile salvo triggered by edge counter (altSeq); never consumes team skill charges
    if (m.altSeq != null && m.altSeq !== (m._altDone || 0)) {
      m._altDone = m.altSeq;
      const alt = T.alt;
      if (alt && u.alive && !this.over && this.phase === 'fight' && u.cool2 <= 0) {
        u.cool2 = alt.reload;
        const tgtObj = (m.lockTarget && m.lockTarget.alive) ? m.lockTarget : { x: m.aimX ?? u.x, y: m.aimY ?? 0, z: m.aimZ ?? u.z, alive: false, air: false };
        for (let k = 0; k < alt.n; k++) this.queue.push({ t: k * alt.gap, f: () => u.alive && this.missile(u, alt, tgtObj, k % 2 ? .28 : -.28) });
        this.emit('heroAlt', { u, team: u.team });
      }
    }
    const mx0 = u.x, my0 = u.y + .3 * T.size, mz0 = u.z;
    const aimX = m.aimX ?? (u.x + Math.cos(u.a) * 8), aimY = m.aimY ?? u.y, aimZ = m.aimZ ?? (u.z + Math.sin(u.a) * 8);
    const dx = aimX - mx0, dz = aimZ - mz0, d = Math.hypot(dx, dz) || .001, tl = g.v ? d / g.v : 0;
    const lock = (m.lockTarget && m.lockTarget.alive && m.lockTarget.team !== u.team) ? m.lockTarget : null;
    let wantRel, wp;
    if (u.air) {
      const wa = wrap(Math.atan2(dz, dx) - u.a);
      wantRel = clamp(wa, -.85, .85); wp = clamp(Math.atan2(aimY - my0, d), -1.05, .5);
      u.tur = wrap(u.tur + clamp(wrap(wantRel - u.tur) * 10, -(T.slew || 4.5) * 1.6, (T.slew || 4.5) * 1.6) * dt);
      u.gp += clamp((wp - u.gp) * 9, -3, 3) * dt;
      u.aimErr = Math.abs(wrap(wantRel - u.tur)) + Math.abs(wp - u.gp) * .3;
    } else {
      wantRel = wrap(Math.atan2(dz, dx) - u.a);
      wp = g.kind === 'rocket' ? clamp(.22 + d * .012, .2, .42) : Math.atan2(aimY - my0 + (g.kind === 'shell' ? .5 * G * tl * tl : 0), d);
      const e = wrap(wantRel - u.tur), sl = T.slew * 1.55 * (u.jammed ? .5 : 1);
      u.tur = wrap(u.tur + clamp(e * 8, -sl, sl) * dt);
      u.gp += clamp((clamp(wp, -.16, .62) - u.gp) * 8, -1.35, 1.35) * dt;
      u.aimErr = Math.abs(wrap(wantRel - u.tur));
    }
    if (!m.fire || this.over || this.phase !== 'fight' || u.cool > 0 || u.beam) return;
    if (g.kind === 'missile') {
      u.cool = g.reload * (.85 + this.rand() * .3);
      const tgtObj = lock || { x: aimX, y: aimY, z: aimZ, alive: false, air: false };
      for (let k = 0; k < g.n; k++) this.queue.push({ t: k * g.gap, f: () => u.alive && this.missile(u, g, tgtObj, k % 2 ? .3 : -.3) });
      this.emit('burst', { u, g });
      return;
    }
    const pt = { x: aimX, y: aimY, z: aimZ, alive: false, air: false };
    const keep = u.tgt; u.tgt = null; this.shoot(u, g, pt); u.tgt = keep;
  }
  drive(u, dt) {
    const f = this.f, T = u.T; let wantV = 0, wantW = 0;
    if (u.path) {
      let [x, z] = u.path[u.pi], dx = x - u.x, dz = z - u.z, d = Math.hypot(dx, dz); const last = u.pi === u.path.length - 1;
      if (d < (last ? .22 : .5)) { u.pi++; if (u.pi >= u.path.length) { u.path = null; } }
      else {
        let e = wrap(Math.atan2(dz, dx) - u.a), rev = Math.abs(e) > 1.9 && d < 2.6 && last; if (rev) e = wrap(e + Math.PI);
        // keep off the neighbours
        let slow = 1; for (const q of this.units) {
          if (q === u || !q.alive || q.air) continue; const ox = q.x - u.x, oz = q.z - u.z, o = Math.hypot(ox, oz); if (o > 1.7 * T.size + .3) continue;
          const b = wrap(Math.atan2(oz, ox) - u.a - (rev ? Math.PI : 0)); if (Math.abs(b) < 1) { const k = 1 - o / (1.7 * T.size + .3); e -= Math.sign(b || u.side) * k * 1.5; if (o < 1.15 * T.size && Math.abs(b) < .5) slow = q.id > u.id ? .35 : .8; }
        }
        wantW = clamp(e * 3.2, -T.turn, T.turn); const al = Math.max(0, Math.cos(e)); wantV = T.speed * al * al * slow * (last ? clamp(d * 1.6, .25, 1) : 1) * (rev ? -.6 : 1) * (u.hp / u.max < .3 ? .75 : 1);
        if (Math.abs(u.v) < .08 && Math.abs(u.w) < .15) u.stuck += dt; else u.stuck = Math.max(0, u.stuck - dt * 2);
        if (u.stuck > 1.1) { u.stuck = 0; u.side = -u.side; if (u.goal) this.go(u, u.goal[0], u.goal[1]); if (this.rand() < .4) { u.path = null; u.busy = 0; } }
      }
    } else if (u.tgt) {                                                  // turn the thick front plate to the enemy
      const e = wrap(Math.atan2(u.tgt.z - u.z, u.tgt.x - u.x) - u.a); if (Math.abs(e) > .3) wantW = clamp(e * 1.4, -T.turn * .5, T.turn * .5);
    }
    const acc = 2.4 / Math.sqrt(T.mass); u.v += clamp(wantV - u.v, -acc * 1.8 * dt, acc * dt); u.w += clamp(wantW - u.w, -9 * dt, 9 * dt);
    u.acc = (u.v - (u.pv || 0)) / dt; u.pv = u.v;
    u.a = wrap(u.a + u.w * dt);
    // drag from shoves
    u.vx *= Math.exp(-5 * dt); u.vz *= Math.exp(-5 * dt);
    const nx = u.x + (Math.cos(u.a) * u.v + u.vx) * dt, nz = u.z + (Math.sin(u.a) * u.v + u.vz) * dt;
    this.place(u, nx, nz);
  }
  place(u, x, z) {
    const f = this.f, c = u.r * .8; if (f.open(x, z, c)) { u.x = x; u.z = z; return true; }
    if (f.open(x, u.z, c)) { u.x = x; u.v *= .96; return true; } if (f.open(u.x, z, c)) { u.z = z; u.v *= .96; return true; }
    u.v *= .8; if (!f.open(u.x, u.z, c * .5)) { const o = f.nearestOpen(u.x, u.z, c, 3); if (o) { u.x += (o[0] - u.x) * .15; u.z += (o[1] - u.z) * .15; } } return false;
  }

  // body on springs: follows the ground under the tracks, squats when it brakes, rocks when it fires
  level(u, snap, dt) {
    const f = this.f, c = Math.cos(u.a), s = Math.sin(u.a), l = u.T.size * .38, w = u.T.wide * u.T.size * .42;
    const g = (a, b) => f.ground(u.x + c * a - s * b, u.z + s * a + c * b), fr = (g(l, w) + g(l, -w)) / 2, bk = (g(-l, w) + g(-l, -w)) / 2, rt = (g(l, w) + g(-l, w)) / 2, lt = (g(l, -w) + g(-l, -w)) / 2;
    const y = Math.max((fr + bk) / 2, f.ground(u.x, u.z)), p = Math.atan2(fr - bk, 2 * l) + clamp((u.acc || 0) * .012, -.05, .05), r = Math.atan2(rt - lt, 2 * w);
    if (snap) { u.y = y; u.pitch = p; u.roll = r; return; }
    const k = 190, d = 15; u.vp += ((p - u.pitch) * k - u.vp * d) * dt; u.pitch += u.vp * dt; u.vr += ((r - u.roll) * k - u.vr * d) * dt; u.roll += u.vr * dt;
    u.vy += ((y - u.y) * 260 - u.vy * 24) * dt; u.y += u.vy * dt;
  }

  collide() {
    const L = this.units, n = L.length;
    for (let i = 0; i < n; i++) {
      const p = L[i]; if (!p.alive) continue;
      for (let j = i + 1; j < n; j++) {
        const q = L[j]; if (!q.alive || p.air !== q.air) continue; const D = Math.hypot(p.x - q.x, p.z - q.z); if (D > (p.rad + q.rad) * 1.25) continue;
        if (p.air) { const m = .8; if (D < m && D > 1e-3) { const k = (m - D) * 2.5; p.vx += (p.x - q.x) / D * k; p.vz += (p.z - q.z) / D * k; q.vx -= (p.x - q.x) / D * k; q.vz -= (p.z - q.z) / D * k; } continue; }
        for (const a of [-1, 1]) for (const b of [-1, 1]) {
          const px = p.x + Math.cos(p.a) * p.len * a, pz = p.z + Math.sin(p.a) * p.len * a, qx = q.x + Math.cos(q.a) * q.len * b, qz = q.z + Math.sin(q.a) * q.len * b;
          let dx = px - qx, dz = pz - qz, d = Math.hypot(dx, dz), r = p.r + q.r; if (d >= r || d < 1e-4) continue; dx /= d; dz /= d; const o = r - d, mp = p.T.mass, mq = q.T.mass, kp = mq / (mp + mq), kq = 1 - kp;
          const rv = (Math.cos(p.a) * p.v - Math.cos(q.a) * q.v) * dx + (Math.sin(p.a) * p.v - Math.sin(q.a) * q.v) * dz;
          this.place(p, p.x + dx * o * kp, p.z + dz * o * kp); this.place(q, q.x - dx * o * kq, q.z - dz * o * kq);
          const tp = (Math.cos(p.a) * dz - Math.sin(p.a) * dx) * a, tq = -(Math.cos(q.a) * dz - Math.sin(q.a) * dx) * b; p.a += tp * o * kp * 1.1; q.a += tq * o * kq * 1.1;   // the shove turns them
          if (rv < -.25) { const J = -rv * .7; p.vx += dx * J * kp; p.vz += dz * J * kp; q.vx -= dx * J * kq; q.vz -= dz * J * kq; p.v *= .55; q.v *= .8; p.vr += .8 * J * tp; q.vr += .8 * J * tq; if (rv < -.7 && this.t - (p.bt || -9) > .6) { p.bt = this.t; this.emit('bump', { x: (px + qx) / 2, y: p.y + .22, z: (pz + qz) / 2, power: -rv }); } }
        }
      }
    }
  }

  fly(u, dt) {
    const T = u.T, f = this.f, t = u.tgt; let gx = u.x, gz = u.z, face = u.a;
    if (u.order?.kind === 'move') { gx = u.order.x; gz = u.order.z; if (Math.hypot(gx - u.x, gz - u.z) < .8) u.order = null; face = Math.atan2(gz - u.z, gx - u.x); }
    else if (t && t.alive) {
      const d = Math.hypot(t.x - u.x, t.z - u.z), a = Math.atan2(u.z - t.z, u.x - t.x) + u.side * .55, R = (T.range[0] + T.range[1]) * .5; gx = t.x + Math.cos(a) * R; gz = t.z + Math.sin(a) * R; face = Math.atan2(t.z - u.z, t.x - u.x);
      if (u.hurt > this.t - 1.2 && this.rand() < dt * 1.5) u.side = -u.side;
    }
    const b = f.bounds; gx = clamp(gx, b.minx - .6, b.maxx + .6); gz = clamp(gz, b.minz - .6, b.maxz + .6);
    let ax = (gx - u.x) * 1.6 - u.vx * 1.5, az = (gz - u.z) * 1.6 - u.vz * 1.5; const al = Math.hypot(ax, az), am = 4.2; if (al > am) { ax *= am / al; az *= am / al; }
    u.vx += ax * dt; u.vz += az * dt; const sp = Math.hypot(u.vx, u.vz); if (sp > T.speed) { u.vx *= T.speed / sp; u.vz *= T.speed / sp; }
    u.x += u.vx * dt; u.z += u.vz * dt; let floor = 0; for (let k = 0; k < 6; k++) { const s = f.solid(u.x + u.vx * k * .12, u.z + u.vz * k * .12); if (s > floor) floor = s; }
    u.phase += dt; const y = Math.max(T.alt0, floor + .9) + Math.sin(u.phase * 1.7) * .07 + Math.sin(u.phase * 2.9) * .03; u.vy += ((y - u.y) * 9 - u.vy * 5) * dt; u.y += u.vy * dt;
    u.w += clamp(clamp(wrap(face - u.a) * 3, -T.turn, T.turn) - u.w, -8 * dt, 8 * dt); u.a = wrap(u.a + u.w * dt);
    const c = Math.cos(u.a), s = Math.sin(u.a), fa = ax * c + az * s, sa = -ax * s + az * c; u.pitch += (-fa * .075 - u.pitch) * Math.min(1, dt * 6); u.roll += (sa * .085 - u.roll) * Math.min(1, dt * 6);
  }

  // ---- weapons ----
  muzzle(u, side = 0) {                                                    // approximate; the renderer uses the true barrel tip
    const a = u.a + u.tur, h = u.air ? -.1 * u.T.size : .34 * u.T.size, l = u.air ? .42 * u.T.size : .62 * u.T.size;
    return [u.x + Math.cos(a) * l - Math.sin(a) * side, u.y + h + Math.sin(u.gp) * l, u.z + Math.sin(a) * l + Math.cos(a) * side];
  }
  gunner(u, dt) {
    const T = u.T, g = T.gun, jam = u.jammed;
    u.cool -= dt * (jam ? .8 : (this.unitStance(u) === 'overwatch' || !this.isActive(u)) ? 1.12 : 1); u.cool2 -= dt; const t = u.tgt;
    if (u.beam) { this.beam(u, dt); }
    let want = 0, wp = 0, ok = false;
    if (t && t.alive) {
      const d = Math.hypot(t.x - u.x, t.z - u.z), tl = jam ? 0 : g.v ? d / g.v : 0, vx = t.air ? t.vx : Math.cos(t.a) * t.v, vz = t.air ? t.vz : Math.sin(t.a) * t.v, lx = t.x + vx * tl, lz = t.z + vz * tl;
      want = wrap(Math.atan2(lz - u.z, lx - u.x) - u.a); wp = Math.atan2(this.mid(t) - this.eye(u) + (g.kind === 'shell' ? .5 * G * tl * tl : 0), d); if (g.kind === 'rocket') wp = .62;
      ok = d < T.range[1] * 1.08 && (g.kind === 'rocket' || this.t < u.los || (u.losN = (u.losN || 0) - dt) <= 0 && (u.losN = .18, this.sees(u, t)) && (u.los = this.t + .3, true));
      if (g.kind === 'rocket' && d < 2.2) ok = false;
    }
    if (u.air) { u.tur = clamp(wrap(want), -.35, .35); u.gp += (clamp(wp, -1.1, .4) - u.gp) * Math.min(1, dt * 6); }
    else { const e = wrap(want - u.tur), sl = T.slew * (u.beam ? .35 : 1) * (jam ? .4 : 1); u.tur = wrap(u.tur + clamp(e * 7, -sl, sl) * dt); u.gp += clamp((clamp(wp, -.16, .62) - u.gp) * 5, -1.1, 1.1) * dt; }
    if (this.over || !ok || Math.abs(wrap(want - u.tur)) > (u.air ? .3 : .05)) return;
    if (u.cool <= 0 && !u.beam) this.shoot(u, g, t);
    if (T.alt && u.cool2 <= 0 && t && Math.hypot(t.x - u.x, t.z - u.z) > 2.5) { u.cool2 = T.alt.reload * (.8 + this.rand() * .5); for (let k = 0; k < T.alt.n; k++) this.queue.push({ t: k * T.alt.gap, f: () => u.alive && this.missile(u, T.alt, u.tgt || t, k % 2 ? .22 : -.22) }); }
  }
  // where the roof gun sits: the drawing puts the real spot into T.mg (from the middle of the turret ring)
  mount(u) { const m = u.T.mg || [0, .5, 0, 0, 0], a = u.a, b = u.a + u.tur; return [u.x + Math.cos(a) * m[3] - Math.sin(a) * m[4] + Math.cos(b) * m[0] - Math.sin(b) * m[2], u.y + m[1], u.z + Math.sin(a) * m[3] + Math.cos(a) * m[4] + Math.sin(b) * m[0] + Math.cos(b) * m[2]]; }
  roofGun(u, dt) {
    const m = u.mg; m.cool -= dt; if ((m.look -= dt) <= 0) {
      m.look = .25 + this.rand() * .15; let best = null, bs = 1e9; for (const j of this.jets) if (j.alive && j.team !== u.team) { const d = Math.hypot(j.x - u.x, j.z - u.z); if (d < MG.jet && d < bs) { bs = d; best = j; } }
      if (!best) for (const e of this.units) if (e.alive && e.air && e.team !== u.team) { const d = Math.hypot(e.x - u.x, e.z - u.z) - (e === m.tgt ? 1 : 0); if (d < MG.range && d < bs && this.f.see(u.x, u.y + .55 * u.T.size, u.z, e.x, e.y, e.z)) { bs = d; best = e; } } if (best?.bank != null && m.tgt !== best) m.cool = Math.min(m.cool, .1 + this.rand() * .35); m.tgt = best;
    }
    const t = m.tgt; let a = u.a + u.tur, p = .22, ok = false; if (t && t.alive && !this.over) {
      const [x, y, z] = this.mount(u), jet = t.bank != null && t.dx != null, vx = jet ? t.dx * JET.speed : t.vx, vz = jet ? t.dz * JET.speed : t.vz; let lx = t.x - x, lz = t.z - z; for (let k = 0; k < 4; k++) { const tl = Math.hypot(lx, t.y - y, lz) / MG.v; lx = t.x + vx * tl - x; lz = t.z + vz * tl - z; } const d = Math.hypot(lx, lz); a = Math.atan2(lz, lx); p = Math.atan2(t.y - y, d); ok = true;
    }
    const e = wrap(a - m.a), sl = MG.slew * (t ? 1 : .35); m.a = wrap(m.a + clamp(e * 9, -sl, sl) * dt); m.p += clamp((clamp(p, -.1, 1.25) - m.p) * 9, -4, 4) * dt;
    if (!ok || m.cool > 0 || Math.abs(wrap(a - m.a)) > .16) return; const plane = t.bank != null; m.cool = (plane ? .45 : MG.reload) * (.75 + this.rand() * .6) + MG.n * MG.gap; this.emit('mgburst', { u });
    for (let k = 0; k < MG.n; k++) this.queue.push({ t: k * MG.gap, f: () => {
      if (!u.alive) return; const s = () => (this.rand() + this.rand() + this.rand() - 1.5) * 1.3 * MG.spread, A = m.a + s(), P = m.p + s(), [x, y, z] = this.mount(u), c = Math.cos(P), l = .3; this.shots.push({ id: ++UID, kind: 'round', mg: 1, x: x + Math.cos(A) * c * l, y: y + Math.sin(P) * l, z: z + Math.sin(A) * c * l, vx: Math.cos(A) * c * MG.v, vy: Math.sin(P) * MG.v, vz: Math.sin(A) * c * MG.v, g: 0, dmg: MG.dmg, air: 1, splash: 0, team: u.team, by: u, life: .55 }); this.emit('mground', { u, a: A, p: P });
    } });
  }
  shoot(u, g, t) {
    const r = this.rand; u.cool = g.reload * (.85 + r() * .35); const kick = (g.big ? 2.6 : 1.9) / Math.sqrt(u.T.mass || 1);
    const spread = () => (r() + r() + r() - 1.5) * 1.3 * (g.spread || 0) * (u.jammed ? 2.4 : 1) * (1 + Math.abs(u.v) * .5);
    if (g.kind === 'shell') {
      const a = u.a + u.tur + spread(), p = u.gp + spread() * .6, [x, y, z] = this.muzzle(u); this.shots.push({ id: ++UID, kind: 'shell', big: g.big, x, y, z, vx: Math.cos(a) * Math.cos(p) * g.v, vy: Math.sin(p) * g.v, vz: Math.sin(a) * Math.cos(p) * g.v, g: G, dmg: g.dmg, splash: g.splash, team: u.team, by: u, life: 3 });
      u.vp += kick * Math.cos(u.tur); u.vr += kick * .6 * Math.sin(u.tur); u.vx -= Math.cos(a) * .22 * kick; u.vz -= Math.sin(a) * .22 * kick; u.recoil = 1; this.emit('fire', { u, g, a, p });
    } else if (g.kind === 'round') {
      this.emit('burst', { u, g }); for (let k = 0; k < g.n; k++) this.queue.push({ t: k * g.gap, f: () => {
        if (!u.alive) return; const a = u.a + u.tur + spread(), side = (k % 2 ? 1 : -1) * (u.air ? .06 : .2) * u.T.size, [x, y, z] = this.muzzle(u, side); const q = u.tgt; let p = u.gp + spread(); if (q) p = Math.atan2(this.mid(q) - y, Math.hypot(q.x - x, q.z - z)) + spread();
        this.shots.push({ id: ++UID, kind: 'round', x, y, z, vx: Math.cos(a) * Math.cos(p) * g.v, vy: Math.sin(p) * g.v, vz: Math.sin(a) * Math.cos(p) * g.v, g: 0, dmg: g.dmg, air: g.air || 1, splash: 0, team: u.team, by: u, life: .9 }); u.recoil = .5; this.emit('round', { u, g, a, p, side });
      } });
    } else if (g.kind === 'rocket') {
      for (let k = 0; k < g.n; k++) this.queue.push({ t: k * g.gap, f: () => {
        const q = u.tgt && u.tgt.alive ? u.tgt : t; if (!u.alive) return; const [x, y, z] = this.muzzle(u, ((k % 3) - 1) * .12), sx = q.x + (r() - .5) * 1.7 + (q.vx || 0), sz = q.z + (r() - .5) * 1.7, d = Math.hypot(sx - x, sz - z), T = .75 + d * .1;   // a high arc over the mug
        this.shots.push({ id: ++UID, kind: 'rocket', x, y, z, vx: (sx - x) / T, vz: (sz - z) / T, vy: (0 - y) / T + .5 * 5.2 * T, g: 5.2, dmg: g.dmg, splash: g.splash, team: u.team, by: u, life: 5 }); u.vp += .5; u.recoil = .6; this.emit('launch', { u, x, y, z, k });
      } });
    } else if (g.kind === 'missile') { for (let k = 0; k < g.n; k++) this.queue.push({ t: k * g.gap, f: () => u.alive && this.missile(u, g, u.tgt || t, k % 2 ? .3 : -.3) }); }
    else if (g.kind === 'beam') { u.beam = { t: g.time, T: g.time, tgt: t, tx: t?.x, ty: t?.y, tz: t?.z, B: null }; this.emit('beam', { u, time: g.time }); }
  }
  missile(u, g, t, side) {
    if (!t) return; const [x, y, z] = this.muzzle(u, side * u.T.size * .6), a = u.a + u.tur + side * .5;
    this.shots.push({ id: ++UID, kind: 'missile', x, y, z, vx: Math.cos(a) * g.v * .5, vy: u.air ? -.2 : 2.2, vz: Math.sin(a) * g.v * .5, g: 0, v: g.v, tgt: t, tx: t.x, ty: t.y, tz: t.z, dmg: g.dmg, splash: g.splash, team: u.team, by: u, life: 4.5, age: 0 }); this.emit('launch', { u, x, y, z, missile: 1 });
  }
  beam(u, dt) {
    const b = u.beam, g = u.T.gun; b.t -= dt; if (b.t <= 0 || !u.alive) { u.beam = null; return; }
    const a = u.a + u.tur, t = b.tgt, hasU = !!(t && t.alive), d0 = hasU ? Math.hypot(t.x - u.x, t.z - u.z) : (b.tx != null ? Math.hypot(b.tx - u.x, b.tz - u.z) : 8), p = hasU ? Math.atan2(this.mid(t) - this.eye(u), d0) : (b.ty != null ? Math.atan2(b.ty - this.eye(u), Math.max(.2, d0)) : u.gp), [x, y, z] = this.muzzle(u), L = 13, dx = Math.cos(a) * Math.cos(p), dy = Math.sin(p), dz = Math.sin(a) * Math.cos(p);
    let end = L, hit = null, n = null; const h = this.f.hit(x, y, z, x + dx * L, y + dy * L, z + dz * L); if (h) { end = h.t * L; n = h; }
    for (const e of this.victims()) { if (!e.alive || e === u || e.team === u.team) continue; const k = this.ray(e, x, y, z, dx, dy, dz, end); if (k != null) { end = k; hit = e; n = null; } }
    b.x = x; b.y = y; b.z = z; b.ex = x + dx * end; b.ey = y + dy * end; b.ez = z + dz * end; b.hit = hit; b.n = n; b.dx = dx; b.dz = dz;
    if (hit) this.damage(hit, g.dps * dt, u, dx, dz, 'beam');
  }
  // distance along a ray to a vehicle's body (three spheres along the hull), or null
  ray(e, x, y, z, dx, dy, dz, max) {
    const r = e.air ? e.T.size * .3 : e.T.size * .27, cy = this.mid(e), c = Math.cos(e.a), s = Math.sin(e.a); let best = null;
    for (const k of e.air ? [0] : [-1, 0, 1]) { const ox = e.x + c * e.len * k * 1.15 - x, oy = cy - y, oz = e.z + s * e.len * k * 1.15 - z, b = ox * dx + oy * dy + oz * dz, q = ox * ox + oy * oy + oz * oz - b * b; if (q > r * r) continue; const t = b - Math.sqrt(r * r - q); if (t >= 0 && t < max && (best == null || t < best)) best = t; }
    return best;
  }

  damage(e, dmg, by, dx, dz, kind) {
    if (!e.alive) return;
    if (e.kind === 'hq') {
      e.hp -= dmg * (by && by.team !== e.team && e.spotted ? (e.spottedMul || 1.18) : 1) * HURT; e.hurt = this.t;
      if (e.hp <= 0) this.kill(e, by, dx, dz, dmg);
      return;
    }
    // tactical modifiers: dispersion reduces splash; recon spotting amplifies fire
    if (kind === 'splash' && (this.unitStance(e) === 'spread' || e.dispUntil > this.t)) dmg *= .65;
    if (by && by.team !== e.team && e.spotted) dmg *= (e.spottedMul || 1.18);
    let k = 1; if (e.T?.arm) { const l = Math.hypot(dx, dz) || 1, f = -(dx * Math.cos(e.a) + dz * Math.sin(e.a)) / l; k = f > .6 ? e.T.arm[0] : f < -.6 ? e.T.arm[2] : e.T.arm[1]; if (kind === 'splash') k = 1; }
    e.hp -= dmg * k * HURT; e.hurt = this.t; if (kind !== 'beam' && kind !== 'round') { const l = Math.hypot(dx, dz) || 1, j = dmg / 45 / (e.T.mass || .6); e.vx += dx / l * j; e.vz += dz / l * j; e.vp = (e.vp || 0) - j * 2.2 * (dx * Math.cos(e.a) + dz * Math.sin(e.a)) / l; e.vr = (e.vr || 0) + j * 2.2 * (-dx * Math.sin(e.a) + dz * Math.cos(e.a)) / l; }
    if (e.hp <= 0) this.kill(e, by, dx, dz, dmg);
  }
  kill(e, by, dx, dz, dmg) {
    e.alive = false; e.hp = 0; e.beam = null; if (by && by.kills != null) by.kills++;
    if (e.kind === 'hq') { this.emit('hqdown', { hq: e, by, dx, dz, dmg }); return; }
    const l = Math.hypot(dx, dz) || 1;
    this.emit('kill', { u: e, by, dx: dx / l, dz: dz / l, dmg });
    if (!e.air) { this.f.block(e.x, e.z, .5 * e.T.size); this.queue.push({ t: .05, f: () => this.splash(e.x, e.y + .1, e.z, .95 * e.T.size, 11, null, e.team, e) }); }
  }
  splash(x, y, z, R, dmg, by, team, skip) {
    for (const e of this.victims()) { if (!e.alive || e === skip) continue; const dx = e.x - x, dz = e.z - z, dy = this.mid(e) - y, d = Math.max(0, Math.hypot(dx, dy, dz) - e.T.size * .3); if (d < R) this.damage(e, dmg * (1 - d / R) * (by && e.team === team ? .25 : 1), by, dx, dz, 'splash'); }
  }

  fly_shots(dt) {
    const S = this.shots;
    for (let i = S.length - 1; i >= 0; i--) {
      const s = S[i]; s.life -= dt; if (s.kind === 'missile') {
        s.age += dt;
        if (s.jammed || s.tgt?.jammed) { s.tgt = null; s.vy -= 2.6 * dt; }
        else if (s.tgt && s.tgt.alive) { s.tx = s.tgt.x; s.tz = s.tgt.z; s.ty = this.mid(s.tgt); }
        const dx = s.tx - s.x, dz = s.tz - s.z, dh = Math.hypot(dx, dz), climb = !s.tgt?.air && dh > 1.6 ? Math.min(1.3, dh * .3) : 0, dy = (s.ty ?? 0) + climb - s.y, l = Math.hypot(dx, dy, dz) || 1, k = Math.min(1, dt * (2 + s.age * 5)), v = Math.min(s.v, 1.6 + s.age * 9);
        let vx = s.vx + (dx / l * v - s.vx) * k, vy = s.vy + (dy / l * v - s.vy) * k, vz = s.vz + (dz / l * v - s.vz) * k; s.vx = vx; s.vy = vy; s.vz = vz;
      } else s.vy -= s.g * dt;
      const L = Math.hypot(s.vx, s.vy, s.vz) * dt, dx = s.vx * dt / L, dy = s.vy * dt / L, dz = s.vz * dt / L; let end = L, hit = null;
      for (const e of this.victims()) { if (!e.alive || e === s.by || (e.team === s.team && s.kind !== 'shell')) continue; if (e.team === s.team && s.by && Math.hypot(e.x - s.by.x, e.z - s.by.z) < 1.2) continue; const k = this.ray(e, s.x, s.y, s.z, dx, dy, dz, end); if (k != null) { end = k; hit = e; } }
      let jet = null; if (s.kind === 'round') for (const j of this.jets) if (j.alive && j.team !== s.team && Math.hypot(j.x - s.x, j.y - s.y, j.z - s.z) < .9) jet = j;
      const h = hit ? null : this.f.hit(s.x, s.y, s.z, s.x + dx * L, s.y + dy * L, s.z + dz * L);
      if (jet) { jet.hp -= s.mg ? MG.jetDmg : s.dmg * s.air; if (jet.hp <= 0) { jet.alive = false; jet.fall = 1; this.emit('jetdown', { jet }); } this.emit('impact', { x: s.x, y: s.y, z: s.z, n: [0, 1, 0], kind: 'round', on: 'unit' }); S.splice(i, 1); continue; }
      if (hit || h) {
        const x = hit ? s.x + dx * end : h.x, y = hit ? s.y + dy * end : h.y, z = hit ? s.z + dz * end : h.z;
        if (hit && s.kind === 'shell' && hit.T.arm && hit.kind !== 'hq') {                       // a glancing hit on thick front armour can bounce off
          const f = -(dx * Math.cos(hit.a) + dz * Math.sin(hit.a)); if (hit.T.arm[0] < .6 && f > .35 && f < .86 && this.rand() < .3) { this.emit('ricochet', { x, y, z, dx, dz, u: hit }); const a = Math.atan2(dz, dx) + (this.rand() < .5 ? -1 : 1) * (.7 + this.rand() * .5); Object.assign(s, { x, y, z, vx: Math.cos(a) * 9, vy: 2.5 + this.rand() * 2, vz: Math.sin(a) * 9, by: hit, life: 1.4, dmg: s.dmg * .3 }); continue; }
        }
        if (hit) this.damage(hit, s.dmg * (hit.air && s.air ? s.air : 1), s.by, dx, dz, s.kind);
        if (s.splash) this.splash(x, y, z, s.splash * 1.25, s.dmg * .4, s.by, s.team, hit);
        this.emit('impact', { x, y, z, n: hit ? [-dx, .3, -dz] : h.n, wall: h?.wall, kind: s.kind, big: s.big, on: hit ? 'unit' : 'table', u: hit, dx, dy, dz }); S.splice(i, 1); continue;
      }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.life <= 0 || s.y < -4) { if (s.kind === 'missile') this.emit('impact', { x: s.x, y: s.y, z: s.z, n: [0, 1, 0], kind: 'missile', on: 'air' }); S.splice(i, 1); }
    }
  }

  fly_jets(dt) {
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i]; if (j.fall) { j.vy = (j.vy || 0) - 3.2 * dt; j.y += j.vy * dt; j.x += j.dx * JET.speed * .8 * dt; j.z += j.dz * JET.speed * .8 * dt; j.bank += dt * 5; const s = this.f.solid(j.x, j.z); if (j.y < Math.max(0, s) + .15 && s > -1e3) { this.emit('jetcrash', { jet: j, x: j.x, y: s, z: j.z }); this.splash(j.x, s, j.z, 1.7, 60, null, -1); this.jets.splice(i, 1); } else if (j.y < -5) this.jets.splice(i, 1); continue; }
      const airMul = j.team === 0 ? (this.rules.skillFx?.airstrikeDmg || 1) : 1;
      j.s += JET.speed * dt; j.x += j.dx * JET.speed * dt; j.z += j.dz * JET.speed * dt;
      const h = clamp(Math.abs(j.s) / 12, 0, 1); j.y = JET.alt + h * h * 2.6; j.pitch = j.s < 0 ? -.13 * h : .3 * h; j.bank += ((j.s > 1 ? .9 : 0) - j.bank) * Math.min(1, dt * 1.6);
      if (j.s > -9.5 && j.s < -3.5) { j.fired += dt * 26; while (j.fired >= 1) { j.fired--; const lead = 5.2 + (this.rand() - .5) * .9, off = (this.rand() - .5) * .55, x = j.x + j.dx * lead - j.dz * off, z = j.z + j.dz * lead + j.dx * off, y0 = j.y - .15, L = Math.hypot(x - j.x, y0, z - j.z), v = 26; this.shots.push({ id: ++UID, kind: 'round', jet: 1, x: j.x + j.dx * .9, y: y0, z: j.z + j.dz * .9, vx: (x - j.x) / L * v + j.dx * 4, vy: -y0 / L * v, vz: (z - j.z) / L * v + j.dz * 4, g: 0, dmg: 5.5 * airMul, air: 1, splash: .3, team: j.team, by: j, life: 1.2 }); this.emit('jetgun', { jet: j }); } }
      if (j.s > -5.5 && j.bombs === 0 || j.s > -4.1 && j.bombs === 1) { const k = j.bombs++, off = k ? .5 : -.5, tx = j.tx + j.dx * (k ? .7 : -.7) - j.dz * off, tz = j.tz + j.dz * (k ? .7 : -.7) + j.dx * off, T = .62; this.shots.push({ id: ++UID, kind: 'bomb', x: j.x - j.dz * off * .5, y: j.y - .25, z: j.z + j.dx * off * .5, vx: (tx - j.x) / T, vz: (tz - j.z) / T, vy: -(j.y - .25) / T + .5 * G * T, g: G, dmg: 46 * airMul, splash: 1.15, big: 1, team: j.team, by: j, life: 3 }); this.emit('drop', { jet: j }); }
      if (j.s > 30) this.jets.splice(i, 1);
    }
  }
}
