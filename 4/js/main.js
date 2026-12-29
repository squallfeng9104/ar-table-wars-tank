// Screens, camera session, touch control. The fight itself lives in game.js.
import * as THREE from 'three';
import { Game } from './game.js';
import { Field } from './field.js';
import { fairAsync } from './fair.js'; import { TANKS, TYPES, balanceArmy, rng } from './battle.js';
import { SKILLS, BY_ID, SKILL_CHARGES, CHARGE_MAX, SMOKE_TIME } from './skills.js';
import { LEVELS, BY_LEVEL_ID, MAX_STARS, loadProgress, totalStars, isUnlocked, recordClear, rateLevel, enemyArmy, resetProgress } from './levels.js';
import { UI, UNIT_NAMES, SKILL_I18N, getLang, setLang, fmt, registerData } from './i18n.js';
import { MAPS, getMap, mapLabel as mapNameOf } from './maps.js';
import { BY_PERK, freshRun, loadRun, saveRun, clone, drawPerks, applyPerk, perkInfo, effectiveRules, runStats, runSummaryLines } from './perks.js';
import { loadModels, TEAM } from './models.js';
import { loadFx } from './fx.js';
import { Audio3 } from './audio.js';

const $ = s => document.querySelector(s), clamp = (v, a, b) => v < a ? a : v > b ? b : v, nap = ms => new Promise(r => setTimeout(r, ms));
let LANG = getLang(), T = UI[LANG];
const ICONS = {
  crosshair: '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 1v5M12 18v5M1 12h5M18 12h5" stroke="currentColor" stroke-width="2"/>',
  cluster: '<circle cx="7" cy="7" r="2.4"/><circle cx="17" cy="6" r="2"/><circle cx="12" cy="14" r="2.6"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2.2"/>',
  smoke: '<path d="M6 18h12a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.2-2.3A3.6 3.6 0 0 0 6 18z"/>',
  ew: '<path d="M3 12h3l2-5 3 10 3-13 2 8h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  recon: '<path d="M12 4C7 4 3 8 1.5 12 3 16 7 20 12 20s9-4 10.5-8C21 8 17 4 12 4zm0 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/>',
  mine: '<circle cx="12" cy="13" r="5"/><path d="M12 3v4M5 6l2.5 2.5M19 6l-2.5 2.5M3 13h3M18 13h3M6 20l2-2M18 20l-2-2" stroke="currentColor" stroke-width="2"/>',
  repair: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z"/>'
};
const SKILL_HINT = {}, SKILL_MSG = {};
for (const k of Object.keys(SKILL_I18N.zh)) { SKILL_HINT[k] = T['sh_' + k]; SKILL_MSG[k] = T['sm_' + k]; }
const LINK = location.href.split('#')[0], TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
async function copyLink() { try { await navigator.clipboard.writeText(LINK); toast(T.copied, 'msg', 2500); } catch { const a = document.createElement('textarea'); a.value = LINK; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); ok ? toast(T.copied, 'msg', 2500) : panel(T.nosup, LINK, [[T.virtual, () => virtual(true), 'main']]); } }
function refreshLabels() {
  for (const k of Object.keys(SKILL_I18N.zh)) { SKILL_HINT[k] = T['sh_' + k]; SKILL_MSG[k] = T['sm_' + k]; }
}
function speak() {
  LANG = getLang(); T = UI[LANG];
  document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en'; document.title = LANG === 'zh' ? '餐桌坦克战' : 'Table Wars';
  for (const e of document.querySelectorAll('[data-t]')) if (T[e.dataset.t] != null) e.textContent = T[e.dataset.t];
  $('#titleH1').innerHTML = T.titleHtml;
  $('#levelEntry').textContent = fmt(T.levelEntryFmt, { n: LEVELS.length });
  $('#mine').dataset.name = T.you; $('#foe').dataset.name = T.foes; $('#back').setAttribute('aria-label', T.back);
  $('#strike').setAttribute('aria-label', T.strike); $('#strike').title = `${BY_ID.airstrike.name} · ${BY_ID.airstrike.clue}`;
  for (const b of document.querySelectorAll('[data-langbtn]')) {
    if (b.id === 'sheetLang') { b.querySelector('span').textContent = LANG === 'zh' ? '中文' : 'English'; b.querySelector('em').textContent = LANG === 'zh' ? '语言' : 'Language'; }
    else { b.textContent = T.langBtn; b.setAttribute('aria-label', T.langAria); }
  }
  for (const s of SKILLS) {
    const b = SKILL_BTNS[s.id]; if (!b || s.id === 'airstrike') continue;
    b.title = `${s.name} · ${s.clue}`; const em = b.querySelector('em'); if (em) em.textContent = s.short;
  }
  refreshLabels();
  UNAME = UNIT_NAMES[LANG];
  MODE_NAME = { annihilation: T.modeA, hold: T.modeH, hq: T.modeQ };
  MODE_SHORT = { annihilation: T.msA, hold: T.msH, hq: T.msQ };
  if (!TOUCH) { $('#play').hidden = true; $('#qr').hidden = false; $('#virtual').textContent = T.here1; $('#virtual').classList.add('main'); }
  else { $('#play').hidden = false; $('#qr').hidden = true; $('#virtual').classList.remove('main'); }
  $('#restart').textContent = activeLevel ? T.lvResetOne : T.restart;
  if (state === 'levels') renderLevels();
  if ($('#levelBrief')?.classList.contains('on') && briefLevel) openBrief(briefLevel);
  if ($('#setup')?.classList.contains('on')) renderSetup();
  if ($('#perkDraft')?.classList.contains('on') && draftState) renderPerkDraft();
  if ($('#codex')?.classList.contains('on')) renderCodex();
  if (game?.battle) hudTactical();
}
registerData({ SKILLS, LEVELS });
const switchLanguage = () => { setLang(getLang() === 'zh' ? 'en' : 'zh'); speak(); };
const BASE = window.TW_BASE || './', TEST = window.TW_TEST || null;

const canvas = $('#view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!TEST });
renderer.setPixelRatio(1); renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
const audio = new Audio3(BASE + 'snd/'); let lib, fxData, game, ar = null, state = 'boot', homeSeq = 0, W = 1, H = 1, ratio = Math.min(2, devicePixelRatio || 1), last = 0, paused = false, sizeK = 1, frameN = 0, grid = 0, gridT = 0, muted = false;

let upright = innerWidth < innerHeight;
function resize() { W = innerWidth; H = innerHeight; const w = Math.round(W * ratio), h = Math.round(H * ratio); if (canvas.width !== w || canvas.height !== h) { renderer.setSize(w, h, false); } game?.world.u.uRes.value.set(w, h); ar?.resize?.(w, h); const o = W < H; if (o !== upright) { upright = o; if (state === 'fight') frameArmies(); } }
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250));

// ---------- one frame ----------
function tick(f) {
  const now = TEST?.clock ? TEST.clock() : f?.show || performance.now(), dt = Math.min(.1, (now - last) / 1000 || .016); last = now; if (!game || !f) return; renderer.info.reset();
  if (!ar.virtual) renderer.resetState(); const G = game, w = G.world; w.setFeed(f); w.setCamera(f, G.toLocal || null, 1 / (G.tank || .06)); w.setLight(f.light);
  if (!ar.virtual && (state === 'scan' || state === 'find') && f.tracking === 'normal' && frameN % 5 === 0) w.probe(f);
  if (grid > 0) { gridT += dt * 13; if (gridT > 34) grid = Math.max(0, grid - dt * 1.6); w.u.uGrid.value = grid; w.u.uGridT.value = gridT; } else w.u.uGrid.value = 0;
  if (!paused) G.update(dt); else { G.fx?.beginFrame(); } w.render(dt < .024 && !TEST?.stepped); frameN++;
  if (state === 'fight') { if (f.tracking !== 'normal' && f.tracking !== undefined) lostT += dt; else lostT = 0; toast(lostT > 1.2 ? T.lost : null, 'lost'); pips(); }
  if (state === 'fight' && !paused && !TEST?.stepped) pace(now);
}
let lostT = 0;
// The phone draws the fight as finely as it can keep up with: every three seconds the pictures are counted; too few, and the next ones are a step coarser. A step that does not help is taken back.
const P3 = { t: 0, n: 0, last: 0, wait: 0, done: false }; function pace(now) {
  if (P3.done) return; if (!P3.t || now - P3.t > 6000) { P3.t = now; P3.n = 0; return; } P3.n++; if (now - P3.t < 3000) return; const fps = P3.n * 1000 / (now - P3.t); P3.t = now; P3.n = 0; P3.fps = fps; if (P3.wait-- > 0) return;
  if (P3.last) { const more = fps > P3.last * 1.06; P3.last = 0; if (!more) { ratio += .25; P3.done = true; resize(); return; } } if (fps < 47 && ratio > 1.5) { P3.last = fps; ratio -= .25; P3.wait = 1; resize(); }
}

// ---------- screens ----------
const show = s => { state = s; document.body.dataset.state = s; }; let toastK = null;
function toast(t, key = 'msg', ms = 0) { const e = $('#toast'); if (t == null) { if (toastK === key) { e.classList.remove('on'); toastK = null; } return; } if (toastK === key && e.textContent === t) return; toastK = key; e.textContent = t; e.classList.add('on'); clearTimeout(e._t); if (ms) e._t = setTimeout(() => toast(null, key), ms); }
function panel(title, text, buttons) { const p = $('#panel'); p.querySelector('h2').textContent = title; p.querySelector('p').textContent = text || ''; const b = p.querySelector('.acts'); b.replaceChildren(...buttons.map(([t, f, cls]) => { const e = document.createElement('button'); e.className = 'btn ' + (cls || ''); e.textContent = t; e.onclick = () => { p.classList.remove('on'); f(); }; return e; })); p.classList.add('on'); }
let shown = ''; const wrapPips = [$('#mine'), $('#foe')];
function pips() { if (window.twHero?.active) { window.twHero.tickHud?.(); return; } if (window.twMp?.active) return; const B = game.battle; if (!B) return; if (B.t - (hudTactical._t || -1) > .12) { hudTactical._t = B.t; hudTactical(); } const L = [0, 1].map(t => B.units.filter(u => u.team === t).map(u => (u.air ? 'a' : 'g') + (u.alive ? 1 : 0)).sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : b[1] - a[1])).join()), key = L.join('|') + B.charges[0].airstrike; if (key === shown) return; shown = key; L.forEach((s, t) => { wrapPips[t].replaceChildren(...s.split(',').map(k => { const e = document.createElement('i'); e.className = (k[0] === 'a' ? 'air' : '') + (k[1] === '1' ? '' : ' off'); return e; })); wrapPips[t].setAttribute('aria-label', String(B.alive(t).length)); }); }

// ---------- tactical command HUD ----------
const SKILL_BTNS = {}, RADIUS = { smoke: 2.35, ew: 3.5, recon: 4.0, cluster: 2.4, mine: 1.8 }, COLOR = { smoke: '#c9cfd4', ew: '#4db8ff', recon: '#5ce1e6', cluster: '#ffb347', mine: '#ff7a59' };
let UNAME = UNIT_NAMES[LANG], MODE_NAME = { annihilation: T.modeA, hold: T.modeH, hq: T.modeQ };
let MODE_SHORT = { annihilation: T.msA, hold: T.msH, hq: T.msQ };
let selGroup = 'all', aimSkill = null, objKey = '';
for (const s of SKILLS) {
  const bar = $('#skillbar');
  if (s.id === 'airstrike') { SKILL_BTNS[s.id] = $('#strike'); $('#strike').title = s.clue; continue; }
  const b = document.createElement('button'); b.className = 'sk'; b.id = 'sk_' + s.id; b.title = `${s.name} · ${s.clue}`;
  b.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[s.icon] || ''}</svg><em>${s.short}</em><span class="cost">×${s.charges}</span>`;
  b.onclick = () => pickSkill(s.id);
  bar.append(b); SKILL_BTNS[s.id] = b;
}
for (const b of document.querySelectorAll('[data-langbtn]')) b.onclick = e => { e.stopPropagation(); switchLanguage(); };
function pickSkill(id) {
  const B = game?.battle; if (!B || B.over) return;
  const S = BY_ID[id]; if (!S) return;
  if (aimSkill === id) { aim(false); return; }
  if (B.phase === 'prep' && id !== 'mine') { toast(T.prepOnly, 'msg', 2000); return; }
  if ((B.charges[0][id] || 0) <= 0) { toast(T.skillEmpty, 'msg', 1800); return; }
  aim(id);
}
function castSkill(id, a) {
  const B = game?.battle; if (!B) return;
  const r = B.useSkill(0, id, a);
  if (!r.ok) {
    const msg = r.reason === 'empty' ? T.skillEmpty : r.reason === 'prep' ? T.errPrep : r.reason === 'jammed' ? T.errJammed : T.errTarget;
    toast(msg, 'msg', 1800);
  }
  aim(false); hudTactical();
}
function hudObjectives(B) {
  const el = $('#objHud'); let key = '', html = '';
  if (B.mode === 'hold' && B.objective) {
    const O = B.objective, a = Math.round(O.progress[0] / O.goal * 100), b = Math.round(O.progress[1] / O.goal * 100);
    const stTxt = O.contested ? T.contested : O.owner === 0 ? T.ownHold : O.owner === 1 ? T.foeHold : T.neutral;
    key = `hold|${a}|${b}|${stTxt}`;
    html = `<div class="orow"><span>${T.holdLabel}</span><span class="${O.contested ? 'amber' : ''}">${stTxt}</span></div><div class="obar"><i style="width:${a}%"></i></div><div class="obar red"><i style="width:${b}%"></i></div>`;
  } else if (B.mode === 'hq' && B.hq.length) {
    const h0 = B.hq[0], h1 = B.hq[1], a = Math.max(0, Math.ceil(h1.hp)), b = Math.max(0, Math.ceil(h0.hp));
    key = `hq|${a}|${b}|${LANG}`;
    html = `<div class="orow"><span>${T.enemyHq}</span><span>${a} / ${h1.max}</span></div><div class="obar red"><i style="width:${a / h1.max * 100}%"></i></div><div class="orow"><span>${T.ownHq}</span><span>${b} / ${h0.max}</span></div><div class="obar"><i style="width:${b / h0.max * 100}%"></i></div>`;
  }
  el.classList.toggle('on', !!key);
  if (key && key !== objKey) { objKey = key; el.innerHTML = html; }
}
function hudTactical() {
  if (window.twHero?.active) { window.twHero.refreshHud?.(); return; }
  if (window.twMp?.active) { window.twMp.refreshHud?.(); return; }
  const B = game?.battle; if (!B) return;
  const prep = B.phase === 'prep';
  $('#prep').classList.toggle('on', prep);
  if (prep) $('#prepNum').textContent = Math.max(1, Math.ceil(B.prep));
  $('#modeBadge').textContent = activeLevel ? fmt(T.badgeLevel, { no: activeLevel.no, mode: MODE_NAME[B.mode] || '' }) : (MODE_NAME[B.mode] || T.modeA);
  hudObjectives(B);
  const lh = $('#levelHud');
  if (activeLevel) {
    const left = Math.max(0, Math.ceil((B.rules.timeLimit || 0) - (B.t - B.fightStart)));
    const s = levelStats || { used: {} }, goals = activeLevel.stars.slice(1);
    const key = `${activeLevel.id}|${LANG}|${left}|${goals.map(g => g.check?.(s) ? 1 : 0).join('')}`;
    if (key !== hudTactical._lk) { hudTactical._lk = key; lh.innerHTML = `<div>${fmt(T.levelHudTitle, { no: activeLevel.no, name: activeLevel.name })}</div><div class="t">${fmt(T.levelHudLeft, { s: left })}</div><div class="g">${goals.map(g => `${g.check?.(s) ? '★' : '☆'} ${g.label}`).join('<br>')}</div>`; }
    lh.classList.add('on');
  } else { hudTactical._lk = ''; lh.classList.remove('on'); }
  for (const s of SKILLS) {
    const b = SKILL_BTNS[s.id]; if (!b) continue;
    const left = B.charges[0][s.id] || 0;
    b.disabled = left <= 0 || (prep && s.id !== 'mine');
    b.classList.toggle('cooling', left <= 0);
    const badge = b.querySelector('.cost');
    if (badge) { const txt = '×' + left; if (badge.textContent !== txt) badge.textContent = txt; badge.classList.toggle('zero', left <= 0); }
    if (s.id === 'airstrike') {
      const pb = document.querySelector('#strike b');
      if (B._maxAir == null) B._maxAir = Math.max(0, B.charges[0].airstrike || 0);
      if (pb && pb.children.length !== B._maxAir) pb.innerHTML = '<i></i>'.repeat(B._maxAir);
      document.querySelectorAll('#strike b i').forEach((e, i) => e.classList.toggle('off', i >= left));
      const sb = $('#strikeCost'); if (sb) { sb.textContent = '×' + left; sb.classList.toggle('zero', left <= 0); }
    }
  }
  const alt = B.activation[0] === 'alternate';
  $('#actMode').classList.toggle('on', alt); $('#actMode').textContent = alt ? fmt(T.actLive, { g: B.activeGroup[0] ? 'B' : 'A' }) : T.actOff;
  $('#grpAll').classList.toggle('on', selGroup === 'all'); $('#grpA').classList.toggle('on', selGroup === 0); $('#grpB').classList.toggle('on', selGroup === 1);
  const st = B.stance[0];
  for (const [id, k] of [['#stAssault', 'assault'], ['#stHold', 'hold'], ['#stSpread', 'spread'], ['#stWatch', 'overwatch']]) $(id).classList.toggle('on', st === k);
  const sel = [...game.sel], card = $('#unitCard');
  const u = sel.length === 1 ? B.units.find(q => q.id === sel[0] && q.alive && q.team === 0) : null;
  if (u) {
    card.classList.add('on'); $('#ucName').textContent = (UNAME[u.type] || u.type) + (u.group ? ' · B' : ' · A');
    $('#ucHp').style.width = Math.max(0, u.hp / u.max * 100) + '%'; $('#ucHpN').textContent = Math.ceil(u.hp);
    $('#ucHold').classList.toggle('on', u.order?.kind === 'hold');
  } else card.classList.remove('on');
}

// ---------- battle ----------
const open = F => { let n = 0; for (let i = 0; i < F.wall.length; i++) if (!F.wall[i]) n++; return n * F.cell * F.cell; };
function plan(surface) {
  const u = surface.unitsPerMetre || 1, def = getMap(surface.mapId);
  let size = .062 * u, F = new Field(surface, size), a = open(F);
  size = clamp(.062 * Math.sqrt(a / 205), .048, .072) * u * sizeK; F = new Field(surface, size); a = open(F);
  if (ar?.virtual) return { size, count: def.maxGround || TANKS, maxGround: def.maxGround || TANKS, area: a, def };
  return { size, count: clamp(Math.round(a / 16), 3, TANKS), maxGround: clamp(Math.round(a / 16), 3, TANKS), area: a, def };
}
async function ensureDemoMap(mapId = 'oak-classic') {
  const id = getMap(mapId).id;
  toast(T.load, 'load');
  if (!ar?.virtual) {
    await stopAr(); game?.clear?.();
    const { createDemo } = await import('./demo.js');
    ar = await createDemo({ renderer, base: BASE, mapId: id });
    ar.onFrame = tick; resize();
    await ar.start(TEST?.stepped ? { stepped: true } : {});
    surface = await ar.finishScan();
  } else if (ar.mapId !== id) {
    surface = await ar.loadMap(id); ar.recenter();
  } else surface = await ar.finishScan();
  toast(null, 'load');
  return surface;
}
// virtual table: your side at the bottom, both armies in view, clear of the counters and the buttons
function frameArmies(now) {
  const B = game?.battle; if (!ar?.frameAll || !B || demoMode || !surface) return; const M = new THREE.Matrix4(); if (surface.toWorld) M.fromArray(surface.toWorld); const U = B.units.filter(u => u.alive && !u.air), pts = U.map(u => new THREE.Vector3(u.x, u.y, u.z).multiplyScalar(game.tank).applyMatrix4(M)); if (pts.length < 2) return;
  const mid = t => { let x = 0, z = 0, n = 0; U.forEach((u, i) => { if (u.team === t) { x += pts[i].x; z += pts[i].z; n++; } }); return n ? [x / n, z / n] : null; }, a = mid(0), b = mid(1); if (!a || !b) return; const az = Math.atan2(a[1] - b[1], a[0] - b[0]), low = H < 520;
  ar.frameAll(pts, [40 / W, (low ? 66 : 110) / H, 40 / W, (low ? 26 : W < H ? 128 : 70) / H], W < H ? [az] : [az - 1.45, az + 1.45, az - 1, az + 1, az], now);
}
// ---------- standalone campaign branch (levels) + roguelite run ----------
let activeLevel = null, levelStats = null, progress = loadProgress(), briefLevel = null;
let run = loadRun(), levelEntrySnap = null, draftState = null;
const starsText = n => '★'.repeat(n) + '☆'.repeat(3 - n);
function renderLevels() {
  progress = loadProgress(); $('#lvTot').textContent = `★ ${totalStars(progress)} / ${MAX_STARS}`;
  const st = runStats(run);
  $('#runBarText').textContent = st.cards > 0 ? fmt(T.runBarActive, { n: st.cards, b: run.budgetBonus || 0 }) : T.runBarEmpty;
  $('#runDetail').hidden = st.cards === 0;
  $('#lvClaim').hidden = !run.pendingReward;
  $('#lvList').replaceChildren(...LEVELS.map(l => {
    const stN = progress.stars?.[l.id] || 0, unlocked = isUnlocked(l, progress), best = progress.best?.[l.id];
    const b = document.createElement('button'); b.className = 'lvCard' + (unlocked ? '' : ' locked'); b.id = 'lvCard_' + l.id; b.disabled = !unlocked;
    const effB = effectiveRules(l, run).budget;
    b.innerHTML = `<div class="top"><span class="no">${l.no}</span><span class="nm">${unlocked ? l.name : T.locked}</span><span class="md">${MODE_SHORT[l.mode]}</span></div>` +
      `<div class="br">${unlocked ? l.brief : T.unlockHint}</div>` +
      `<div class="tags">${unlocked ? `<span class="mapTag">${mapNameOf(l.map, LANG)}</span>` + (l.tags || []).map(t => `<span>${t}</span>`).join('') : ''}</div>` +
      `<div class="bot"><span class="st">${unlocked ? starsText(stN) : '🔒'}</span><span>${best ? fmt(T.cardBest, { t: best.time, n: best.survivors }) : fmt(T.cardBudget, { b: effB })}</span></div>`;
    b.onclick = () => openBrief(l);
    return b;
  }));
}
function openBrief(level) {
  briefLevel = level; const p = loadProgress(), eff = effectiveRules(level, run);
  const c = $('#levelBrief'); c.querySelector('.lvBNo').textContent = fmt(T.briefNo, { no: level.no, mode: MODE_SHORT[level.mode], budget: eff.budget });
  c.querySelector('.lvBName').textContent = level.name; c.querySelector('.lvBBrief').textContent = level.brief;
  c.querySelector('.lvBTags').replaceChildren(...[`${fmt(T.mapLabel, { m: mapNameOf(level.map, LANG) })}`].map(t => { const e = document.createElement('span'); e.className = 'mapTag'; e.textContent = t; return e; }).concat((level.tags || []).map(t => { const e = document.createElement('span'); e.textContent = t; return e; })));
  c.querySelector('.lvBGoals').replaceChildren(...level.stars.map((s, i) => { const e = document.createElement('div'); e.textContent = fmt(i === 0 ? T.goalMain : T.goalStar, { s: s.label }); return e; }));
  const best = p.best?.[level.id]; if (best) c.querySelector('.lvBBrief').textContent += fmt(T.bestNote, { t: best.time });
  c.classList.add('on');
}
function trimArmy(arr, maxG, maxA) {
  let g = 0, a = 0; return arr.filter(t => TYPES[t].air ? (a < maxA && ++a) : (g < maxG && ++g));
}
function fitLoadout(arr, budget, maxG, maxA) {
  const clean = trimArmy((arr || []).filter(t => SETUP_ORDER.includes(t)), maxG, maxA);
  while (clean.length > 2 && costOf(clean) > budget) clean.pop();
  return clean;
}
async function startLevel(level) {
  activeLevel = level; levelStats = { used: {} }; demoMode = false; audio.hush = false; audio.unlock();
  levelEntrySnap = { levelId: level.id, run: clone(run), loadout: null };
  $('#levelBrief').classList.remove('on'); $('#panel').classList.remove('on'); $('#perkDraft').classList.remove('on');
  await ensureDemoMap(level.map);
  const eff = effectiveRules(level, run);
  setup.mode = level.mode; setup.budget = eff.budget;
  const md = getMap(level.map), mc = { maxG: md.maxGround || 6, maxA: md.drones ?? 2 };
  setup.loadout = fitLoadout(level.preset, eff.budget, mc.maxG, mc.maxA); setup.needed = true;
  show('wait'); await deploy();
}
function goLevels() { if (window.twHero?.active) window.twHero.exit(true); window.twHero?.clearCampaign?.(); audio.quiet(); aim(false); game.sel?.clear(); closeSheet(); activeLevel = null; draftState = null; $('#perkDraft').classList.remove('on'); renderLevels(); show('levels'); }

// ---------- roguelite perk draft & campaign reset ----------
function makeReward(levelId) {
  const cards = drawPerks(run, setup.loadout).map(c => c.id);
  return cards.length ? { levelId, cards, rerolled: false } : null;
}
function openDraft() {
  if (!run.pendingReward) return false;
  const pr = run.pendingReward;
  if (!Array.isArray(pr.cards) || !pr.cards.length) { pr.cards = drawPerks(run, setup.loadout).map(c => c.id); saveRun(run); }
  draftState = { levelId: pr.levelId, cards: pr.cards.map(id => BY_PERK[id]).filter(Boolean), rerolled: !!pr.rerolled };
  if (!draftState.cards.length) { run.pendingReward = null; saveRun(run); return false; }
  renderPerkDraft(); $('#perkDraft').classList.add('on');
  return true;
}
function renderPerkDraft() {
  if (!draftState) return;
  $('#perkDraftSub').textContent = T.perkDraftSub;
  $('#perkCards').replaceChildren(...draftState.cards.map(d => {
    const info = perkInfo(d.id, run, LANG); if (!info) return document.createElement('span');
    const b = document.createElement('button'); b.className = 'pItem cat-' + info.cat; b.dataset.perk = d.id;
    b.innerHTML = `<div class="pTop"><span class="pCat">${info.catLabel}</span><span class="pStack">${fmt(T.perkStackFmt, { n: info.stackNow + 1, max: info.stackMax })}</span></div>` +
      `<div class="pTitle">${info.title}</div><div class="pDesc">${info.desc}${info.capNote ? ' · ' + info.capNote : ''}</div>` +
      `<div class="pFoot">${T.perkPickHint} →</div>`;
    b.onclick = () => pickDraftCard(d.id);
    return b;
  }));
  const rb = $('#perkReroll'); rb.disabled = !!draftState.rerolled; rb.textContent = draftState.rerolled ? T.perkRerolled : T.perkReroll;
  const lines = runSummaryLines(run, LANG, 8);
  $('#perkSummary').textContent = lines.length ? lines.join(' · ') : T.runBarEmpty;
}
function pickDraftCard(id) {
  if (!draftState || !draftState.cards.some(c => c.id === id)) return false;
  if (!applyPerk(run, id)) { toast(T.errTarget, 'msg', 1500); return false; }
  const info = perkInfo(id, null, LANG);
  run.pendingReward = null; saveRun(run); draftState = null; $('#perkDraft').classList.remove('on');
  renderLevels(); toast(fmt(T.perkPickedFmt, { t: info?.title || id }), 'msg', 2400);
  return true;
}
function rerollDraft() {
  if (!draftState || draftState.rerolled) return false;
  const ex = new Set(draftState.cards.map(c => c.id));
  let next = drawPerks(run, setup.loadout, Math.random, [...ex]);
  if (next.length < 3) for (const c of drawPerks(run, setup.loadout)) { if (!next.includes(c) && !next.some(n => n.id === c.id)) next.push(c); if (next.length >= 3) break; }
  next = next.slice(0, 3);
  draftState.cards = next; draftState.rerolled = true;
  if (run.pendingReward) { run.pendingReward.cards = next.map(c => c.id); run.pendingReward.rerolled = true; saveRun(run); }
  renderPerkDraft(); return true;
}
function resetCurrentLevel() {
  if (!activeLevel) { closeSheet(); $('#lvResult').classList.remove('on'); setup.needed = false; show('wait'); deploy(); return; }
  $('#lvResult').classList.remove('on'); $('#perkDraft').classList.remove('on'); draftState = null;
  if (levelEntrySnap) { run = clone(levelEntrySnap.run); saveRun(run); if (levelEntrySnap.loadout) setup.loadout = levelEntrySnap.loadout.slice(); }
  levelStats = { used: {} }; setup.mode = activeLevel.mode; setup.needed = false; setup.budget = effectiveRules(activeLevel, run).budget;
  paused = false; aim(false); toast(T.levelResetToast, 'msg', 2200);
  show('wait'); deploy();
}
function doResetCampaign() {
  resetProgress(); run = freshRun(); saveRun(run);
  progress = loadProgress(); levelEntrySnap = null; draftState = null;
  $('#perkDraft').classList.remove('on'); $('#levelBrief').classList.remove('on'); $('#lvResult').classList.remove('on');
  renderLevels(); toast(T.resetDone, 'msg', 2600);
}
function confirmResetCampaign() { panel(T.resetTitle, T.resetBody, [[T.resetCancel, () => { }, ''], [T.resetConfirm, () => doResetCampaign(), 'main']]); }

// ---------- loadout & campaign setup (deployment points) ----------
const SETUP_ORDER = ['centauro', 'segol', 'heavy', 'laser', 'rocket', 'flak', 'hornet', 'manta'];
let savedMapId = 'oak-classic'; try { savedMapId = getMap(localStorage.getItem('tw-free-map') || 'oak-classic').id; } catch { }
const setup = { mode: 'annihilation', loadout: [], budget: 72, needed: true, resolver: null, mapId: savedMapId };
const costOf = arr => arr.reduce((s, t) => s + TYPES[t].cost, 0);
function activeMapDef() { return getMap(activeLevel ? activeLevel.map : setup.mapId); }
function freeBudgetFor(d) { return Math.round((d.maxGround || 6) * 10 + (d.drones ?? 2) * 7); }
function autoLoadout(budget, maxG = 6, maxA = 2) {
  const L = trimArmy(['segol', 'laser'], maxG, maxA);
  for (let k = 0; k < 32; k++) {
    const usedG = L.filter(t => !TYPES[t].air).length, usedA = L.filter(t => TYPES[t].air).length;
    const fit = SETUP_ORDER.filter(t => costOf(L) + TYPES[t].cost <= budget && (TYPES[t].air ? usedA < maxA : usedG < maxG));
    if (!fit.length) break;
    L.push(fit[Math.random() * fit.length | 0]);
  }
  return L;
}
function renderSetup() {
  const md = activeMapDef(), maxG = md.maxGround || 6, maxA = md.drones ?? 2;
  const sel = $('#mapSelect');
  sel.replaceChildren(...MAPS.map(m => { const o = document.createElement('option'); o.value = m.id; o.textContent = `${mapNameOf(m.id, LANG)} (${m.tw.toFixed(2)}×${m.td.toFixed(2)}m)`; return o; }));
  sel.value = md.id; sel.disabled = !!activeLevel;
  $('#setupCaps').textContent = fmt(T.groundCapFmt, { g: setup.loadout.filter(t => !TYPES[t].air).length, maxG, a: setup.loadout.filter(t => TYPES[t].air).length, maxA }) + (activeLevel ? ` · ${fmt(T.mapLabel, { m: mapNameOf(md.id, LANG) })}` : '');
  $('#setupUnits').replaceChildren(...SETUP_ORDER.map(t => {
    const tp = TYPES[t], n = setup.loadout.filter(q => q === t).length;
    const row = document.createElement('div'); row.className = 'urow';
    row.innerHTML = `<span class="nm">${UNAME[t] || t}</span><span class="pt">${fmt(T.unitPt, { c: tp.cost })}</span><span class="step"><button data-a="-1" aria-label="减少">−</button><b>${n}</b><button data-a="1" aria-label="增加">+</button></span>`;
    row.querySelector('[data-a="-1"]').onclick = () => { const i = setup.loadout.lastIndexOf(t); if (i >= 0) setup.loadout.splice(i, 1); renderSetup(); };
    row.querySelector('[data-a="1"]').onclick = () => {
      const g = setup.loadout.filter(x => !TYPES[x].air).length, a = setup.loadout.filter(x => TYPES[x].air).length;
      if (costOf(setup.loadout) + tp.cost <= setup.budget && (tp.air ? a < maxA : g < maxG)) setup.loadout.push(t);
      renderSetup();
    };
    return row;
  }));
  const used = costOf(setup.loadout), b = $('#budgetVal');
  b.textContent = `${used} / ${setup.budget}`; b.classList.toggle('over', used > setup.budget);
  const gN = setup.loadout.filter(t => !TYPES[t].air).length, aN = setup.loadout.filter(t => TYPES[t].air).length;
  $('#setupGo').disabled = used > setup.budget || setup.loadout.length < 2 || gN > maxG || aN > maxA;
  for (const el of document.querySelectorAll('#setup .mode')) el.classList.toggle('on', el.dataset.mode === setup.mode);
  $('#setupTitle').textContent = activeLevel ? fmt(T.setupTitleLevel, { no: activeLevel.no, name: activeLevel.name }) : T.setupTitle;
  $('#setupDesc').textContent = activeLevel ? fmt(T.setupDescLevel, { brief: activeLevel.brief }) : T.setupDesc;
  $('#setupAuto').textContent = activeLevel ? T.presetBtn : T.setupAuto;
  $('#setupGo').textContent = activeLevel ? T.startLevelBtn : T.setupGo;
}
function openSetup(budget) {
  setup.budget = budget;
  const md = activeMapDef(), maxG = md.maxGround || 6, maxA = md.drones ?? 2;
  setup.loadout = fitLoadout(setup.loadout, budget, maxG, maxA);
  if (setup.loadout.length < 2) setup.loadout = fitLoadout(activeLevel ? activeLevel.preset : autoLoadout(budget, maxG, maxA), budget, maxG, maxA);
  renderSetup(); $('#setup').classList.add('on');
  return new Promise(r => { setup.resolver = r; });
}
$('#mapSelect').onchange = () => {
  if (activeLevel) return;
  setup.mapId = getMap($('#mapSelect').value).id;
  try { localStorage.setItem('tw-free-map', setup.mapId); } catch { }
  const md = getMap(setup.mapId); setup.budget = freeBudgetFor(md);
  setup.loadout = fitLoadout(setup.loadout, setup.budget, md.maxGround || 6, md.drones ?? 2);
  if (setup.loadout.length < 2) setup.loadout = autoLoadout(setup.budget, md.maxGround || 6, md.drones ?? 2);
  renderSetup();
};
$('#setupAuto').onclick = () => { const md = activeMapDef(), maxG = md.maxGround || 6, maxA = md.drones ?? 2; setup.loadout = fitLoadout(activeLevel ? activeLevel.preset : autoLoadout(setup.budget, maxG, maxA), setup.budget, maxG, maxA); renderSetup(); };
for (const el of document.querySelectorAll('#setup .mode')) el.onclick = () => { setup.mode = el.dataset.mode; renderSetup(); };
$('#setupGo').onclick = () => { $('#setup').classList.remove('on'); setup.resolver?.(); setup.resolver = null; };

async function deploy() {
  const mySeq = ++homeSeq;
  toast(T.build, 'build'); while (ar && !ar.frame) await nap(16);
  let mapDef = activeLevel ? getMap(activeLevel.map) : getMap(setup.mapId);
  if (!demoMode && ar?.virtual && ar.mapId !== mapDef.id) surface = await ensureDemoMap(mapDef.id);
  let p = plan(surface);
  if (p.area < 26) { toast(null, 'build'); panel(T.small, T.smallT, [[T.rescan, () => scan().catch(failed), 'main'], [T.virtual, () => virtual(true)]]); return; }
  let drones = mapDef.drones ?? (p.count > 3 ? 2 : 1);
  const eff = activeLevel ? effectiveRules(activeLevel, run) : null;
  let levelRules = eff ? { ...eff.rules } : null;
  if (levelRules && mapDef.holdPoint) levelRules.holdPoint = [mapDef.holdPoint[0] / p.size, mapDef.holdPoint[1] / p.size];
  const budget = activeLevel ? eff.budget : freeBudgetFor(mapDef);
  if (!demoMode && setup.needed && !TEST?.skipSetup && window.twHero?.consumeSkipSetup?.()) setup.needed = false;
  if (!demoMode && setup.needed && !TEST?.skipSetup) {
    setup.budget = budget; await openSetup(budget); if (mySeq !== homeSeq) return; setup.needed = false; paused = false;
    if (activeLevel && levelEntrySnap) levelEntrySnap.loadout = setup.loadout.slice();
    if (!activeLevel && ar?.virtual && ar.mapId !== getMap(setup.mapId).id) {
      surface = await ensureDemoMap(setup.mapId); mapDef = getMap(setup.mapId); p = plan(surface);
      drones = mapDef.drones ?? (p.count > 3 ? 2 : 1);
      if (mapDef.holdPoint && levelRules) levelRules.holdPoint = [mapDef.holdPoint[0] / p.size, mapDef.holdPoint[1] / p.size];
    }
  }
  toast(null, 'build');
  const maxG = ar?.virtual ? (mapDef.maxGround || TANKS) : p.count, spawnCount = maxG;
  if (ar.virtual) { game.world.scene.environment = ar.env; game.world.envReal = true; } game.setSurface(surface, p.size); game.world.setCamera(ar.frame, game.toLocal, 1 / p.size); grid = 1; gridT = 0; const seed = TEST?.seed ?? (Math.random() * 1e9 | 0), c = game.cam.position; const ask = { surface, size: p.size, count: spawnCount, drones, seed, viewer: [c.x, c.z] };
  let f = { army: undefined, hp: [1, 1] };
  if (!demoMode && !TEST?.fast) {
    if (activeLevel) {
      f.army = [trimArmy(setup.loadout, maxG, drones), trimArmy(enemyArmy(activeLevel), maxG, drones)];
    } else {
      const ai = balanceArmy(rng(seed ^ 0x9e3779b9), costOf(setup.loadout), maxG, drones);
      f.army = [trimArmy(setup.loadout, maxG, drones), ai];
    }
  }
  const [done] = await Promise.all([f, warmed === !!ar.virtual || TEST && !TEST.warm ? 0 : (warmed = !!ar.virtual, game.warm())]); if (!TEST) await nap(500); if (mySeq !== homeSeq) return;
  toast(null, 'build'); game.start({ seed, count: spawnCount, drones, army: done.army, hp: done.hp, human: TEST?.auto || demoMode ? -1 : 0, mode: demoMode ? 'annihilation' : (activeLevel ? activeLevel.mode : setup.mode), prep: demoMode ? 0 : activeLevel?.prep ?? 5, rules: demoMode || !activeLevel ? null : levelRules });
  shown = ''; objKey = ''; hudTactical._t = -1; paused = false; show(demoMode ? 'home' : 'fight'); hudTactical(); if (ar.virtual) { ar.drift = demoMode; frameArmies(); }
  window.twHero?.onDeployed?.({ surface, size: p.size });
}
let surface = null, warmed = null, demoMode = false;

function finishLevel(B, e) {
  const win = e.winner === 0;
  const stats = { win, time: Math.max(0, e.t - B.fightStart), survivors: B.alive(0).length,
    ownHqRatio: B.hq?.[0] ? Math.max(0, B.hq[0].hp / B.hq[0].max) : 1, used: levelStats?.used || {} };
  const r = rateLevel(activeLevel, stats);
  if (win) progress = recordClear(activeLevel, r.stars, stats);
  const newReward = win && !run.rewarded[activeLevel.id];
  if (newReward) { run.rewarded[activeLevel.id] = true; run.pendingReward = makeReward(activeLevel.id); saveRun(run); }
  $('#lvResult').classList.add('on');
  $('#lvResult .stars').textContent = starsText(win ? r.stars : 0);
  $('#lvResult .goals').replaceChildren(...activeLevel.stars.map((s, i) => {
    const d = document.createElement('div'); d.textContent = `${win && r.done[i] ? '★' : '☆'} ${s.label}`; return d;
  }));
  $('#result h2').textContent = win ? T.win : T.lose; $('#result').dataset.win = e.winner;
  const baseTxt = e.timeout ? T.evTimeout : e.reason === 'hq' ? `${win ? T.evHqKillWin : T.evHqLoss} · ${Math.round(stats.time)}${T.secUnit}` : fmt(T.resLine, { n: stats.survivors, left: T.left, t: Math.round(stats.time) });
  $('#result p').textContent = baseTxt + (win && !newReward ? ` · ${T.perkAlreadyClaimed}` : '');
  const idx = LEVELS.indexOf(activeLevel), next = LEVELS[idx + 1];
  $('#again').hidden = $('#resultSetup').hidden = $('#home').hidden = true;
  $('#lvRetry').hidden = $('#lvToList').hidden = false;
  $('#lvNext').hidden = !(win && next); $('#lvNext').dataset.next = next?.id || ''; $('#lvNext').textContent = T.nextWithLoadout;
  show('over'); audio.quiet();
  if (newReward && run.pendingReward) openDraft();
}
function onEvent(k, e) {
  if (window.twHero?.active) {
    if (k === 'skill' && e?.team === 0 && levelStats) levelStats.used[e.id] = (levelStats.used[e.id] || 0) + 1;
    window.twHero.onEvent?.(k, e);
    if (k === 'over' && window.twHero.context === 'campaign') { const B = game.battle; window.twHero.detachToResult?.(); finishLevel(B, e); }
    return;
  }
  if (k === 'start') { toast(T.evStart, 'msg', 1500); hudTactical(); }
  if (k === 'hqdown' && e.hq) toast(e.hq.team === 1 ? T.evHqDownFoe : T.evHqDownOwn, 'msg', 2600);
  if (k === 'over') { if (demoMode) { deploy(); return; } const B = game.battle;
    if (activeLevel) { finishLevel(B, e); return; }
    const w = e.winner === 0 ? T.win : e.winner === 1 ? T.lose : T.draw, n = B.alive(0).length, rsn = B.over?.reason || B.mode;
    const reason = rsn === 'hold' ? T.reasonHold : rsn === 'hq' ? T.reasonHq : '';
    $('#lvResult').classList.remove('on'); $('#again').hidden = $('#resultSetup').hidden = $('#home').hidden = false;
    $('#lvNext').hidden = $('#lvRetry').hidden = $('#lvToList').hidden = true;
    $('#result h2').textContent = w; $('#result').dataset.win = e.winner;
    $('#result p').textContent = rsn === 'hq' ? `${e.winner === 0 ? T.evHqKillWin : T.evHqLoss} · ${Math.round(B.over.t - B.fightStart)}${T.secUnit}` : `${n} ${T.left} ${reason}`; show('over'); audio.quiet(); }
  if (k === 'skill' && e.team === 0) {
    if (levelStats) levelStats.used[e.id] = (levelStats.used[e.id] || 0) + 1;
    if (SKILL_MSG[e.id]) toast(SKILL_MSG[e.id], 'msg', 1800);
    hudTactical();
  }
  if (k === 'activation' && e.team === 0) toast(fmt(T.actSwap, { g: e.group ? 'B' : 'A' }), 'msg', 2200);
  if (k === 'command' && e.kind === 'disperse') toast(T.evDisperse, 'msg', 1800);
  if (k === 'command' && e.kind === 'focus') toast(T.evFocus, 'msg', 1800);
}

// ---------- sessions ----------
let sessionId = 0; async function stopAr() { sessionId++; found = scanEnd = null; clearTimeout(hereT); $('#place').hidden = true; if (ar) { ar.onFrame = () => { }; try { await ar.stop(); } catch { } ar = null; } }
async function virtual(play) {
  const mySeq = ++homeSeq;
  if (play) audio.unlock(); $('#panel').classList.remove('on');
  if (!ar?.virtual) {
    await stopAr(); toast(T.load, 'load'); const { createDemo } = await import('./demo.js');
    const demoObj = await createDemo({ renderer, base: BASE, mapId: setup.mapId }); if (mySeq !== homeSeq) return; ar = demoObj; ar.onFrame = tick; resize(); await ar.start(TEST?.stepped ? { stepped: true } : {}); if (mySeq !== homeSeq) return; surface = await ar.finishScan(); if (mySeq !== homeSeq) return; toast(null, 'load');
  }
  if (mySeq !== homeSeq) return; demoMode = !play; audio.hush = demoMode; audio.quiet(); ar.recenter(); if (play) { setup.needed = true; show('wait'); } await deploy();
}
// On claude.ai the page has to ask for the camera and the gyroscope once; allowing them reloads the page, so the next tap starts the game.
let perm = null; const permReady = window.claude?.use ? window.claude.use('permissions').then(p => { perm = p; }, () => { }) : null, MARK = 'tw-allowed';
async function allowed() {
  if (!permReady) return true; await Promise.race([permReady, nap(2500)]); if (!perm) return true; const st = async k => { try { return await perm.state(k); } catch { return 'prompt'; } }, a = await st('camera'), b = await st('motion');
  if (a === 'unavailable' || b === 'unavailable') throw Object.assign(new Error('unavailable'), { code: 'unsupported' }); if (a === 'granted' && b === 'granted') return true;
  try { sessionStorage.setItem(MARK, '1'); } catch { } await perm.request(['camera', 'motion']); await nap(1200); return true;
}
async function camera() {
  let motion = null; try { motion = window.DeviceMotionEvent?.requestPermission?.(); motion?.catch?.(() => { }); } catch { }          // Safari only asks right inside the tap
  audio.unlock(); demoMode = false; audio.hush = false; const S = TEST?.src; await stopAr(); game.clear?.(); game.toLocal = null; show('wait'); toast(T.camera, 'cam');
  try {
    if (!S) { await allowed(); if (motion && await motion.catch(() => 'denied') !== 'granted') throw Object.assign(new Error('motion'), { code: 'motion-denied' }); }
    const gl = renderer.getContext(); if (S) { const { createReplay } = await import('./replay.js'); ar = await createReplay({ canvas, gl, src: S }); } else { const { createAR } = await import('./ar.js'); ar = await createAR({ canvas, gl, base: BASE, motion, anyDevice: !!TEST?.any, onStatus: s => onStatus(s) }); }
    ar.onFrame = tick; resize(); await ar.start(TEST?.stepped ? { stepped: true } : {}); toast(null, 'cam'); await scan();
  } catch (e) { await failed(e); }
}
let modelK = 1;
function onStatus(s) { if (state === 'find' && s.state === 'table') found?.(); if (s.state === 'find' && state === 'find') toast(s.hint === 'look-down' ? T.down : T.find, 'find'); if (s.state === 'model') { modelK = s.stage === 'download' ? s.loaded / s.total : 1; if (state === 'wait' && toastK === 'build') toast(building(), 'build'); } if (s.state === 'error') console.warn('ar', s); }
const building = () => modelK < .99 ? `${T.build} ${Math.round(modelK * 100)}%` : T.build; let found = null, scanEnd = null, hereT = 0;
const failed = async e => { console.warn('camera', e?.code, e?.message); for (const k of ['cam', 'find', 'scan', 'build']) toast(null, k); const c = e?.code || e?.name; await stopAr(); const V = [T.virtual, () => virtual(true)]; c === 'camera-denied' || c === 'motion-denied' ? panel(T.denied, T.deniedT, [[T.retry, camera, 'main'], V]) : c === 'unsupported' ? panel(T.nosup, T.nosupT, [[T.copy, copyLink, 'main'], V]) : panel(T.fail, String(e?.message || '').slice(0, 140), [[T.retry, camera, 'main'], V]); };
async function scan() {
  const id = ++sessionId, mine = () => id === sessionId; game.clear(); if (game.world.table) game.world.table.visible = false;
  if (!ar.table?.found) { show('find'); toast(T.find, 'find'); hereT = setTimeout(() => { if (mine() && state === 'find') $('#place').hidden = false; }, 6000); await new Promise(r => { found = r; const t = setInterval(() => { if (!mine() || ar?.table?.found) { clearInterval(t); r(); } }, 200); }); if (!mine()) return; found = null; clearTimeout(hereT); $('#place').hidden = true; }
  toast(null, 'find'); show('scan'); const ring = $('#ring'), btn = $('#scanDone'); let k = 0; btn.disabled = true;
  await new Promise(res => { scanEnd = res; if (TEST?.stepped) { (async () => { for (let i = 0; i < (ar.frames || 0); i += 28) { await ar.step(i); game.world.probe(ar.frame); } res(); })(); return; } ar.startScan(p => { if (!mine() || state !== 'scan') return; k = p.progress; ring.style.setProperty('--k', k); btn.disabled = k < .45; toast(p.hint === 'look-down' ? T.down : p.hint === 'slower' ? T.slower : k < .45 ? T.move : k < .98 ? T.more : T.ready, 'scan'); if (k >= 1) setTimeout(res, 500); }); });
  if (!mine()) return; scanEnd = null; toast(null, 'scan'); show('wait'); toast(building(), 'build'); await nap(30); const S = await ar.finishScan(); if (!mine()) return;
  if (S.stats?.flat) {                                        // never pretend that the table is empty
    toast(null, 'build'); const w = S.stats.why || '', few = /few pictures/.test(w), old = /no WebGPU/.test(w), wZh = w === 'no depth model' ? '没有可用的深度模型' : w === 'few pictures' ? '画面太少' : w === 'no WebGPU' ? '不支持 WebGPU' : w;
    const again = await new Promise(r => panel(T.bare, few ? T.bareFew : old ? T.bareOld : `${T.bareT} (${wZh.slice(0, 160)})`, old ? [[T.bareGo, () => r(false), 'main'], [T.virtual, () => virtual(true)]] : [[T.rescan, () => r(true), 'main'], [T.bareGo, () => r(false)]])); if (!mine()) return; if (again) return scan();
  }
  surface = S; await deploy();
}

// ---------- touch ----------
const P = new Map(); let mode = null, start = null, lasso = $('#lasso'), aiming = false, pinch = 0, lastTap = { t: 0 };
const at = e => [e.clientX / W, e.clientY / H]; const me = () => game.battle?.units.filter(u => u.alive && u.team === 0) || [];
canvas.addEventListener('pointerdown', e => {
  const isMouse = e.pointerType === 'mouse';
  if (isMouse && (e.button === 2 || e.button === 1)) {
    if (ar?.virtual) {
      e.preventDefault(); try { canvas.setPointerCapture?.(e.pointerId); } catch { }
      P.clear(); P.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, b: e.button }); mode = 'rpan'; lasso.classList.remove('on'); return;
    }
    if (e.button === 2 && aiming) { P.clear(); mode = null; lasso.classList.remove('on'); aim(false); } return;   // non-virtual: right click cancels aiming
  }
  if (isMouse && e.button !== 0) return;
  if (aiming && !isMouse && P.size >= 1) { P.clear(); mode = 'cancel'; lasso.classList.remove('on'); aim(false); return; }        // touch: second contact cancels aiming
  try { canvas.setPointerCapture?.(e.pointerId); } catch { } P.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() });
  if (P.size === 2) { mode = 'pinch'; lasso.classList.remove('on'); const [a, b] = [...P.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); return; }
  mode = null; start = [e.clientX, e.clientY];
  if (aiming && BY_ID[aimSkill]?.aim === 'line') { const q = game.pickTable(...at(e)); if (q) { mode = 'aim'; aim0 = q; setAim(q, q); } }
});
let aim0 = null, aimed = null; function setAim(a, b) { let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz); if (l < .5) { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(game.cam.quaternion), m = Math.hypot(f.x, f.z) || 1; dx = f.x / m; dz = f.z / m; aimed = { x: a[0], z: a[1], dx, dz }; } else aimed = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, dx: dx / l, dz: dz / l }; game.setAim(aimed); }
canvas.addEventListener('pointermove', e => {
  const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; const far = Math.hypot(p.x - p.x0, p.y - p.y0) > 11;
  if (mode === 'rpan') { if (ar?.virtual) ar.pan(dx / W * 1.8, dy / H * 1.8); return; }
  if (mode === 'pinch') { if (!ar?.virtual) return; const [a, b] = [...P.values()]; if (!b) return; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) ar.zoom(pinch / d); pinch = d; ar.pan(dx / W / 2, dy / H / 2); return; }
  if (mode === 'aim') { const q = game.pickTable(...at(e)); if (q) setAim(aim0, q); return; }
  if (aiming && BY_ID[aimSkill]?.aim === 'point') { const q = game.pickTable(...at(e)); const sr = aimSkill === 'smoke' ? Math.min(3.2, 2.35 + (game.battle?.rules?.skillFx?.smokeRadius || 0)) : RADIUS[aimSkill]; if (q) game.setAim({ kind: 'circle', x: q[0], z: q[1], r: sr || 2, color: COLOR[aimSkill] || '#5bb8ff' }); return; }
  if (!far && !mode) return;
  if (ar?.virtual) { mode = 'orbit'; ar.turn(dx / W, dy / H); return; } if (state !== 'fight') return; mode = 'lasso'; const cx = (p.x0 + p.x) / 2, cy = (p.y0 + p.y) / 2, r = Math.hypot(p.x - p.x0, p.y - p.y0) / 2; lasso.style.cssText = `left:${cx - r}px;top:${cy - r}px;width:${2 * r}px;height:${2 * r}px`; lasso.classList.add('on'); pick(cx, cy, r);
});
function pick(cx, cy, r) { game.sel.clear(); for (const u of me()) { if (selGroup !== 'all' && u.group !== selGroup) continue; const s = game.screen(u, W, H); if (s && Math.hypot(s[0] - cx, s[1] - cy) < r + 10) game.sel.add(u.id); } }
const lift = e => { const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId); if (mode === 'rpan') { const shortRight = e.type === 'pointerup' && (p.b ?? 2) === 2 && Math.hypot(p.x - p.x0, p.y - p.y0) < 6; if (!P.size) mode = null; if (shortRight && aiming) { P.clear(); lasso.classList.remove('on'); aim(false); } return; } if (mode === 'pinch') { if (!P.size) mode = null; return; } lasso.classList.remove('on'); if (mode === 'aim') { if (e.type === 'pointerup' && aimed) castSkill(aimSkill, aimed); aim(false); mode = null; return; } if (!mode && e.type === 'pointerup' && state === 'fight') tap(p.x, p.y); mode = null; };
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift); canvas.addEventListener('wheel', e => { if (ar?.virtual) { e.preventDefault(); ar.zoom(Math.exp(e.deltaY * .0012)); } }, { passive: false }); for (const n of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick']) addEventListener(n, e => e.preventDefault(), { passive: false });
function tap(x, y) {
  const G = game, B = G.battle; if (!B) return;
  if (aiming) {
    const kind = BY_ID[aimSkill]?.aim;
    if (kind === 'point') { const q = G.pickTable(x / W, y / H); if (q) castSkill(aimSkill, { x: q[0], z: q[1] }); else toast(T.tapTable, 'msg', 1500); return; }
    if (kind === 'enemy') { const e = G.pickUnit(x, y, W, H, 46, 1); if (e) castSkill(aimSkill, { target: e }); else toast(T.pickEnemy, 'msg', 1500); return; }
    if (kind === 'ally') { const a = G.pickUnit(x, y, W, H, 46, 0); if (a) castSkill(aimSkill, { target: a }); else toast(T.pickAlly, 'msg', 1500); return; }
    aim(false); return;
  }
  if (B.phase === 'prep') { toast(T.prepTapHint, 'msg', 1800); return; }
  const sel = [...G.sel], mine = G.pickUnit(x, y, W, H, 34, 0), foe = sel.length ? G.pickUnit(x, y, W, H, 36, 1) : null, now = performance.now();
  if (foe && !mine) {
    if (sel.length === 1) B.orderFocus(sel, foe); else B.orderAttack(sel, foe);
    G.ping?.(foe.x, foe.z, 1); toast(sel.length === 1 ? T.focusOne : T.focusMulti, 'msg', 1500); return;
  }
  if (mine) { if (lastTap.u === mine && now - lastTap.t < 420) { G.sel.clear(); for (const u of me()) if (u.type === mine.type && (selGroup === 'all' || u.group === selGroup)) G.sel.add(u.id); } else if (G.sel.size === 1 && G.sel.has(mine.id)) G.sel.clear(); else { G.sel.clear(); G.sel.add(mine.id); } lastTap = { u: mine, t: now }; toast(null, 'hint'); return; }
  if (!sel.length) return; const q = G.pickTable(x / W, y / H); if (q) { B.orderMove(sel, q[0], q[1], B.stance[0] === 'spread' ? 'spread' : 'wedged'); G.ping?.(q[0], q[1], 0); }
}
function aim(on) {
  aimSkill = on || null; aiming = !!on;
  for (const [id, b] of Object.entries(SKILL_BTNS)) b.classList.toggle('live', id === aimSkill);
  if (!on) { game.setAim(null); toast(null, 'aim'); } else toast((SKILL_HINT[aimSkill] || T.aim) + ' · ' + T.aimCancelHint, 'aim');
}
$('#strike').onclick = () => pickSkill('airstrike');
$('#all').onclick = () => { const L = me().filter(u => selGroup === 'all' || u.group === selGroup); if (game.sel.size === L.length && L.length) game.sel.clear(); else for (const u of L) game.sel.add(u.id); };
// group / activation / stance controls
for (const [id, g] of [['#grpAll', 'all'], ['#grpA', 0], ['#grpB', 1]]) $(id).onclick = () => { selGroup = g; hudTactical(); };
$('#actMode').onclick = () => { const B = game?.battle; if (!B) return; if (B.activation[0] === 'alternate') B.setActivation(0, 'simultaneous'); else { B.setActivation(0, 'alternate', 0); toast(T.altOn, 'msg', 2600); } hudTactical(); };
for (const [id, st] of [['#stAssault', 'assault'], ['#stHold', 'hold'], ['#stSpread', 'spread'], ['#stWatch', 'overwatch']]) $(id).onclick = () => { const B = game?.battle; if (!B) return; B.setStance(0, st, selGroup === 'all' ? null : selGroup); toast(T['stance_' + st], 'msg', 1800); hudTactical(); };
const selOne = () => { const B = game?.battle, s = [...game.sel]; return s.length === 1 ? B?.units.find(u => u.id === s[0] && u.alive && u.team === 0) : null; };
$('#ucHold').onclick = () => { const B = game?.battle, u = selOne(); if (B && u) B.orderHold([u.id]); hudTactical(); };
$('#ucDisperse').onclick = () => { const B = game?.battle, u = selOne(); if (B && u) B.orderDisperse([u.id]); };
$('#ucCancel').onclick = () => { const B = game?.battle, u = selOne(); if (B && u) B.cancelOrder([u.id]); hudTactical(); };
$('#play').onclick = () => (window.TW_MP && window.tw?.mp?.openLobby ? window.tw.mp.openLobby() : camera()); $('#virtual').onclick = () => virtual(true); $('#scanDone').onclick = () => scanEnd?.(); $('#again').onclick = () => { show('wait'); deploy(); }; $('#home').onclick = goHome;
$('#pause').onclick = () => { paused = true; audio.quiet(); $('#restart').textContent = activeLevel ? T.lvResetOne : T.restart; $('#sheet').classList.add('on'); $('#rescan').hidden = !!ar?.virtual; $('#sheetLevels').hidden = !activeLevel; }; const closeSheet = () => { paused = false; $('#sheet').classList.remove('on'); }; $('#resume').onclick = closeSheet; $('#sheet .shade').onclick = closeSheet; $('#rescan').onclick = () => { closeSheet(); scan().catch(failed); }; $('#restart').onclick = () => { if (activeLevel) { closeSheet(); resetCurrentLevel(); } else { closeSheet(); show('wait'); deploy(); } }; $('#leave').onclick = () => { closeSheet(); goHome(); };
const reopenSetup = () => { $('#sheet').classList.remove('on'); paused = true; setup.needed = true; show('wait'); deploy(); };
$('#setupBtn').onclick = reopenSetup; $('#resultSetup').onclick = reopenSetup;
$('#mute').onclick = () => { muted = !muted; audio.mute(muted); $('#mute span').textContent = muted ? T.off : T.on; }; $('#mute span').textContent = T.on; for (const b of document.querySelectorAll('#sizes button')) b.onclick = () => { sizeK = +b.dataset.k; for (const q of document.querySelectorAll('#sizes button')) q.setAttribute('aria-pressed', q === b); closeSheet(); show('wait'); deploy(); };
$('#credits').onclick = () => $('#about').classList.add('on'); $('#aboutClose').onclick = () => $('#about').classList.remove('on'); $('#about .shade').onclick = () => $('#about').classList.remove('on');
$('#back').onclick = () => { for (const k of ['find', 'scan', 'hint']) toast(null, k); goHome(); }; $('#back').setAttribute('aria-label', T.back); $('#place').onclick = () => { if (!ar?.placeTable?.()) toast(T.down, 'find'); };
// full screen: a button wherever the browser can do it (no browser on an iPhone can)
const root = document.documentElement, isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement), canFull = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(root.requestFullscreen || root.webkitRequestFullscreen);
function fullMark() { const on = isFull(); $('#full').classList.toggle('on', on); $('#full').setAttribute('aria-label', on ? T.unfull : T.full); resize(); setTimeout(resize, 300); }
if (canFull) { $('#full').hidden = false; document.body.classList.add('canfull'); fullMark(); for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, fullMark); }
$('#full').onclick = async () => { try { if (isFull()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); else await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen()); } catch (e) { console.warn('full screen', e?.message); toast(T.nofull, 'msg', 2500); } };
async function goHome() { window.twHero?.exit?.(true); audio.quiet(); aim(false); game.sel.clear(); activeLevel = null; levelStats = null; show('home'); await virtual(false); }
// campaign branch bindings
$('#levelEntry').onclick = goLevels; $('#lvBack').onclick = goHome;
$('#lvClose').onclick = () => $('#levelBrief').classList.remove('on'); $('#levelBrief .shade').onclick = () => $('#levelBrief').classList.remove('on');
$('#lvStart').onclick = () => briefLevel && startLevel(briefLevel);
$('#lvToList').onclick = goLevels; $('#sheetLevels').onclick = goLevels;
$('#lvRetry').onclick = () => resetCurrentLevel();
$('#lvNext').onclick = async () => {
  const next = BY_LEVEL_ID[$('#lvNext').dataset.next]; if (!next) return;
  activeLevel = next; levelStats = { used: {} }; levelEntrySnap = { levelId: next.id, run: clone(run), loadout: null };
  setup.mode = next.mode; setup.needed = true; setup.budget = effectiveRules(next, run).budget;
  const md = getMap(next.map), maxG = md.maxGround || 6, maxA = md.drones ?? 2;
  setup.loadout = fitLoadout(setup.loadout, setup.budget, maxG, maxA);
  if (setup.loadout.length < 2) setup.loadout = fitLoadout(next.preset, setup.budget, maxG, maxA);
  $('#perkDraft').classList.remove('on'); draftState = null;
  show('wait'); await ensureDemoMap(next.map); await deploy();
};
$('#lvReset').onclick = () => confirmResetCampaign();
$('#runDetail').onclick = () => { const lines = runSummaryLines(run, LANG, 24); panel(T.runPerkDetail, lines.length ? lines.join('\n') : T.runBarEmpty, [[T.close, () => { }, 'main']]); };
$('#lvClaim').onclick = () => { openDraft(); };
$('#perkReroll').onclick = () => rerollDraft();
$('#perkLater').onclick = () => { $('#perkDraft').classList.remove('on'); };
// ---------- field manual: skills & tank specs ----------
let codexTab = 'skills';
const CODEX_AIM = { line: 'codexAim_line', point: 'codexAim_point', enemy: 'codexAim_enemy', ally: 'codexAim_ally' };
function codexWeapon(g, isAlt = false) {
  if (!g) return '';
  const label = `${T[isAlt ? 'codexAlt' : 'codexGun']}${LANG === 'zh' ? '：' : ': '}${T['codexKind_' + g.kind] || g.kind}`;
  const parts = [];
  if (g.dmg != null) parts.push(`${T.codexDmg} ${g.dmg}`);
  if (g.dps != null) parts.push(`${T.codexDps} ${g.dps}`);
  if (g.n > 1) parts.push(`${T.codexSalvo} ×${g.n}`);
  if (g.reload != null) parts.push(`${T.codexReload} ${g.reload}s`);
  if (g.splash) parts.push(`${T.codexSplash} ${g.splash}`);
  if (g.air) parts.push(`${T.codexAir} ×${g.air}`);
  return `<div class="cWeapon">${label}${parts.length ? ' · ' + parts.join(' · ') : ''}</div>`;
}
function renderCodex() {
  const box = $('#codexList'); if (!box) return;
  for (const b of document.querySelectorAll('#codex .cTabs .chip')) b.classList.toggle('on', b.dataset.tab === codexTab);
  if (codexTab === 'skills') {
    const B = game?.battle;
    box.innerHTML = SKILLS.map(s => {
      const left = B?.charges?.[0]?.[s.id] ?? SKILL_CHARGES[s.id];
      const cap = CHARGE_MAX[s.id] ?? SKILL_CHARGES[s.id];
      return `<div class="cItem"><div class="cTop"><span class="cKey">${s.key || ''}</span><span class="cName">${s.name}</span><span class="cBadge">${T.codexCharges} ×${left} · ${T.codexCap} ${cap}</span></div>`
        + `<div class="cDesc">${s.clue || ''}</div>`
        + `<div class="cStats">${T[CODEX_AIM[s.aim]] || s.aim} · ${T.codexKey} ${s.key || '-'}</div></div>`;
    }).join('');
  } else {
    box.innerHTML = Object.entries(TYPES).map(([id, u]) => {
      const tag = u.air ? T.codexAirborne : (u.gun?.air ? T.codexAntiAir : '');
      const arm = u.arm ? `${T.codexArmor} ${u.arm.map(v => v.toFixed(2) + '×').join(' / ')}` : '';
      return `<div class="cItem"><div class="cTop"><span class="cName">${UNAME[id] || u.name || id}</span><span class="cBadge">${T.codexCost} ${u.cost}${tag ? ' · ' + tag : ''}</span></div>`
        + `<div class="cStats">${T.codexHp} ${u.hp} · ${T.codexSpeed} ${u.speed} · ${T.codexRange} ${u.range[0]}–${u.range[1]}</div>`
        + (arm ? `<div class="cStats">${arm}</div>` : '')
        + codexWeapon(u.gun) + codexWeapon(u.alt, true) + '</div>';
    }).join('');
  }
}
const openCodex = tab => { if (tab) codexTab = tab; $('#codex').classList.add('on'); renderCodex(); };
$('#codexEntry').onclick = () => openCodex();
$('#codexClose').onclick = () => $('#codex').classList.remove('on');
$('#codex .shade').onclick = () => $('#codex').classList.remove('on');
for (const b of document.querySelectorAll('#codex .cTabs .chip')) b.onclick = () => { codexTab = b.dataset.tab; renderCodex(); };
speak();
canvas.addEventListener('webglcontextlost', () => panel(T.gone, '', [[T.retry, () => location.reload(), 'main']]));   // the phone took the graphics away: pictures are not kept twice, so start again
document.addEventListener('visibilitychange', () => { if (document.hidden) { audio.quiet(); ar?.pause?.(); } else { last = performance.now(); ar?.resume?.(); audio.ctx?.resume?.(); } });

// ---------- start ----------
(async () => {
  try {
    resize(); const bar = $('#bar'); const [m, f] = await Promise.all([loadModels(BASE + 'models/', renderer, k => bar.style.setProperty('--k', k * .9)), loadFx(BASE + 'fx/')]); lib = m; fxData = f; game = new Game({ renderer, lib, fxData, audio, onEvent }); resize(); bar.style.setProperty('--k', 1);
    window.tw = { get game() { return game; }, plan, goHome, get demoMode() { return demoMode; }, finishLevelSafe: (B, e) => { if (activeLevel) finishLevel(B || game.battle, e); }, cancelPendingFlow: () => { homeSeq++; }, beginFreeMode: () => { homeSeq++; activeLevel = null; levelStats = null; demoMode = false; setup.needed = false; paused = false; }, get ar() { return ar; }, get state() { return state; }, show, resize, tick, toast, hudTactical, stopAr, tap, pickSkill, setAr: v => { ar = v; }, setSurface: (v, tank) => { surface = v; if (tank) game.setSurface(v, tank); }, setDemoMode: v => { demoMode = v; }, setPaused: v => { paused = v; }, get base() { return BASE; }, camera, virtual, deploy, renderer, audio, THREE, tap, setup, LEVELS, MAPS, goLevels, startLevel, renderLevels, switchLanguage, setLang: l => { setLang(l); speak(); }, getLang: () => LANG, get activeLevel() { return activeLevel; }, get levelStats() { return levelStats; }, get surface() { return surface; }, get run() { return run; }, get draft() { return draftState; }, get levelEntrySnap() { return levelEntrySnap; }, resetLevel: resetCurrentLevel, resetCampaign: doResetCampaign, confirmResetCampaign, openDraft, pickDraftCard, rerollDraft, ensureDemoMap, openCodex, renderCodex };
    if (!window.TW_MP) import('./hero.js').then(m => m.initHero?.()).catch(e => console.warn('hero mode unavailable', e));
    if (TEST) { show('home'); window.twReady = true; return; } demoMode = true; await virtual(false); show('home'); if (TOUCH) setTimeout(() => import('./ar.js').then(m => m.preload({ base: BASE, model: false })).catch(e => console.warn('preload', e?.message)), 1500); try { if (sessionStorage.getItem(MARK)) { sessionStorage.removeItem(MARK); toast(T.allowed, 'msg', 6000); } } catch { }
  } catch (e) { console.error(e); panel(T.fail, String(e?.message || e).slice(0, 200), [[T.retry, () => location.reload(), 'main']]); }
})();
