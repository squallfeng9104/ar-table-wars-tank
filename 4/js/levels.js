// Standalone campaign branch: declarative levels, rule overrides, star goals and saved progress.
// Pure logic (no three.js / DOM assumptions) so levels can be validated in Node.

export const LEVEL_KEY = 'tw-levels-v1';

/** A level is a complete rule set layered on top of the free-play Battle engine. */
export const LEVELS = [
  {
    id: 'l1', no: 1, name: '前沿接触', mode: 'annihilation',
    brief: '侦察排与敌军先头部队发生接触。学会编组交替跃进、分散走位与单控集火，清剿全部敌军。',
    budget: 48, prep: 5,
    preset: ['segol', 'laser', 'centauro', 'flak', 'hornet'],
    enemy: ['centauro', 'centauro', 'segol', 'laser'],
    tags: ['敌方无空袭', '限时 90 秒'],
    rules: {
      aiAggro: .72, enemyFirstStrike: 1e9,
      enemyCharges: { airstrike: 0, precision: 0, cluster: 0, smoke: 1, ew: 0, recon: 0, mine: 0, repair: 0 },
      playerCharges: { airstrike: 1, smoke: 2 },
      timeLimit: 90,
    },
    stars: [
      { label: '全歼敌军' },
      { label: '幸存 ≥ 3 辆', check: s => s.survivors >= 3 },
      { label: '60 秒内获胜', check: s => s.time <= 60 },
    ],
  },
  {
    id: 'l2', no: 2, name: '雷区通道', mode: 'annihilation',
    brief: '敌军在推进路线上预置了反坦克雷场，并以烟幕掩护伏击。用疏散队形与侦察指示撕开通道。',
    budget: 58, prep: 5,
    preset: ['segol', 'segol', 'laser', 'centauro', 'flak', 'hornet'],
    enemy: ['segol', 'heavy', 'laser', 'rocket', 'flak'],
    tags: ['敌方预置 2 处雷场', '敌方烟幕 ×2'],
    rules: {
      aiAggro: .9, enemyMines: 2, enemyFirstStrike: 1e9,
      enemyCharges: { airstrike: 0, precision: 1, cluster: 0, smoke: 2, ew: 0, recon: 0, mine: 0, repair: 0 },
      playerCharges: { airstrike: 1, smoke: 3 },
      timeLimit: 120,
    },
    stars: [
      { label: '全歼敌军' },
      { label: '幸存 ≥ 3 辆', check: s => s.survivors >= 3 },
      { label: '不使用空袭', check: s => !s.used?.airstrike },
    ],
  },
  {
    id: 'l3', no: 3, name: '高地争夺', mode: 'hold',
    brief: '桌面中央的制高点必须被牢牢控制。累计占领 45 秒即胜；敌军会轮番反扑并动用集束弹药。',
    budget: 66, prep: 5,
    preset: ['segol', 'laser', 'heavy', 'centauro', 'flak', 'manta'],
    enemy: ['segol', 'laser', 'centauro', 'centauro', 'rocket', 'hornet'],
    tags: ['据点占领 45 秒', '敌方空袭 ×2'],
    rules: {
      aiAggro: 1.05, enemyFirstStrike: 18,
      enemyCharges: { airstrike: 2, precision: 0, cluster: 1, smoke: 1, ew: 0, recon: 1, mine: 1, repair: 0 },
      timeLimit: 150,
    },
    stars: [
      { label: '完成据点控制' },
      { label: '幸存 ≥ 3 辆', check: s => s.survivors >= 3 },
      { label: '90 秒内完成', check: s => s.time <= 90 },
    ],
  },
  {
    id: 'l4', no: 4, name: '斩首行动', mode: 'hq',
    brief: '敌方指挥所由重甲近卫拱卫。击毁敌方指挥部是唯一决胜条件——歼灭护卫后部队会继续推进强拆指挥所，不再以全歼提前结束。',
    budget: 72, prep: 5,
    preset: ['segol', 'segol', 'heavy', 'laser', 'rocket', 'flak', 'manta'],
    enemy: ['heavy', 'heavy', 'segol', 'laser', 'flak', 'hornet'],
    tags: ['敌方指挥部 240 HP', '重甲近卫'],
    rules: {
      aiAggro: 1.05, enemyHqHp: 240, enemyFirstStrike: 20,
      enemyCharges: { airstrike: 1, precision: 1, cluster: 1, smoke: 2, ew: 1, recon: 0, mine: 1, repair: 1 },
      timeLimit: 150,
    },
    stars: [
      { label: '摧毁敌方指挥部' },
      { label: '己方指挥所受损 < 40%', check: s => s.ownHqRatio >= .6 },
      { label: '75 秒内完成', check: s => s.time <= 75 },
    ],
  },
  {
    id: 'l5', no: 5, name: '电子暗夜', mode: 'annihilation',
    brief: '敌方电子战特遣队反复施放干扰，压制制导与炮塔转速。烟幕穿插、近距突击，夺回火控主动权。',
    budget: 76, prep: 5,
    preset: ['segol', 'laser', 'laser', 'heavy', 'centauro', 'flak', 'hornet', 'manta'],
    enemy: ['heavy', 'segol', 'laser', 'centauro', 'rocket', 'flak', 'manta'],
    tags: ['敌方电子干扰 ×2', '我方空袭 ×1'],
    rules: {
      aiAggro: 1.15, enemyFirstStrike: 16,
      enemyCharges: { airstrike: 1, precision: 1, cluster: 1, smoke: 3, ew: 2, recon: 1, mine: 1, repair: 0 },
      playerCharges: { airstrike: 1, smoke: 2 },
      timeLimit: 150,
    },
    stars: [
      { label: '全歼敌军' },
      { label: '幸存 ≥ 3 辆', check: s => s.survivors >= 3 },
      { label: '不使用电子干扰', check: s => !s.used?.ew },
    ],
  },
  {
    id: 'l6', no: 6, name: '钢铁核心', mode: 'hq',
    brief: '最终总攻。敌军精锐旅固守强化指挥所（320 HP），前沿雷场与空袭齐备。以完整战术链条拿下决胜一击。',
    budget: 88, prep: 5,
    preset: ['heavy', 'segol', 'segol', 'laser', 'laser', 'rocket', 'flak', 'hornet', 'manta'],
    enemy: ['heavy', 'heavy', 'segol', 'segol', 'laser', 'rocket', 'flak', 'flak', 'manta'],
    tags: ['敌方指挥部 320 HP', '预置雷场 + 空袭 ×2', '全技能'],
    rules: {
      aiAggro: 1.2, enemyHqHp: 320, enemyMines: 1, enemyFirstStrike: 16,
      enemyActivation: 'alternate',
      enemyCharges: { airstrike: 2, precision: 1, cluster: 1, smoke: 3, ew: 1, recon: 1, mine: 1, repair: 1 },
      timeLimit: 180,
    },
    stars: [
      { label: '摧毁敌方指挥部' },
      { label: '幸存 ≥ 3 辆', check: s => s.survivors >= 3 },
      { label: '120 秒内完成', check: s => s.time <= 120 },
    ],
  },
];
export const BY_LEVEL_ID = Object.fromEntries(LEVELS.map(l => [l.id, l]));
export const MAX_STARS = LEVELS.length * 3;

let memory = null;
/** Load progress from localStorage, degrading to in-memory storage when unavailable. */
export function loadProgress() {
  try {
    const raw = globalThis.localStorage?.getItem(LEVEL_KEY);
    if (raw) { const p = JSON.parse(raw); if (p && typeof p === 'object') return { stars: p.stars || {}, best: p.best || {} }; }
  } catch { }
  return memory ? { stars: { ...memory.stars }, best: { ...memory.best } } : { stars: {}, best: {} };
}
export function saveProgress(p) {
  memory = { stars: { ...(p.stars || {}) }, best: { ...(p.best || {}) } };
  try { globalThis.localStorage?.setItem(LEVEL_KEY, JSON.stringify(memory)); } catch { }
  return memory;
}
export function totalStars(p = loadProgress()) { return LEVELS.reduce((s, l) => s + (p.stars?.[l.id] || 0), 0); }
export function isUnlocked(level, p = loadProgress()) {
  const i = LEVELS.findIndex(l => l.id === level.id);
  return i <= 0 || (p.stars?.[LEVELS[i - 1].id] || 0) >= 1;
}
/** Record a win; keeps the best star count and fastest clear time. Returns updated progress. */
export function recordClear(level, stars, stats, p = loadProgress()) {
  const next = { stars: { ...p.stars }, best: { ...p.best } };
  next.stars[level.id] = Math.max(next.stars[level.id] || 0, stars);
  const prev = next.best[level.id];
  if (!prev || stats.time < prev.time) next.best[level.id] = { time: Math.round(stats.time), survivors: stats.survivors };
  return saveProgress(next);
}
/** stats: { win, time, survivors, ownHqRatio, used: {skillId: count} } */
export function rateLevel(level, stats) {
  if (!stats?.win) return { stars: 0, done: [] };
  const done = (level.stars || []).map((s, i) => (!i || s.check?.(stats) !== false));
  return { stars: Math.min(3, done.filter(Boolean).length), done };
}
/** Enemy army for a level, generated deterministically from its seed so retries are fair. */
export function enemyArmy(level) { return (level.enemy || []).slice(); }
