// Modern-warfare command skills for Table Wars: Command.
// Pure logic: skills only read/write the Battle state passed in, and emit visual events.
// Kept in its own module so battle.js stays a headless simulation (node-testable without three.js).
// Charges are strictly limited per side; there is no CP economy or cooldown refill.

export const SMOKE_TIME = 20;                       // seconds of continuous line-of-sight denial
export const SKILL_CHARGES = {
  airstrike: 2,                                     // original strike, kept at two runs
  smoke: 3,
  precision: 1, cluster: 1, ew: 1, recon: 1, mine: 1, repair: 1,
};
// Absolute ceiling per skill per battle for a side (roguelite charge cards can never exceed these).
export const CHARGE_MAX = {
  airstrike: 4, smoke: 6, precision: 3, cluster: 3, ew: 3, recon: 3, mine: 3, repair: 3,
};
const fxOf = (B, team) => (team === 0 ? (B.rules?.skillFx || null) : null);
// aim: 'line' (drag across the table), 'point' (tap), 'enemy' (tap an enemy unit), 'ally' (tap a friendly unit)
export const SKILLS = [
  { id: 'airstrike', name: '空袭',       short: '空袭', charges: 2, aim: 'line',  clue: '划线呼叫战机俯冲轰炸（2 次）',   key: '1', icon: 'jet' },
  { id: 'precision', name: '精确制导',   short: '制导', charges: 1, aim: 'enemy', clue: '锁定单个高价值目标，巡飞弹追踪打击', key: '2', icon: 'crosshair' },
  { id: 'cluster',   name: '集束封锁',   short: '集束', charges: 1, aim: 'point', clue: '区域撒布子弹药，压制集群与散兵', key: '3', icon: 'cluster' },
  { id: 'smoke',     name: '烟幕遮蔽',   short: '烟幕', charges: 3, aim: 'point', clue: '双向切断视线 20 秒，掩护机动与撤退', key: '4', icon: 'smoke' },
  { id: 'ew',        name: '电子干扰',   short: '干扰', charges: 1, aim: 'point', clue: '敌方导弹失导、炮塔转速与精度下降', key: '5', icon: 'ew' },
  { id: 'recon',     name: '侦察指示',   short: '侦察', charges: 1, aim: 'point', clue: '标记区域内敌军，己方火力加成 18%', key: '6', icon: 'recon' },
  { id: 'mine',      name: '反坦克雷场', short: '布雷', charges: 1, aim: 'point', clue: '布设 3 枚触发式地雷；可在战前读秒预置', key: '7', icon: 'mine' },
  { id: 'repair',    name: '战地抢修',   short: '抢修', charges: 1, aim: 'ally',  clue: '为己方单车恢复 40% 装甲', key: '8', icon: 'repair' },
];
export const BY_ID = Object.fromEntries(SKILLS.map(s => [s.id, s]));
export const freshCharges = () => ({ ...SKILL_CHARGES });

// distance from a segment (ax,az)-(bx,bz) to point (px,pz), with the parameter along the segment
function segDist(ax, az, bx, bz, px, pz) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2));
  return { d: Math.hypot(ax + dx * t - px, az + dz * t - pz), t };
}

/** Smoke screens block line of sight for BOTH sides. */
export function smokeBlocks(B, ax, az, bx, bz) {
  for (const z of B.zones.smoke) {
    if (z.t <= 0) continue;
    const s = segDist(ax, az, bx, bz, z.x, z.z);
    if (s.d < z.r && s.t > .04 && s.t < .96) return true;
  }
  return false;
}

/** Refresh per-frame zone flags on units (jammed / spotted) and detonate mines. */
export function refreshZones(B, dt) {
  for (const k of ['smoke', 'jam', 'recon']) {
    const L = B.zones[k];
    for (let i = L.length - 1; i >= 0; i--) { L[i].t -= dt; if (L[i].t <= 0) L.splice(i, 1); }
  }
  for (const u of B.units) { u.jammed = false; u.spotted = false; u.spottedMul = 1.18; }
  for (const z of B.zones.jam) for (const u of B.units) if (u.alive && u.team !== z.team && Math.hypot(u.x - z.x, u.z - z.z) < z.r) u.jammed = true;
  for (const z of B.zones.recon) for (const u of B.units) if (u.alive && u.team !== z.team && Math.hypot(u.x - z.x, u.z - z.z) < z.r) { u.spotted = true; u.spottedMul = Math.max(u.spottedMul || 1.18, z.mul || 1.18); }
  // anti-tank mines (armed only after prep ends; never hurt the laying side)
  for (let i = B.zones.mines.length - 1; i >= 0; i--) {
    const m = B.zones.mines[i]; m.armed -= dt; m.t -= dt;
    if (m.t <= 0) { B.zones.mines.splice(i, 1); continue; }
    if (m.armed > 0 || B.phase === 'prep') continue;
    let hit = null;
    for (const u of B.units) if (u.alive && !u.air && u.team !== m.team && Math.hypot(u.x - m.x, u.z - m.z) < .72) { hit = u; break; }
    if (hit) {
      B.zones.mines.splice(i, 1);
      const y = B.f.ground(m.x, m.z) + .1;
      B.emit('mine', { x: m.x, y, z: m.z, team: m.team });
      B.splash(m.x, y, m.z, 1.35, m.dmg || 42, null, -1);
      B.queue.push({ t: .12, f: () => B.emit('impact', { x: m.x, y, z: m.z, n: [0, 1, 0], kind: 'bomb', big: 1, on: 'table' }) });
    }
  }
}

/** Attempt to fire a skill. `aim` carries {x,z,dx,dz,target}. Returns {ok, reason}. */
export function useSkill(B, team, id, aim = {}) {
  if (B.over) return { ok: false, reason: 'over' };
  const S = BY_ID[id]; if (!S) return { ok: false, reason: 'unknown' };
  if (B.phase === 'prep' && id !== 'mine') return { ok: false, reason: 'prep' };
  const left = B.charges[team][id] || 0;
  if (left <= 0) return { ok: false, reason: 'empty' };
  if (id === 'airstrike') {
    // strike() is the single decrement point for airstrikes (also used by the AI commander)
    return B.strike(team, aim.x, aim.z, aim.dx, aim.dz) ? { ok: true } : { ok: false, reason: 'empty' };
  }
  // In an EW zone, guided / support fires cannot be plotted on the jammed side
  if (B.zones.jam.some(z => z.team !== team && Math.hypot((aim.x ?? 0) - z.x, (aim.z ?? 0) - z.z) < z.r))
    return { ok: false, reason: 'jammed' };

  const r = B.rand, f = B.f, fx = fxOf(B, team);
  const spend = () => { B.charges[team][id]--; };
  const ground = (x, z) => Math.max(.02, f.ground(x, z));

  if (id === 'precision') {
    const t = aim.target;
    if (!t || !t.alive || t.team === team) return { ok: false, reason: 'target' };
    const src = B.units.filter(u => u.alive && u.team === team).sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))[0];
    if (!src) return { ok: false, reason: 'no-unit' };
    spend();
    const y = src.y + .5 * src.T.size, a = Math.atan2(t.z - src.z, t.x - src.x);
    B.shots.push({ id: B.nextId(), kind: 'missile', guided: 1, x: src.x, y, z: src.z,
      vx: Math.cos(a) * 3, vy: 3.4, vz: Math.sin(a) * 3, g: 0, v: 8.5,
      tgt: t, tx: t.x, tz: t.z, ty: B.mid(t), dmg: 62 * (fx?.precisionDmg || 1), splash: .9 * (fx?.precisionSplash || 1), team, by: src, life: 7, age: 0, jammed: t.jammed });
    B.emit('launch', { u: src, x: src.x, y, z: src.z, missile: 1, guided: 1 });
    B.emit('skill', { id, team, x: t.x, y: B.mid(t), z: t.z, target: t });
    return { ok: true };
  }

  if (id === 'cluster') {
    const x = aim.x, z = aim.z; if (x == null) return { ok: false, reason: 'target' };
    spend(); B.emit('skill', { id, team, x, y: ground(x, z), z });
    B.queue.push({ t: .85, f: () => {
      B.emit('cluster', { x, y: ground(x, z) + 6.5, z, team });
      const N = Math.min(16, 8 + Math.round(fx?.clusterCount || 0)), cd = fx?.clusterDmg || 1;
      for (let k = 0; k < N; k++) {
        const ang = k / N * 6.283 + r() * .45, rad = Math.sqrt(r()) * 2.1;
        const tx = x + Math.cos(ang) * rad, tz = z + Math.sin(ang) * rad, T = .62 + r() * .22, y0 = 6.5;
        B.shots.push({ id: B.nextId(), kind: 'bomb', cluster: 1, x: tx + (r() - .5) * .5, y: y0, z: tz + (r() - .5) * .5,
          vx: (tx - x) / T * .15, vz: (tz - z) / T * .15, vy: -(y0 - ground(tx, tz)) / T + .5 * 4.2 * T,
          g: 4.2, dmg: 17 * cd, splash: .62, big: 0, team, by: null, life: 3 });
      }
    } });
    return { ok: true };
  }

  if (id === 'smoke' || id === 'ew' || id === 'recon' || id === 'mine') {
    const x = aim.x, z = aim.z; if (x == null) return { ok: false, reason: 'target' };
    spend();
    if (id === 'smoke') { const sr = Math.min(3.2, 2.35 + (fx?.smokeRadius || 0)), st = Math.min(30, SMOKE_TIME + (fx?.smokeTime || 0)); B.zones.smoke.push({ x, z, r: sr, t: st, team }); B.emit('skill', { id, team, x, y: ground(x, z), z, r: sr, time: st }); }
    if (id === 'ew')    { const et = Math.min(14, 8 + (fx?.ewTime || 0)); B.zones.jam.push({ x, z, r: 3.5, t: et, team }); B.emit('skill', { id, team, x, y: ground(x, z), z, r: 3.5, time: et }); }
    if (id === 'recon') { B.zones.recon.push({ x, z, r: 4.0, t: 11, team, mul: Math.min(1.34, 1.18 + (fx?.reconBonus || 0)) }); B.emit('skill', { id, team, x, y: ground(x, z), z, r: 4.0 }); }
    if (id === 'mine') {
      const arm = B.phase === 'prep' ? .7 + Math.max(0, B.prep) : .7, nMine = Math.min(5, 3 + Math.round(fx?.mineCount || 0));
      for (let k = 0; k < nMine; k++) {
        const a = k / nMine * 6.283 + r() * .5, d = .55 + r() * 1.1, mx = x + Math.cos(a) * d, mz = z + Math.sin(a) * d;
        if (f.open(mx, mz, .3)) B.zones.mines.push({ x: mx, z: mz, team, armed: arm, t: 60 });
      }
      B.emit('skill', { id, team, x, y: ground(x, z), z });
    }
    return { ok: true };
  }

  if (id === 'repair') {
    const t = aim.target;
    if (!t || !t.alive || t.team !== team) return { ok: false, reason: 'target' };
    spend();
    t.hp = Math.min(t.max, t.hp + t.max * Math.min(.64, .4 + (fx?.repairHeal || 0))); t.repairFx = B.t + 2.4;
    B.emit('skill', { id, team, x: t.x, y: B.mid(t), z: t.z, target: t });
    return { ok: true };
  }
  return { ok: false, reason: 'unknown' };
}

/** Scenario-placed minefield during pre-battle deployment (does not consume skill charges). */
export function preplaceMines(B, team, x, z, countOverride = null) {
  const center = B.f.open(x, z, .3) ? [x, z] : B.f.nearestOpen(x, z, .3, 3.5);
  if (!center) return false;
  const r = B.rand, arm = .7 + Math.max(0, B.prep), y = Math.max(.02, B.f.ground(center[0], center[1])), nLay = countOverride ?? Math.min(5, 3 + (team === 0 ? Math.round(B.rules?.skillFx?.mineCount || 0) : 0));
  let n = 0;
  for (let k = 0; k < nLay; k++) {
    const a = k / nLay * 6.283 + r() * .5, d = .55 + r() * 1.1, mx = center[0] + Math.cos(a) * d, mz = center[1] + Math.sin(a) * d;
    const s = B.f.open(mx, mz, .3) ? [mx, mz] : B.f.nearestOpen(mx, mz, .3, 2.0);
    if (s) { B.zones.mines.push({ x: s[0], z: s[1], team, armed: arm, t: 60 }); n++; }
  }
  if (!n) return false;
  B.emit('skill', { id: 'mine', team, x: center[0], y, z: center[1] });
  return true;
}

/** AI commander: spends its limited charges on the same skill set as the player. */
export function aiSkills(B, team) {
  if (B.over || B.phase !== 'fight') return;
  if (B.t - (B._aiSkillT?.[team] || 0) < 4) return;
  const C = B.charges[team];
  if (!C.cluster && !C.precision && !C.smoke && !C.ew && !C.recon && !C.mine) return;
  (B._aiSkillT ||= [])[team] = B.t;
  const foes = B.units.filter(u => u.alive && u.team !== team);
  const mine = B.units.filter(u => u.alive && u.team === team && !u.air);
  if (!foes.length || !mine.length) return;
  const t = B.t;
  // cluster when the player bunches up (punish clumping, reward dispersion)
  let cx = 0, cz = 0, n = 0; for (const e of foes) if (!e.air) { cx += e.x; cz += e.z; n++; }
  if (n) { cx /= n; cz /= n; }
  const grouped = foes.filter(e => !e.air && Math.hypot(e.x - cx, e.z - cz) < 2.1).length;
  if (grouped >= 3 && C.cluster && B.rand() < .4)
    return useSkill(B, team, 'cluster', { x: cx, z: cz });
  // precision on the strongest / most dangerous player vehicle
  const prio = foes.filter(e => !e.air && !e.spotted).sort((a, b) => (b.T.cost - a.T.cost) || (b.hp - a.hp))[0];
  if (prio && C.precision && B.rand() < .35)
    return useSkill(B, team, 'precision', { target: prio });
  // smoke to break contact when taking losses (AI gets the same 3 charges)
  const hurt = mine.filter(u => u.hp / u.max < .5).length;
  if (hurt >= 2 && C.smoke && B.rand() < .3) {
    const mx = mine.reduce((s, u) => s + u.x, 0) / mine.length, mz = mine.reduce((s, u) => s + u.z, 0) / mine.length;
    return useSkill(B, team, 'smoke', { x: mx, z: mz });
  }
  // EW on a cluster of player armour
  if (grouped >= 2 && C.ew && B.rand() < .22)
    return useSkill(B, team, 'ew', { x: cx, z: cz });
  // recon on the center of player armour
  if (C.recon && t > 25 && B.rand() < .2)
    return useSkill(B, team, 'recon', { x: cx, z: cz });
}
