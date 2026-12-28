// Roguelite campaign upgrades ("perks"): three-card draft after each first-time level clear.
// Pure logic (no three.js / DOM) -> fully testable in Node.
//
// Balance rules (hard caps & anti-snowball design):
//  - Unit buffs are per vehicle TYPE and apply ONLY to player team 0 via per-unit cloned T objects
//    (never mutating global TYPES). Caps: HP +36%, gun damage +30%, reload speed +24%, mobility +24%.
//  - Skill effect boosts are additive deltas applied ONLY for player team 0 in skills.js / fly_jets.
//    Each effect card has maxStacks 2, bounding its total gain by construction (e.g. smoke 20s -> 30s max).
//  - Extra skill charges add +1 per battle, max 2 stacks per charge card. Combined with every level's base
//    charges the totals never exceed CHARGE_MAX and never waste a point at the cap:
//      airstrike base <=2 + 2 = 4 (cap 4); smoke base <=3 + 2 = 5 (cap 6); other skills base 1 + 2 = 3 (cap 3).
//  - Budget bonus cards give +8 pts each, at most 4 stacks -> at most +32 deployment points total.
//  - A card is rewarded only on the FIRST clear of a given level in the current run (`run.rewarded`),
//    preventing infinite replay farming of the early levels to snowball stats.
//  - Draw is weighted by the units in the player's current loadout and enforces category variety
//    (never three cards of the same category when alternatives exist; at least two categories in a draw).

import { CHARGE_MAX, SKILL_CHARGES } from './skills.js';

export const PERK_KEY = 'tw-run-v1';
export const CAPS = Object.freeze({ hp: .36, dmg: .30, reload: .24, speed: .24, budget: 32 });
export const UNIT_TYPES = ['centauro', 'segol', 'heavy', 'laser', 'rocket', 'flak', 'hornet', 'manta'];
export const SKILL_IDS = ['airstrike', 'precision', 'cluster', 'smoke', 'ew', 'recon', 'mine', 'repair'];

const UNIT_STYLE = {
  centauro: { hp: .12, dmg: .10, speed: .12 },
  segol: { hp: .12, dmg: .10, reload: .08 },
  heavy: { hp: .12, dmg: .10, speed: .12 },
  laser: { hp: .12, dmg: .10, reload: .08 },
  rocket: { hp: .12, dmg: .10, reload: .08 },
  flak: { reload: .08, hp: .12, speed: .12 },
  hornet: { speed: .12, dmg: .10, hp: .12 },
  manta: { dmg: .10, reload: .08, hp: .12 },
};
const MAX_STACKS_BY_STAT = { hp: 3, dmg: 3, reload: 3, speed: 2 };

const unitDefs = [];
for (const type of UNIT_TYPES) for (const stat of Object.keys(UNIT_STYLE[type])) {
  const value = UNIT_STYLE[type][stat];
  unitDefs.push({ id: `u_${type}_${stat}`, cat: 'unit', type, stat, value, maxStacks: MAX_STACKS_BY_STAT[stat], weight: 1 });
}

export const PERK_DEFS = [
  { id: 'budget_supply', cat: 'budget', value: 8, maxStacks: 4, weight: 1.45 },
  ...unitDefs,
  // skill effect boosts (additive deltas stored in run.skillBoost)
  { id: 'fx_precision_dmg', cat: 'fx', fxKey: 'precisionDmg', value: .22, maxStacks: 2, weight: 1.1, fmt: 'pct' },
  { id: 'fx_cluster_count', cat: 'fx', fxKey: 'clusterCount', value: 2, maxStacks: 2, weight: 1, fmt: 'int' },
  { id: 'fx_cluster_dmg', cat: 'fx', fxKey: 'clusterDmg', value: .15, maxStacks: 2, weight: 1, fmt: 'pct' },
  { id: 'fx_smoke_time', cat: 'fx', fxKey: 'smokeTime', value: 5, maxStacks: 2, weight: 1, fmt: 'sec' },
  { id: 'fx_smoke_radius', cat: 'fx', fxKey: 'smokeRadius', value: .4, maxStacks: 2, weight: .9, fmt: 'rad' },
  { id: 'fx_ew_time', cat: 'fx', fxKey: 'ewTime', value: 3, maxStacks: 2, weight: 1, fmt: 'sec' },
  { id: 'fx_recon_bonus', cat: 'fx', fxKey: 'reconBonus', value: .08, maxStacks: 2, weight: 1, fmt: 'pct' },
  { id: 'fx_mine_count', cat: 'fx', fxKey: 'mineCount', value: 1, maxStacks: 2, weight: .9, fmt: 'int' },
  { id: 'fx_repair_heal', cat: 'fx', fxKey: 'repairHeal', value: .12, maxStacks: 2, weight: 1, fmt: 'pct' },
  { id: 'fx_airstrike_dmg', cat: 'fx', fxKey: 'airstrikeDmg', value: .18, maxStacks: 2, weight: .95, fmt: 'pct' },
  // extra charges per battle
  ...SKILL_IDS.map(id => ({ id: 'ch_' + id, cat: 'charge', skill: id, value: 1, maxStacks: 2, weight: id === 'airstrike' ? .85 : id === 'smoke' ? .92 : 1 })),
];

export const BY_PERK = Object.fromEntries(PERK_DEFS.map(p => [p.id, p]));

// ---------------- text (zh / en) ----------------
const UN = {
  zh: { centauro: '轮式突击炮', segol: '主战坦克', heavy: '重型坦克', laser: '激光坦克', rocket: '火箭炮车', flak: '防空炮车', hornet: '黄蜂无人机', manta: '蝠鲼无人机' },
  en: { centauro: 'Wheeled TD', segol: 'MBT', heavy: 'Heavy Tank', laser: 'Laser Tank', rocket: 'MLRS', flak: 'Flak', hornet: 'Hornet UAV', manta: 'Manta UAV' },
};
const SN = {
  zh: { airstrike: '空袭', precision: '精确制导', cluster: '集束封锁', smoke: '烟幕', ew: '电子干扰', recon: '侦察指示', mine: '反坦克雷场', repair: '战地抢修' },
  en: { airstrike: 'Air Strike', precision: 'Precision Strike', cluster: 'Cluster Salvo', smoke: 'Smoke', ew: 'EW Jamming', recon: 'Recon Marking', mine: 'AT Mines', repair: 'Field Repair' },
};
const CAT_NAME = { zh: { budget: '出战分补给', unit: '车型强化', fx: '技能效果', charge: '技能次数' }, en: { budget: 'Deployment', unit: 'Unit Upgrade', fx: 'Skill Effect', charge: 'Skill Charges' } };
const STAT_NAME = { zh: { hp: '复合装甲', dmg: '火力强化', reload: '装填机构', speed: '动力悬挂' }, en: { hp: 'Composite Armour', dmg: 'Firepower', reload: 'Autoloader', speed: 'Engine & Suspension' } };

export function perkInfo(pOrId, run = null, lang = 'zh') {
  const d = typeof pOrId === 'string' ? BY_PERK[pOrId] : pOrId; if (!d) return null;
  const L = lang === 'en' ? 'en' : 'zh', catLabel = CAT_NAME[L][d.cat];
  let title = '', desc = '', capNote = '';
  if (d.cat === 'budget') {
    title = L === 'zh' ? `战时补给 · 出战分 +${d.value}` : `Logistics Drop · +${d.value} pts`;
    desc = L === 'zh' ? `每场关卡的基础出战分上限永久提高 ${d.value} 分（当前战役累计 +${run?.budgetBonus || 0} 分，上限 +${CAPS.budget}）。` : `Raises base deployment budget on every level by ${d.value} pts (current run +${run?.budgetBonus || 0}, max +${CAPS.budget}).`;
  } else if (d.cat === 'unit') {
    const un = UN[L][d.type], st = STAT_NAME[L][d.stat], cur = run?.unitBuffs?.[d.type]?.[d.stat] || 0;
    title = `${un} · ${st}`;
    if (d.stat === 'hp') desc = L === 'zh' ? `该车型最大装甲值 +${Math.round(d.value * 100)}%（已累积 +${Math.round(cur * 100)}%，单车型上限 +${Math.round(CAPS.hp * 100)}%）。` : `Max HP of this unit type +${Math.round(d.value * 100)}% (current +${Math.round(cur * 100)}%, cap +${Math.round(CAPS.hp * 100)}%).`;
    if (d.stat === 'dmg') desc = L === 'zh' ? `该车型主炮、导弹与光束伤害 +${Math.round(d.value * 100)}%（已累积 +${Math.round(cur * 100)}%，上限 +${Math.round(CAPS.dmg * 100)}%）。` : `Weapon damage (gun, missile & beam) +${Math.round(d.value * 100)}% (current +${Math.round(cur * 100)}%, cap +${Math.round(CAPS.dmg * 100)}%).`;
    if (d.stat === 'reload') desc = L === 'zh' ? `该车型装填/充能速度 +${Math.round(d.value * 100)}%（已累积 +${Math.round(cur * 100)}%，上限 +${Math.round(CAPS.reload * 100)}%）。` : `Reload & charge speed +${Math.round(d.value * 100)}% (current +${Math.round(cur * 100)}%, cap +${Math.round(CAPS.reload * 100)}%).`;
    if (d.stat === 'speed') desc = L === 'zh' ? `该车型机动速度 +${Math.round(d.value * 100)}%（已累积 +${Math.round(cur * 100)}%，上限 +${Math.round(CAPS.speed * 100)}%）。` : `Movement speed +${Math.round(d.value * 100)}% (current +${Math.round(cur * 100)}%, cap +${Math.round(CAPS.speed * 100)}%).`;
    capNote = L === 'zh' ? `仅对己方 ${un} 生效` : `Applies to friendly ${un} only`;
  } else if (d.cat === 'fx') {
    const sn = {
      fx_precision_dmg: L === 'zh' ? ['精确制导 · 串联战斗部', `巡飞弹伤害 +${Math.round(d.value * 100)}%（对单车与指挥所均有效）`] : ['Precision · Tandem Warhead', `+${Math.round(d.value * 100)}% loitering munition damage (units & HQs)`],
      fx_cluster_count: L === 'zh' ? ['集束封锁 · 增容布撒器', `每次集束弹药子弹药数量 +${d.value} 枚（基础 8 枚，上限 12 枚）`] : ['Cluster · Expanded Canister', `+${d.value} submunitions per salvo (base 8, max 12)`],
      fx_cluster_dmg: L === 'zh' ? ['集束封锁 · 高爆装药', `集束子弹药伤害 +${Math.round(d.value * 100)}%`] : ['Cluster · High-Explosive', `+${Math.round(d.value * 100)}% submunition damage`],
      fx_smoke_time: L === 'zh' ? ['烟幕 · 长效发烟剂', `烟幕持续时间 +${d.value} 秒（基础 20 秒，上限 30 秒）`] : ['Smoke · Long-Burn Agent', `+${d.value} s smoke duration (base 20 s, max 30 s)`],
      fx_smoke_radius: L === 'zh' ? ['烟幕 · 扩散帷幕', `烟幕遮蔽半径 +${d.value.toFixed(1)}（上限 3.15）`] : ['Smoke · Wide Veil', `+${d.value.toFixed(1)} smoke radius (max 3.15)`],
      fx_ew_time: L === 'zh' ? ['电子战 · 宽带压制', `电子干扰持续时间 +${d.value} 秒（基础 8 秒，上限 14 秒）`] : ['EW · Broadband Jamming', `+${d.value} s jamming duration (base 8 s, max 14 s)`],
      fx_recon_bonus: L === 'zh' ? ['侦察 · 火力校射', `被标记敌军的受击伤害加成额外 +${Math.round(d.value * 100)}%（基础 18%，上限 34%）`] : ['Recon · Fire Correction', `+${Math.round(d.value * 100)}% bonus damage against spotted targets (base 18%, max 34%)`],
      fx_mine_count: L === 'zh' ? ['雷场 · 密集布雷', `每次布雷额外布设 ${d.value} 枚地雷（基础 3 枚，上限 5 枚；含战前预置）`] : ['Mines · Dense Pattern', `+${d.value} extra mine per lay (base 3, max 5; incl. prep)`],
      fx_repair_heal: L === 'zh' ? ['抢修 · 快速焊接', `战地抢修恢复装甲比例 +${Math.round(d.value * 100)}%（基础 40%，上限 64%）`] : ['Repair · Rapid Welding', `+${Math.round(d.value * 100)}% HP restored by Field Repair (base 40%, max 64%)`],
      fx_airstrike_dmg: L === 'zh' ? ['空袭 · 重磅航弹', `空袭航弹与机炮扫射伤害 +${Math.round(d.value * 100)}%`] : ['Air Strike · Heavy Payload', `+${Math.round(d.value * 100)}% bomb and cannon damage`],
    }[d.id];
    title = sn[0]; desc = sn[1];
  } else if (d.cat === 'charge') {
    const sn = SN[L][d.skill], cap = CHARGE_MAX[d.skill];
    title = L === 'zh' ? `${sn} · 增配弹药` : `${sn} · Extra Ammo`;
    desc = L === 'zh' ? `每场战斗开始时，我方「${sn}」可用次数 +1（每关生效；单技能总次数封顶 ${cap} 次，基础次数见各关规则）。` : `+1 ${sn} charge at the start of every battle (hard cap ${cap} total charges per battle).`;
    capNote = L === 'zh' ? `当前增配 +${(run?.charges?.[d.skill] || 0)} / 2` : `Bonus now +${run?.charges?.[d.skill] || 0} / 2`;
  }
  const stackNow = run ? (run.owned?.[d.id] || 0) : 0;
  return { id: d.id, cat: d.cat, catLabel, title, desc, capNote, stackNow, stackMax: d.maxStacks };
}

// ---------------- run state ----------------
export function freshRun() {
  return { version: 1, budgetBonus: 0, unitBuffs: {}, skillBoost: {}, charges: {}, owned: {}, rewarded: {}, pendingReward: null };
}
function sanitizeRun(r) {
  const base = freshRun(); if (!r || typeof r !== 'object' || r.version !== 1) return base;
  base.budgetBonus = Math.max(0, Math.min(CAPS.budget, Number(r.budgetBonus) || 0));
  for (const t of UNIT_TYPES) {
    if (!r.unitBuffs?.[t]) continue; const b = {};
    for (const s of ['hp', 'dmg', 'reload', 'speed']) if (r.unitBuffs[t][s] > 0) b[s] = Math.min(CAPS[s], r.unitBuffs[t][s]);
    if (Object.keys(b).length) base.unitBuffs[t] = b;
  }
  for (const d of PERK_DEFS) if (d.cat === 'fx') {
    const v = Number(r.skillBoost?.[d.fxKey]) || 0, max = d.value * d.maxStacks;
    if (v > 0) base.skillBoost[d.fxKey] = Math.min(max, v);
  }
  for (const id of SKILL_IDS) { const c = Number(r.charges?.[id]) || 0; if (c > 0) base.charges[id] = Math.min(2, Math.floor(c)); }
  for (const d of PERK_DEFS) { const n = Number(r.owned?.[d.id]) || 0; if (n > 0) base.owned[d.id] = Math.min(d.maxStacks, Math.floor(n)); }
  base.rewarded = { ...(r.rewarded && typeof r.rewarded === 'object' ? r.rewarded : {}) };
  const pr = r.pendingReward;
  if (pr && typeof pr === 'object' && typeof pr.levelId === 'string') {
    const cards = Array.isArray(pr.cards) ? pr.cards.filter(id => typeof id === 'string' && BY_PERK[id]).slice(0, 3) : [];
    base.pendingReward = { levelId: pr.levelId, cards, rerolled: !!pr.rerolled };
  } else if (typeof pr === 'string' && pr) base.pendingReward = { levelId: pr, cards: [], rerolled: false };
  return base;
}

let memRun = null;
export function loadRun() {
  try { const raw = globalThis.localStorage?.getItem(PERK_KEY); if (raw) { const r = sanitizeRun(JSON.parse(raw)); memRun = r; return clone(r); } } catch { }
  return memRun ? clone(memRun) : freshRun();
}
export function saveRun(r) {
  memRun = sanitizeRun(r);
  try { globalThis.localStorage?.setItem(PERK_KEY, JSON.stringify(memRun)); } catch { }
  return clone(memRun);
}
export function clone(o) { return JSON.parse(JSON.stringify(o)); }

/** Number of distinct cards / total stacks owned in the run. */
export function runStats(run) {
  const ownedTypes = Object.keys(run.owned || {}).filter(k => run.owned[k] > 0);
  let stacks = 0; for (const k of ownedTypes) stacks += run.owned[k];
  return { cards: stacks, kinds: ownedTypes.length, budgetBonus: run.budgetBonus || 0 };
}

/** Short localized summary lines of active buffs for HUD / list / draft footers. */
export function runSummaryLines(run, lang = 'zh', limit = 8) {
  const out = [], L = lang === 'en' ? 'en' : 'zh';
  if (run.budgetBonus > 0) out.push(L === 'zh' ? `出战分 +${run.budgetBonus}` : `Budget +${run.budgetBonus}`);
  for (const t of UNIT_TYPES) {
    const b = run.unitBuffs?.[t]; if (!b) continue;
    for (const s of ['hp', 'dmg', 'reload', 'speed']) if (b[s] > 0) out.push(`${UN[L][t]} ${{ hp: L === 'zh' ? '装甲' : 'HP', dmg: L === 'zh' ? '火力' : 'DMG', reload: L === 'zh' ? '装填' : 'RLD', speed: L === 'zh' ? '机动' : 'SPD' }[s] } +${Math.round(b[s] * 100)}%`);
  }
  for (const d of PERK_DEFS) if (d.cat === 'fx') {
    const v = run.skillBoost?.[d.fxKey]; if (!v) continue;
    const info = perkInfo(d.id, null, L).title.split(' · ')[0];
    const val = d.fmt === 'sec' ? `${v}s` : d.fmt === 'int' ? `+${v}` : d.fmt === 'rad' ? `+${v.toFixed(1)}` : `+${Math.round(v * 100)}%`;
    out.push(`${info} ${val}`);
  }
  for (const id of SKILL_IDS) if (run.charges?.[id]) out.push(`${SN[L][id]} ×+${run.charges[id]}`);
  return limit ? out.slice(0, limit) : out;
}

export function isPerkAvailable(run, p) {
  const d = typeof p === 'string' ? BY_PERK[p] : p; if (!d) return false;
  const stacks = run.owned?.[d.id] || 0; if (stacks >= d.maxStacks) return false;
  if (d.cat === 'budget') return (run.budgetBonus || 0) + d.value <= CAPS.budget + 1e-9;
  if (d.cat === 'unit') return ((run.unitBuffs?.[d.type]?.[d.stat]) || 0) + d.value <= CAPS[d.stat] + 1e-6;
  return true;
}

/**
 * Weighted 3-card draw. Guarantees unique card ids; enforces >= 2 distinct categories whenever pool allows.
 * Weight of unit cards scales with how many of that unit type the player fields in `loadout`.
 */
export function drawPerks(run, loadout = [], rng = Math.random, excludeIds = []) {
  const ex = new Set(excludeIds);
  let pool = PERK_DEFS.filter(d => isPerkAvailable(run, d) && !ex.has(d.id));
  if (pool.length < 3) pool = PERK_DEFS.filter(d => isPerkAvailable(run, d));
  const countInLoadout = {}; for (const t of loadout) countInLoadout[t] = (countInLoadout[t] || 0) + 1;
  const weightOf = d => {
    let w = d.weight || 1;
    if (d.cat === 'unit') w *= .42 + .85 * (countInLoadout[d.type] || 0);
    const st = run.owned?.[d.id] || 0; w *= 1 - .1 * st;
    return Math.max(.05, w);
  };
  const pickWeighted = list => {
    let sum = 0; for (const d of list) sum += weightOf(d);
    let r = rng() * sum; for (const d of list) { r -= weightOf(d); if (r <= 0) return d; }
    return list[list.length - 1];
  };
  const out = [];
  while (out.length < 3) {
    let cand = pool.filter(d => !out.includes(d));
    if (!cand.length) break;
    // Category diversity: if first two share a category, force a different category when available
    if (out.length === 2 && out[0].cat === out[1].cat) { const other = cand.filter(d => d.cat !== out[0].cat); if (other.length) cand = other; }
    else if (out.length >= 1) { const freshCat = cand.filter(d => out.every(o => o.cat !== d.cat)); if (freshCat.length && rng() < .75) cand = freshCat; }
    if (!cand.length) cand = pool.filter(d => !out.includes(d));
    if (!cand.length) break;
    out.push(pickWeighted(cand));
  }
  return out;
}

/** Apply a chosen card to run state (mutates & returns run; returns false if invalid/unavailable). */
export function applyPerk(run, id) {
  const d = BY_PERK[id]; if (!d || !isPerkAvailable(run, d)) return false;
  run.owned[id] = (run.owned[id] || 0) + 1;
  if (d.cat === 'budget') run.budgetBonus = (run.budgetBonus || 0) + d.value;
  else if (d.cat === 'unit') {
    const b = run.unitBuffs[d.type] || (run.unitBuffs[d.type] = {});
    b[d.stat] = Math.min(CAPS[d.stat], +((b[d.stat] || 0) + d.value).toFixed(6));
  } else if (d.cat === 'fx') run.skillBoost[d.fxKey] = +( (run.skillBoost[d.fxKey] || 0) + d.value ).toFixed(6);
  else if (d.cat === 'charge') run.charges[d.skill] = Math.min(2, (run.charges[d.skill] || 0) + d.value);
  return true;
}

/** Convert accumulated run state into Battle rules overrides + effective budget for a level. */
export function effectiveRules(level, run) {
  const base = level.rules || {}, rules = { ...base, playerCharges: { ...(base.playerCharges || {}) }, skillFx: {} };
  for (const id of SKILL_IDS) {
    const bonus = run.charges?.[id] || 0;
    if (bonus > 0 || rules.playerCharges[id] != null) {
      const baseVal = rules.playerCharges[id] != null ? rules.playerCharges[id] : (id === 'airstrike' ? 2 : SKILL_CHARGES[id] ?? 1);
      rules.playerCharges[id] = Math.min(CHARGE_MAX[id], baseVal + bonus);
    }
  }
  const sb = run.skillBoost || {};
  const mul = k => 1 + (sb[k] || 0);
  rules.skillFx = {
    precisionDmg: mul('precisionDmg'), clusterCount: sb.clusterCount || 0, clusterDmg: mul('clusterDmg'),
    smokeTime: sb.smokeTime || 0, smokeRadius: sb.smokeRadius || 0, ewTime: sb.ewTime || 0,
    reconBonus: sb.reconBonus || 0, mineCount: sb.mineCount || 0, repairHeal: sb.repairHeal || 0,
    airstrikeDmg: mul('airstrikeDmg'),
  };
  rules.unitMods = clone(run.unitBuffs || {});
  return { budget: Math.round((level.budget || 60) + (run.budgetBonus || 0)), rules };
}
