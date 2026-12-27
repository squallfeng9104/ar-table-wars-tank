// Screens, camera session, touch control. The fight itself lives in game.js.
import * as THREE from 'three';
import { Game } from './game.js';
import { Field } from './field.js';
import { fairAsync } from './fair.js'; import { TANKS } from './battle.js';
import { loadModels, TEAM } from './models.js';
import { loadFx } from './fx.js';
import { Audio3 } from './audio.js';

const $ = s => document.querySelector(s), clamp = (v, a, b) => v < a ? a : v > b ? b : v, nap = ms => new Promise(r => setTimeout(r, ms));
const RU = /^(ru|uk|be|kk)/.test((navigator.language || 'en').toLowerCase());
const TEXTS = [{
  play: 'Играть на моём столе', virtual: 'Играть без камеры', here1: 'Играть', sub: 'Ваши синие танки против красных. Уничтожьте всех красных, чтобы победить.', qr: 'Чтобы играть на своём столе, наведите сюда камеру телефона.', you: 'Вы', foes: 'Враг', copy: 'Скопировать ссылку', copied: 'Скопировано',
  load: 'Загрузка', credits: 'Авторы', camera: 'Включаю камеру', find: 'Наведите камеру на стол', move: 'Медленно ведите телефон вокруг стола', more: 'Ещё немного, покажите стол с другой стороны', ready: 'Стол готов', down: 'Наклоните телефон вниз, на стол', slower: 'Чуть медленнее', done: 'Начать бой', build: 'Собираю поле боя',
  hint: 'Коснитесь танка, затем стола', hintAR: 'Обведите танки пальцем, затем коснитесь стола', aim: 'Проведите по столу линию удара', all: 'Все', strike: 'Авиаудар', win: 'Победа', lose: 'Поражение', draw: 'Ничья', again: 'Ещё бой', rescan: 'Сканировать заново', resume: 'Продолжить', sound: 'Звук', size: 'Размер танков', s: 'S', m: 'M', l: 'L', exit: 'Выйти', left: 'уцелело', lost: 'Потерял стол. Покажите его ещё раз', close: 'Закрыть', on: 'вкл', off: 'выкл', full: 'На весь экран', unfull: 'Выйти из полного экрана', nofull: 'Здесь на весь экран не развернуть', restart: 'Начать заново',
  allowed: 'Доступ есть. Нажмите «Играть на моём столе»', denied: 'Нет доступа к камере', deniedT: 'Разрешите камеру и движение для этой страницы и нажмите ещё раз.', nosup: 'Здесь камера недоступна', nosupT: 'Скопируйте ссылку, откройте Safari и вставьте её в адресную строку. Внутри этого приложения камера не работает.', fail: 'Камера не запустилась', gone: 'Телефон остановил графику', retry: 'Повторить', here: 'Играть здесь', back: 'Назад', small: 'Стол маловат', smallT: 'Освободите место или покажите стол целиком.', bare: 'Предметы не распознаны', bareT: 'Не удалось рассчитать форму предметов на столе.', bareFew: 'Мало кадров. Медленно обведите телефон вокруг стола, с разных сторон.', bareOld: 'Этот браузер не умеет считать форму предметов. На iPhone нужна iOS 26 или новее.', bareGo: 'Играть на пустом столе',
}, {
  play: '在我的餐桌上开战', virtual: '不开启摄像头游玩', here1: '开始游戏', sub: '你的蓝色坦克对抗红色敌军。消灭所有红色坦克即可获胜。', qr: '想在自己的餐桌上开战？用手机摄像头对准这里。', you: '我方', foes: '敌方', copy: '复制链接', copied: '已复制',
  load: '加载中', credits: '制作信息', camera: '正在开启摄像头', find: '将摄像头对准桌面', move: '缓慢移动手机，环绕桌面', more: '再多展示一点，绕到桌面的另一侧', ready: '桌面已就绪', down: '将手机向下倾斜，对准桌面', slower: '再慢一点', done: '开始战斗', build: '正在构建战场',
  hint: '点选一辆坦克，再点击桌面', hintAR: '圈选你的坦克，再点击桌面', aim: '在桌面上划出空袭路线', all: '全选', strike: '空袭', win: '胜利', lose: '失败', draw: '平局', again: '再战一局', rescan: '重新扫描', resume: '继续', sound: '音效', size: '坦克尺寸', s: 'S', m: 'M', l: 'L', exit: '退出', left: '辆幸存', lost: '跟丢了桌面，请重新对准桌面', close: '关闭', on: '开', off: '关', full: '全屏', unfull: '退出全屏', nofull: '此处无法进入全屏', restart: '重新开始',
  allowed: '权限已开启，请点击“在我的餐桌上开战”', denied: '无法使用摄像头', deniedT: '请允许此页面使用摄像头和运动传感器，然后重试。', nosup: '此处无法使用摄像头', nosupT: '请复制链接，在 Safari 中打开并粘贴到地址栏。在应用内嵌浏览器中摄像头无法工作。', fail: '摄像头启动失败', gone: '手机的图形渲染已中断', retry: '重试', here: '在这里开战', back: '返回', small: '桌面太小了', smallT: '请清理出一些空间，或展示整张桌面。', bare: '未能识别桌面物体', bareT: '无法计算出桌上物体的形状。', bareFew: '画面太少。请从不同角度缓慢环绕桌面移动手机。', bareOld: '此浏览器无法计算物体形状。iPhone 需要 iOS 26 或更高版本。', bareGo: '在空桌面上开战',
}]; let T = TEXTS[RU ? 0 : 1];
const LINK = location.href.split('#')[0], TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
async function copyLink() { try { await navigator.clipboard.writeText(LINK); toast(T.copied, 'msg', 2500); } catch { const a = document.createElement('textarea'); a.value = LINK; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); ok ? toast(T.copied, 'msg', 2500) : panel(T.nosup, LINK, [[T.virtual, () => virtual(true), 'main']]); } }
function speak() {
  T = TEXTS[RU ? 0 : 1]; document.documentElement.lang = RU ? 'ru' : 'zh-CN'; for (const e of document.querySelectorAll('[data-t]')) e.textContent = T[e.dataset.t]; $('#mine').dataset.name = T.you; $('#foe').dataset.name = T.foes; $('#back').setAttribute('aria-label', T.back);
  if (!TOUCH) { $('#play').hidden = true; $('#qr').hidden = false; $('#virtual').textContent = T.here1; $('#virtual').classList.add('main'); }
}
speak();
const BASE = window.TW_BASE || './', TEST = window.TW_TEST || null;

const canvas = $('#view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!TEST });
renderer.setPixelRatio(1); renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
const audio = new Audio3(BASE + 'snd/'); let lib, fxData, game, ar = null, state = 'boot', W = 1, H = 1, ratio = Math.min(2, devicePixelRatio || 1), last = 0, paused = false, sizeK = 1, frameN = 0, grid = 0, gridT = 0, muted = false;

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
function pips() { const B = game.battle; if (!B) return; const L = [0, 1].map(t => B.units.filter(u => u.team === t).map(u => (u.air ? 'a' : 'g') + (u.alive ? 1 : 0)).sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : b[1] - a[1])).join()), key = L.join('|') + B.strikes[0]; if (key === shown) return; shown = key; L.forEach((s, t) => { wrapPips[t].replaceChildren(...s.split(',').map(k => { const e = document.createElement('i'); e.className = (k[0] === 'a' ? 'air' : '') + (k[1] === '1' ? '' : ' off'); return e; })); wrapPips[t].setAttribute('aria-label', String(B.alive(t).length)); }); const n = B.strikes[0]; $('#strike').disabled = n <= 0; document.querySelectorAll('#strike b i').forEach((e, i) => e.classList.toggle('off', i >= n)); }

// ---------- battle ----------
const open = F => { let n = 0; for (let i = 0; i < F.wall.length; i++) if (!F.wall[i]) n++; return n * F.cell * F.cell; };
function plan(surface) {
  const u = surface.unitsPerMetre || 1; let size = .06 * u, F = new Field(surface, size), a = open(F); size = clamp(size * Math.sqrt(a / 135), .040 * u, .074 * u) * sizeK; F = new Field(surface, size); a = open(F); return { size, count: clamp(Math.round(a / 16), 3, TANKS), area: a };
}
// virtual table: your side at the bottom, both armies in view, clear of the counters and the buttons
function frameArmies(now) {
  const B = game?.battle; if (!ar?.frameAll || !B || demoMode || !surface) return; const M = new THREE.Matrix4(); if (surface.toWorld) M.fromArray(surface.toWorld); const U = B.units.filter(u => u.alive && !u.air), pts = U.map(u => new THREE.Vector3(u.x, u.y, u.z).multiplyScalar(game.tank).applyMatrix4(M)); if (pts.length < 2) return;
  const mid = t => { let x = 0, z = 0, n = 0; U.forEach((u, i) => { if (u.team === t) { x += pts[i].x; z += pts[i].z; n++; } }); return n ? [x / n, z / n] : null; }, a = mid(0), b = mid(1); if (!a || !b) return; const az = Math.atan2(a[1] - b[1], a[0] - b[0]), low = H < 520;
  ar.frameAll(pts, [40 / W, (low ? 66 : 110) / H, 40 / W, (low ? 26 : W < H ? 128 : 70) / H], W < H ? [az] : [az - 1.45, az + 1.45, az - 1, az + 1, az], now);
}
async function deploy() {
  toast(T.build, 'build'); while (ar && !ar.frame) await nap(16); const p = plan(surface); if (p.area < 26) { toast(null, 'build'); panel(T.small, T.smallT, [[T.rescan, () => scan().catch(failed), 'main'], [T.virtual, () => virtual(true)]]); return; }
  if (ar.virtual) { game.world.scene.environment = ar.env; game.world.envReal = true; } game.setSurface(surface, p.size); game.world.setCamera(ar.frame, game.toLocal, 1 / p.size); grid = 1; gridT = 0; const seed = TEST?.seed ?? (Math.random() * 1e9 | 0), c = game.cam.position; const ask = { surface, size: p.size, count: p.count, drones: p.count > 3 ? 2 : 1, seed, viewer: [c.x, c.z] }, [f] = await Promise.all([TEST?.fast ? { army: undefined, hp: [1, 1] } : demoMode ? { hp: [1, 1] } : fairAsync(ask), warmed === !!ar.virtual || TEST && !TEST.warm ? 0 : (warmed = !!ar.virtual, game.warm())]); if (!TEST) await nap(500);
  toast(null, 'build'); game.start({ seed, count: p.count, drones: p.count > 3 ? 2 : 1, army: f.army, hp: f.hp, human: TEST?.auto || demoMode ? -1 : 0 });
  shown = ''; paused = false; show(demoMode ? 'home' : 'fight'); if (ar.virtual) { ar.drift = demoMode; frameArmies(); }
}
let surface = null, warmed = null, demoMode = false;

function onEvent(k, e) { if (k === 'over') { if (demoMode) { deploy(); return; } const w = e.winner === 0 ? T.win : e.winner === 1 ? T.lose : T.draw, n = game.battle.alive(0).length; $('#result h2').textContent = w; $('#result').dataset.win = e.winner; $('#result p').textContent = `${n} ${T.left}`; show('over'); audio.quiet(); } }

// ---------- sessions ----------
let run = 0; async function stopAr() { run++; found = scanEnd = null; clearTimeout(hereT); $('#place').hidden = true; if (ar) { ar.onFrame = () => { }; try { await ar.stop(); } catch { } ar = null; } }
async function virtual(play) {
  if (play) audio.unlock(); $('#panel').classList.remove('on'); if (!ar?.virtual) { await stopAr(); toast(T.load, 'load'); const { createDemo } = await import('./demo.js'); ar = await createDemo({ renderer, base: BASE }); ar.onFrame = tick; resize(); await ar.start(TEST?.stepped ? { stepped: true } : {}); surface = await ar.finishScan(); toast(null, 'load'); } demoMode = !play; audio.hush = demoMode; audio.quiet(); ar.recenter(); if (play) show('wait'); await deploy();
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
  const id = ++run, mine = () => id === run; game.clear(); if (game.world.table) game.world.table.visible = false;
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
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture?.(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }); if (P.size === 2) { mode = 'pinch'; lasso.classList.remove('on'); const [a, b] = [...P.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); return; } mode = null; start = [e.clientX, e.clientY]; if (aiming) { const q = game.pickTable(...at(e)); if (q) { mode = 'aim'; aim0 = q; setAim(q, q); } } });
let aim0 = null, aimed = null; function setAim(a, b) { let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz); if (l < .5) { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(game.cam.quaternion), m = Math.hypot(f.x, f.z) || 1; dx = f.x / m; dz = f.z / m; aimed = { x: a[0], z: a[1], dx, dz }; } else aimed = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, dx: dx / l, dz: dz / l }; game.setAim(aimed); }
canvas.addEventListener('pointermove', e => {
  const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; const far = Math.hypot(p.x - p.x0, p.y - p.y0) > 11;
  if (mode === 'pinch') { if (!ar?.virtual) return; const [a, b] = [...P.values()]; if (!b) return; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) ar.zoom(pinch / d); pinch = d; ar.pan(dx / W / 2, dy / H / 2); return; }
  if (mode === 'aim') { const q = game.pickTable(...at(e)); if (q) setAim(aim0, q); return; } if (!far && !mode) return;
  if (ar?.virtual) { mode = 'orbit'; ar.turn(dx / W, dy / H); return; } if (state !== 'fight') return; mode = 'lasso'; const cx = (p.x0 + p.x) / 2, cy = (p.y0 + p.y) / 2, r = Math.hypot(p.x - p.x0, p.y - p.y0) / 2; lasso.style.cssText = `left:${cx - r}px;top:${cy - r}px;width:${2 * r}px;height:${2 * r}px`; lasso.classList.add('on'); pick(cx, cy, r);
});
function pick(cx, cy, r) { game.sel.clear(); for (const u of me()) { const s = game.screen(u, W, H); if (s && Math.hypot(s[0] - cx, s[1] - cy) < r + 10) game.sel.add(u.id); } }
const lift = e => { const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId); if (mode === 'pinch') { if (!P.size) mode = null; return; } lasso.classList.remove('on'); if (mode === 'aim') { if (e.type === 'pointerup') { game.battle?.strike(0, aimed.x, aimed.z, aimed.dx, aimed.dz); } aim(false); mode = null; return; } if (!mode && e.type === 'pointerup' && state === 'fight') tap(p.x, p.y); mode = null; };
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift); canvas.addEventListener('wheel', e => { if (ar?.virtual) { e.preventDefault(); ar.zoom(Math.exp(e.deltaY * .0012)); } }, { passive: false }); for (const n of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick']) addEventListener(n, e => e.preventDefault(), { passive: false });
function tap(x, y) {
  const G = game, B = G.battle; if (!B) return; const sel = [...G.sel], mine = G.pickUnit(x, y, W, H, 34, 0), foe = sel.length ? G.pickUnit(x, y, W, H, 36, 1) : null, now = performance.now();
  if (foe && !mine) { B.orderAttack(sel, foe); G.ping?.(foe.x, foe.z, 1); return; }
  if (mine) { if (lastTap.u === mine && now - lastTap.t < 420) { G.sel.clear(); for (const u of me()) if (u.type === mine.type) G.sel.add(u.id); } else if (G.sel.size === 1 && G.sel.has(mine.id)) G.sel.clear(); else { G.sel.clear(); G.sel.add(mine.id); } lastTap = { u: mine, t: now }; toast(null, 'hint'); return; }
  if (!sel.length) return; const q = G.pickTable(x / W, y / H); if (q) { B.orderMove(sel, q[0], q[1]); G.ping?.(q[0], q[1], 0); }
}
function aim(on) { aiming = on; $('#strike').classList.toggle('live', on); if (!on) { game.setAim(null); toast(null, 'aim'); } else toast(T.aim, 'aim'); }
$('#strike').onclick = () => aim(!aiming); $('#all').onclick = () => { const L = me(); if (game.sel.size === L.length) game.sel.clear(); else for (const u of L) game.sel.add(u.id); };
$('#play').onclick = camera; $('#virtual').onclick = () => virtual(true); $('#scanDone').onclick = () => scanEnd?.(); $('#again').onclick = () => { show('wait'); deploy(); }; $('#home').onclick = goHome;
$('#pause').onclick = () => { paused = true; audio.quiet(); $('#sheet').classList.add('on'); $('#rescan').hidden = !!ar?.virtual; }; const closeSheet = () => { paused = false; $('#sheet').classList.remove('on'); }; $('#resume').onclick = closeSheet; $('#sheet .shade').onclick = closeSheet; $('#rescan').onclick = () => { closeSheet(); scan().catch(failed); }; $('#restart').onclick = () => { closeSheet(); show('wait'); deploy(); }; $('#leave').onclick = () => { closeSheet(); goHome(); };
$('#mute').onclick = () => { muted = !muted; audio.mute(muted); $('#mute span').textContent = muted ? T.off : T.on; }; $('#mute span').textContent = T.on; for (const b of document.querySelectorAll('#sizes button')) b.onclick = () => { sizeK = +b.dataset.k; for (const q of document.querySelectorAll('#sizes button')) q.setAttribute('aria-pressed', q === b); closeSheet(); show('wait'); deploy(); };
$('#credits').onclick = () => $('#about').classList.add('on'); $('#aboutClose').onclick = () => $('#about').classList.remove('on'); $('#about .shade').onclick = () => $('#about').classList.remove('on');
$('#back').onclick = () => { for (const k of ['find', 'scan', 'hint']) toast(null, k); goHome(); }; $('#back').setAttribute('aria-label', T.back); $('#place').onclick = () => { if (!ar?.placeTable?.()) toast(T.down, 'find'); };
// full screen: a button wherever the browser can do it (no browser on an iPhone can)
const root = document.documentElement, isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement), canFull = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(root.requestFullscreen || root.webkitRequestFullscreen);
function fullMark() { const on = isFull(); $('#full').classList.toggle('on', on); $('#full').setAttribute('aria-label', on ? T.unfull : T.full); resize(); setTimeout(resize, 300); }
if (canFull) { $('#full').hidden = false; document.body.classList.add('canfull'); fullMark(); for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, fullMark); }
$('#full').onclick = async () => { try { if (isFull()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document); else await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen()); } catch (e) { console.warn('full screen', e?.message); toast(T.nofull, 'msg', 2500); } };
async function goHome() { audio.quiet(); aim(false); game.sel.clear(); show('home'); await virtual(false); }
canvas.addEventListener('webglcontextlost', () => panel(T.gone, '', [[T.retry, () => location.reload(), 'main']]));   // the phone took the graphics away: pictures are not kept twice, so start again
document.addEventListener('visibilitychange', () => { if (document.hidden) { audio.quiet(); ar?.pause?.(); } else { last = performance.now(); ar?.resume?.(); audio.ctx?.resume?.(); } });

// ---------- start ----------
(async () => {
  try {
    resize(); const bar = $('#bar'); const [m, f] = await Promise.all([loadModels(BASE + 'models/', renderer, k => bar.style.setProperty('--k', k * .9)), loadFx(BASE + 'fx/')]); lib = m; fxData = f; game = new Game({ renderer, lib, fxData, audio, onEvent }); resize(); bar.style.setProperty('--k', 1);
    window.tw = { get game() { return game; }, get ar() { return ar; }, get state() { return state; }, camera, virtual, deploy, renderer, audio, THREE, tap, get surface() { return surface; } };
    if (TEST) { show('home'); window.twReady = true; return; } demoMode = true; await virtual(false); show('home'); if (TOUCH) setTimeout(() => import('./ar.js').then(m => m.preload({ base: BASE, model: false })).catch(e => console.warn('preload', e?.message)), 1500); try { if (sessionStorage.getItem(MARK)) { sessionStorage.removeItem(MARK); toast(T.allowed, 'msg', 6000); } } catch { }
  } catch (e) { console.error(e); panel(T.fail, String(e?.message || e).slice(0, 200), [[T.retry, () => location.reload(), 'main']]); }
})();
