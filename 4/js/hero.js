// Hero ("单车统帅") shared controller for three contexts:
//   context = 'free'     : standalone virtual tabletop (index.html home entry)
//   context = 'campaign' : campaign levels on index.html (preserves level mode/objectives/stars via main.js finishLevel)
//   context = 'mp'       : multiplayer rooms on mp.html (host-authoritative manualUnits, guests send inputs via mp.js)
// Computer AI drives every unit EXCEPT player-controlled hero tanks (B.manualUnits), and optionally casts skills for all sides.
import * as THREE from 'three';
import { MAPS, getMap } from './maps.js';
import { TYPES } from './battle.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const UP = new THREE.Vector3(0, 1, 0);
export const TEAM_COLORS = ['#5bb8ff', '#ff5a45', '#46d27c'];
const TEAM_ZH = ['蓝方', '红方', '绿方'];

export const HERO_TYPES = [
  { id: 'segol', zh: '主战坦克', group: '地面战车', tag: '均衡推荐 · 双联导弹副炮 [F]', desc: '主炮手感均衡，另有独立冷却的双联制导导弹（按 F）。第一次玩选它最顺手。', armor: 4, fire: 4, speed: 3 },
  { id: 'heavy', zh: '重型坦克', group: '地面战车', tag: '厚甲重炮 · 爆炸范围大', desc: '装甲最厚，单发重炮伤害和溅射范围最大，装填慢、转身慢，适合硬推进。', armor: 5, fire: 5, speed: 1 },
  { id: 'centauro', zh: '轮式突击车', group: '地面战车', tag: '高速穿插 · 2.5秒快炮', desc: '跑得最快、转向灵活，主炮装填快，适合侧翼绕后追击；装甲较薄。', armor: 2, fire: 3, speed: 5 },
  { id: 'laser', zh: '激光坦克', group: '地面战车', tag: '持续光束 · 精准点射', desc: '发射持续灼烧光束，几乎没有弹道下坠，指哪烧哪；射击后需要较长冷却。', armor: 3, fire: 4, speed: 4 },
  { id: 'rocket', zh: '火箭发射车', group: '地面战车 · 专属视角', tag: '拉高炮击视角 + 地面落点圈', desc: '默认使用专属拉高第三人称炮击视角，地面直接画出落点预测圈；6 连发高抛火箭远程覆盖。', armor: 2, fire: 5, speed: 3 },
  { id: 'flak', zh: '防空坦克', group: '地面战车', tag: '10连发弹幕 · 对空对地', desc: '密集速射弹幕可横扫步兵般廉价的敌机与无人机，也能压制地面轻甲；单发伤害低。', armor: 3, fire: 3, speed: 4 },
  { id: 'hornet', zh: '大黄蜂无人机', group: '空中无人机', tag: '可操控飞行 · 机炮扫射', desc: '亲自开无人机！W/S 平飞、A/D 横移、R 升高 C 降低，机头自动跟随准星转向；左键 8 连发机炮扫射。', armor: 3, fire: 4, speed: 5 },
  { id: 'manta', zh: '鳐鱼无人机', group: '空中无人机', tag: '可操控飞行 · 跟踪导弹主炮', desc: '飞行重火力平台，主炮即双联跟踪导弹：准星套住敌车射出即自动追踪，没套中则飞向准星地面落点。', armor: 3, fire: 5, speed: 4 },
];
const HERO_TYPE_IDS = new Set(HERO_TYPES.map(t => t.id));
const TYPE_ZH = Object.fromEntries(HERO_TYPES.map(t => [t.id, t.zh]));
const SKILL_ZH = { airstrike: '空袭', cluster: '集束炸弹', precision: '精确打击', smoke: '烟幕弹', ew: '电磁干扰', recon: '侦察机', mine: '地雷' };
const GROUND_MIX = ['segol', 'laser', 'centauro', 'heavy', 'flak', 'rocket'];
const VIEW_ZH = { tps: '第三人称追尾', fps: '第一人称瞄准', arty: '高位炮击视角（火箭专属）' };

const H = window.twHero = {
  active: false, entering: false, context: 'free', mpIsHost: false,
  heroId: null, myTeam: 0, teamCount: 2, type: 'segol', mapId: 'crossroads',
  view: 'tps', aimYaw: 0, aimPitch: -0.06, camDist: 4.6, lookDist: 8.5, fovFps: 60, camPos: new THREE.Vector3(), camInit: false,
  m: null, keys: new Set(), mouseFire: false, keyFire: false, rightDrag: false, activePtr: null, lastPtr: null,
  aimPoint: { x: 0, y: 0, z: 0 }, lockTarget: null, lockAlly: false, hitUntil: 0,
  kills: 0, skillUse: [0, 0, 0], feedItems: [], teamTotals: { 0: 1, 1: 1 }, teamTotalsReady: false,
  hudTimer: 0, lastTickHud: 0, deadNotified: false, campaignWanted: false, blueSkillAI: true, skipSetupOnce: false, pendingDirectType: null,
  reticle: null, demoRef: null, mpExit: null, mpRequest: null, mpNotify: null, resolveUnitOwner: null, localUnitName: null,
  _tw: null, get tw() { return this._tw || window.tw; },
  get hero() { const B = this.tw?.game?.battle; return (B && this.heroId != null) ? (B.units.find(u => u.id === this.heroId) || null) : null; },
  set hero(u) { this.heroId = u ? u.id : null; },
};

let inited = false, dom = {};

function injectCss() {
  if (document.getElementById('heroCss')) return;
  const st = document.createElement('style'); st.id = 'heroCss';
  st.textContent = `
#heroEntry{position:relative}
#heroEntry small{display:block;font-size:12px;opacity:.72;font-weight:500;margin-top:2px}
body.hero-mode #tacbar,body.hero-mode #skillbar,body.hero-mode #all,body.hero-mode #unitCard,body.hero-mode #pause,
body.hero-mode #prep,body.hero-mode #mine,body.hero-mode #foe,body.hero-mode #toast,body.hero-mode #lasso,
body.hero-mode .cmdbar,body.hero-mode .skills{display:none!important}
body.hero-mode:not(.hero-campaign) #levelHud,body.hero-mode:not(.hero-campaign) #objHud{display:none!important}
body.hero-mode.hero-campaign #levelHud,body.hero-mode.hero-campaign #objHud{display:block!important}
#heroModal{position:fixed;inset:0;z-index:90;display:none;align-items:center;justify-content:center;background:rgba(8,10,14,.62);backdrop-filter:blur(8px);pointer-events:auto}
#heroModal.on{display:flex}
#heroModal .hbox{width:min(920px,95vw);max-height:92vh;overflow:auto;border-radius:22px;padding:22px 25px;background:linear-gradient(165deg,rgba(28,32,39,.96),rgba(16,18,23,.97));border:1px solid rgba(255,255,255,.14);box-shadow:0 24px 80px rgba(0,0,0,.55);color:#f5f4f0}
#heroModal h2{margin:0 0 6px;font-size:24px;letter-spacing:.5px}
#heroModal .hsub{margin:0 0 14px;color:rgba(245,244,240,.72);font-size:13.5px;line-height:1.6}
#heroTypes{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:14px}
.heroTypeCard{text-align:left;padding:12px 13px;border-radius:14px;background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.11);cursor:pointer;transition:.15s;color:#f5f4f0}
.heroTypeCard:hover{background:rgba(255,255,255,.1)}
.heroTypeCard.on{border-color:#5bb8ff;background:rgba(91,184,255,.14);box-shadow:0 0 0 3px rgba(91,184,255,.12)}
.heroTypeCard b{display:block;font-size:16px;margin-bottom:2px}
.heroTypeCard .tag{font-size:11.5px;color:#8fd0ff;font-weight:600;margin-bottom:6px}
.heroTypeCard.aircard .tag{color:#7ef0b2}
.heroTypeCard p{font-size:11.5px;line-height:1.5;color:rgba(245,244,240,.75);margin:0 0 8px}
.statline{display:flex;align-items:center;gap:6px;font-size:10.5px;color:rgba(245,244,240,.65);margin-top:2px}
.statline i{height:4px;flex:1;border-radius:3px;background:rgba(255,255,255,.12);position:relative}
.statline i b{position:absolute;inset:0 auto 0 0;border-radius:3px;background:#5bb8ff;display:block}
.hrow{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin:8px 0 12px}
.hrow label{font-size:14px;color:rgba(245,244,240,.85);display:flex;align-items:center;gap:8px}
.hrow select{background:#20252e;color:#f5f4f0;border:1px solid rgba(255,255,255,.2);border-radius:9px;padding:8px 11px;font-size:14px}
.hkeys{font-size:12px;line-height:1.85;color:rgba(245,244,240,.8);background:rgba(255,255,255,.05);padding:10px 13px;border-radius:12px;margin-bottom:16px}
.hkeys b{color:#fff;background:rgba(255,255,255,.13);padding:1px 6px;border-radius:5px;font-size:11px}
.hacts{display:flex;gap:11px;justify-content:flex-end}
.hacts button{padding:11px 22px;border-radius:12px;font-size:14.5px;font-weight:700;cursor:pointer;background:rgba(255,255,255,.13);color:#fff}
.hacts button.main{background:#f5f4f0;color:#111;font-size:15.5px;padding:11px 28px}
#heroHud{position:fixed;inset:0;z-index:35;pointer-events:none;display:none;font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);color:#f5f4f0}
#heroHud.on{display:block}
.hpanel{background:rgba(16,19,24,.74);border:1px solid rgba(255,255,255,.13);backdrop-filter:blur(8px);border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.3)}
#heroTopLeft{position:absolute;left:16px;top:14px;padding:10px 13px;width:262px}
#heroTopLeft .t1{font-size:13.5px;font-weight:800;letter-spacing:.3px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#heroTopLeft .t1 em{font-style:normal;font-size:10px;padding:2px 6px;border-radius:5px;background:rgba(91,184,255,.22);color:#8fd0ff}
#heroAlive{margin-top:6px;font-size:12.5px;font-weight:700}
#heroPipsWrap{margin-top:5px;display:flex;flex-direction:column;gap:3px}
.piprow{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700}
.pipgroup{display:flex;gap:2px;flex-wrap:wrap;max-width:190px}
.pipgroup i{width:6px;height:8px;border-radius:2px;display:block}
#heroSkillStat{margin-top:5px;font-size:11px;color:rgba(245,244,240,.75)}
#heroBtns{position:absolute;right:18px;top:16px;display:flex;gap:7px;flex-wrap:wrap;justify-content:flex-end;max-width:46vw}
body.hero-mp #heroBtns{top:50px}
body.hero-ended #heroHud{display:none!important}
#heroBtns button{pointer-events:auto;cursor:pointer;padding:8px 12px;border-radius:10px;background:rgba(16,19,24,.8);border:1px solid rgba(255,255,255,.18);font-size:12.5px;font-weight:700;color:#f5f4f0;backdrop-filter:blur(8px)}
#heroBtns button:hover{background:rgba(50,60,75,.88)}
#heroBtns button.primary{background:rgba(91,184,255,.24);border-color:rgba(91,184,255,.55)}
#heroFeed{position:absolute;left:18px;top:176px;width:275px;display:flex;flex-direction:column;gap:4px}
#heroFeed div{font-size:11px;line-height:1.38;padding:4px 8px;border-radius:8px;background:rgba(14,17,22,.58);border-left:3px solid #5bb8ff;color:rgba(245,244,240,.88)}
#heroFeed div.red{border-left-color:#ff5a45}
#heroFeed div.gold{border-left-color:#ffd166;color:#ffe6a8}
#heroFeed div.green{border-left-color:#46d27c;color:#c9f7d9}
#heroDeck{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);width:min(590px,92vw);padding:11px 15px 9px}
#heroDeck .drow{display:flex;align-items:center;gap:12px}
#hdName{font-size:14.5px;font-weight:800;white-space:nowrap;max-width:138px;overflow:hidden;text-overflow:ellipsis}
.barwrap{flex:1;min-width:76px}
.barlabel{display:flex;justify-content:space-between;font-size:10.5px;color:rgba(245,244,240,.78);margin-bottom:3px}
.bar{height:6px;border-radius:4px;background:rgba(255,255,255,.14);overflow:hidden}
.bar>i{display:block;height:100%;width:100%;border-radius:4px;background:#46d27c;transition:width .08s linear}
#hdReloadBar>i{background:#5bb8ff}
#hdAltTxt{font-size:11.5px;white-space:nowrap;color:#ffd166;font-weight:600}
.hintline{margin-top:7px;font-size:11px;color:rgba(245,244,240,.72);text-align:center;line-height:1.5}
#heroLockHint{text-align:center;font-size:10.5px;color:#8fd0ff;margin-top:2px}
#heroCross{position:absolute;left:50%;top:50%;width:52px;height:52px;transform:translate(-50%,-50%);pointer-events:none;transition:opacity .15s}
#heroCross svg{width:100%;height:100%;overflow:visible}
#heroCross .ring{fill:none;stroke:#5bb8ff;stroke-width:2;transition:stroke .1s}
#heroCross.lock .ring{stroke:#ff5a45}
#heroCross.ready .ring{stroke:#46d27c}
#heroCross.lock.ready .ring{stroke:#ff6b57}
#heroCross.hit .hitx{opacity:1}
#heroCross .hitx{opacity:0;transition:opacity .08s}
#heroBarrelDot{position:absolute;width:9px;height:9px;border-radius:50%;border:2px solid #ffd166;background:rgba(0,0,0,.35);margin:-4.5px 0 0 -4.5px;pointer-events:none;opacity:0}
.hmodal{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:24px 28px;width:min(440px,90vw);text-align:center;pointer-events:auto;display:none;z-index:40}
.hmodal.on{display:block}
.hmodal h3{margin:0 0 8px;font-size:22px}
.hmodal p{margin:0 0 18px;font-size:13.5px;color:rgba(245,244,240,.78);line-height:1.65}
.hmodal .hacts{justify-content:center;flex-wrap:wrap}
.heroSetupRow{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:10px 0 6px;padding:9px 12px;border-radius:12px;background:rgba(91,184,255,.08);border:1px solid rgba(91,184,255,.24);font-size:13px;color:inherit}
.heroSetupRow label{display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-weight:600}
`;
  document.head.appendChild(st);
}

function typeCardHtml(v) {
  const bar = n => `<i><b style="width:${n * 20}%"></b></i>`;
  return `<b>${v.zh}</b><div class="tag">${v.tag}</div><p>${v.desc}</p>
    <div class="statline"><span>生存</span>${bar(v.armor)}</div><div class="statline"><span>火力</span>${bar(v.fire)}</div><div class="statline"><span>机动</span>${bar(v.speed)}</div>`;
}

function buildDom() {
  if (dom.hud) return;
  const modal = document.createElement('div'); modal.id = 'heroModal';
  modal.innerHTML = `<div class="hbox">
    <h2>单车统帅 · 亲自驾驶一辆战车</h2>
    <p class="hsub">电脑接管全场：其余队友与敌方战车都由电脑自主走位、找掩体、开火，<b>默认双方技能与空袭也全由电脑代放</b>。你只专心开好自己这一辆——支持坦克、火箭炮与可操控无人机。</p>
    <div id="heroTypes"></div>
    <div class="hrow">
      <label>作战地图 <select id="heroMapSelect"></select></label>
      <span style="font-size:12px;color:rgba(245,244,240,.65)">自由模式首辆座驾 1.5 倍耐久 · 局内按 Tab 可随时换车（含换无人机）</span>
    </div>
    <div class="hkeys">
      <b>W</b><b>A</b><b>S</b><b>D</b> 开车（无人机为平移） &nbsp;·&nbsp; <b>R</b><b>C</b> 无人机升降 &nbsp;·&nbsp; <b>鼠标</b> 准星瞄准（点画面锁定鼠标，Esc 释放）<br>
      <b>左键</b> / <b>空格</b> 主炮开火 &nbsp;·&nbsp; <b>F</b> 副炮导弹（带导弹副炮的车型） &nbsp;·&nbsp; <b>V</b> 切换视角 &nbsp;·&nbsp; <b>Tab</b> 换车 &nbsp;·&nbsp; <b>N</b> 阵亡后接管下一辆<br>
      火箭发射车专属「高位炮击视角」：鼠标上下直接推远/拉近地面落点圈。未锁定鼠标时可按住右键拖动或 Q/E 微调炮塔。
    </div>
    <div class="hacts"><button id="heroCancelBtn">取消</button><button class="main" id="heroStartBtn">立即出击</button></div>
  </div>`;
  document.body.appendChild(modal);

  const hud = document.createElement('div'); hud.id = 'heroHud';
  hud.innerHTML = `
    <div id="heroTopLeft" class="hpanel">
      <div class="t1"><span id="hdModeTitle">单车统帅</span><em id="hdModeTag">电脑托管全军与技能</em></div>
      <div id="heroAlive">蓝方 0 : 0 红方</div>
      <div id="heroPipsWrap"></div>
      <div id="heroSkillStat">电脑已放技能：0</div>
    </div>
    <div id="heroBtns">
      <button id="heroCamBtn" class="primary">视角：第三人称 (V)</button>
      <button id="heroSwitchBtn" title="循环切换己方存活的其他战车或无人机">换车 (Tab)</button>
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
      <div class="hintline" id="hdHintLine">WASD 开车 · 左键/空格 开炮 · F 导弹 · V 视角 · Tab 换车 · 阵亡 N 接管</div>
      <div id="heroLockHint">点击画面锁定鼠标自由瞄准（Esc 释放鼠标）</div>
    </div>
    <div id="heroCross"><svg viewBox="0 0 52 52"><circle class="ring" cx="26" cy="26" r="15"/><path stroke="rgba(255,255,255,.85)" stroke-width="2" d="M26 3v9M26 40v9M3 26h9M40 26h9"/><circle cx="26" cy="26" r="1.8" fill="#fff"/><path class="hitx" stroke="#ffd166" stroke-width="3" d="M14 14l6 6M38 14l-6 6M14 38l6-6M38 38l-6-6"/></svg></div>
    <div id="heroBarrelDot"></div>
    <div id="heroDead" class="hmodal hpanel">
      <h3>你的座驾被击毁了</h3>
      <p id="heroDeadDesc">电脑仍在指挥其余队友继续战斗。你可以立刻接管下一辆完好的己方战车，或者留在原地看电脑打完这一局。</p>
      <div class="hacts"><button class="main" id="heroTakeNextBtn">接管下一辆（N）</button><button id="heroWatchBtn">看电脑打完</button></div>
    </div>
    <div id="heroOver" class="hmodal hpanel">
      <h3 id="hoTitle">战斗结束</h3><p id="hoDesc"></p>
      <div class="hacts"><button class="main" id="hoAgainBtn">再来一局</button><button id="hoSetupBtn">换车型 / 地图</button><button id="hoExitBtn">返回首页</button></div>
    </div>`;
  document.body.appendChild(hud);

  dom = {
    modal, hud, types: modal.querySelector('#heroTypes'), mapSel: modal.querySelector('#heroMapSelect'),
    cross: hud.querySelector('#heroCross'), barrelDot: hud.querySelector('#heroBarrelDot'),
    modeTitle: hud.querySelector('#hdModeTitle'), modeTag: hud.querySelector('#hdModeTag'),
    alive: hud.querySelector('#heroAlive'), pipsWrap: hud.querySelector('#heroPipsWrap'), skillStat: hud.querySelector('#heroSkillStat'),
    feed: hud.querySelector('#heroFeed'),
    name: hud.querySelector('#hdName'), hpBar: hud.querySelector('#hdHpBar'), hpTxt: hud.querySelector('#hdHpTxt'),
    reloadTxt: hud.querySelector('#hdReloadTxt'), reloadIn: hud.querySelector('#hdReloadIn'), altTxt: hud.querySelector('#hdAltTxt'),
    speedTxt: hud.querySelector('#hdSpeedTxt'), hintLine: hud.querySelector('#hdHintLine'), lockHint: hud.querySelector('#heroLockHint'),
    camBtn: hud.querySelector('#heroCamBtn'), switchBtn: hud.querySelector('#heroSwitchBtn'), restartBtn: hud.querySelector('#heroRestartBtn'), exitBtn: hud.querySelector('#heroExitBtn'),
    dead: hud.querySelector('#heroDead'), takeNextBtn: hud.querySelector('#heroTakeNextBtn'),
    over: hud.querySelector('#heroOver'), hoTitle: hud.querySelector('#hoTitle'), hoDesc: hud.querySelector('#hoDesc'),
  };

  for (const v of HERO_TYPES) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'heroTypeCard' + (v.group.includes('无人机') ? ' aircard' : '') + (v.id === H.type ? ' on' : '');
    b.dataset.type = v.id; b.innerHTML = typeCardHtml(v);
    b.onclick = () => { H.type = v.id; for (const q of dom.types.children) q.classList.toggle('on', q.dataset.type === v.id); };
    dom.types.appendChild(b);
  }
  for (const m of MAPS) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.nameZh || m.name || m.id; dom.mapSel.appendChild(o); }
  dom.mapSel.value = H.mapId;

  modal.querySelector('#heroCancelBtn').onclick = () => closeModal();
  modal.querySelector('.hbox').addEventListener('click', e => e.stopPropagation());
  modal.querySelector('#heroStartBtn').onclick = () => { H.mapId = dom.mapSel.value || 'crossroads'; H.type = H.type || 'segol'; closeModal(); start({ mapId: H.mapId, type: H.type }); };
  dom.camBtn.onclick = () => toggleView();
  dom.switchBtn.onclick = () => switchUnit(1);
  dom.restartBtn.onclick = () => { if (!H.active || H.entering || H.context === 'mp') return; start({ mapId: H.mapId, type: H.type }); };
  dom.exitBtn.onclick = () => { if (H.context === 'mp') H.mpExit?.(); else exit(false); };
  hud.querySelector('#heroTakeNextBtn').onclick = () => takeNext();
  hud.querySelector('#heroWatchBtn').onclick = () => { dom.dead.classList.remove('on'); };
  hud.querySelector('#hoAgainBtn').onclick = () => start({ mapId: H.mapId, type: H.type });
  hud.querySelector('#hoSetupBtn').onclick = async () => { if (H.active) exit(true); openModal(); };
  hud.querySelector('#hoExitBtn').onclick = () => exit(false);
}

function injectCampaignEntries() {
  const briefActs = document.querySelector('#levelBrief .acts');
  if (briefActs && !document.getElementById('lvHeroStart')) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.id = 'lvHeroStart';
    b.textContent = '单车统帅出战'; b.title = '亲自驾驶编队中的一辆坦克或无人机，其余坦克由电脑托管';
    b.onclick = () => {
      H._tw = window.tw; if (!window.tw) return;
      H.campaignWanted = true; H.blueSkillAI = true; H.skipSetupOnce = true; H.pendingDirectType = null;
      closeModal();
      document.getElementById('lvStart')?.click(); // reuse official startLevel flow (skips setup modal via consumeSkipSetup)
      if (dom.setupHeroToggle) dom.setupHeroToggle.checked = true;
      if (dom.setupHeroSkillAI) dom.setupHeroSkillAI.checked = true;
    };
    const lvStart = document.getElementById('lvStart'); if (lvStart) lvStart.insertAdjacentElement('afterend', b); else briefActs.appendChild(b);
  }
  const setupCard = document.querySelector('#setup .card');
  if (setupCard && !document.getElementById('setupHeroToggle')) {
    const row = document.createElement('div'); row.className = 'heroSetupRow';
    row.innerHTML = `<label title="开启后你只亲自驾驶编队中的一辆坦克或无人机，其余坦克由电脑走位开火"><input type="checkbox" id="setupHeroToggle"> 英雄模式：亲自开一辆，其余交给电脑</label>` +
      `<label style="font-weight:400;opacity:.88" title="开启则电脑替双方释放战术技能与空袭；关闭则红方电脑照放、蓝方不自动放技能"><input type="checkbox" id="setupHeroSkillAI" checked> 电脑同时代放蓝方技能</label>`;
    const acts = setupCard.querySelector('.acts');
    if (acts) setupCard.insertBefore(row, acts); else setupCard.appendChild(row);
    const tg = row.querySelector('#setupHeroToggle'), sa = row.querySelector('#setupHeroSkillAI');
    dom.setupHeroToggle = tg; dom.setupHeroSkillAI = sa;
    tg.addEventListener('change', () => { H.campaignWanted = tg.checked; H.blueSkillAI = sa.checked; if (!tg.checked) H.skipSetupOnce = false; });
    sa.addEventListener('change', () => { H.blueSkillAI = sa.checked; });
  }
}

export function initHero() {
  if (inited) return; inited = true;
  injectCss(); buildDom(); bindInput();
  const twMode = !window.TW_MP;
  if (twMode) {
    const v = document.querySelector('#virtual');
    if (v && v.parentElement && !document.getElementById('heroEntry')) {
      const b = document.createElement('button'); b.className = 'btn'; b.id = 'heroEntry';
      b.innerHTML = '单车统帅（亲自开一辆）<small style="display:block;font-size:11px;opacity:.72;font-weight:500;margin-top:1px">电脑托管其余坦克与技能 · 支持坦克 / 火箭 / 无人机</small>';
      b.onclick = () => { H._tw = window.tw; if (!H.active) openModal(); };
      v.insertAdjacentElement('afterend', b);
    }
    injectCampaignEntries();
  }
}

function openModal() {
  injectCss(); if (!dom.modal) buildDom();
  for (const q of dom.types.children) q.classList.toggle('on', q.dataset.type === H.type);
  dom.mapSel.value = H.mapId; dom.modal.classList.add('on');
}
function closeModal() { if (dom.modal) dom.modal.classList.remove('on'); }

// ---------------- Session lifecycle ----------------

// Attaches hero HUD/camera/manual control to the CURRENT tw.game.battle (caller must have created it).
function attachToBattle(o = {}) {
  const tw = H.tw, G = tw.game, B = G.battle; if (!B) throw new Error('没有可附加的战斗实例');
  cleanupMatch();
  H.context = o.context || 'free'; H.mpIsHost = !!o.mpIsHost; H.myTeam = o.myTeam ?? 0; H.teamCount = o.teamCount || B.teamCount || 2;
  H.mapId = o.mapId || tw.ar?.mapId || H.mapId; H.type = o.unitType && TYPES[o.unitType] ? o.unitType : 'segol';
  H.blueSkillAI = o.blueSkillAI !== undefined ? o.blueSkillAI : H.blueSkillAI;
  H.active = true; H.kills = 0; H.skillUse = [0, 0, 0]; H.feedItems = []; H.hitUntil = 0; H.deadNotified = false; H.camInit = false;
  H.keys.clear(); H.mouseFire = false; H.keyFire = false; H.rightDrag = false; H.lockTarget = null; H.lockAlly = false;
  H.teamTotals = {}; for (let t = 0; t < H.teamCount; t++) H.teamTotals[t] = Math.max(1, B.units.filter(u => u.team === t).length);
  H.teamTotalsReady = true;

  const aiTeamsForSkills = H.context === 'campaign'
    ? (H.blueSkillAI ? Array.from({ length: H.teamCount }, (_, t) => t) : Array.from({ length: H.teamCount - 1 }, (_, k) => k + 1))
    : Array.from({ length: H.teamCount }, (_, t) => t);
  B.aiSkillTeams = new Set(aiTeamsForSkills);
  B.heroPlayerIds = B.heroPlayerIds || new Set(); // optional multi-player tracking on MP host

  document.body.classList.add('hero-mode');
  document.body.classList.toggle('hero-campaign', H.context === 'campaign');
  document.body.classList.toggle('hero-mp', H.context === 'mp');
  document.body.classList.remove('hero-ended');
  dom.hud.classList.add('on'); dom.dead.classList.remove('on'); dom.over.classList.remove('on');
  dom.modeTitle.textContent = H.context === 'campaign' ? `战役英雄模式 · 第 ${tw.activeLevel?.no ?? '?'} 关` : H.context === 'mp' ? '联机英雄模式' : '单车统帅';
  dom.modeTag.textContent = H.context === 'mp' ? (H.mpIsHost ? '房主托管其余坦克' : '房主托管其余坦克') : (H.context === 'campaign' ? '其余坦克电脑托管' : '电脑托管全军与技能');
  dom.restartBtn.style.display = H.context === 'mp' ? 'none' : '';
  dom.exitBtn.textContent = H.context === 'mp' ? '退出联机' : '退出模式';

  feedReset();
  tw.toast(null, 'load'); tw.toast(null, 'aim');
  attachDamageFeedback(B);
  ensureHudTimer();
  const demo = tw.ar; H.demoRef = demo; if (demo) { demo.drift = false; demo.camPose = applyCamPose; }
  tw.hudTactical?.(); refreshHud();
}

function attachDamageFeedback(B) {
  if (B._heroDmgWrapped) return; B._heroDmgWrapped = true;
  const origDmg = B.damage.bind(B);
  B.damage = (e, dmg, by, dx, dz, kind) => {
    const wasAlive = e?.alive, hpBefore = e?.hp ?? 0;
    origDmg(e, dmg, by, dx, dz, kind);
    if (!by || !e || by.team === e.team) return;
    // Attribute hit feedback to whichever hero player owns the firing unit
    const owner = H.resolveUnitOwner ? H.resolveUnitOwner(by.id) : (H.context !== 'mp' && by.id === H.heroId ? (H.localUnitName || '__local') : null);
    if (!owner && H.context === 'mp') return;
    const killed = wasAlive && !e.alive;
    if (owner && H.mpNotify && H.localUnitName && owner !== H.localUnitName) H.mpNotify(owner, { kind: killed ? 'kill' : 'hit', dmg: hpBefore - e.hp });
    else if (owner) registerHit(killed, hpBefore - e.hp, e);
  };
  B._heroOrigDmg = origDmg;
}

function registerHit(killed, dmg, e) {
  H.hitUntil = performance.now() + 130;
  if (killed) { H.kills++; pushFeed(`你击毁了敌方 ${TYPE_ZH[e?.type] || '战车'}！（本局第 ${H.kills} 辆）`, 'gold'); }
}

function ensureHudTimer() {
  clearInterval(H.hudTimer);
  H.hudTimer = setInterval(() => { if (H.active) refreshHud(); }, 90);
}

async function start(opts = {}) {
  if (!dom.hud) initHero();
  if (H.entering) return; H.entering = true;
  const mapId = getMap(opts.mapId || H.mapId || 'crossroads').id, wantType = TYPES[opts.type] ? opts.type : 'segol';
  H.mapId = mapId; H.type = wantType; H.campaignWanted = false; H.skipSetupOnce = false;
  try {
    const tw = H.tw; H._tw = tw; if (!tw) throw new Error('游戏尚未就绪');
    cleanupMatch(); H.active = false; H.campaignWanted = false; document.body.classList.remove('hero-mode', 'hero-campaign', 'hero-mp'); dom.hud.classList.remove('on'); closeModal(); tw.cancelPendingFlow?.();
    tw.beginFreeMode?.(); tw.setPaused?.(false); tw.toast(null, 'aim'); tw.show('fight');
    const surface = await tw.ensureDemoMap(mapId), plan = tw.plan(surface), tank = plan.size;
    tw.setSurface(surface, tank); tw.game.setSurface(surface, tank); tw.setDemoMode(false);
    const demo = tw.ar; demo.drift = false; demo.recenter();

    const groundList = TYPES[wantType].air ? ['segol', 'laser', 'heavy', 'centauro', 'flak', 'rocket'] : [wantType, ...GROUND_MIX.filter(t => t !== wantType)].slice(0, 6);
    const airList = TYPES[wantType].air ? [wantType, wantType === 'manta' ? 'hornet' : 'manta'] : ['hornet', 'manta'];
    const comp = [...groundList, ...airList];

    G_startBattle(tw, { comp, wantType, seed: opts.seed, mode: 'annihilation', prep: 0 });
  } catch (e) {
    console.error(e); cleanupMatch(); H.active = false; window.tw?.goHome?.();
    alert('进入单车统帅模式失败：' + (e?.message || e));
  } finally { H.entering = false; }
}

function G_startBattle(tw, { comp, wantType, seed, mode = 'annihilation', prep = 0, rules = null, drones = 2, extra = {} }) {
  const G = tw.game;
  const B = G.start({
    seed: seed ?? ((Math.random() * 1e9) | 0), count: comp.length, drones, human: 0,
    mode, prep, rules: rules || { enemyMines: 0, timeLimit: 0 }, army: [comp, [...comp]],
    aiSkillTeams: [0, 1], ...extra,
  });
  G.deploy = 0.15;
  const myTeam = extra.human ?? 0;
  const hero = pickInitialUnit(B, myTeam, wantType);
  attachToBattle({ context: extra.heroContext || 'free', unitType: wantType, myTeam: hero ? hero.team : myTeam, teamCount: B.teamCount || 2, mpIsHost: !!extra.mpIsHost, blueSkillAI: extra.blueSkillAI });
  if (hero) {
    const mult = H.context === 'mp' ? 1 : 1.5;
    buffUnit(hero, mult);
    bindLocalHeroUnit(hero, true);
  }
  const redC = enemyCenter(B, H.myTeam), aimYaw = hero ? Math.atan2(redC[1] - hero.z, redC[0] - hero.x) : 0;
  H.aimYaw = aimYaw; H.aimPitch = TYPES[wantType]?.air ? -0.12 : -0.06;
  if (hero) { hero.a = wrap(aimYaw); if (!hero.air) { hero.tur = 0; hero.gp = 0; } const hv = G.vis.get(hero.id); if (hv) { hv.delay = 0; hv.fall = 0; hv.landed = true; } }
  pushFeed(H.context === 'mp' ? '电脑托管其余所有坦克与双方技能，你的座驾听你的。' : '电脑已接管其余坦克与双方技能，你的炮塔和扳机归你掌控。', 'gold');
  updateCamBtn(); refreshHud();
}

function buffUnit(u, mult) {
  if (mult !== 1 && u && !u.heroBuffed) { u.max *= mult; u.hp = u.max; u.heroBuffed = true; }
}

function pickInitialUnit(B, team, wantType, excludeIds = new Set()) {
  const pool = B.units.filter(u => u.team === team && u.alive && !excludeIds.has(u.id));
  return pool.find(u => u.type === wantType) || pool.find(u => TYPES[u.type]?.air === TYPES[wantType]?.air) || pool[0] || null;
}

function bindLocalHeroUnit(u, keepAim) {
  const B = H.tw.game.battle; if (!u || !B) return;
  const old = H.m || {};
  H.heroId = u.id;
  H.m = {
    id: u.id, fwd: 0, turn: 0, strafe: 0, climb: 0, alt: u.air ? Math.max(u.y, u.T.alt0 || 2) : 2,
    aimYaw: H.aimYaw, aimPitch: H.aimPitch, aimX: old.aimX ?? u.x, aimY: old.aimY ?? u.y, aimZ: old.aimZ ?? u.z,
    fire: false, altSeq: old.altSeq || 0, _altDone: old.altSeq || 0, lockTarget: null,
  };
  if (H.context !== 'mp' || H.mpIsHost) B.manualUnits.set(u.id, H.m);
  if (H.context !== 'mp') B.manual = H.m; // legacy single-player handle & regression visibility
  H.view = u.type === 'rocket' ? 'arty' : 'tps';
  H.camDist = u.air ? 5.2 : (u.type === 'rocket' ? 9.2 : 4.6);
  H.lookDist = 8.5; H.fovFps = 60; H.camInit = false; H.deadNotified = false;
  if (!keepAim) { const ec = enemyCenter(B, H.myTeam); H.aimYaw = Math.atan2(ec[1] - u.z, ec[0] - u.x); }
  dom.dead.classList.remove('on'); updateCamBtn();
}

// ---------------- Multiplayer integration API (called by mp.js) ----------------
function attachMp(o = {}) {
  const tw = H.tw; H._tw = tw || window.tw;
  attachToBattle({ context: 'mp', unitType: o.unitType || 'segol', myTeam: o.myTeam ?? 0, teamCount: o.teamCount || 2, mpIsHost: !!o.host });
  H.mpExit = o.mpExit || null; H.mpRequest = o.mpRequest || null; H.mpNotify = o.mpNotify || null;
  H.resolveUnitOwner = o.resolveUnitOwner || null; H.localUnitName = o.localName || null;
  if (o.unitId != null) {
    const u = H.tw.game.battle.units.find(x => x.id === o.unitId);
    if (u) {
      if (H.mpIsHost) { buffUnit(u, 1); bindLocalHeroUnit(u, true); }
      else bindLocalHeroUnit(u, true);
      H.aimYaw = Math.atan2(enemyCenter(H.tw.game.battle, H.myTeam)[1] - u.z, enemyCenter(H.tw.game.battle, H.myTeam)[0] - u.x);
      H.m.aimYaw = H.aimYaw;
    }
  }
}
function setMpHeroUnit(id) {
  if (id == null || id === H.heroId) return;
  const B = H.tw?.game?.battle; if (!B) return;
  const u = B.units.find(x => x.id === id); if (!u) return;
  const prevId = H.heroId, seq = H.m?.altSeq || 0;
  H.heroId = u.id; H.deadNotified = false; dom.dead.classList.remove('on');
  H.view = u.type === 'rocket' ? 'arty' : 'tps'; H.camDist = u.air ? 5.2 : (u.type === 'rocket' ? 9.2 : 4.6); H.lookDist = 8.5; H.camInit = false;
  H.m = { id: u.id, fwd: 0, turn: 0, strafe: 0, climb: 0, alt: u.y || u.T.alt0 || 2, aimYaw: H.aimYaw, aimPitch: H.aimPitch, aimX: u.x, aimY: u.y, aimZ: u.z, fire: false, altSeq: seq, _altDone: seq, lockTarget: null };
  if (H.mpIsHost) { if (prevId != null && prevId !== u.id) B.manualUnits.delete(prevId); B.manualUnits.set(u.id, H.m); }
  updateCamBtn(); refreshHud();
}

function getNetInput() {
  const m = H.m, u = H.hero; if (!m) return null;
  return {
    fwd: m.fwd, turn: m.turn, strafe: m.strafe, climb: m.climb,
    aimYaw: +H.aimYaw.toFixed(4), aimX: +(m.aimX || 0).toFixed(2), aimY: +(m.aimY || 0).toFixed(2), aimZ: +(m.aimZ || 0).toFixed(2),
    fire: !!(H.mouseFire || H.keyFire || performance.now() < (H.triggerUntil || 0)),
    altSeq: m.altSeq || 0, lockId: H.lockTarget?.alive ? H.lockTarget.id : 0,
  };
}

// Gentle client-side prediction + soft server correction for the guest's own driven vehicle (runs inside mp.js G.update)
function predictSelf(dt) {
  if (!H.active || H.context !== 'mp' || H.mpIsHost) return;
  const u = H.hero, B = H.tw?.game?.battle; if (!u || !u.alive || u.rx == null || B?.phase !== 'fight' || B?.over) return;
  const m = H.m, T = u.T, dtC = Math.min(.05, dt || .016);
  if (u.air) {
    const face = H.aimYaw, c = Math.cos(face), s = Math.sin(face), fwd = m.fwd || 0, st = m.strafe || 0, sp = T.speed * 1.05;
    const wx = (c * fwd - s * st) * sp, wz = (s * fwd + c * st) * sp;
    u.x += wx * dtC * .55; u.z += wz * dtC * .55;
    u.a = wrap(u.a + wrap(face - u.a) * Math.min(1, dtC * 5));
    m.alt = clamp((m.alt || T.alt0 || 2) + (m.climb || 0) * dtC * 1.8, 1.05, 5.4);
  } else {
    const wantV = (m.fwd || 0) * T.speed * .95, wantW = (m.turn || 0) * T.turn;
    u.v += clamp(wantV - (u.v || 0), -4 * dtC, 4 * dtC); u.a = wrap(u.a + (m.turn || 0) * wantW * dtC * .85);
    u.x += Math.cos(u.a) * u.v * dtC * .55; u.z += Math.sin(u.a) * u.v * dtC * .55;
  }
  // Soft correction toward latest authoritative snapshot position (smooth, no rubber-banding for small errors)
  const ex = u.rx - u.x, ez = u.rz - u.z, err = Math.hypot(ex, ez), k = 1 - Math.exp(-dtC * (err > 2 ? 10 : 2.6));
  u.x += ex * k; u.z += ez * k;
  if (u.ry != null) u.y += (u.ry - u.y) * (1 - Math.exp(-dtC * 3));
  if (u.ra != null) u.a = wrap(u.a + wrap(u.ra - u.a) * (1 - Math.exp(-dtC * 2.2)));
  if (u.rtur != null && !m.fire) u.tur = wrap(u.tur + wrap(u.rtur - u.tur) * (1 - Math.exp(-dtC * 4)));
}

// ---------------- Helpers & controls ----------------
function enemyCenter(B, myTeam) {
  const foes = B.units.filter(u => u.alive && u.team !== myTeam);
  if (foes.length) return [foes.reduce((s, u) => s + u.x, 0) / foes.length, foes.reduce((s, u) => s + u.z, 0) / foes.length];
  return B.centerOf ? B.centerOf((myTeam + 1) % (B.teamCount || 2)) : [0, 0];
}

function updateControl(dt) {
  if (!H.active || !H.m) return;
  const k = H.keys, u = H.hero, alive = !!u?.alive;
  H.m.fwd = alive ? ((k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)) : 0;
  const side = alive ? ((k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0)) : 0;
  H.m.turn = u?.air ? 0 : side; H.m.strafe = u?.air ? side : 0;
  H.m.climb = u?.air && alive ? ((k.has('KeyR') ? 1 : 0) - (k.has('KeyC') ? 1 : 0)) : 0;
  const kt = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
  if (kt) { H.aimYaw = wrap(H.aimYaw + kt * dt * 1.4); if (H.view === 'arty') H.lookDist = clamp(H.lookDist - ((k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0)) * dt * 9, 3.4, 14.5); }
  H.m.aimYaw = H.aimYaw;
  H.m.fire = alive && (H.mouseFire || H.keyFire || performance.now() < (H.triggerUntil || 0));
  H.m.id = H.heroId;
}

function applyCamPose(cam, dt) {
  if (!H.active) return false;
  const G = H.tw.game, B = G.battle, u = H.hero; if (!B || !G.field) return false;
  const dtC = Math.min(.05, dt || .016);
  updateControl(dtC);
  const S = u ? u.T.size : 1.1, tank = G.tank || .06;
  const fx = Math.cos(H.aimYaw) * Math.cos(H.aimPitch), fy = Math.sin(H.aimPitch), fz = Math.sin(H.aimYaw) * Math.cos(H.aimPitch);
  const flatX = Math.cos(H.aimYaw), flatZ = Math.sin(H.aimYaw);
  let dx, dy, dz, fov, lookAtPt = null;

  if (!u) { dx = 0; dy = 14; dz = -14; fov = 56; }
  else if (H.view === 'fps') {
    fov = H.fovFps;
    if (u.air) { dx = u.x + flatX * .5 * S; dy = u.y + .05 * S; dz = u.z + flatZ * .5 * S; }
    else { dx = u.x - flatX * .06 * S; dy = u.y + .43 * S; dz = u.z - flatZ * .06 * S; }
  } else if (H.view === 'arty' && u.type === 'rocket' && u.alive) {
    // Elevated artillery third-person camera: high behind the launcher, looking straight down at the ground reticle point.
    fov = 54;
    const px = u.x, py = u.y, pz = u.z, back = H.camDist * .62, height = H.camDist * .85;
    dx = px - flatX * back; dy = py + height; dz = pz - flatZ * back;
    // Frame hero tank cleanly above the bottom HUD deck; the landing reticle itself sits at H.lookDist ahead.
    const ahead = clamp(H.lookDist * .25, 1.0, 3.6);
    const lx = px + flatX * ahead, lz = pz + flatZ * ahead, ly = Math.max(0, B.f.solid(lx, lz) || 0);
    lookAtPt = { x: lx, y: ly, z: lz };
  } else {
    fov = 56;
    const S2 = u?.air ? 1.05 : S;
    const wantD = u?.alive ? H.camDist : Math.max(H.camDist, 7.2), h = (u?.alive ? (u.air ? 1.45 : 1.55) : 2.8) * S2;
    const px = u ? u.x : 0, py = u ? u.y : 0, pz = u ? u.z : 0;
    let dist = wantD;
    for (let i = 1; i <= 12; i++) {
      const f = i / 12, cx = px - flatX * wantD * f, cz = pz - flatZ * wantD * f, cy = py + h * (0.35 + 0.65 * f);
      const floor = B.f.solid(cx, cz);
      if (floor + .32 > cy) { dist = Math.max(1.9, wantD * (i - 1) / 12); break; }
    }
    dx = px - flatX * dist; dy = Math.max(py + h * .7, B.f.solid(dx, dz) + .45, py + h); dz = pz - flatZ * dist;
  }

  const kp = H.camInit ? 1 - Math.exp(-Math.min(.05, dtC) * (H.view === 'fps' ? 34 : 14)) : 1;
  H.camPos.x += (dx - H.camPos.x) * kp; H.camPos.y += (dy - H.camPos.y) * kp; H.camPos.z += (dz - H.camPos.z) * kp; H.camInit = true;

  let dirX = fx, dirY = fy, dirZ = fz;
  if (lookAtPt) { const vx = lookAtPt.x - H.camPos.x, vy = lookAtPt.y - H.camPos.y, vz = lookAtPt.z - H.camPos.z, vl = Math.hypot(vx, vy, vz) || 1; dirX = vx / vl; dirY = vy / vl; dirZ = vz / vl; }
  const eye = new THREE.Vector3(H.camPos.x * tank, H.camPos.y * tank, H.camPos.z * tank), tgt = new THREE.Vector3((H.camPos.x + dirX * 10) * tank, (H.camPos.y + dirY * 10) * tank, (H.camPos.z + dirZ * 10) * tank);
  const lookM = new THREE.Matrix4().lookAt(eye, tgt, UP);
  cam.position.copy(eye); cam.quaternion.setFromRotationMatrix(lookM); cam.fov = fov; cam.near = .02; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  // Hide own drone airframe/rotors in FPV so rotors never block the sight picture; G.update restores visibility before next render tick
  if (u) { const v = G.vis.get(u.id); if (v?.root) v.root.visible = !(H.view === 'fps' && u.air); }

  // Crosshair ray (game units) -> exact convergence point for manual turret
  const m = H.m;
  if (m && u) {
    const ox = H.camPos.x, oy = H.camPos.y, oz = H.camPos.z, L = 48, h = B.f.hit(ox, oy, oz, ox + dirX * L, oy + dirY * L, oz + dirZ * L);
    let bestT = h ? h.t * L : L, hitU = null;
    for (const e of B.units) {
      if (!e.alive || e.id === u.id) continue;
      const t = B.ray(e, ox, oy, oz, dirX, dirY, dirZ, bestT);
      if (t != null && t < bestT) { bestT = t; hitU = e; }
    }
    let ax = ox + dirX * bestT, ay = oy + dirY * bestT, az = oz + dirZ * bestT;
    H.lockAlly = !!(hitU && hitU.team === u.team);
    H.lockTarget = hitU && hitU.team !== u.team ? hitU : null;
    if (u.type === 'rocket') {
      if (H.view === 'arty') {
        // Artillery aiming is exact polar placement around the launcher: landing circle = aim point = crosshair position
        const distR = clamp(H.lookDist, 3.4, 14.5), bx = B.f.bounds;
        ax = clamp(u.x + flatX * distR, bx.minx + .4, bx.maxx - .4); az = clamp(u.z + flatZ * distR, bx.minz + .4, bx.maxz - .4);
        ay = Math.max(0, B.f.solid(ax, az) || 0);
        let nearE = null, ndE = 2.1;
        for (const e of B.units) if (e.alive && e.team !== u.team) { const d = Math.hypot(e.x - ax, e.z - az); if (d < ndE) { ndE = d; nearE = e; } }
        H.lockTarget = nearE;
      } else {
        const rx = ax - u.x, rz = az - u.z, rd = Math.hypot(rx, rz) || 1, cd = clamp(rd, 3.4, 14.6);
        ax = u.x + rx / rd * cd; az = u.z + rz / rd * cd; ay = Math.max(0, B.f.solid(ax, az) || 0);
      }
    }
    m.aimX = ax; m.aimY = ay; m.aimZ = az; m.lockTarget = H.lockTarget; m.aimYaw = H.aimYaw;
    H.aimPoint = { x: ax, y: ay, z: az };

    // Ground impact circle for rocket launchers
    if (u.type === 'rocket') {
      if (!H.reticle) { H.reticle = G.makeRing(); G.scene.add(H.reticle); }
      else if (H.reticle.parent !== G.scene) G.scene.add(H.reticle);
      H.reticle.visible = true; H.reticle.position.set(ax, ay + .04, az); H.reticle.scale.set(1.45, 1, 1.45);
      H.reticle.material.uniforms.col.value.set(u.cool <= 0 && u.alive ? '#ffd166' : '#ff8a3d');
      H.reticle.material.uniforms.t.value = performance.now() / 1000;
    } else if (H.reticle) H.reticle.visible = false;

    // Barrel direction indicator dot on screen (not needed for top-down artillery circle, still helpful for range/aim)
    const ang = u.a + u.tur, cp = Math.cos(u.gp), bx = Math.cos(ang) * cp, by = Math.sin(u.gp), bz = Math.sin(ang) * cp;
    const ml = Math.hypot(u.x - ax, u.z - az) || 6, bPoint = new THREE.Vector3((u.x + bx * ml) * tank, (u.y + (u.air ? 0 : .34 * S) + by * ml) * tank, (u.z + bz * ml) * tank).project(cam);
    if (bPoint.z < 1 && u.type !== 'rocket') {
      const sx = (bPoint.x * .5 + .5) * innerWidth, sy = (-bPoint.y * .5 + .5) * innerHeight;
      dom.barrelDot.style.left = sx + 'px'; dom.barrelDot.style.top = sy + 'px';
      dom.barrelDot.style.opacity = Math.hypot(sx - innerWidth / 2, sy - innerHeight / 2) > 9 ? '.85' : '0';
    } else dom.barrelDot.style.opacity = '0';
    // In artillery view place the crosshair right inside the landing circle so what you see is exactly what you hit
    if (u.type === 'rocket' && H.view === 'arty') {
      const sp = new THREE.Vector3(ax * tank, (ay + .05) * tank, az * tank).project(cam);
      if (sp.z < 1) { dom.cross.style.left = ((sp.x * .5 + .5) * 100).toFixed(2) + '%'; dom.cross.style.top = ((.5 - sp.y * .5) * 100).toFixed(2) + '%'; }
      else { dom.cross.style.left = '50%'; dom.cross.style.top = '50%'; }
    } else { dom.cross.style.left = '50%'; dom.cross.style.top = '50%'; }
  }
  return true;
}

function viewOrder(u) { return u?.type === 'rocket' ? ['arty', 'tps', 'fps'] : ['tps', 'fps']; }
function toggleView() {
  if (!H.active) return;
  const order = viewOrder(H.hero), idx = order.indexOf(H.view);
  H.view = order[(idx + 1) % order.length]; H.camInit = false; updateCamBtn();
  pushFeed(`已切换到 ${VIEW_ZH[H.view]}${H.view === 'arty' ? '（鼠标上下推拉落点，滚轮调高度）' : ''}`);
}
function updateCamBtn() {
  if (!dom.camBtn) return;
  const label = H.view === 'fps' ? (H.hero?.air ? '第一人称机腹视角' : '第一人称炮手视角') : (H.view === 'arty' ? '高位炮击视角' : '第三人称追尾视角');
  dom.camBtn.textContent = `视角：${label} (V)`;
}

function fireAlt() {
  const B = H.tw?.game?.battle, u = H.hero; if (!H.active || !B || !u?.alive || B.over || B.phase !== 'fight' || !H.m) return false;
  const alt = u.T.alt;
  if (!alt) { pushFeed(u.air ? '这架无人机的主炮本身就是导弹，直接按左键或空格发射！' : '这辆战车没有额外导弹副炮，用主炮输出即可。'); return false; }
  if (u.cool2 > 0) { pushFeed(`导弹副炮装填中（剩余 ${u.cool2.toFixed(1)} 秒）`); return false; }
  H.m.altSeq = (H.m.altSeq || 0) + 1;
  pushFeed('手动发射双联制导导弹！', 'gold');
  return true;
}

function otherControlledIds() {
  if (H.context !== 'mp' || !H.otherUnitIds) return new Set();
  return new Set(H.otherUnitIds());
}

function takeNext() {
  if (!H.active) return false;
  if (H.context === 'mp') { H.mpRequest?.('take'); return true; }
  return switchUnit(1, true);
}

function switchUnit(dir = 1, onlyOnDead = false) {
  const B = H.tw?.game?.battle; if (!B || !H.active) return false;
  if (H.context === 'mp') { H.mpRequest?.('switch'); return true; }
  const cur = H.hero, excl = otherControlledIds();
  const pool = B.alive(H.myTeam).filter(u => !excl.has(u.id));
  if (!pool.length) return false;
  // Prefer same category (air/ground) for N takeover if current is dead; Tab cycles across everything alive
  let next;
  if (onlyOnDead && cur) {
    const sameKind = pool.filter(u => u.air === cur.air); next = sameKind[0] || pool[0];
  } else {
    const idx = pool.findIndex(u => u.id === H.heroId);
    next = pool[(idx + (dir > 0 ? 1 : pool.length - 1)) % pool.length];
  }
  if (!next) return false;
  const prevAir = cur?.air, B0 = B;
  H.m = null; bindLocalHeroUnit(next, false); H.camInit = false;
  pushFeed(`已切换座驾：${TYPE_ZH[next.type] || next.type}${next.air ? '（无人机操控：R 升 / C 降）' : ''}${prevAir !== next.air ? ' · 驾驶模式已切换' : ''}`, 'green');
  refreshHud();
  return true;
}

function onEvent(k, e) {
  if (!H.active) return;
  if (k === 'skill' && e?.id) {
    const t = e.team >= 0 && e.team < 3 ? e.team : 0; H.skillUse[t] = (H.skillUse[t] || 0) + 1;
    const friendly = e.team === H.myTeam;
    pushFeed(`电脑代放技能（${TEAM_ZH[t] || '阵营'}）：${SKILL_ZH[e.id] || e.id}`, t === 0 ? '' : t === 1 ? 'red' : 'green');
  } else if (k === 'jet' && e) {
    const t = e.team >= 0 && e.team < 3 ? e.team : 0; H.skillUse[t] = (H.skillUse[t] || 0) + 1;
    pushFeed(`电脑呼叫战机空袭（${TEAM_ZH[t]}）`, t === 0 ? '' : t === 1 ? 'red' : 'green');
  } else if (k === 'over' && e) {
    if (H.context === 'free') showResult(e); // campaign -> main.js finishLevel; mp -> mp.js showResult
  }
}

function showResult(e) {
  if (!H.active || !dom.over || H.context !== 'free') return;
  if (document.pointerLockElement) document.exitPointerLock?.();
  const winner = e.winner, win = winner === H.myTeam, draw = winner == null || winner < 0;
  dom.hoTitle.textContent = draw ? '战斗结束 · 平局' : (win ? '胜利！你的一方笑到了最后' : `战败 · ${TEAM_ZH[winner] || '对方'}获胜`);
  dom.hoTitle.style.color = draw ? '#ffd166' : (win ? '#5bb8ff' : '#ff6b57');
  const B = H.tw.game.battle, secs = Math.max(1, Math.round(B.t - (B.fightStart || 0)));
  dom.hoDesc.innerHTML = `你亲手击毁了 <b>${H.kills}</b> 辆敌方战车 · 战斗时长 <b>${secs}</b> 秒<br>电脑托管共释放技能与空袭：蓝方 <b>${H.skillUse[0] || 0}</b> 次 · 红方 <b>${H.skillUse[1] || 0}</b> 次`;
  dom.dead.classList.remove('on'); dom.over.classList.add('on');
}

function detachToResult() {
  if (!H.active) return;
  cleanupMatch(); H.active = false;
  document.body.classList.remove('hero-mode', 'hero-campaign', 'hero-mp', 'hero-ended'); dom.hud?.classList.remove('on');
  clearInterval(H.hudTimer); H.hudTimer = 0; // restart of campaign retry/next re-attaches via onDeployed and restarts timer
}

function tickHud() {
  const now = performance.now(); if (now - H.lastTickHud < 70) return; H.lastTickHud = now;
  refreshHud();
}

function refreshHud() {
  if (!H.active || !dom.hud) return;
  const B = H.tw?.game?.battle; if (!B) return;
  const u = H.hero;
  // Alive counts & pips across teamCount teams (never hardcoded 7, never stale from game 1)
  const aliveArr = Array.from({ length: H.teamCount }, (_, t) => B.alive(t).length);
  const aliveHtml = H.teamCount === 2
    ? `蓝方存活 ${aliveArr[0]} 辆 : 红方存活 ${aliveArr[1]} 辆`
    : [0, 1, 2].slice(0, H.teamCount).map(t => `<span style="color:${TEAM_COLORS[t]}">${TEAM_ZH[t]} ${aliveArr[t]}</span>`).join(' · ');
  if (dom.alive.dataset.v !== aliveHtml) { dom.alive.innerHTML = aliveHtml; dom.alive.dataset.v = aliveHtml; }
  // Render per-team pip rows (rebuilt only if team count or total count changed)
  const sig = Array.from({ length: H.teamCount }, (_, t) => `${t}:${H.teamTotals[t] || 1}`).join(',');
  if (dom.pipsWrap.dataset.sig !== sig) {
    dom.pipsWrap.dataset.sig = sig;
    dom.pipsWrap.replaceChildren(...Array.from({ length: H.teamCount }, (_, t) => {
      const row = document.createElement('div'); row.className = 'piprow';
      row.innerHTML = `<span style="color:${TEAM_COLORS[t]};width:26px">${TEAM_ZH[t].slice(0, 1)}</span>`;
      const g = document.createElement('div'); g.className = 'pipgroup'; g.dataset.team = t; row.appendChild(g);
      return row;
    }));
  }
  for (let t = 0; t < H.teamCount; t++) {
    const g = dom.pipsWrap.querySelector(`.pipgroup[data-team="${t}"]`); if (!g) continue;
    const total = H.teamTotals[t] || 1, alive = aliveArr[t];
    if (g.childElementCount !== total) g.replaceChildren(...Array.from({ length: total }, () => { const i = document.createElement('i'); i.style.background = TEAM_COLORS[t]; return i; }));
    for (let i = 0; i < total; i++) g.children[i].style.opacity = i < alive ? '1' : '.18';
  }
  dom.skillStat.textContent = H.teamCount === 2
    ? `电脑代放技能/空袭：蓝方 ${H.skillUse[0] || 0} 次 · 红方 ${H.skillUse[1] || 0} 次`
    : `电脑代放：蓝 ${H.skillUse[0] || 0} · 红 ${H.skillUse[1] || 0} · 绿 ${H.skillUse[2] || 0}`;

  if (!u) return;
  dom.name.textContent = `${TYPE_ZH[u.type] || u.type}${u.air ? ' ✦' : ''}${u.alive ? '' : '（已损毁）'}`;
  dom.hpBar.style.width = Math.max(0, u.hp / (u.max || 1) * 100) + '%'; dom.hpBar.style.background = u.hp / (u.max || 1) < .3 ? '#ff5a45' : '#46d27c';
  dom.hpTxt.textContent = `${Math.max(0, Math.ceil(u.hp))}/${Math.round(u.max || 0)}`;
  const g = u.T.gun, ready = u.cool <= 0 && u.alive;
  const label = g.kind === 'beam' ? '光束' : g.kind === 'rocket' ? '齐射' : u.air ? '武器' : '主炮';
  dom.reloadTxt.textContent = !u.alive ? '等待接管' : ready ? `${label}就绪` : `装填 ${Math.max(0, u.cool).toFixed(1)}s`;
  const prog = u.alive ? clamp(1 - u.cool / (g.reload || 3), 0, 1) : 0;
  dom.reloadIn.style.width = (prog * 100) + '%'; dom.reloadIn.style.background = ready ? '#46d27c' : '#5bb8ff';
  dom.speedTxt.textContent = `${Math.abs((u.air ? Math.hypot(u.vx || 0, u.vz || 0) : (u.v || 0)) * 6.5).toFixed(0)} km/h`;
  const alt = u.T.alt;
  dom.altTxt.textContent = alt ? (u.cool2 <= 0 ? '导弹就绪 [F]' : `导弹 ${u.cool2.toFixed(0)}s`) : (u.air ? `高度 ${u.y.toFixed(1)} · R升 C降` : '');
  dom.hintLine.textContent = u.air
    ? '鼠标转准星（机头跟随）· W/S 前后 · A/D 横移 · R 升 C 降 · 左键/空格 开火 · V 视角 · Tab 换车'
    : u.type === 'rocket'
      ? '鼠标上下推拉地面落点圈 · 左键/空格 6连发齐射 · V 切换高位/追尾/第一人称 · Tab 换车'
      : 'WASD 开车 · 左键/空格 开炮 · F 导弹 · V 视角 · Tab 换车 · 阵亡 N 接管';

  const locked = !!H.lockTarget, ally = H.lockAlly;
  dom.cross.classList.toggle('lock', locked || ally);
  dom.cross.classList.toggle('ready', ready && (u.aimErr || 0) < (u.air ? .12 : .06));
  dom.cross.classList.toggle('hit', performance.now() < H.hitUntil);
  dom.cross.style.opacity = u.alive ? '1' : '.25';
  if (!H._lockHintThrottle || performance.now() - H._lockHintThrottle > 400) {
    H._lockHintThrottle = performance.now();
    dom.lockHint.textContent = document.pointerLockElement === H.tw.renderer.domElement
      ? '鼠标已锁定 · Esc 释放鼠标（释放后可用右键拖动或 Q/E 转炮塔）'
      : '点击画面锁定鼠标自由瞄准（也可右键拖动或 Q/E 转炮塔）';
  }

  if (!u.alive && !B.over && !H.deadNotified) {
    H.deadNotified = true;
    if (H.view !== 'arty') H.view = 'tps'; H.camInit = false; updateCamBtn();
    const canNext = B.alive(H.myTeam).some(x => x.id !== H.heroId && !(H.otherUnitIds && H.otherUnitIds().includes(x.id)));
    dom.takeNextBtn.disabled = !canNext; dom.takeNextBtn.style.opacity = canNext ? '1' : '.45';
    if (canNext) dom.dead.classList.add('on');
    pushFeed('你的座驾被击毁！' + (canNext ? '按 N 或点按钮接管下一辆己方战车。' : '己方暂无可接管的战车。'), 'red');
  }
  if (H.context === 'free' && B.over && !dom.over.classList.contains('on')) showResult({ winner: B.over.winner });
}

// ---------------- Campaign hooks (called from main.js deploy()) ----------------
function consumeSkipSetup() {
  if (H.skipSetupOnce) { H.skipSetupOnce = false; return true; }
  if (H.campaignWanted && H.tw?.activeLevel) return true; // next-level auto continuation skips modal cleanly
  return false;
}
function onDeployed() {
  if (window.TW_MP || !H.tw?.game?.battle) return;
  const tg = dom.setupHeroToggle, isLevel = !!H.tw.activeLevel;
  const wanted = isLevel && !!(H.campaignWanted || (tg && tg.checked));
  if (!wanted) {
    if (H.active) detachToResult();
    H.campaignWanted = false; return;
  }
  H.campaignWanted = true; if (tg) tg.checked = true;
  const B = H.tw.game.battle, level = H.tw.activeLevel;
  // Preferred type: initial preset's first vehicle (or chosen type if present in loadout)
  const myTypes = B.units.filter(u => u.team === 0).map(u => u.type);
  let wantType = H.pendingDirectType && myTypes.includes(H.pendingDirectType) ? H.pendingDirectType : null;
  if (!wantType) {
    const prefGround = ['segol', 'heavy', 'centauro', 'laser', 'rocket', 'flak'].find(t => myTypes.includes(t));
    wantType = prefGround || myTypes[0] || 'segol';
  }
  attachToBattle({ context: 'campaign', unitType: wantType, myTeam: 0, teamCount: B.teamCount || 2, blueSkillAI: dom.setupHeroSkillAI ? dom.setupHeroSkillAI.checked : H.blueSkillAI });
  const hero = pickInitialUnit(B, 0, wantType);
  if (hero) {
    buffUnit(hero, 1.25);
    bindLocalHeroUnit(hero, true);
    const ec = enemyCenter(B, 0); H.aimYaw = Math.atan2(ec[1] - hero.z, ec[0] - hero.x); H.aimPitch = TYPES[hero.type]?.air ? -.12 : -.06;
    if (hero.air) hero.altInit = true;
  }
  H.tw.show('fight'); H.tw.setPaused?.(false);
  const skillNote = H.blueSkillAI ? '双方技能均由电脑代放' : '红方技能由电脑代放，蓝方技能本局不自动使用';
  pushFeed(`已进入第 ${level?.no ?? '?'} 关英雄模式：${skillNote}；关卡目标与星级照常结算。按 Tab 可在己方编队中换车。`, 'gold');
  if (hero) pushFeed(`当前座驾：${TYPE_ZH[hero.type]}（首辆耐久提升 25%）。`, 'green');
  refreshHud();
}
function clearCampaign() { H.campaignWanted = false; H.skipSetupOnce = false; H.pendingDirectType = null; }

function cleanupMatch() {
  const tw = H.tw, B = tw?.game?.battle;
  if (B) {
    B.manual = null; B.aiSkillTeams = null; B.manualUnits?.clear();
    if (B._heroOrigDmg) { B.damage = B._heroOrigDmg; B._heroOrigDmg = null; B._heroDmgWrapped = false; }
  }
  if (H.reticle) {
    H.reticle.parent?.remove(H.reticle); H.reticle.geometry?.dispose(); H.reticle.material?.dispose(); H.reticle = null;
  }
  if (H.demoRef && H.demoRef.camPose) H.demoRef.camPose = null;
  if (tw?.ar && 'camPose' in tw.ar) tw.ar.camPose = null;
  H.demoRef = null; H.m = null; H.heroId = null; H.mpIsHost = false;
  H.mpExit = null; H.mpRequest = null; H.mpNotify = null; H.resolveUnitOwner = null; H.localUnitName = null; H.otherUnitIds = null;
  H.mouseFire = false; H.keyFire = false; H.rightDrag = false; H.keys.clear(); H.lockTarget = null;
  if (document.pointerLockElement) document.exitPointerLock?.();
  dom.dead?.classList.remove('on'); dom.over?.classList.remove('on');
}

export function exit(fromHome = false) {
  clearInterval(H.hudTimer); H.hudTimer = 0; H.lastTickHud = 0;
  H.campaignWanted = false; H.skipSetupOnce = false;
  if (!H.active && !fromHome) return;
  cleanupMatch(); H.active = false;
  document.body.classList.remove('hero-mode', 'hero-campaign', 'hero-mp', 'hero-ended'); dom.hud?.classList.remove('on');
  closeModal();
  if (!fromHome) {
    if (H.context === 'mp') return undefined;
    window.tw?.goHome?.();
  }
  return undefined;
}

function feedReset() { if (dom.feed) dom.feed.replaceChildren(); H.feedItems = []; }
function pushFeed(text, cls = '') {
  H.feedItems.unshift({ text, cls, t: performance.now() }); H.feedItems = H.feedItems.slice(0, 4);
  if (!dom.feed) return;
  dom.feed.replaceChildren(...H.feedItems.map(it => { const d = document.createElement('div'); d.className = it.cls; d.textContent = it.text; return d; }));
}

// ---------------- Input ----------------
function bindInput() {
  const isBtnUi = t => !!t?.closest?.('#heroHud button, #heroModal button, #heroModal select, #heroModal .hbox, #mpBar, #result');
  window.addEventListener('pointerdown', e => {
    if (!H.active || e.ctrlKey || e.metaKey) return;
    if (isBtnUi(e.target)) return;
    e.stopImmediatePropagation();
    if (e.target !== H.tw?.renderer?.domElement) return;
    e.preventDefault();
    const canvas = H.tw.renderer.domElement;
    try { canvas.setPointerCapture?.(e.pointerId); } catch { }
    H.activePtr = e.pointerId;
    if (e.button === 0) {
      H.mouseFire = true; H.keyFire = false; H.triggerUntil = performance.now() + 160;
      if (document.pointerLockElement !== canvas) { try { const p = canvas.requestPointerLock?.(); if (p?.catch) p.catch(() => { }); } catch { } }
    } else if (e.button === 2 || e.button === 1) { H.rightDrag = true; H.lastPtr = { x: e.clientX, y: e.clientY }; }
  }, true);
  window.addEventListener('pointermove', e => {
    if (!H.active) return;
    if (document.pointerLockElement === H.tw?.renderer?.domElement) {
      const sens = H.view === 'arty' ? .0028 : .0022;
      H.aimYaw = wrap(H.aimYaw + (e.movementX || 0) * sens);
      if (H.view === 'arty') H.lookDist = clamp(H.lookDist - (e.movementY || 0) * .032, 3.4, 14.5);
      else H.aimPitch = clamp(H.aimPitch - (e.movementY || 0) * .0022, -.42, .62);
      e.stopImmediatePropagation(); return;
    }
    if (H.rightDrag && H.lastPtr) {
      const dx = e.clientX - H.lastPtr.x, dy = e.clientY - H.lastPtr.y; H.lastPtr.x = e.clientX; H.lastPtr.y = e.clientY;
      H.aimYaw = wrap(H.aimYaw + dx * .006);
      if (H.view === 'arty') H.lookDist = clamp(H.lookDist - dy * .04, 3.4, 14.5);
      else H.aimPitch = clamp(H.aimPitch - dy * .006, -.42, .62);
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
    if (H.view === 'arty') H.camDist = clamp(H.camDist + Math.sign(e.deltaY) * .8, 6.5, 18);
    else if (H.view === 'tps') H.camDist = clamp(H.camDist + Math.sign(e.deltaY) * .4, 2.6, H.hero?.air ? 13 : 10);
    else H.fovFps = clamp(H.fovFps + Math.sign(e.deltaY) * 4, 26, 70);
  }, { capture: true, passive: false });
  window.addEventListener('keydown', e => {
    if (!H.active || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.code === 'Escape') return;
    e.stopImmediatePropagation();
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    H.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'Space') { H.keyFire = true; H.triggerUntil = performance.now() + 160; }
    else if (e.code === 'KeyV') toggleView();
    else if (e.code === 'KeyF') fireAlt();
    else if (e.code === 'Tab') switchUnit(e.shiftKey ? -1 : 1);
    else if (e.code === 'KeyN' && H.hero && !H.hero.alive) takeNext();
  }, true);
  window.addEventListener('keyup', e => {
    if (!H.active) return;
    H.keys.delete(e.code); if (e.code === 'Space') H.keyFire = false;
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('blur', () => { H.keys.clear(); H.mouseFire = false; H.keyFire = false; H.rightDrag = false; });
}

Object.assign(H, {
  onEvent, refreshHud, tickHud, start, exit, takeNext, switchUnit, toggleView, fireAlt, applyCamPose,
  onDeployed, consumeSkipSetup, detachToResult, clearCampaign, openModal, closeModal,
  attachMp, setMpHeroUnit, getNetInput, predictSelf, registerHit, HERO_TYPES,
});
