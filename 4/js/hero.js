// Hero Tank mode prototype ("单车统帅"): AI commands the whole battle and casts skills for BOTH sides,
// while the player directly drives, aims and fires ONE tank in first- or third-person view.
// Loaded lazily from main.js on index.html only (never on mp.html). All hooks default to off.
import * as THREE from 'three';
import { MAPS, getMap } from './maps.js';
import { TYPES } from './battle.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const UP = new THREE.Vector3(0, 1, 0);
const GRAVITY = 2.6; // matches battle.js shell gravity

const HERO_TYPES = [
  { id: 'segol', zh: '主战坦克', tag: '均衡推荐 · 手动导弹副炮', desc: '主炮手感均衡，另配双联制导导弹（按 F 或右键点按发射）。第一次玩选它最顺手。', armor: 4, fire: 4, speed: 3 },
  { id: 'heavy', zh: '重型坦克', tag: '厚甲重炮 · 爆炸范围大', desc: '装甲最厚，单发重炮伤害和溅射范围最大，装填慢、转身慢，适合硬推进。', armor: 5, fire: 5, speed: 1 },
  { id: 'centauro', zh: '轮式突击车', tag: '高速穿插 · 2.5秒快炮', desc: '跑得最快、转向灵活，主炮装填快，适合侧翼绕后追击；装甲较薄。', armor: 2, fire: 3, speed: 5 },
  { id: 'rocket', zh: '火箭发射车', tag: '6连发齐射 · 远程覆盖', desc: '手动瞄准落点，一次齐射 6 枚高抛火箭覆盖目标区域；近身脆弱，适合拉开距离打。', armor: 2, fire: 5, speed: 3 },
];
const SKILL_ZH = { airstrike: '空袭', cluster: '集束炸弹', precision: '精确打击', smoke: '烟幕弹', ew: '电磁干扰', recon: '侦察机', mine: '地雷' };
const GROUND_POOL = ['segol', 'centauro', 'heavy', 'laser', 'flak', 'rocket'];

const H = window.twHero = {
  active: false, entering: false, hero: null, view: 'tps', mapId: 'crossroads', type: 'segol',
  aimYaw: 0, aimPitch: -0.04, camDist: 4.8, fovFps: 60, camPos: new THREE.Vector3(), camInit: false,
  keys: new Set(), mouseFire: false, keyFire: false, rightDrag: false, activePtr: null, lastPtr: null,
  aimPoint: { x: 0, y: 0, z: 0 }, lockTarget: null, lockAlly: false,
  kills: 0, skillUse: [0, 0], feedItems: [], hitUntil: 0, hudTimer: 0, showSetupAfter: false,
  _tw: null, get tw() { return this._tw || window.tw; },
};

let inited = false, dom = {}, demoRef = null;

function injectCss() {
  const st = document.createElement('style'); st.id = 'heroCss';
  st.textContent = `
#heroEntry{position:relative}
#heroEntry small{display:block;font-size:12px;opacity:.72;font-weight:500;margin-top:2px}
body.hero-mode #tacbar,body.hero-mode #skillbar,body.hero-mode #all,body.hero-mode #unitCard,body.hero-mode #pause,
body.hero-mode #prep,body.hero-mode #levelHud,body.hero-mode #objHud,body.hero-mode #mine,body.hero-mode #foe,
body.hero-mode #toast,body.hero-mode #lasso{display:none!important}
#heroModal{position:fixed;inset:0;z-index:90;display:none;align-items:center;justify-content:center;background:rgba(8,10,14,.62);backdrop-filter:blur(8px);pointer-events:auto}
#heroModal.on{display:flex}
#heroModal .hbox{width:min(860px,94vw);max-height:90vh;overflow:auto;border-radius:22px;padding:24px 26px;background:linear-gradient(165deg,rgba(28,32,39,.96),rgba(16,18,23,.97));border:1px solid rgba(255,255,255,.14);box-shadow:0 24px 80px rgba(0,0,0,.55);color:#f5f4f0}
#heroModal h2{margin:0 0 6px;font-size:25px;letter-spacing:.5px}
#heroModal .hsub{margin:0 0 18px;color:rgba(245,244,240,.72);font-size:14px;line-height:1.6}
#heroTypes{display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:11px;margin-bottom:16px}
.heroTypeCard{text-align:left;padding:14px;border-radius:15px;background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.11);cursor:pointer;transition:.15s;color:#f5f4f0}
.heroTypeCard:hover{background:rgba(255,255,255,.1)}
.heroTypeCard.on{border-color:#5bb8ff;background:rgba(91,184,255,.14);box-shadow:0 0 0 3px rgba(91,184,255,.12)}
.heroTypeCard b{display:block;font-size:18px;margin-bottom:3px}
.heroTypeCard .tag{font-size:12px;color:#8fd0ff;font-weight:600;margin-bottom:7px}
.heroTypeCard p{font-size:12px;line-height:1.55;color:rgba(245,244,240,.75);margin:0 0 9px}
.statline{display:flex;align-items:center;gap:6px;font-size:11px;color:rgba(245,244,240,.65);margin-top:3px}
.statline i{height:4px;flex:1;border-radius:3px;background:rgba(255,255,255,.12);position:relative}
.statline i b{position:absolute;inset:0 auto 0 0;border-radius:3px;background:#5bb8ff;display:block}
.hrow{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin:10px 0 16px}
.hrow label{font-size:14px;color:rgba(245,244,240,.85);display:flex;align-items:center;gap:8px}
.hrow select{background:#20252e;color:#f5f4f0;border:1px solid rgba(255,255,255,.2);border-radius:9px;padding:8px 11px;font-size:14px}
.hkeys{font-size:12.5px;line-height:1.8;color:rgba(245,244,240,.8);background:rgba(255,255,255,.05);padding:11px 14px;border-radius:12px;margin-bottom:18px}
.hkeys b{color:#fff;background:rgba(255,255,255,.13);padding:1px 6px;border-radius:5px;font-size:11.5px}
.hacts{display:flex;gap:11px;justify-content:flex-end}
.hacts button{padding:12px 24px;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;background:rgba(255,255,255,.13);color:#fff}
.hacts button.main{background:#f5f4f0;color:#111;font-size:16px;padding:12px 32px}
#heroHud{position:fixed;inset:0;z-index:35;pointer-events:none;display:none;font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);color:#f5f4f0}
#heroHud.on{display:block}
.hpanel{background:rgba(16,19,24,.72);border:1px solid rgba(255,255,255,.13);backdrop-filter:blur(8px);border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.3)}
#heroTopLeft{position:absolute;left:18px;top:16px;padding:11px 14px;min-width:238px}
#heroTopLeft .t1{font-size:14px;font-weight:800;letter-spacing:.4px;display:flex;align-items:center;gap:7px}
#heroTopLeft .t1 em{font-style:normal;font-size:10px;padding:2px 6px;border-radius:5px;background:rgba(91,184,255,.22);color:#8fd0ff}
#heroAlive{margin-top:6px;font-size:13px;font-weight:700}
#heroAliveBars{display:flex;gap:12px;margin-top:4px;align-items:center;font-size:11px}
.pipgroup{display:flex;gap:2px;flex-wrap:wrap;max-width:130px}
.pipgroup i{width:6px;height:9px;border-radius:2px;background:#5bb8ff;display:block}
.pipgroup.r i{background:#ff5a45}
#heroSkillStat{margin-top:6px;font-size:11.5px;color:rgba(245,244,240,.75)}
#heroBtns{position:absolute;right:18px;top:16px;display:flex;gap:7px;flex-wrap:wrap;justify-content:flex-end;max-width:46vw}
#heroBtns button{pointer-events:auto;cursor:pointer;padding:8px 12px;border-radius:10px;background:rgba(16,19,24,.78);border:1px solid rgba(255,255,255,.18);font-size:12.5px;font-weight:700;color:#f5f4f0;backdrop-filter:blur(8px)}
#heroBtns button:hover{background:rgba(50,60,75,.88)}
#heroBtns button.primary{background:rgba(91,184,255,.24);border-color:rgba(91,184,255,.55)}
#heroFeed{position:absolute;left:18px;top:144px;width:290px;display:flex;flex-direction:column;gap:5px}
#heroFeed div{font-size:11.5px;line-height:1.4;padding:5px 9px;border-radius:8px;background:rgba(14,17,22,.6);border-left:3px solid #5bb8ff;color:rgba(245,244,240,.88)}
#heroFeed div.red{border-left-color:#ff5a45}
#heroFeed div.gold{border-left-color:#ffd166;color:#ffe6a8}
#heroDeck{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);width:min(560px,88vw);padding:12px 16px 10px}
#heroDeck .drow{display:flex;align-items:center;gap:14px}
#hdName{font-size:15px;font-weight:800;white-space:nowrap}
.barwrap{flex:1;min-width:80px}
.barlabel{display:flex;justify-content:space-between;font-size:11px;color:rgba(245,244,240,.78);margin-bottom:3px}
.bar{height:6px;border-radius:4px;background:rgba(255,255,255,.14);overflow:hidden}
.bar>i{display:block;height:100%;width:100%;border-radius:4px;background:#46d27c;transition:width .08s linear}
#hdReloadBar>i{background:#5bb8ff}
#hdAltTxt{font-size:12px;white-space:nowrap;color:#ffd166;font-weight:600}
.hintline{margin-top:8px;font-size:11px;color:rgba(245,244,240,.68);text-align:center;line-height:1.5}
#heroLockHint{text-align:center;font-size:11px;color:#8fd0ff;margin-top:3px}
#heroCross{position:absolute;left:50%;top:50%;width:52px;height:52px;transform:translate(-50%,-50%);pointer-events:none;transition:opacity .15s}
#heroCross svg{width:100%;height:100%;overflow:visible}
#heroCross .ring{fill:none;stroke:#5bb8ff;stroke-width:2;transition:stroke .1s}
#heroCross.lock .ring{stroke:#ff5a45}
#heroCross.ready .ring{stroke:#46d27c}
#heroCross.lock.ready .ring{stroke:#ff6b57}
#heroCross.hit .hitx{opacity:1}
#heroCross .hitx{opacity:0;transition:opacity .08s}
#heroBarrelDot{position:absolute;width:9px;height:9px;border-radius:50%;border:2px solid #ffd166;background:rgba(0,0,0,.35);margin:-4.5px 0 0 -4.5px;pointer-events:none;opacity:0}
.hmodal{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:24px 28px;width:min(430px,88vw);text-align:center;pointer-events:auto;display:none}
.hmodal.on{display:block}
.hmodal h3{margin:0 0 8px;font-size:23px}
.hmodal p{margin:0 0 18px;font-size:14px;color:rgba(245,244,240,.78);line-height:1.65}
.hmodal .hacts{justify-content:center;flex-wrap:wrap}
`;
  document.head.appendChild(st);
}

function buildDom() {
  const modal = document.createElement('div'); modal.id = 'heroModal';
  modal.innerHTML = `<div class="hbox">
    <h2>单车统帅 · 试驾原型</h2>
    <p class="hsub">电脑接管全场：你的队友和敌方坦克都由电脑指挥走位开火，<b>双方的所有技能与空袭也全由电脑自动释放</b>。你只亲自驾驶一辆坦克——怎么开、炮塔指向哪、什么时候开炮，全听你的。</p>
    <div id="heroTypes"></div>
    <div class="hrow">
      <label>作战地图 <select id="heroMapSelect"></select></label>
      <span style="font-size:12px;color:rgba(245,244,240,.65)">纯地面装甲对抗 · 你的战车额外获得 1.5 倍耐久</span>
    </div>
    <div class="hkeys">
      <b>W</b><b>A</b><b>S</b><b>D</b> 前进 / 转向 / 倒车 &nbsp;·&nbsp; <b>鼠标</b> 控制炮塔准星（点击画面锁定鼠标，Esc 释放）<br>
      <b>鼠标左键</b> 或 <b>空格</b> 主炮开火 &nbsp;·&nbsp; <b>F</b> 导弹副炮（部分车型） &nbsp;·&nbsp; <b>V</b> 第一 / 第三人称切换 &nbsp;·&nbsp; <b>Q</b><b>E</b> 键盘微调炮塔<br>
      未锁定鼠标时：按住<b>鼠标右键拖动</b>也能转视角；第一人称下<b>滚轮</b>调整瞄准镜倍率，第三人称下滚轮调整跟车距离。
    </div>
    <div class="hacts"><button id="heroCancelBtn">取消</button><button class="main" id="heroStartBtn">立即出击</button></div>
  </div>`;
  document.body.appendChild(modal);

  const hud = document.createElement('div'); hud.id = 'heroHud';
  hud.innerHTML = `
    <div id="heroTopLeft" class="hpanel">
      <div class="t1">单车统帅 <em>电脑托管全军与技能</em></div>
      <div id="heroAlive">蓝方 0 : 0 红方</div>
      <div id="heroAliveBars"><div class="pipgroup" id="hpB"></div><span>vs</span><div class="pipgroup r" id="hpR"></div></div>
      <div id="heroSkillStat">电脑已放技能：蓝 0 · 红 0</div>
    </div>
    <div id="heroBtns">
      <button id="heroCamBtn" class="primary">视角：第三人称 (V)</button>
      <button id="heroRestartBtn">重开本局</button>
      <button id="heroExitBtn">退出模式</button>
    </div>
    <div id="heroFeed"></div>
    <div id="heroDeck" class="hpanel">
      <div class="drow">
        <span id="hdName">主战坦克</span>
        <div class="barwrap"><div class="barlabel"><span>装甲耐久</span><span id="hdHpTxt">0/0</span></div><div class="bar"><i id="hdHpBar"></i></div></div>
        <div class="barwrap"><div class="barlabel"><span id="hdReloadTxt">主炮就绪</span><span id="hdSpeedTxt"></span></div><div class="bar" id="hdReloadBar"><i id="hdReloadIn"></i></div></div>
        <span id="hdAltTxt"></span>
      </div>
      <div class="hintline">WASD 开车 · 左键/空格 开炮 · F 导弹 · V 第一/第三人称 · Q/E 转炮塔 · 阵亡后可 N 接管新车</div>
      <div id="heroLockHint">点击画面锁定鼠标自由瞄准（Esc 释放鼠标）</div>
    </div>
    <div id="heroCross"><svg viewBox="0 0 52 52"><circle class="ring" cx="26" cy="26" r="15"/><path stroke="rgba(255,255,255,.85)" stroke-width="2" d="M26 3v9M26 40v9M3 26h9M40 26h9"/><circle cx="26" cy="26" r="1.8" fill="#fff"/><path class="hitx" stroke="#ffd166" stroke-width="3" d="M14 14l6 6M38 14l-6 6M14 38l6-6M38 38l-6-6"/></svg></div>
    <div id="heroBarrelDot"></div>
    <div id="heroDead" class="hmodal hpanel">
      <h3>你的战车被击毁了</h3>
      <p>电脑仍在指挥其余队友继续战斗。你可以立刻接管下一辆完好的蓝方坦克，或者留在原地看电脑打完这一局。</p>
      <div class="hacts"><button class="main" id="heroTakeNextBtn">接管下一辆坦克（N）</button><button id="heroWatchBtn">看电脑打完</button></div>
    </div>
    <div id="heroOver" class="hmodal hpanel">
      <h3 id="hoTitle">战斗结束</h3><p id="hoDesc"></p>
      <div class="hacts"><button class="main" id="hoAgainBtn">再来一局</button><button id="hoSetupBtn">换车型 / 地图</button><button id="hoExitBtn">返回首页</button></div>
    </div>`;
  document.body.appendChild(hud);

  dom = {
    modal, hud, types: modal.querySelector('#heroTypes'), mapSel: modal.querySelector('#heroMapSelect'),
    cross: hud.querySelector('#heroCross'), barrelDot: hud.querySelector('#heroBarrelDot'),
    alive: hud.querySelector('#heroAlive'), hpB: hud.querySelector('#hpB'), hpR: hud.querySelector('#hpR'),
    skillStat: hud.querySelector('#heroSkillStat'), feed: hud.querySelector('#heroFeed'),
    name: hud.querySelector('#hdName'), hpBar: hud.querySelector('#hdHpBar'), hpTxt: hud.querySelector('#hdHpTxt'),
    reloadTxt: hud.querySelector('#hdReloadTxt'), reloadIn: hud.querySelector('#hdReloadIn'), altTxt: hud.querySelector('#hdAltTxt'),
    speedTxt: hud.querySelector('#hdSpeedTxt'), lockHint: hud.querySelector('#heroLockHint'), camBtn: hud.querySelector('#heroCamBtn'),
    dead: hud.querySelector('#heroDead'), over: hud.querySelector('#heroOver'), hoTitle: hud.querySelector('#hoTitle'), hoDesc: hud.querySelector('#hoDesc'),
  };

  for (const v of HERO_TYPES) {
    const b = document.createElement('button'); b.className = 'heroTypeCard' + (v.id === H.type ? ' on' : ''); b.dataset.type = v.id;
    const bar = (n) => `<i><b style="width:${n * 20}%"></b></i>`;
    b.innerHTML = `<b>${v.zh}</b><div class="tag">${v.tag}</div><p>${v.desc}</p>
      <div class="statline"><span>装甲</span>${bar(v.armor)}</div><div class="statline"><span>火力</span>${bar(v.fire)}</div><div class="statline"><span>机动</span>${bar(v.speed)}</div>`;
    b.onclick = () => { H.type = v.id; for (const q of dom.types.children) q.classList.toggle('on', q.dataset.type === v.id); };
    dom.types.appendChild(b);
  }
  for (const m of MAPS) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.nameZh || m.name || m.id; dom.mapSel.appendChild(o); }
  dom.mapSel.value = H.mapId;

  modal.querySelector('#heroCancelBtn').onclick = () => closeModal();
  modal.querySelector('.hbox').addEventListener('click', e => e.stopPropagation());
  modal.querySelector('#heroStartBtn').onclick = () => { H.mapId = dom.mapSel.value || 'crossroads'; closeModal(); start({ mapId: H.mapId, type: H.type }); };
  dom.camBtn.onclick = () => toggleView();
  hud.querySelector('#heroRestartBtn').onclick = () => { if (!H.active || H.entering) return; start({ mapId: H.mapId, type: H.type }); };
  hud.querySelector('#heroExitBtn').onclick = () => exit(false);
  hud.querySelector('#heroTakeNextBtn').onclick = () => takeNext();
  hud.querySelector('#heroWatchBtn').onclick = () => { dom.dead.classList.remove('on'); };
  hud.querySelector('#hoAgainBtn').onclick = () => start({ mapId: H.mapId, type: H.type });
  hud.querySelector('#hoSetupBtn').onclick = async () => { if (H.active) await exit(false); openModal(); };
  hud.querySelector('#hoExitBtn').onclick = () => exit(false);
}

function openModal() {
  injectCss(); if (!dom.modal) buildDom();
  for (const q of dom.types.children) q.classList.toggle('on', q.dataset.type === H.type);
  dom.mapSel.value = H.mapId; dom.modal.classList.add('on');
}
function closeModal() { if (dom.modal) dom.modal.classList.remove('on'); }

export function initHero() {
  if (inited || window.TW_MP) return; inited = true;
  injectCss();
  const v = document.querySelector('#virtual');
  if (v && v.parentElement && !document.querySelector('#heroEntry')) {
    const b = document.createElement('button'); b.className = 'btn'; b.id = 'heroEntry';
    b.innerHTML = '单车统帅（新模式原型）<small style="display:block;font-size:11px;opacity:.72;font-weight:500;margin-top:1px">电脑托管全军与技能 · 你亲自开一辆坦克</small>';
    b.onclick = () => { H._tw = window.tw; if (!H.active) openModal(); };
    v.insertAdjacentElement('afterend', b);
  }
  buildDom();
  bindInput();
}

async function start(opts = {}) {
  if (H.entering) return; H.entering = true;
  const mapId = getMap(opts.mapId || H.mapId || 'crossroads').id, type = TYPES[opts.type] && !TYPES[opts.type].air ? opts.type : 'segol';
  H.mapId = mapId; H.type = type;
  try {
    cleanupMatch(); closeModal();
    const tw = H.tw; H._tw = tw; if (!tw) throw new Error('游戏尚未就绪');
    tw.beginFreeMode?.(); tw.setPaused?.(false); tw.toast(null, 'aim'); tw.show('fight');
    const surface = await tw.ensureDemoMap(mapId), plan = tw.plan(surface), tank = plan.size;
    tw.setSurface(surface, tank); tw.game.setSurface(surface, tank); tw.setDemoMode(false);
    const demo = tw.ar; demoRef = demo; demo.drift = false; demo.recenter();

    const extra = type === 'segol' ? 'centauro' : 'segol';
    const comp = [type, ...GROUND_POOL.filter(t => t !== type), extra]; // 7 ground vehicles per side, chosen type always included
    H.active = true; H.view = 'tps'; H.kills = 0; H.skillUse = [0, 0]; H.feedItems = []; H.hitUntil = 0; H.deadNotified = false;
    H.aimPitch = -0.085; H.camDist = 4.5; H.fovFps = 60; H.camInit = false; H.keys.clear(); H.mouseFire = false; H.keyFire = false; H.rightDrag = false;
    document.body.classList.add('hero-mode'); dom.hud.classList.add('on'); dom.dead.classList.remove('on'); dom.over.classList.remove('on');

    const G = tw.game, B = G.start({
      seed: opts.seed ?? ((Math.random() * 1e9) | 0), count: comp.length, drones: 0, human: 0,
      mode: 'annihilation', prep: 0, rules: { enemyMines: 0, timeLimit: 0 }, army: [comp, [...comp]],
      aiSkillTeams: [0, 1],
    });
    G.deploy = 0.15;
    const redC = B.centerOf(1);
    const cands = B.units.filter(u => u.team === 0 && u.type === type && !u.air).sort((a, b) => Math.hypot(a.x - redC[0], a.z - redC[1]) - Math.hypot(b.x - redC[0], b.z - redC[1]));
    const hero = cands[0] || B.alive(0).find(u => !u.air) || B.alive(0)[0];
    B.manual = { id: hero.id, fwd: 0, turn: 0, aimX: redC[0], aimY: 0, aimZ: redC[1], fire: false, lockTarget: null };
    attachHero(hero, true);
    H.aimYaw = Math.atan2(redC[1] - hero.z, redC[0] - hero.x);
    hero.a = wrap(H.aimYaw); hero.tur = 0; hero.gp = 0;
    const hv = G.vis.get(hero.id); if (hv) { hv.delay = 0; hv.fall = 0; hv.landed = true; }

    // Intercept damage to give crisp hit feedback for shots from the player-controlled tank
    const origDmg = B.damage.bind(B);
    B.damage = (e, dmg, by, dx, dz, kind) => {
      const wasAlive = e?.alive, isMine = !!(by && H.hero && by.id === H.hero.id && e && e.team !== by.team);
      origDmg(e, dmg, by, dx, dz, kind);
      if (isMine && e.hp !== undefined) { H.hitUntil = performance.now() + 130; if (wasAlive && !e.alive) { H.kills++; pushFeed(`你击毁了一辆敌方${e.type === 'heavy' ? '重型坦克' : '战车'}！（本局第 ${H.kills} 辆）`, 'gold'); } }
    };
    B._heroOrigDmg = origDmg;

    demo.camPose = applyCamPose;
    tw.hudTactical?.(); refreshHud();
    feedReset();
    pushFeed('电脑已接管全场走位与双方技能，你的炮塔和扳机归你掌控。', 'gold');
    updateCamBtn();
  } catch (e) {
    console.error(e); cleanupMatch(); H.active = false; window.tw?.goHome?.();
    alert('进入单车统帅模式失败：' + (e?.message || e));
  } finally { H.entering = false; }
}

function attachHero(u, first) {
  if (first && u) { u.max = u.max * 1.5; u.hp = u.max; u.heroBuffed = true; }
  H.hero = u;
  const B = H.tw?.game?.battle; if (B?.manual) { B.manual.id = u.id; B.manual.fire = false; }
}

function feedReset() { if (dom.feed) dom.feed.replaceChildren(); }
function pushFeed(text, cls = '') {
  H.feedItems.unshift({ text, cls, t: performance.now() }); H.feedItems = H.feedItems.slice(0, 5);
  if (!dom.feed) return;
  dom.feed.replaceChildren(...H.feedItems.map(it => { const d = document.createElement('div'); d.className = it.cls; d.textContent = it.text; return d; }));
}

function updateControl(dt) {
  if (!H.active || !H.hero) return;
  const k = H.keys;
  const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
  const turn = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
  // Keyboard Q/E turret fine aim (works even without mouse pointer lock)
  const kt = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
  if (kt) H.aimYaw = wrap(H.aimYaw + kt * dt * 1.35);
  const m = H.tw.game.battle?.manual;
  if (m) { m.fwd = H.hero.alive ? fwd : 0; m.turn = H.hero.alive ? turn : 0; m.fire = H.hero.alive && (H.mouseFire || H.keyFire || performance.now() < (H.triggerUntil || 0)); }
}

function applyCamPose(cam, dt) {
  if (!H.active) return false;
  const G = H.tw.game, B = G.battle, u = H.hero; if (!B || !G.field) return false;
  updateControl(dt);
  const S = u ? u.T.size : 1.1, tank = G.tank || .06;
  const fx = Math.cos(H.aimYaw) * Math.cos(H.aimPitch), fy = Math.sin(H.aimPitch), fz = Math.sin(H.aimYaw) * Math.cos(H.aimPitch);
  const flatX = Math.cos(H.aimYaw), flatZ = Math.sin(H.aimYaw);
  let dx, dy, dz, fov;

  if (H.view === 'fps' && u) {
    fov = H.fovFps;
    dx = u.x - flatX * .06 * S; dy = u.y + .43 * S; dz = u.z - flatZ * .06 * S;
  } else {
    fov = 56;
    const wantD = u?.alive ? H.camDist : Math.max(H.camDist, 7.2), h = (u?.alive ? 1.55 : 2.8) * S;
    const px = u ? u.x : 0, py = u ? u.y : 0, pz = u ? u.z : 0;
    let dist = wantD;
    // Keep chase camera above terrain blocks along the boom line
    for (let i = 1; i <= 12; i++) {
      const f = i / 12, cx = px - flatX * wantD * f, cz = pz - flatZ * wantD * f, cy = py + h * (0.35 + 0.65 * f);
      const floor = B.f.solid(cx, cz);
      if (floor + .32 > cy) { dist = Math.max(1.9, wantD * (i - 1) / 12); break; }
    }
    dx = px - flatX * dist; dy = Math.max(py + h * .7, B.f.solid(dx, dz) + .45, py + h); dz = pz - flatZ * dist;
  }

  const kp = H.camInit ? 1 - Math.exp(-Math.min(.05, dt) * (H.view === 'fps' ? 34 : 14)) : 1;
  H.camPos.x += (dx - H.camPos.x) * kp; H.camPos.y += (dy - H.camPos.y) * kp; H.camPos.z += (dz - H.camPos.z) * kp; H.camInit = true;

  const lookM = new THREE.Matrix4(), eye = new THREE.Vector3(H.camPos.x * tank, H.camPos.y * tank, H.camPos.z * tank), tgt = new THREE.Vector3((H.camPos.x + fx * 10) * tank, (H.camPos.y + fy * 10) * tank, (H.camPos.z + fz * 10) * tank);
  lookM.lookAt(eye, tgt, UP);
  cam.position.copy(eye); cam.quaternion.setFromRotationMatrix(lookM); cam.fov = fov; cam.near = .02; cam.updateProjectionMatrix(); cam.updateMatrixWorld();

  // Crosshair ray (game units) -> exact convergence point for the manual turret
  const m = B.manual;
  if (m && u) {
    const ox = H.camPos.x, oy = H.camPos.y, oz = H.camPos.z, L = 42, h = B.f.hit(ox, oy, oz, ox + fx * L, oy + fy * L, oz + fz * L);
    let bestT = h ? h.t * L : L, hitU = null;
    for (const e of B.units) {
      if (!e.alive || e === u) continue;
      const t = B.ray(e, ox, oy, oz, fx, fy, fz, bestT);
      if (t != null && t < bestT) { bestT = t; hitU = e; }
    }
    H.aimPoint = { x: ox + fx * bestT, y: oy + fy * bestT, z: oz + fz * bestT };
    H.lockAlly = !!(hitU && hitU.team === u.team);
    H.lockTarget = hitU && hitU.team !== u.team ? hitU : null;
    m.aimX = H.aimPoint.x; m.aimY = H.aimPoint.y; m.aimZ = H.aimPoint.z; m.lockTarget = H.lockTarget;

    // Barrel direction dot indicator on screen
    const ang = u.a + u.tur, cp = Math.cos(u.gp), bx = Math.cos(ang) * cp, by = Math.sin(u.gp), bz = Math.sin(ang) * cp;
    const ml = Math.hypot(u.x - H.aimPoint.x, u.z - H.aimPoint.z) || 6, bPoint = new THREE.Vector3((u.x + bx * ml) * tank, (u.y + .34 * S + by * ml) * tank, (u.z + bz * ml) * tank).project(cam);
    if (bPoint.z < 1) {
      const sx = (bPoint.x * .5 + .5) * innerWidth, sy = (-bPoint.y * .5 + .5) * innerHeight;
      dom.barrelDot.style.left = sx + 'px'; dom.barrelDot.style.top = sy + 'px';
      dom.barrelDot.style.opacity = Math.hypot(sx - innerWidth / 2, sy - innerHeight / 2) > 9 ? '.85' : '0';
    }
  }
  if (H.deadCheck && u && !u.alive && H.view !== 'free') { /* handled in hud timer */ }
  return true;
}

function toggleView() {
  if (!H.active) return;
  H.view = H.view === 'tps' ? 'fps' : 'tps'; H.camInit = false; updateCamBtn();
  pushFeed(H.view === 'fps' ? '已切到第一人称炮手视角（滚轮调瞄准倍率）' : '已切到第三人称追尾视角（滚轮调跟车距离）');
}
function updateCamBtn() { if (dom.camBtn) dom.camBtn.textContent = H.view === 'fps' ? '视角：第一人称 (V)' : '视角：第三人称 (V)'; }

function fireAlt() {
  const B = H.tw?.game?.battle, u = H.hero; if (!H.active || !B || !u?.alive || B.over || B.phase !== 'fight') return;
  const alt = u.T.alt;
  if (!alt) { pushFeed(`${HERO_TYPES.find(x => x.id === u.type)?.zh || '这辆坦克'}没有导弹副炮，主炮就是它的绝活。`); return; }
  if (u.cool2 > 0) { pushFeed(`导弹还在装填（剩余 ${u.cool2.toFixed(1)} 秒）`); return; }
  const tgt = H.lockTarget?.alive ? H.lockTarget : { x: H.aimPoint.x, y: H.aimPoint.y, z: H.aimPoint.z, alive: false, air: false };
  u.cool2 = alt.reload;
  for (let k = 0; k < alt.n; k++) B.queue.push({ t: k * alt.gap, f: () => u.alive && B.missile(u, alt, tgt, k % 2 ? .28 : -.28) });
  pushFeed(tgt.alive ? '手动发射制导导弹，锁定准星下的敌车！' : '向准星落点发射双联导弹！', 'gold');
}

function takeNext() {
  const B = H.tw?.game?.battle; if (!B || !H.active) return false;
  const next = B.alive(0).filter(u => !u.air).sort((a, b) => b.hp / b.max - a.hp / a.max || (a.type === 'segol' ? -1 : 1))[0];
  if (!next) return false;
  if (!next.heroBuffed) { next.max *= 1.5; next.hp *= 1.5; next.heroBuffed = true; }
  H.deadNotified = false; attachHero(next, false); H.camInit = false;
  const redC = B.centerOf(1); H.aimYaw = Math.atan2(redC[1] - next.z, redC[0] - next.x); H.aimPitch = -0.04;
  dom.dead.classList.remove('on'); pushFeed('已接管一辆新的己方坦克，继续战斗！', 'gold'); return true;
}

function onEvent(k, e) {
  if (!H.active) return;
  if (k === 'skill' && e?.id) {
    const t = e.team === 0 ? 0 : 1; H.skillUse[t]++;
    pushFeed(`电脑代放技能（${t === 0 ? '蓝方' : '红方'}）：${SKILL_ZH[e.id] || e.id}`, t === 0 ? '' : 'red');
  } else if (k === 'jet' && e) {
    const t = e.team === 0 ? 0 : 1; H.skillUse[t]++;
    pushFeed(`电脑呼叫战机空袭（${t === 0 ? '蓝方' : '红方'}）`, t === 0 ? '' : 'red');
  } else if (k === 'kill' && e) {
    if (e.by && H.hero && e.by.id === H.hero.id) { /* counted in damage wrapper for precision */ }
  } else if (k === 'over' && e) {
    showResult(e);
  }
}

function showResult(e) {
  if (!H.active || !dom.over) return;
  if (document.pointerLockElement) document.exitPointerLock?.();
  const win = e.winner === 0, draw = e.winner == null || e.winner < 0 || e.winner === 2;
  dom.hoTitle.textContent = draw ? '战斗结束 · 平局' : (win ? '胜利！蓝方笑到了最后' : '战败 · 红方获胜');
  dom.hoTitle.style.color = draw ? '#ffd166' : (win ? '#5bb8ff' : '#ff6b57');
  const B = H.tw.game.battle, secs = Math.max(1, Math.round(B.t - (B.fightStart || 0)));
  dom.hoDesc.innerHTML = `你亲手击毁了 <b>${H.kills}</b> 辆敌方战车 · 战斗时长 <b>${secs}</b> 秒<br>电脑托管共释放技能与空袭 <b>蓝方 ${H.skillUse[0]} 次 / 红方 ${H.skillUse[1]} 次</b>。`;
  dom.dead.classList.remove('on'); dom.over.classList.add('on');
}

function refreshHud() {
  if (!H.active || !dom.hud) return;
  const B = H.tw.game.battle, u = H.hero; if (!B || !u) return;
  const bAlive = B.alive(0).length, rAlive = B.alive(1).length;
  dom.alive.textContent = `蓝方存活 ${bAlive} 辆 : 红方存活 ${rAlive} 辆`;
  const fill = (el, list, total) => { if (el.childElementCount !== total) el.replaceChildren(...Array.from({ length: total }, () => document.createElement('i'))); [...el.children].forEach((n, i) => n.style.opacity = i < list.length ? '1' : '.2'); };
  fill(dom.hpB, B.alive(0), 7); fill(dom.hpR, B.alive(1), 7);
  dom.skillStat.textContent = `电脑托管已放技能/空袭：蓝方 ${H.skillUse[0]} 次 · 红方 ${H.skillUse[1]} 次`;
  dom.name.textContent = `${HERO_TYPES.find(x => x.id === u.type)?.zh || u.type}${u.alive ? '' : '（已损毁）'}`;
  dom.hpBar.style.width = Math.max(0, u.hp / u.max * 100) + '%'; dom.hpBar.style.background = u.hp / u.max < .3 ? '#ff5a45' : '#46d27c';
  dom.hpTxt.textContent = `${Math.max(0, Math.ceil(u.hp))}/${Math.round(u.max)}`;
  const g = u.T.gun, ready = u.cool <= 0 && u.alive;
  dom.reloadTxt.textContent = !u.alive ? '等待接管' : ready ? '主炮就绪' : `装填 ${Math.max(0, u.cool).toFixed(1)}s`;
  const prog = u.alive ? clamp(1 - u.cool / (g.reload || 3), 0, 1) : 0;
  dom.reloadIn.style.width = (prog * 100) + '%'; dom.reloadIn.style.background = ready ? '#46d27c' : '#5bb8ff';
  dom.speedTxt.textContent = `${Math.abs(u.v * 6.5).toFixed(0)} km/h`;
  const alt = u.T.alt;
  dom.altTxt.textContent = alt ? (u.cool2 <= 0 ? '导弹就绪 [F]' : `导弹 ${u.cool2.toFixed(0)}s`) : '';

  // Crosshair readiness states (color only when state changes)
  const locked = !!H.lockTarget, ally = H.lockAlly;
  dom.cross.classList.toggle('lock', locked || ally);
  dom.cross.classList.toggle('ready', ready && (u.aimErr || 0) < .06);
  dom.cross.classList.toggle('hit', performance.now() < H.hitUntil);
  dom.cross.style.opacity = u.alive ? '1' : '.25';
  dom.lockHint.textContent = document.pointerLockElement === H.tw.renderer.domElement ? '鼠标已锁定 · Esc 释放鼠标（释放后可用右键拖动或 Q/E 转炮塔）' : '点击画面锁定鼠标自由瞄准（也可右键拖动或 Q/E 转炮塔）';

  if (!u.alive && !B.over && !H.deadNotified) {
    H.deadNotified = true; H.view = 'tps'; H.camInit = false; updateCamBtn(); dom.dead.classList.add('on');
    pushFeed('你的战车被击毁！按 N 或点按钮可接管下一辆己方坦克。', 'red');
  }
  if (B.over && !dom.over.classList.contains('on')) showResult({ winner: B.over.winner });
}

function cleanupMatch() {
  const tw = H.tw, B = tw?.game?.battle;
  if (B) { B.manual = null; B.aiSkillTeams = null; if (B._heroOrigDmg) { B.damage = B._heroOrigDmg; B._heroOrigDmg = null; } }
  if (demoRef && demoRef.camPose) demoRef.camPose = null;
  if (tw?.ar && 'camPose' in tw.ar) tw.ar.camPose = null;
  H.mouseFire = false; H.keyFire = false; H.rightDrag = false; H.keys.clear();
  if (document.pointerLockElement) document.exitPointerLock?.();
  dom.dead?.classList.remove('on'); dom.over?.classList.remove('on');
}

export function exit(fromHome = false) {
  if (!H.active && !fromHome) return;
  cleanupMatch(); H.active = false;
  document.body.classList.remove('hero-mode'); dom.hud?.classList.remove('on');
  clearInterval(H.hudTimer); H.hudTimer = 0; closeModal();
  return !fromHome ? window.tw?.goHome?.() : undefined;
}

function bindInput() {
  const isBtnUi = t => !!t?.closest?.('#heroHud button, #heroModal button, #heroModal select, #heroModal .hbox');
  window.addEventListener('pointerdown', e => {
    if (!H.active || e.ctrlKey || e.metaKey) return;
    if (isBtnUi(e.target)) return; // let our own buttons work normally
    e.stopImmediatePropagation();
    if (e.target !== H.tw?.renderer?.domElement) return;
    e.preventDefault();
    const canvas = H.tw.renderer.domElement;
    try { canvas.setPointerCapture?.(e.pointerId); } catch { }
    H.activePtr = e.pointerId;
    if (e.button === 0) {
      H.mouseFire = true; H.keyFire = false; H.triggerUntil = performance.now() + 160;
      if (document.pointerLockElement !== canvas) { try { const p = canvas.requestPointerLock?.(); if (p?.catch) p.catch(() => { }); } catch { } }
    } else if (e.button === 2 || e.button === 1) { H.rightDrag = true; H.lastPtr = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }; }
  }, true);
  window.addEventListener('pointermove', e => {
    if (!H.active) return;
    if (document.pointerLockElement === H.tw?.renderer?.domElement) {
      H.aimYaw = wrap(H.aimYaw + (e.movementX || 0) * .0022); H.aimPitch = clamp(H.aimPitch - (e.movementY || 0) * .0022, -.42, .62);
      e.stopImmediatePropagation(); return;
    }
    if (H.rightDrag && H.lastPtr) {
      const dx = e.clientX - H.lastPtr.x, dy = e.clientY - H.lastPtr.y; H.lastPtr.x = e.clientX; H.lastPtr.y = e.clientY;
      H.aimYaw = wrap(H.aimYaw + dx * .006); H.aimPitch = clamp(H.aimPitch - dy * .006, -.42, .62);
      e.stopImmediatePropagation();
    }
  }, true);
  const ptrUp = e => {
    if (!H.active) return;
    if (e.pointerId === H.activePtr || e.type === 'pointercancel') { H.mouseFire = false; H.rightDrag = false; if (H.activePtr === e.pointerId) H.activePtr = null; }
    if (isBtnUi(e.target)) return;
    e.stopImmediatePropagation();
  };
  window.addEventListener('pointerup', ptrUp, true); window.addEventListener('pointercancel', ptrUp, true);
  window.addEventListener('contextmenu', e => { if (H.active) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener('wheel', e => {
    if (!H.active || isBtnUi(e.target)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (H.view === 'tps') H.camDist = clamp(H.camDist + Math.sign(e.deltaY) * .4, 2.6, 9.5);
    else H.fovFps = clamp(H.fovFps + Math.sign(e.deltaY) * 4, 28, 68);
  }, { capture: true, passive: false });
  window.addEventListener('keydown', e => {
    if (!H.active || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') return; // let browser exit pointer lock naturally
    e.stopImmediatePropagation();
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    H.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'Space') { H.keyFire = true; H.triggerUntil = performance.now() + 160; }
    else if (e.code === 'KeyV') toggleView();
    else if (e.code === 'KeyF') fireAlt();
    else if (e.code === 'KeyN' && H.hero && !H.hero.alive) takeNext();
  }, true);
  window.addEventListener('keyup', e => {
    if (!H.active) return;
    H.keys.delete(e.code); if (e.code === 'Space') H.keyFire = false;
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('blur', () => { H.keys.clear(); H.mouseFire = false; H.keyFire = false; H.rightDrag = false; });
  document.addEventListener('pointerlockchange', () => { if (H.active) H.lockHint && (H.lockHint.textContent = document.pointerLockElement ? '鼠标已锁定' : '点击画面锁定鼠标自由瞄准'); });

  H.hudTimer = setInterval(() => { if (H.active) refreshHud(); }, 90);
}

Object.assign(H, { onEvent, refreshHud, start, exit, takeNext, toggleView, fireAlt, applyCamPose });
