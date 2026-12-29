// Invite-only multiplayer mode (up to 3 players, fixed preset maps).
// - Co-op: everyone commands team 0 (blue) together vs AI team 1, each with their own independent camera.
// - PvP: 2 players = 1v1 (blue vs red), 3 players = 3-way FFA (blue vs red vs green), each controlling their own faction.
// Host advances the simulation authoritatively; guests run local camera + local selection and send semantic orders
// (unit IDs, world destinations, target IDs, skill aims) to the host, validated against the sender's team.
// Loaded only by mp.html; single-player index.html is untouched.
import { MAPS, getMap } from './maps.js';
import { SKILLS, BY_ID } from './skills.js';
import { JET } from './battle.js';
import { TEAM } from './models.js';
import { createDemo } from './demo.js';
import { HERO_TYPES, initHero } from './hero.js';

const HERO_TYPE_NAMES = Object.fromEntries(HERO_TYPES.map(t => [t.id, t.zh]));
const isAirHeroType = t => t === 'hornet' || t === 'manta';

const $ = s => document.querySelector(s);
const el = (tag, html, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const waitFor = (fn, ms = 45000) => new Promise((ok, no) => {
  const t0 = performance.now();
  const tick = () => { if (fn()) return ok(fn()); if (performance.now() - t0 > ms) return no(new Error('游戏初始化超时')); setTimeout(tick, 80); };
  tick();
});
const esc = s => String(s ?? '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const TEAM_NAME = t => ['蓝方', '红方', '绿方'][t] || `第${t + 1}方`;
const TEAM_COLOR = t => (TEAM[t]?.ui || '#5bb8ff');
// FX kinds forwarded from authoritative host simulation -> guest Game visual handlers
const FX_OK = new Set(['fire', 'impact', 'burst', 'skill', 'cluster', 'mine', 'inter', 'launch', 'round', 'beam',
  'mgburst', 'mground', 'jetgun', 'jetdown', 'jetcrash', 'ricochet', 'bump']);
const SH_KINDS = ['shell', 'round', 'missile', 'bomb'];
const STANCES = new Set(['assault', 'hold', 'spread', 'overwatch']);
const SKILL_RADIUS = { smoke: 2.35, ew: 3.5, recon: 4.0, cluster: 2.4, mine: 1.8 };
const SKILL_COLOR = { smoke: '#c9cfd4', ew: '#4db8ff', recon: '#5ce1e6', cluster: '#ffb347', mine: '#ff7a59' };
const shortAngle = d => Math.atan2(Math.sin(d), Math.cos(d));

async function copyText(text) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch { }
  try {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.append(ta); ta.focus(); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return !!ok;
  } catch { return false; }
}
function flashCopyBtn(btn, ok, label) {
  if (!btn) return; btn.textContent = ok ? '已复制 ✓' : '请手动复制';
  if (btn._rt) clearTimeout(btn._rt);
  btn._rt = setTimeout(() => { btn.textContent = label; }, 1800);
}

const MP = window.twMp = {
  ws: null, code: '', self: '', seat: -1, host: false, room: null,
  mode: 'pvp', active: false, entering: false, myTeam: 0, teamCount: 2,
  demo: null, mapId: 'triad-bastion', seed: 0,
  snap: null, snapDirty: false, patched: false, origOnEvent: null, fxQueue: [],
  hostTimer: 0, hudTimer: 0, overTimer: 0, sentOver: false, resultShown: false,
  followCam: false, selGroup: 'all', aimSkill: null, aim0: null, lastTap: { t: 0, u: null },
  pointers: new Map(), ptrMode: null, pinch: 0, name: '玩家', jetCache: new Map(), error: null,
  heroMode: false, heroMap: {}, heroMByPlayer: {}, heroNetTimer: 0,
  get tw() { return window.tw; },
};
MP.refreshHud = () => syncLocalHud();

function css() {
  if ($('#mpStyle')) return;
  const s = el('style', `
#mpLobby{position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(6,8,10,.78);backdrop-filter:blur(8px);font:14px/1.5 system-ui,-apple-system,"Microsoft YaHei",sans-serif;color:#eef0f2}
#mpLobby.on{display:flex}
#mpLobby .box{width:min(560px,94vw);max-height:92vh;overflow:auto;background:#17191c;border:1px solid #343840;border-radius:18px;padding:22px 24px;box-shadow:0 24px 80px rgba(0,0,0,.55)}
#mpLobby h2{margin:0 0 4px;font-size:21px;font-weight:800}
#mpLobby .sub{color:#9aa1aa;font-size:12px;margin:0 0 16px}
#mpLobby .f{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0}
#mpLobby input,#mpLobby select{background:#25282d;color:#eef0f2;border:1px solid #3d424b;border-radius:9px;padding:9px 11px;font-size:14px;outline:none}
#mpLobby input:focus,#mpLobby select:focus{border-color:#5bb8ff}
#mpLobby input[type=text]{width:100%;box-sizing:border-box}
#mpLobby .code{font:800 26px/1.1 ui-monospace,Consolas,monospace;letter-spacing:.22em;color:#8fd0ff;background:#22262c;border:1px dashed #4d8ae8;border-radius:10px;padding:10px 14px;display:inline-block;user-select:all}
#mpLobby button{border:1px solid #4a505a;background:#2b2f36;color:#f0f2f5;border-radius:10px;padding:10px 16px;font-weight:700;font-size:13px;cursor:pointer}
#mpLobby button.pri{background:#2f6fd0;border-color:#4d8ae8;color:#fff}
#mpLobby button:disabled{opacity:.45;cursor:default}
#mpLobby .seg{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#mpLobby .seg button.sel{background:#2f6fd0;border-color:#5b9bf0;color:#fff}
#mpLobby .card{background:#202329;border:1px solid #353a43;border-radius:12px;padding:12px 14px;margin:12px 0}
#mpLobby .seats{display:grid;gap:7px;margin:10px 0}
#mpLobby .seat{display:flex;justify-content:space-between;align-items:center;background:#25282e;border:1px solid #363b44;border-radius:9px;padding:8px 12px;font-size:13px}
#mpLobby .seat.empty{color:#7b828c;border-style:dashed}
#mpLobby .dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}
#mpLobby .tag{font-size:10px;padding:2px 7px;border-radius:6px;background:#2f6fd0;color:#fff;font-weight:800;margin-left:4px}
#mpLobby .err{color:#ff9f8f;font-size:12px;min-height:18px}
#mpLobby .hint{color:#9aa1aa;font-size:11.5px;line-height:1.55}
#mpBar{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:32;display:none;align-items:center;gap:9px;background:rgba(18,20,23,.9);border:1px solid #3a4049;border-radius:999px;padding:5px 13px;color:#e7ebf0;font:600 11.5px/1.4 system-ui,"Microsoft YaHei",sans-serif;pointer-events:auto;white-space:nowrap;max-width:96vw}
#mpBar.on{display:flex}
#mpBar b{color:#8fd0ff;font-family:ui-monospace,Consolas,monospace;letter-spacing:.08em}
#mpBar .dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}
#mpBar button{background:#2b2f36;color:#eef0f2;border:1px solid #4a505a;border-radius:999px;padding:3px 9px;font-size:11px;cursor:pointer}
#mpBar label{font-size:11px;color:#cbd2dc;display:inline-flex;align-items:center;gap:3px;cursor:pointer}
body.mpActive #skillbar{bottom:calc(var(--sb) + 24px)}
body.mpActive .sk{width:50px;height:62px}
body.mpActive .sk svg{width:22px;height:22px}
body.mpActive .sk em{font-size:11px}
body.mpActive #toast{bottom:calc(var(--sb) + 104px)}
@media (max-width:1180px){#mpBar{gap:6px;padding:4px 10px;font-size:11px;top:6px}#mpBar button{padding:3px 7px;font-size:10.5px}}
`, '');
  s.id = 'mpStyle'; document.head.append(s);
}

function lobby() {
  css();
  document.body.classList.remove('mpActive');
  if (MP.active) { /* leave battle view to room screen */ }
  const old = $('#mpLobby'); old?.remove();
  const root = el('div'); root.id = 'mpLobby'; document.body.append(root);
  const q = new URLSearchParams(location.search);
  root.innerHTML = `<div class="box">
    <h2>餐桌坦克战 · 联机房间</h2>
    <p class="sub">邀请制 · 最多 3 人 · 固定桌面地图 · 各自独立镜头 · 1v1 对抗 / 三方混战 / 同队合作</p>
    <div class="card" id="mpJoinCard">
      <div class="f"><input id="mpName" type="text" maxlength="18" placeholder="你的昵称" value="${esc(q.get('name') || MP.name || '玩家')}"></div>
      <div class="f"><button class="pri" id="mpCreate">创建房间（成为房主）</button></div>
      <div class="f"><input id="mpCode" type="text" maxlength="6" placeholder="输入 6 位邀请码" style="flex:1;min-width:140px;text-transform:uppercase;letter-spacing:.16em" value="${esc((q.get('code') || '').toUpperCase())}"><button id="mpJoin">加入房间</button></div>
      <div class="err" id="mpErr"></div>
    </div>
    <div id="mpRoom" style="display:none">
      <div class="card">
        <div class="hint" style="margin-bottom:8px">邀请朋友（二选一）：发「房间号」（对方在联机页输入）或发「邀请网址」（点开直接进房）</div>
        <div class="f" style="margin:6px 0;flex-wrap:nowrap">
          <span style="width:58px;flex:none;color:#cbd2dc;font-weight:700">房间号</span>
          <span class="code" id="mpRoomCode" style="font-size:22px;padding:7px 12px"></span>
          <button id="mpCopyCode" type="button" style="flex:none">复制房间号</button>
        </div>
        <div class="f" style="margin:10px 0 2px;flex-wrap:nowrap">
          <span style="width:58px;flex:none;color:#cbd2dc;font-weight:700">邀请网址</span>
          <input id="mpInviteUrl" type="text" readonly style="flex:1;min-width:0;font-size:12px;padding:8px 10px" value="">
          <button id="mpCopyUrl" type="button" style="flex:none">复制网址</button>
        </div>
        <div class="hint" id="mpUrlLanHint" style="margin-top:6px;display:none;color:#ffd27a"></div>
      </div>
      <div class="card"><div class="hint" style="margin-bottom:6px">房间成员（最多 3 人）</div><div class="seats" id="mpSeats"></div></div>
      <div class="card" id="mpSetup">
        <div class="hint" style="margin-bottom:6px">玩法模式（房主设置）</div>
        <div class="seg f" style="margin-top:4px">
          <button id="mpModePvp" data-mode="pvp">⚔ 对战模式（各控一方）</button>
          <button id="mpModeCoop" data-mode="coop">🤝 合作模式（同队打电脑）</button>
        </div>
        <div class="hint" id="mpModeHint" style="margin-bottom:10px"></div>
        <div class="f" style="margin:6px 0 8px;padding:9px 11px;border-radius:10px;background:rgba(91,184,255,.08);border:1px solid rgba(91,184,255,.24);justify-content:flex-start">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:#eaf3ff;font-weight:600;font-size:13px">
            <input type="checkbox" id="mpHeroToggle" style="width:16px;height:16px;margin:0">
            <span>英雄模式：每人亲自开一辆（其余坦克和双方技能全由电脑托管）</span>
          </label>
        </div>
        <div class="hint" id="mpHeroTypeHint" style="margin:-2px 0 10px;display:none">在上方座位列表右侧选择你要开的坦克 / 火箭车 / 无人机。进战场后：WASD 驾驶、左键开炮、F 副炮导弹、V 换视角、Tab 换车、R/C 无人机升降。</div>
        <div class="f"><label class="hint" for="mpMap">地图</label><select id="mpMap" style="flex:1">${mapOptions()}</select></div>
        <div class="f" style="justify-content:space-between"><button class="pri" id="mpStart" disabled>开始联机战斗</button><span class="hint" id="mpStartHint"></span></div>
      </div>
      <div class="f"><button id="mpLeave">离开房间</button></div>
      <div class="err" id="mpRoomErr"></div>
    </div>
  </div>`;
  root.classList.add('on');
  const $r = s => root.querySelector(s);
  const err = m => { $r('#mpErr').textContent = m; $r('#mpRoomErr').textContent = m; };
  MP.name = $r('#mpName').value.trim() || '玩家';

  const connect = (code, name) => {
    closeWs(); const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/mp?code=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}`);
    MP.ws = ws; MP.code = code;
    ws.onmessage = ev => { let d; try { d = JSON.parse(ev.data); } catch { return; } onMsg(d, root); };
    ws.onclose = () => {
      if (MP.active) stopMatchTimers();
      if (MP.room) { MP.room = null; $('#mpRoom')?.style && ($('#mpRoom').style.display = 'none'); $('#mpJoinCard')?.style && ($('#mpJoinCard').style.display = ''); }
      if ($('#mpLobby')) err('连接已断开，请重新创建或加入房间');
    };
    ws.onerror = () => err('无法连接到联机服务，请确认服务已启动');
  };

  $r('#mpCreate').onclick = async () => {
    err(''); MP.name = $r('#mpName').value.trim() || '房主';
    try {
      const r = await fetch('/api/room', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: MP.name, mode: MP.mode || 'pvp' }) }).then(x => x.json());
      connect(r.code, MP.name);
    } catch (e) { err('创建房间失败：' + e.message); }
  };
  $r('#mpJoin').onclick = () => {
    err(''); MP.name = $r('#mpName').value.trim() || '玩家';
    const code = $r('#mpCode').value.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) return err('请输入 6 位邀请码');
    connect(code, MP.name);
  };
  window.mpTestJoin = (code, name) => { MP.name = name; $r('#mpName').value = name; $r('#mpCode').value = code; $r('#mpJoin').click(); };
  if (q.get('code') && /^[A-Z0-9]{6}$/i.test(q.get('code'))) setTimeout(() => window.mpTestJoin(q.get('code').toUpperCase(), MP.name), 300);
}

function mapOptions() {
  const rec = MAPS.filter(m => m.mp3), rest = MAPS.filter(m => !m.mp3);
  return `<optgroup label="三方混战专用地图（1v1 也可用）">${rec.map(m => `<option value="${m.id}">${m.nameZh} ${m.tw.toFixed(1)}×${m.td.toFixed(2)}m</option>`).join('')}</optgroup>` +
    `<optgroup label="经典与战役地图">${rest.map(m => `<option value="${m.id}">${m.nameZh}</option>`).join('')}</optgroup>`;
}

function renderRoom(root) {
  root = root || $('#mpLobby'); if (!root) return;
  const r = MP.room; if (!r) return;
  MP.mode = r.mode || 'pvp';
  root.querySelector('#mpRoom').style.display = '';
  root.querySelector('#mpRoomCode').textContent = MP.code;
  const url = `${location.origin}/mp.html?code=${MP.code}`;
  const urlInput = root.querySelector('#mpInviteUrl');
  if (urlInput) { urlInput.value = url; urlInput.onclick = () => { urlInput.focus(); urlInput.select(); }; }
  const lanHint = root.querySelector('#mpUrlLanHint');
  if (lanHint) {
    const isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
    lanHint.style.display = isLocal ? '' : 'none';
    if (isLocal) lanHint.textContent = '小提示：当前是 127.0.0.1，邀请网址只能本机两个窗口之间用；局域网别的电脑要加入时，房主请先改用本机局域网 IP 打开本页，再点「复制网址」。';
  }
  const codeBtn = root.querySelector('#mpCopyCode');
  if (codeBtn) codeBtn.onclick = async () => flashCopyBtn(codeBtn, await copyText(MP.code || ''), '复制房间号');
  const urlBtn = root.querySelector('#mpCopyUrl');
  if (urlBtn) urlBtn.onclick = async () => flashCopyBtn(urlBtn, await copyText(url), '复制网址');
  const seats = root.querySelector('#mpSeats'); seats.innerHTML = '';
  const pvp = r.mode !== 'coop';
  for (let i = 0; i < 3; i++) {
    const p = r.players[i], col = pvp ? TEAM_COLOR(i) : TEAM_COLOR(0);
    const row = el('div', p
      ? `<span><i class="dot" style="background:${col}"></i>${i + 1} 号位 · ${esc(p.name)} ${p.host ? '<span class="tag">房主</span>' : ''} ${p.name === MP.self ? '<span class="tag" style="background:#3a7d5c">你</span>' : ''}</span><span class="rside" style="display:inline-flex;align-items:center;gap:4px"><span class="hint" style="color:${col}">${pvp ? TEAM_NAME(i) + '阵营' : '蓝方同队'}</span></span>`
      : `<span>${i + 1} 号位 · 空位</span><span class="hint">等待邀请</span>`, 'seat' + (p ? '' : ' empty'));
    if (r.hero && p) {
      const sel = document.createElement('select');
      sel.className = 'heroTypeSel'; sel.dataset.player = p.name;
      sel.disabled = p.name !== MP.self;
      sel.style.cssText = 'padding:4px 7px;font-size:12px';
      for (const ht of HERO_TYPES) { const o = document.createElement('option'); o.value = ht.id; o.textContent = ht.zh; sel.appendChild(o); }
      sel.value = HERO_TYPE_NAMES[p.heroType] ? p.heroType : 'segol';
      sel.title = p.name === MP.self ? '选择你开局驾驶的战车或无人机' : `${p.name} 选择的车型`;
      sel.onchange = e => send({ t: 'heroType', type: e.target.value });
      row.querySelector('.rside').appendChild(sel);
    }
    seats.append(row);
  }
  root.querySelector('#mpModePvp').classList.toggle('sel', pvp);
  root.querySelector('#mpModeCoop').classList.toggle('sel', !pvp);
  root.querySelector('#mpModePvp').disabled = !MP.host;
  root.querySelector('#mpModeCoop').disabled = !MP.host;
  root.querySelector('#mpModePvp').onclick = () => send({ t: 'config', mode: 'pvp' });
  root.querySelector('#mpModeCoop').onclick = () => send({ t: 'config', mode: 'coop' });
  root.querySelector('#mpModeHint').textContent = pvp
    ? (r.players.length >= 3 ? '三方混战：蓝、红、绿三方各由一名玩家控制，各自镜头、互相争夺，最后存活的一方获胜。' : '1v1 对抗：两名玩家分别控制蓝方与红方，各自镜头、互相对战；凑满 3 人开局即自动变为三方混战。')
    : '合作模式：所有人共同指挥蓝方打电脑红方，各自控制各自的镜头（可在战斗中勾选「跟随房主镜头」）。';
  const heroTg = root.querySelector('#mpHeroToggle');
  if (heroTg) {
    heroTg.checked = !!r.hero; heroTg.disabled = !MP.host;
    heroTg.onchange = e => send({ t: 'config', hero: e.target.checked });
  }
  const heroHint = root.querySelector('#mpHeroTypeHint');
  if (heroHint) heroHint.style.display = r.hero ? '' : 'none';
  const mapSel = root.querySelector('#mpMap');
  mapSel.value = r.mapId || MP.mapId;
  mapSel.disabled = !MP.host;
  mapSel.onchange = e => send({ t: 'config', mapId: e.target.value });
  const canStart = MP.host && !r.started && (!pvp || r.players.length >= 2);
  root.querySelector('#mpStart').disabled = !canStart;
  root.querySelector('#mpStart').textContent = r.started ? '战斗中…' : '开始联机战斗';
  root.querySelector('#mpStartHint').textContent = !MP.host ? '等待房主开局' : pvp && r.players.length < 2 ? '对战模式需至少 2 人加入' : `${r.players.length} 人已就绪`;
  root.querySelector('#mpStart').onclick = () => send({ t: 'start', seed: (Math.random() * 1e9) | 0 });
  root.querySelector('#mpLeave').onclick = () => { closeWs(); MP.room = null; lobby(); };
}

function closeWs() { try { MP.ws?.close(); } catch { } MP.ws = null; }

function bar() {
  let b = $('#mpBar'); if (!b) { b = el('div', '', ''); b.id = 'mpBar'; document.body.append(b); }
  b.classList.add('on');
  renderBarText();
}

function renderBarText(extra = '') {
  const b = $('#mpBar'); if (!b || !MP.active) return;
  const B = MP.tw?.game?.battle, col = TEAM_COLOR(MP.myTeam);
  const counts = B ? [0, 1, 2].slice(0, MP.teamCount).map(t => `<span style="color:${TEAM_COLOR(t)}">${TEAM_NAME(t)[0]}${B.alive(t).length}</span>`).join(' ') : '';
  b.innerHTML = `<span>房号 <b>${MP.code}</b></span><span class="mpCol"><i class="dot" style="background:${col}"></i>${MP.mode === 'coop' ? '合作蓝方' : '你控' + TEAM_NAME(MP.myTeam)}</span><span class="mpAlive">${counts}</span>${extra ? `<span>${esc(extra)}</span>` : ''}` +
    (MP.heroMode ? `<span style="color:#8fd0ff;font-weight:700">英雄座驾</span>` : `<button id="mpFocusOwn" title="把镜头拉回己方队伍上空">己方视角</button>`) +
    `<button id="mpFsBtn" title="全屏显示可避免窗口超出屏幕导致底部技能点不到">${document.fullscreenElement ? '退出全屏' : '全屏'}</button>` +
    (MP.host ? `<button id="mpBackBtn" title="结束本局并返回准备大厅">回大厅</button>` : (!MP.heroMode ? `<label><input type="checkbox" id="mpFollow"${MP.followCam ? ' checked' : ''}>跟随房主镜头</label>` : '')) +
    `<button id="mpBarLeave">退出</button>`;
  b.querySelector('#mpFocusOwn') && (b.querySelector('#mpFocusOwn').onclick = () => focusOwnTeam(true));
  b.querySelector('#mpFsBtn').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
    else document.documentElement.requestFullscreen?.().catch(() => MP.tw?.toast('浏览器未允许全屏，可按键盘 F11 手动切换全屏', 'msg', 2600));
  };
  b.querySelector('#mpBackBtn') && (b.querySelector('#mpBackBtn').onclick = () => { if (MP.host) send({ t: 'back' }); });
  b.querySelector('#mpFollow') && (b.querySelector('#mpFollow').onchange = e => { MP.followCam = e.target.checked; });
  b.querySelector('#mpBarLeave').onclick = () => leaveMp();
}

function leaveMp() {
  cleanupMpHero(); stopMatchTimers(); MP.active = false; MP.room = null; setMpAim(null);
  try { MP.tw?.game?.clear?.(); MP.tw?.show('home'); } catch { }
  closeWs(); location.href = '/mp.html';
}

function stopMatchTimers() {
  cleanupMpHero();
  clearInterval(MP.hostTimer); clearInterval(MP.hudTimer); clearTimeout(MP.overTimer);
  MP.hostTimer = 0; MP.hudTimer = 0; MP.overTimer = 0;
}

async function onMsg(d, rootArg) {
  const root = document.querySelector('#mpLobby') || rootArg;
  if (d.t === 'error') {
    const map = { 'no-room': '房间不存在或已解散', full: '房间已满（最多 3 人）', started: '这局已经开始，无法中途加入', need2: '对战模式至少需要 2 名玩家加入' };
    const msg = map[d.code] || d.msg || '操作失败';
    MP.lastError = msg;
    root?.querySelector('#mpErr') && (root.querySelector('#mpErr').textContent = msg);
    const rr = $('#mpRoomErr'); if (rr) rr.textContent = msg;
    MP.tw?.toast?.(msg, 'msg', 3200);
    return;
  }
  if (d.t === 'welcome') {
    MP.self = d.self; MP.seat = d.seat; MP.host = d.host; MP.room = d.room;
    renderRoom(root); return;
  }
  if (d.t === 'roster' || d.t === 'config') { MP.room = d.room; if (!MP.active) renderRoom(root); return; }
  if (d.t === 'host-left') {
    stopMatchTimers(); MP.active = false; MP.room = null; $('#mpBar')?.classList.remove('on');
    try { MP.tw?.game?.clear?.(); MP.tw?.show('home'); } catch { }
    lobby(); $('#mpErr').textContent = d.msg || '房主已离开'; return;
  }
  if (d.t === 'lobby') {
    // Host ended the current round and returned the room to preparation state.
    stopMatchTimers(); MP.active = false; setMpAim(null); MP.resultShown = false;
    try { MP.tw?.game?.clear?.(); MP.tw?.show('home'); $('#result')?.classList.remove('on'); } catch { }
    $('#mpBar')?.classList.remove('on');
    MP.room = d.room;
    lobby(); renderRoom($('#mpLobby'));
    return;
  }
  if (d.t === 'start') { MP.room = d.room; await enterBattle({ mapId: d.mapId, seed: d.seed, mode: d.mode, room: d.room }); return; }
  if (d.t === 'state') { if (!MP.host) { MP.snap = d.s; MP.snapDirty = true; } return; }
  if (d.t === 'fx') { if (!MP.host) playFx(d.k, d.e); return; }
  if (d.t === 'cmd') { if (MP.host) execCmd({ team: d.team, from: d.from, cmd: d.cmd }); return; }
  if (d.t === 'heroIn') { if (MP.host && MP.heroMode) applyGuestHeroInput(d.from, d.team, d.input); return; }
  if (d.t === 'heroReq') { if (MP.host && MP.heroMode) handleHeroRequest(d.from, d.kind, d.team); return; }
  if (d.t === 'toPlayer') {
    if (!MP.host && MP.active && d.msg?.t === 'heroEv' && d.msg.ev) window.twHero?.registerHit?.(d.msg.ev.kind === 'kill', d.msg.ev.dmg || 0);
    return;
  }
  if (d.t === 'notice') {
    if (d.text) MP.tw?.toast(d.text, 'msg', 2400);
    return;
  }
  if (d.t === 'ping') { if (d.team === MP.myTeam || MP.mode === 'coop') MP.tw?.game?.ping?.(d.x, d.z, d.foe); return; }
  if (d.t === 'peer-left') {
    MP.room = d.room;
    if (MP.host && MP.active && MP.heroMode) releaseHeroPlayer(d.name);
    else if (MP.host && MP.active && d.mode === 'pvp' && d.team != null) {
      MP.tw?.game?.battle?.setTeamControl(d.team, false);
    }
    MP.tw?.toast(`玩家 ${d.name} 离线` + (MP.active ? (MP.heroMode ? '，其座驾已交回电脑托管' : (d.mode === 'pvp' ? `，${TEAM_NAME(d.team)}改由电脑托管` : '，其部队改由电脑托管')) : ''), 'msg', 3200);
    return;
  }
  if (d.t === 'over') {
    if (!MP.host) {
      const B = MP.tw?.game?.battle;
      if (B) B.over = { winner: d.winner, reason: d.reason, t: B.t };
      clearTimeout(MP.overTimer);
      MP.overTimer = setTimeout(() => showResult({ winner: d.winner, reason: d.reason }), 1200);
    }
  }
}

const send = o => { if (MP.ws?.readyState === 1) MP.ws.send(JSON.stringify(o)); };

function mpTankSize(def) {
  if (def.mp3) return .078;
  return Math.min(.07, Math.max(.056, .062 * Math.sqrt((def.tw * def.td * .72) / .788)));
}

function focusOwnTeam(now = true) {
  const o = MP.demo?.orb, B = MP.tw?.game?.battle; if (!o || !B) return;
  const L = B.units.filter(u => u.alive && u.team === MP.myTeam && !u.air);
  const c = L.length ? L.reduce((a, u) => [a[0] + u.x / L.length, a[1] + u.z / L.length], [0, 0]) : [0, 0];
  const size = MP.tankSize || .078, mx = c[0] * size, mz = c[1] * size;
  o.tx = mx; o.tz = mz; o.taz = Math.atan2(mz || .001, mx || .001); o.tel = .78;
  o.td = Math.min(3.4, (getMap(MP.mapId).camD || 1.6) * .78);
  o.idle = 0;
  if (now) { o.x = o.tx; o.z = o.tz; o.az = o.taz; o.el = o.tel; o.d = o.td; }
}

async function enterBattle({ mapId, seed, mode, room }) {
  if (MP.entering) return;
  MP.entering = true;
  try {
    await waitFor(() => !!(window.tw?.game && window.tw?.renderer && window.tw.state));
    const tw = window.tw;
    stopMatchTimers();
    document.querySelector('#mpLobby')?.classList.remove('on');
    $('#panel')?.classList.remove('on'); $('#result')?.classList.remove('on');
    tw.toast('正在载入联机战场…', 'load');
    tw.setDemoMode(false); tw.setPaused(false);

    // Reuse or adopt a virtual tabletop demo (avoid reloading prop textures between rounds)
    if (!MP.demo || MP.demo !== tw.ar) {
      if (tw.ar?.virtual && typeof tw.ar.loadMap === 'function') MP.demo = tw.ar;
      else {
        await tw.stopAr();
        MP.demo = await createDemo({ renderer: tw.renderer, base: tw.base, mapId });
        tw.setAr(MP.demo); MP.demo.onFrame = tw.tick; tw.resize(); await MP.demo.start();
      }
    }
    const demo = MP.demo, def = getMap(mapId);
    MP.demo = demo; demo.drift = false; demo.onFrame = tw.tick;
    const surface = await demo.loadMap(def.id);
    demo.recenter();

    const players = room?.players || [];
    const myP = players.find(p => p.name === MP.self);
    const myTeam = mode === 'coop' ? 0 : (myP?.team ?? 0);
    const teamCount = mode === 'pvp' ? Math.max(2, Math.min(3, players.length || 2)) : 2;
    const humanTeams = mode === 'pvp' ? Array.from({ length: teamCount }, (_, t) => t) : [0];
    const size = mpTankSize(def);
    tw.setSurface(surface, size);
    G_ENV(tw.game, demo);

    const G = tw.game;
    const heroOn = !!room?.hero;
    let army = undefined;
    if (heroOn) {
      const baseGr = ['segol', 'laser', 'centauro', 'heavy', 'flak', 'rocket', 'segol'];
      const baseAir = ['hornet', 'manta'];
      const maxG = def.maxGround || 7, nAir = def.drones ?? 2;
      const buildTeamComp = t => {
        const gr = Array.from({ length: maxG }, (_, i) => baseGr[i % baseGr.length]);
        const ar = Array.from({ length: Math.max(nAir, 2) }, (_, i) => baseAir[i % baseAir.length]);
        const tPlayers = players.filter(p => (mode === 'coop' ? 0 : (p.team ?? 0)) === t);
        let gi = 0, ai = 0;
        for (const p of tPlayers) {
          const ht = HERO_TYPE_NAMES[p.heroType] ? p.heroType : 'segol';
          if (isAirHeroType(ht)) { if (ai < ar.length) ar[ai] = ht; else ar.push(ht); ai++; }
          else { gr[gi % gr.length] = ht; gi++; }
        }
        return [...gr, ...ar];
      };
      army = teamCount === 3 ? [0, 1, 2].map(buildTeamComp) : [buildTeamComp(0), buildTeamComp(1)];
    }
    G.start({
      seed, count: def.maxGround || 7, drones: def.drones ?? 2, viewer: [0, 0],
      human: myTeam, humanTeams, teamCount, uidBase: 100000 + (Math.abs(seed | 0) % 1000) * 100,
      mode: 'annihilation', prep: 5,
      rules: { enemyMines: 0, timeLimit: mode === 'pvp' ? 300 : 0 },
      spawnAnchors: def.spawns3 || null,
      ...(heroOn ? { army, aiSkillTeams: Array.from({ length: teamCount }, (_, t) => t) } : {}),
    });
    if (heroOn) G.deploy = 0.15;
    const B = G.battle;
    B.human = myTeam; // local visual ring highlight (commander AI uses humanTeams/aiTeams instead)

    MP.mapId = def.id; MP.seed = seed; MP.mode = mode; MP.myTeam = myTeam; MP.teamCount = teamCount; MP.tankSize = size;
    MP.room = room; MP.active = true; MP.resultShown = false; MP.sentOver = false; MP.snapDirty = false;
    MP.followCam = false; MP.selGroup = 'all'; MP.aimSkill = null; MP.maxAir = 0; MP.jetCache.clear(); G.sel.clear();
    document.body.classList.add('mpActive');
    setMpAim(null);
    tw.show('fight'); tw.hudTactical(); tw.toast(null, 'load');
    bar(); syncLocalHud(); focusOwnTeam(true);
    if (heroOn) { setupMpHero({ G, B, mode, myTeam, teamCount, players, myP }); bar(); }

    patchGameOnce(G);
    if (MP.host) startHostLoop(); else MP.hostTimer = 0;
    clearInterval(MP.hudTimer);
    MP.hudTimer = setInterval(() => { if (MP.active) { if (!MP.heroMode) syncLocalHud(); else window.twHero?.refreshHud?.(); updateBarCountsOnly(); } }, 80);
    window.twMp = MP;
  } catch (e) {
    console.error('mp enterBattle failed', e);
    MP.error = String(e?.message || e);
  } finally { MP.entering = false; }
}

function G_ENV(G, demo) { G.world.scene.environment = demo.env; G.world.envReal = true; }
let lastBarCounts = '';
function updateBarCountsOnly() {
  const b = $('#mpBar .mpAlive'); if (!b) return;
  const B = MP.tw?.game?.battle; if (!B) return;
  const s = [0, 1, 2].slice(0, MP.teamCount).map(t => `<span style="color:${TEAM_COLOR(t)}">${TEAM_NAME(t)[0]}${B.alive(t).length}</span>`).join(' ');
  if (s !== lastBarCounts) { b.innerHTML = s; lastBarCounts = s; }
}

function patchGameOnce(G) {
  if (MP.patched) return;
  MP.patched = true;
  const origUpdate = G.update.bind(G);
  G.update = function (dtReal) {
    if (!MP.active) return origUpdate(dtReal);
    const B = this.battle;
    if (B && !MP.host) {
      if (MP.snapDirty) { MP.snapDirty = false; applySnap(); }
      const k = 1 - Math.exp(-Math.min(dtReal, .1) * 15);
      const myHeroId = MP.heroMode ? window.twHero?.heroId : null;
      for (const u of B.units) {
        if (u.rx == null || (MP.heroMode && u.id === myHeroId)) continue;
        u.x += (u.rx - u.x) * k; u.z += (u.rz - u.z) * k;
        if (u.ry != null) u.y += (u.ry - u.y) * k;
        if (u.ra != null) u.a += shortAngle(u.ra - u.a) * k;
        if (u.rtur != null) u.tur += shortAngle(u.rtur - u.tur) * k;
      }
      if (MP.heroMode) window.twHero?.predictSelf?.(dtReal);
      for (const j of B.jets) if (j.rx != null) { j.x += (j.rx - j.x) * k; j.y += (j.ry - j.y) * k; j.z += (j.rz - j.z) * k; }
      for (const s of B.shots) { s.x += (s.vx || 0) * dtReal; s.y += (s.vy || 0) * dtReal; s.z += (s.vz || 0) * dtReal; }
    }
    if (B && MP.followCam && !MP.heroMode && !MP.host && MP.snap?.cam && MP.demo?.orb) Object.assign(MP.demo.orb, MP.snap.cam);
    const step = B?.step;
    if (!MP.host && B) B.step = () => { };
    try { return origUpdate(dtReal); } finally { if (B) B.step = step; }
  };
  MP.origOnEvent = G.onEvent;
  G.onEvent = (k, e) => {
    if (!MP.active) return MP.origOnEvent?.(k, e);
    if (k === 'over') { showResult(e); return; }
    if (MP.heroMode) { if (k === 'start') MP.tw?.toast('开战！', 'msg', 1500); return; }
    if (k === 'start') { MP.tw?.toast('开战！', 'msg', 1500); MP.tw?.hudTactical?.(); return; }
    if (k === 'skill' && e?.team === MP.myTeam) {
      MP.tw?.hudTactical?.();
      const nm = BY_ID[e.id]?.name || e.id;
      MP.tw?.toast(`${nm} 已生效`, 'skill-ok', 1600);
      return;
    }
    if (k === 'command' || k === 'activation' || k === 'hqdown') return;
    MP.origOnEvent?.(k, e);
  };
}

function packFx(k, e) {
  if (!e || !FX_OK.has(k)) return null;
  const o = {};
  for (const [key, v] of Object.entries(e)) {
    if (v == null) continue;
    if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') o[key] = v;
    else if (key === 'g') o.g = { big: !!v.big };
    else if (v.id != null) o[key] = v.id;
    else if (key === 'missile') o.missile = 1;
  }
  return o;
}
function playFx(k, e) {
  if (k === 'heroSkill') { window.twHero?.onEvent?.('skill', e || {}); return; }
  if (k === 'heroJet') { window.twHero?.onEvent?.('jet', e || {}); return; }
  const G = MP.tw?.game, B = G?.battle; if (!G || !B || !e) return;
  const byId = id => B.units.find(u => u.id === id) || { id };
  if ('u' in e && typeof e.u === 'number') e.u = byId(e.u);
  if ('by' in e && typeof e.by === 'number') e.by = byId(e.by);
  if ('jet' in e && typeof e.jet === 'number') e.jet = B.jets.find(j => j.id === e.jet) || MP.jetCache.get(e.jet) || { id: e.jet, dx: 0, dz: 1, dy: 0 };
  try { G['on_' + k]?.(e); } catch { }
}

const numObj = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => typeof v === 'number'));
const zoneSnap = arr => (arr || []).map(z => [+z.x.toFixed(2), +z.z.toFixed(2), +(z.r || 0).toFixed(2), +(z.t || 0).toFixed(1), z.team ?? 0, z.mul || 0]);

function startHostLoop() {
  clearInterval(MP.hostTimer);
  const G = MP.tw.game, B = G.battle;
  MP.fxQueue = [];
  // Hook Battle.emit so every muzzle flash, impact and skill on the host is relayed to guests (Game.onEvent alone does not carry fire/impact).
  // FX are batched into the 10 Hz state snapshot so the guest processes them inside its render frame rather than in random WS bursts.
  const origEmit = B.emit;
  B.emit = (k, e) => {
    origEmit(k, e);
    if (MP.host && MP.active && !MP.fxQuiet && MP.tw.game.battle === B) {
      if (MP.heroMode && k === 'skill' && e?.id) { window.twHero?.onEvent?.('skill', e); MP.fxQueue.push({ k: 'heroSkill', e: { id: e.id, team: e.team } }); }
      else if (MP.heroMode && k === 'jet' && e) { window.twHero?.onEvent?.('jet', e); MP.fxQueue.push({ k: 'heroJet', e: { team: e.team } }); }
      const p = packFx(k, e); if (p) { MP.fxQueue.push({ k, e: p }); if (MP.fxQueue.length > 200) MP.fxQueue.splice(0, MP.fxQueue.length - 200); }
    }
  };
  MP.hostTimer = setInterval(() => {
    if (!MP.active) return;
    const BB = G.battle; if (!BB) return;
    const cam = MP.demo?.orb ? { taz: MP.demo.orb.taz, tel: MP.demo.orb.tel, td: MP.demo.orb.td, tx: MP.demo.orb.tx, tz: MP.demo.orb.tz } : null;
    send({ t: 'state', s: {
      t: +BB.t.toFixed(2), phase: BB.phase, prep: +(BB.prep || 0).toFixed(2),
      over: BB.over ? { winner: BB.over.winner, reason: BB.over.reason, t: BB.over.t } : null,
      c: BB.charges.map(numObj), st: BB.stance, ac: BB.activation, ag: BB.activeGroup, ai: [...BB.aiTeams],
      hm: MP.heroMode ? MP.heroMap : null,
      z: { smoke: zoneSnap(BB.zones?.smoke), jam: zoneSnap(BB.zones?.jam), recon: zoneSnap(BB.zones?.recon), mines: (BB.zones?.mines || []).map(m => [+m.x.toFixed(2), +m.z.toFixed(2), m.team]) },
      u: BB.units.map(u => [u.id, +u.x.toFixed(3), +u.y.toFixed(3), +u.z.toFixed(3),
        +u.a.toFixed(3), +(u.tur || 0).toFixed(3), +(u.gp || 0).toFixed(3), +u.hp.toFixed(2),
        u.alive ? 1 : 0, +(u.v || 0).toFixed(3), +(u.roll || 0).toFixed(3), +(u.pitch || 0).toFixed(3), u.air ? 1 : 0, u.type, u.team,
        +(u.cool || 0).toFixed(2), +(u.cool2 || 0).toFixed(2), +(u.max || 0).toFixed(1)]),
      j: BB.jets.map(j => [j.id, j.team, +j.x.toFixed(2), +j.y.toFixed(2), +j.z.toFixed(2), +j.dx.toFixed(3), +j.dz.toFixed(3), +(j.bank || 0).toFixed(3), +(j.pitch || 0).toFixed(3), +(j.hp || 0).toFixed(1)]),
      sh: BB.shots.slice(0, 60).map(s => [Math.max(0, SH_KINDS.indexOf(s.kind)), s.mg ? 1 : 0, s.big ? 1 : 0, +s.x.toFixed(3), +s.y.toFixed(3), +s.z.toFixed(3), +(s.vx || 0).toFixed(3), +(s.vy || 0).toFixed(3), +(s.vz || 0).toFixed(3)]),
      fx: MP.fxQueue.splice(0, 120),
      cam,
    } });
    if (BB.over && !MP.sentOver) { MP.sentOver = true; send({ t: 'over', winner: BB.over.winner, reason: BB.over.reason, overT: BB.over.t }); }
  }, 100);
}

function applySnap() {
  const s = MP.snap, G = MP.tw?.game, B = G?.battle; if (!s || !B) return;
  const byId = new Map(B.units.map(u => [u.id, u]));
  for (const a of s.u) {
    let u = byId.get(a[0]), fresh = false;
    if (!u) {
      u = B.add(a[13], a[14], a[1], a[3], a[4]); u.id = a[0];
      G.addUnit(u, 0); byId.set(u.id, u); fresh = true;
    }
    const wasAlive = u.alive;
    u.rx = a[1]; u.ry = a[2]; u.rz = a[3]; u.ra = a[4]; u.rtur = a[5];
    if (fresh || Math.hypot(u.rx - u.x, u.rz - u.z) > 12) { u.x = u.rx; u.y = u.ry; u.z = u.rz; u.a = u.ra; u.tur = u.rtur; }
    u.gp = a[6]; u.hp = a[7];
    u.alive = !!a[8]; u.v = a[9]; u.roll = a[10]; u.pitch = a[11]; u.air = !!a[12];
    if (a[15] != null) u.cool = a[15]; if (a[16] != null) u.cool2 = a[16]; if (a[17]) u.max = a[17];
    if (wasAlive && !u.alive && G.vis.has(u.id)) G.on_kill({ u, dx: 0, dz: 0, dmg: 0 });
  }
  if (Array.isArray(s.c)) for (let t = 0; t < s.c.length && B.charges[t]; t++) Object.assign(B.charges[t], s.c[t] || {});
  if (s.st) B.stance = s.st.slice();
  if (s.ac) B.activation = s.ac.slice();
  if (s.ag) B.activeGroup = s.ag.slice();
  if (Array.isArray(s.ai)) { B.aiTeams = new Set(s.ai); B.humanTeams = new Set(Array.from({ length: MP.teamCount }, (_, t) => t).filter(t => !B.aiTeams.has(t))); }
  const zmap = a => (a || []).map(r => ({ x: r[0], z: r[1], r: r[2], t: r[3], team: r[4], mul: r[5] || 1.18 }));
  B.zones = { smoke: zmap(s.z?.smoke), jam: zmap(s.z?.jam), recon: zmap(s.z?.recon), mines: (s.z?.mines || []).map(r => ({ x: r[0], z: r[1], team: r[2], t: 60, armed: 0 })) };
  // Jets: keep exact array membership so Game.jet() cleans up destroyed aircraft, and create visuals for new ones
  const oldJets = new Map(B.jets.map(j => [j.id, j])), newJets = [];
  for (const r of s.j || []) {
    let j = oldJets.get(r[0]), fresh = false;
    if (!j) { j = { id: r[0], size: JET.size }; fresh = true; }
    Object.assign(j, { team: r[1], rx: r[2], ry: r[3], rz: r[4], dx: r[5], dz: r[6], bank: r[7], pitch: r[8], hp: r[9], alive: true });
    if (fresh || j.x == null) { j.x = r[2]; j.y = r[3]; j.z = r[4]; }
    MP.jetCache.set(j.id, j); newJets.push(j);
  }
  B.jets = newJets;
  for (const j of newJets) if (!G.jets.has(j.id)) { try { G.on_jet({ jet: j }); } catch { } }
  // Projectiles: blend toward server position while extrapolating locally so tracers never snap backwards every 100 ms
  const oldShots = B.shots || [], used = new Set(), nextShots = [];
  for (const r of s.sh || []) {
    let best = null, bd = 3.2, bi = -1;
    for (let i = 0; i < oldShots.length; i++) {
      if (used.has(i)) continue; const o = oldShots[i];
      if ((o.mg ? 1 : 0) !== r[1] || o.kind !== (SH_KINDS[r[0]] || 'shell')) continue;
      const d = Math.hypot(o.x - r[3], o.z - r[5]); if (d < bd) { bd = d; best = o; bi = i; }
    }
    if (best) {
      used.add(bi); best.vx = r[6]; best.vy = r[7]; best.vz = r[8];
      best.x += (r[3] - best.x) * .45; best.y += (r[4] - best.y) * .45; best.z += (r[5] - best.z) * .45;
      nextShots.push(best);
    } else nextShots.push({ kind: SH_KINDS[r[0]] || 'shell', mg: !!r[1], big: !!r[2], x: r[3], y: r[4], z: r[5], vx: r[6], vy: r[7], vz: r[8] });
  }
  B.shots = nextShots;
  for (const f of s.fx || []) playFx(f.k, f.e);
  if (s.t != null) B.t = s.t;
  if (s.phase) B.phase = s.phase;
  if (s.prep != null) B.prep = s.prep;
  if (s.over) B.over = { ...(B.over || {}), ...s.over };
  if (MP.heroMode && s.hm) { MP.heroMap = { ...s.hm }; if (s.hm[MP.self] != null) window.twHero?.setMpHeroUnit?.(s.hm[MP.self]); }
  syncLocalHud();
}

// ---------- Local HUD for arbitrary controlled faction (main.js HUD defaults to team 0) ----------
function myCharges(B) { return B?.charges?.[MP.myTeam] || {}; }
function myUnits() { return MP.tw?.game?.battle?.units.filter(u => u.alive && u.team === MP.myTeam) || []; }
function selectedOwnIds() {
  const G = MP.tw?.game, B = G?.battle; if (!G || !B) return [];
  return [...G.sel].filter(id => B.units.some(u => u.id === id && u.alive && u.team === MP.myTeam));
}

function syncLocalHud() {
  if (MP.heroMode) { window.twHero?.refreshHud?.(); return; }
  const tw = MP.tw, G = tw?.game, B = G?.battle; if (!B || !MP.active) return;
  const C = myCharges(B), prep = B.phase === 'prep', t = MP.myTeam;
  $('#prep')?.classList.toggle('on', prep);
  if (prep && $('#prepNum')) $('#prepNum').textContent = Math.max(1, Math.ceil(B.prep || 0));
  for (const s of SKILLS) {
    const b = s.id === 'airstrike' ? $('#strike') : $('#sk_' + s.id); if (!b) continue;
    const left = C[s.id] || 0;
    b.disabled = left <= 0 || (prep && s.id !== 'mine');
    b.classList.toggle('cooling', left <= 0);
    b.classList.toggle('live', MP.aimSkill === s.id);
    const badge = b.querySelector('.cost');
    if (badge) { const txt = '×' + left; if (badge.textContent !== txt) badge.textContent = txt; badge.classList.toggle('zero', left <= 0); }
    if (s.id === 'airstrike') {
      const pb = b.querySelector('b'), maxA = MP.maxAir || (MP.maxAir = Math.max(2, C.airstrike || 2));
      if (pb && pb.children.length !== maxA) pb.innerHTML = '<i></i>'.repeat(maxA);
      b.querySelectorAll('b i').forEach((e, i) => e.classList.toggle('off', i >= left));
      const sb = $('#strikeCost'); if (sb) { sb.textContent = '×' + left; sb.classList.toggle('zero', left <= 0); }
    }
  }
  const alt = B.activation[t] === 'alternate';
  $('#actMode')?.classList.toggle('on', alt);
  if ($('#actMode')) $('#actMode').textContent = alt ? `交替 · ${B.activeGroup[t] ? 'B' : 'A'} 组` : '交替跃进';
  $('#grpAll')?.classList.toggle('on', MP.selGroup === 'all'); $('#grpA')?.classList.toggle('on', MP.selGroup === 0); $('#grpB')?.classList.toggle('on', MP.selGroup === 1);
  const st = B.stance[t];
  for (const [id, k] of [['#stAssault', 'assault'], ['#stHold', 'hold'], ['#stSpread', 'spread'], ['#stWatch', 'overwatch']]) $(id)?.classList.toggle('on', st === k);

  const sel = selectedOwnIds(), card = $('#unitCard');
  if (card) {
    const u = sel.length === 1 ? B.units.find(q => q.id === sel[0] && q.alive && q.team === t) : null;
    if (u) {
      card.classList.add('on'); $('#ucName').textContent = u.type + (u.group ? ' · B' : ' · A');
      $('#ucHp').style.width = Math.max(0, u.hp / u.max * 100) + '%'; $('#ucHpN').textContent = Math.ceil(u.hp);
      $('#ucHold')?.classList.toggle('on', u.order?.kind === 'hold');
    } else card.classList.remove('on');
  }
  // Top unit pips: left = own faction, right = all hostile factions combined
  const B2 = B;
  const makePips = (elPip, teams) => {
    if (!elPip) return;
    const list = B2.units.filter(u => teams.includes(u.team)).sort((a, b) => (b.alive - a.alive) || (a.air - b.air) || (a.id - b.id)).slice(0, 18);
    const key = list.map(u => `${u.id}:${u.alive ? 1 : 0}`).join(',');
    if (elPip._pk === key) return; elPip._pk = key;
    elPip.replaceChildren(...list.map(u => { const e = document.createElement('i'); e.className = (u.air ? 'air ' : '') + (u.alive ? '' : 'off'); if (u.alive) e.style.setProperty('background', TEAM_COLOR(u.team), 'important'); return e; }));
  };
  makePips($('#mine'), [t]);
  makePips($('#foe'), Array.from({ length: MP.teamCount }, (_, i) => i).filter(i => i !== t));
  $('#mine') && ($('#mine').style.outlineColor = TEAM_COLOR(t));
  const mb = $('#modeBadge'); if (mb) mb.textContent = MP.mode === 'coop' ? '联机合作 · 蓝方' : `联机对抗 · 你控${TEAM_NAME(t)}`;
}

// ---------- Local camera, selection & semantic orders (no screen-coordinate forwarding) ----------
function skillCirclePreview(id) {
  const q = MP.tw?.game?.pickTable(.5, .56) || [0, 0];
  return { kind: 'circle', x: q[0], z: q[1], r: (id === 'smoke' ? 2.35 : SKILL_RADIUS[id]) || 2, color: SKILL_COLOR[id] || '#5bb8ff' };
}

function setMpAim(id) {
  MP.aimSkill = id || null; MP.aim0 = null;
  const G = MP.tw?.game; G?.setAim(null);
  for (const s of SKILLS) {
    const b = s.id === 'airstrike' ? $('#strike') : $('#sk_' + s.id);
    b?.classList.toggle('live', s.id === MP.aimSkill);
  }
  if (!id) MP.tw?.toast(null, 'aim');
  else {
    const kind = BY_ID[id]?.aim, hint = kind === 'line' ? '在桌面按住划线后松开，或单击桌面直接释放（右键 / Esc 取消）' : kind === 'enemy' ? '点击一名敌方单位进行精确打击（右键 / Esc 取消）' : kind === 'ally' ? '点击一名己方单位进行抢修（右键 / Esc 取消）' : '移动鼠标查看范围圈，点击桌面释放（右键 / Esc 取消）';
    MP.tw?.toast(`${BY_ID[id]?.name}：${hint}`, 'aim');
    if (kind === 'point') G?.setAim(skillCirclePreview(id));
    else if (kind === 'line') { const q = G?.pickTable(.5, .56) || [0, 0]; G?.setAim(computeLineAim(q, [q[0], q[1]])); }
  }
}

function computeLineAim(q0, q1) {
  const G = MP.tw.game;
  let dx = q1[0] - q0[0], dz = q1[1] - q0[1]; const l = Math.hypot(dx, dz);
  if (l < .5) { const f = new MP.tw.THREE.Vector3(0, 0, -1).applyQuaternion(G.cam.quaternion), m = Math.hypot(f.x, f.z) || 1; dx = f.x / m; dz = f.z / m; return { x: q0[0], z: q0[1], dx, dz }; }
  return { x: (q0[0] + q1[0]) / 2, z: (q0[1] + q1[1]) / 2, dx: dx / l, dz: dz / l };
}

function localPickSkill(id) {
  const B = MP.tw?.game?.battle; if (!B || B.over || !MP.active) return;
  if (MP.aimSkill === id) { setMpAim(null); return; }
  if (B.phase === 'prep' && id !== 'mine') { MP.tw.toast('战前准备阶段只能预置雷场，其他技能请等倒计时结束', 'msg', 2000); return; }
  if ((myCharges(B)[id] || 0) <= 0) { MP.tw.toast('该技能次数已用完', 'msg', 1800); return; }
  setMpAim(id);
}

function localTap(x, y) {
  const tw = MP.tw, G = tw.game, B = G.battle; if (!B || B.over || !MP.active) return;
  const W = innerWidth, H = innerHeight, t = MP.myTeam;
  if (MP.aimSkill) {
    const kind = BY_ID[MP.aimSkill]?.aim, id = MP.aimSkill;
    if (kind === 'point') { const q = G.pickTable(x / W, y / H); if (q) issueCmd({ k: 'skill', id, x: q[0], z: q[1], dx: 1, dz: 0 }); else tw.toast('请点击桌面区域', 'msg', 1400); setMpAim(null); return; }
    if (kind === 'enemy' || kind === 'ally') {
      const want = kind === 'enemy' ? u => u.team !== t : u => u.team === t;
      let best = null, bd = 48;
      for (const u of B.units) if (u.alive && want(u)) { const s = G.screen(u, W, H); if (s) { const d = Math.hypot(s[0] - x, s[1] - y); if (d < bd) { bd = d; best = u; } } }
      if (best) issueCmd({ k: 'skill', id, targetId: best.id }); else tw.toast(kind === 'enemy' ? '请点击敌方单位' : '请点击己方单位', 'msg', 1500);
      setMpAim(null); return;
    }
    setMpAim(null); return;
  }
  let mine = null, md = 34;
  for (const u of B.units) if (u.alive && u.team === t) { const s = G.screen(u, W, H); if (s) { const d = Math.hypot(s[0] - x, s[1] - y); if (d < md) { md = d; mine = u; } } }
  const sel = selectedOwnIds();
  let foe = null, fd = 36;
  if (sel.length) for (const u of B.units) if (u.alive && u.team !== t) { const s = G.screen(u, W, H); if (s) { const d = Math.hypot(s[0] - x, s[1] - y); if (d < fd) { fd = d; foe = u; } } }
  const now = performance.now();
  if (foe && !mine) {
    if (B.phase === 'prep') { tw.toast('战前准备中，倒计时结束后下达攻击命令', 'msg', 1700); return; }
    issueCmd({ k: 'attack', ids: sel, targetId: foe.id }); G.ping?.(foe.x, foe.z, 1);
    tw.toast(sel.length === 1 ? '集火该目标' : '全队攻击该目标', 'msg', 1400); return;
  }
  if (mine) {
    if (MP.lastTap.u === mine.id && now - MP.lastTap.t < 420) { G.sel.clear(); for (const u of myUnits()) if (u.type === mine.type && (MP.selGroup === 'all' || u.group === MP.selGroup)) G.sel.add(u.id); }
    else if (G.sel.size === 1 && G.sel.has(mine.id)) G.sel.clear();
    else { G.sel.clear(); G.sel.add(mine.id); }
    MP.lastTap = { u: mine.id, t: now }; syncLocalHud(); return;
  }
  if (!sel.length) return;
  if (B.phase === 'prep') { tw.toast('战前准备中，倒计时结束后下达机动命令', 'msg', 1700); return; }
  const q = G.pickTable(x / W, y / H);
  if (q) { issueCmd({ k: 'move', ids: sel, x: q[0], z: q[1], formation: B.stance[t] === 'spread' ? 'spread' : 'wedged' }); G.ping?.(q[0], q[1], 0); }
}

function issueCmd(cmd) {
  if (!MP.active) return;
  if (cmd?.k === 'skill' && !MP.host && BY_ID[cmd.id]) MP.tw?.toast(`${BY_ID[cmd.id].name} 指令已发送…`, 'skill-sent', 1100);
  if (MP.host) return execCmd({ team: MP.myTeam, from: MP.self, cmd });
  send({ t: 'cmd', cmd });
}

// Runs ONLY on the authoritative host. `team` comes from server-authenticated member assignment (or host's own myTeam).
function execCmd({ team, from, cmd }) {
  const G = MP.tw?.game, B = G?.battle;
  if (!MP.active || !MP.host || !B || !cmd || typeof team !== 'number' || team < 0 || team >= MP.teamCount) return false;
  const ownIds = ids => Array.isArray(ids) ? [...new Set(ids.slice(0, 64))].filter(id => B.units.some(u => u.id === id && u.alive && u.team === team)) : [];
  const f = B.f, minX = f.x0 + .5, maxX = f.x0 + f.nx * f.cell - .5, minZ = f.z0 + .5, maxZ = f.z0 + f.nz * f.cell - .5;
  const cl = (v, a, b) => Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : (a + b) / 2;

  if (cmd.k === 'move') {
    if (B.over || B.phase === 'prep') return false;
    const ids = ownIds(cmd.ids); if (!ids.length) return false;
    const x = cl(cmd.x, minX, maxX), z = cl(cmd.z, minZ, maxZ), form = ['spread', 'line', 'column', 'wedged'].includes(cmd.formation) ? cmd.formation : 'wedged';
    return B.orderMove(ids, x, z, form);
  }
  if (cmd.k === 'attack') {
    if (B.over || B.phase === 'prep') return false;
    const ids = ownIds(cmd.ids); if (!ids.length) return false;
    const target = B.units.find(u => u.id === cmd.targetId && u.alive && u.team !== team); if (!target) return false;
    if (ids.length === 1) B.orderFocus(ids, target); else B.orderAttack(ids, target);
    send({ t: 'ping', team, x: target.x, z: target.z, foe: 1 });
    return true;
  }
  if (cmd.k === 'hold') { const ids = ownIds(cmd.ids); if (ids.length) B.orderHold(ids); return true; }
  if (cmd.k === 'disperse') { const ids = ownIds(cmd.ids); if (ids.length) B.orderDisperse(ids); return true; }
  if (cmd.k === 'cancel') { const ids = ownIds(cmd.ids); if (ids.length) B.cancelOrder(ids); return true; }
  if (cmd.k === 'stance' && STANCES.has(cmd.stance)) { B.setStance(team, cmd.stance, cmd.group === 0 || cmd.group === 1 ? cmd.group : null); return true; }
  if (cmd.k === 'activation') { B.setActivation(team, cmd.mode === 'alternate' ? 'alternate' : 'simultaneous', cmd.mode === 'alternate' ? (cmd.group === 1 ? 1 : 0) : undefined); return true; }
  if (cmd.k === 'skill') {
    if (B.over || !BY_ID[cmd.id]) return false;
    if (B.phase === 'prep' && cmd.id !== 'mine') return false;
    if ((B.charges[team]?.[cmd.id] || 0) <= 0) { send({ t: 'notice', team, text: `${BY_ID[cmd.id].name} 次数已用完` }); return false; }
    const kind = BY_ID[cmd.id].aim; let aim = {};
    if (kind === 'enemy' || kind === 'ally') {
      const u = B.units.find(q => q.id === cmd.targetId && q.alive && (kind === 'enemy' ? q.team !== team : q.team === team));
      if (!u) { send({ t: 'notice', team, text: `${BY_ID[cmd.id].name} 未找到有效目标` }); return false; }
      aim = { target: u };
    } else aim = { x: cl(cmd.x, minX, maxX), z: cl(cmd.z, minZ, maxZ), dx: Number.isFinite(+cmd.dx) ? +cmd.dx : 1, dz: Number.isFinite(+cmd.dz) ? +cmd.dz : 0 };
    const r = B.useSkill(team, cmd.id, aim);
    if (!r.ok) send({ t: 'notice', team, text: `${BY_ID[cmd.id].name} 未释放：${r.reason || '条件不满足'}` });
    return !!r.ok;
  }
  return false;
}

// ---------- Input interception while MP match is active (main.js listeners are bypassed in capture phase) ----------
function isOwnUi(node) { return !!node?.closest?.('#mpLobby, #mpBar, #heroHud, #heroModal'); }
function isBlockingUi(node) { return !!node?.closest?.('button, #mpBar, #mpLobby, #sheet, #panel, #result, #unitCard, #skillbar, .skills, .cmdbar'); }

function handleHudButton(b) {
  const id = '#' + b.id, G = MP.tw.game, B = G?.battle, t = MP.myTeam;
  if (!B || isOwnUi(b)) return;
  if (b.id === 'all') {
    const L = myUnits().filter(u => MP.selGroup === 'all' || u.group === MP.selGroup);
    if (G.sel.size >= L.length && L.length && L.every(u => G.sel.has(u.id))) G.sel.clear(); else for (const u of L) G.sel.add(u.id);
    syncLocalHud(); return;
  }
  if (id === '#grpAll') { MP.selGroup = 'all'; syncLocalHud(); return; }
  if (id === '#grpA') { MP.selGroup = 0; syncLocalHud(); return; }
  if (id === '#grpB') { MP.selGroup = 1; syncLocalHud(); return; }
  if (id === '#strike') { localPickSkill('airstrike'); return; }
  if (b.classList.contains('sk') && b.id.startsWith('sk_')) { localPickSkill(b.id.slice(3)); return; }
  if (id === '#actMode') { issueCmd({ k: 'activation', mode: B.activation[t] === 'alternate' ? 'simultaneous' : 'alternate', group: 0 }); return; }
  const stMap = { stAssault: 'assault', stHold: 'hold', stSpread: 'spread', stWatch: 'overwatch' };
  if (stMap[b.id]) { issueCmd({ k: 'stance', stance: stMap[b.id], group: MP.selGroup }); return; }
  const sel = selectedOwnIds();
  if (id === '#ucHold' && sel.length) { issueCmd({ k: 'hold', ids: sel }); return; }
  if (id === '#ucDisperse' && sel.length) { issueCmd({ k: 'disperse', ids: sel }); return; }
  if (id === '#ucCancel' && sel.length) { issueCmd({ k: 'cancel', ids: sel }); return; }
  if (id === '#pause') { $('#sheet')?.classList.add('on'); return; }
  if (id === '#resume' || id === '#restart' || id === '#rescan' || b.closest('#sheet .shade')) { $('#sheet')?.classList.remove('on'); return; }
  if (id === '#leave' || id === '#home') { leaveMp(); return; }
  if (id === '#again') { if (MP.host) send({ t: 'back' }); else MP.tw.toast('请等房主返回大厅后可再开一局，或点「退出」', 'msg', 3000); return; }
  if (id === '#setupBtn' || id === '#resultSetup') { if (MP.host) send({ t: 'back' }); return; }
}

function bindMpInput() {
  if (MP.inputBound) return; MP.inputBound = true;
  const cv = MP.tw.renderer.domElement;
  window.addEventListener('contextmenu', e => { if (MP.active) e.preventDefault(); }, true);
  window.addEventListener('pointerdown', e => {
    if (MP.heroMode || !MP.active || e.target !== cv && isBlockingUi(e.target)) return;
    e.stopImmediatePropagation();
    const isMouse = e.pointerType === 'mouse';
    if (isMouse && (e.button === 2 || e.button === 1)) {
      e.preventDefault(); try { cv.setPointerCapture?.(e.pointerId); } catch { }
      MP.pointers.clear(); MP.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, b: e.button, t: performance.now() });
      MP.ptrMode = 'rpan'; return;
    }
    if (isMouse && e.button !== 0) return;
    try { cv.setPointerCapture?.(e.pointerId); } catch { }
    MP.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() });
    if (MP.pointers.size === 2) { MP.ptrMode = 'pinch'; const [a, b] = [...MP.pointers.values()]; MP.pinch = Math.hypot(a.x - b.x, a.y - b.y); return; }
    MP.ptrMode = MP.aimSkill && BY_ID[MP.aimSkill]?.aim === 'line' ? 'aim' : null;
    if (MP.ptrMode === 'aim') { const q = MP.tw.game.pickTable(e.clientX / innerWidth, e.clientY / innerHeight); MP.aim0 = q || null; }
  }, true);
  window.addEventListener('pointermove', e => {
    if (MP.heroMode || !MP.active) return;
    // Hover aim preview on canvas (no button held)
    if (!MP.pointers.has(e.pointerId)) {
      if (e.target !== cv) { if (isBlockingUi(e.target)) return; return; }
      e.stopImmediatePropagation();
      if (MP.aimSkill) {
        const kind = BY_ID[MP.aimSkill]?.aim, G = MP.tw.game;
        if (kind === 'point' || kind === 'line') {
          const q = G.pickTable(e.clientX / innerWidth, e.clientY / innerHeight);
          if (q) G.setAim(kind === 'point' ? { kind: 'circle', x: q[0], z: q[1], r: (MP.aimSkill === 'smoke' ? 2.35 : SKILL_RADIUS[MP.aimSkill]) || 2, color: SKILL_COLOR[MP.aimSkill] || '#5bb8ff' } : computeLineAim(q, [q[0], q[1]]));
        }
      }
      return;
    }
    e.stopImmediatePropagation();
    const p = MP.pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    const far = Math.hypot(p.x - p.x0, p.y - p.y0) > 11, o = MP.demo?.orb;
    if (!o) return;
    if (MP.ptrMode === 'rpan') { MP.demo.pan(dx / innerWidth * 1.8, dy / innerHeight * 1.8); return; }
    if (MP.pointers.size === 2 || MP.ptrMode === 'pinch') { if (MP.pointers.size !== 2) return; const [a, b] = [...MP.pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (MP.pinch) MP.demo.zoom(MP.pinch / Math.max(1, d)); MP.pinch = d; MP.demo.pan(dx / innerWidth / 2, dy / innerHeight / 2); MP.ptrMode = 'pinch'; return; }
    if (MP.ptrMode === 'aim' && MP.aim0) { const q = MP.tw.game.pickTable(e.clientX / innerWidth, e.clientY / innerHeight); if (q) MP.tw.game.setAim(computeLineAim(MP.aim0, q)); return; }
    // While aiming a point/target skill, never convert a click into camera orbit (which used to swallow skill casts)
    if (MP.aimSkill) return;
    if (!far) return;
    MP.ptrMode = 'orbit'; MP.demo.turn(dx / innerWidth, dy / innerHeight);
  }, true);
  const up = e => {
    if (MP.heroMode || !MP.active || !MP.pointers.has(e.pointerId)) return;
    e.stopImmediatePropagation();
    const p = MP.pointers.get(e.pointerId); MP.pointers.delete(e.pointerId);
    if (MP.ptrMode === 'rpan') { const shortRight = e.type === 'pointerup' && (p.b ?? 2) === 2 && Math.hypot(p.x - p.x0, p.y - p.y0) < 6; if (!MP.pointers.size) MP.ptrMode = null; if (shortRight && MP.aimSkill) setMpAim(null); return; }
    if (MP.ptrMode === 'pinch') { if (!MP.pointers.size) MP.ptrMode = null; return; }
    if (MP.ptrMode === 'aim') {
      if (e.type === 'pointerup' && MP.aim0) { const q = MP.tw.game.pickTable(e.clientX / innerWidth, e.clientY / innerHeight) || MP.aim0; const aim = computeLineAim(MP.aim0, q); issueCmd({ k: 'skill', id: MP.aimSkill, ...aim }); }
      setMpAim(null); MP.ptrMode = null; return;
    }
    if (!MP.ptrMode && e.type === 'pointerup') localTap(e.clientX, e.clientY);
    MP.ptrMode = null;
  };
  window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  window.addEventListener('wheel', e => {
    if (MP.heroMode || !MP.active || e.target !== cv && isBlockingUi(e.target)) return;
    e.preventDefault(); e.stopImmediatePropagation(); MP.demo?.zoom(Math.exp(e.deltaY * .0012));
  }, { capture: true, passive: false });
  document.addEventListener('click', e => {
    if (!MP.active && !MP.resultShown) return;
    const b = e.target?.closest?.('button'); if (!b || isOwnUi(b)) return;
    e.preventDefault(); e.stopImmediatePropagation(); handleHudButton(b);
  }, true);
  window.addEventListener('keydown', e => {
    if (MP.heroMode || !MP.active) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'Escape') { if (MP.aimSkill) { e.preventDefault(); e.stopImmediatePropagation(); setMpAim(null); } return; }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const s = SKILLS.find(q => q.key === e.key);
    if (s) { e.preventDefault(); e.stopImmediatePropagation(); localPickSkill(s.id); }
  }, true);
  document.addEventListener('fullscreenchange', () => { const fb = $('#mpFsBtn'); if (fb) fb.textContent = document.fullscreenElement ? '退出全屏' : '全屏'; });
}

function showResult(e) {
  if (!MP.active || MP.resultShown) return;
  MP.resultShown = true; setMpAim(null);
  if (MP.heroMode) document.body.classList.add('hero-ended');
  const tw = MP.tw, B = tw.game.battle, winner = e?.winner ?? B?.over?.winner ?? -1;
  const winMe = winner === MP.myTeam, col = winner >= 0 ? TEAM_COLOR(winner) : '#ffd166';
  $('#lvResult')?.classList.remove('on');
  for (const id of ['#lvNext', '#lvRetry', '#lvToList', '#resultSetup']) { const elB = $(id); if (elB) elB.hidden = true; }
  const h2 = $('#result h2'), p = $('#result p'), again = $('#again'), home = $('#home'), res = $('#result');
  if (h2) h2.textContent = winner === -1 ? '平局' : winMe || (MP.mode === 'coop' && winner === 0) ? '胜利' : MP.mode === 'coop' ? '失败' : `败北 · ${TEAM_NAME(winner)}胜`;
  if (res) res.dataset.win = (winMe || (MP.mode === 'coop' && winner === 0)) ? '0' : '1';
  if (h2) h2.style.color = winMe || (MP.mode === 'coop' && winner === 0) ? col : '';
  const summary = [0, 1, 2].slice(0, MP.teamCount).map(t => `${TEAM_NAME(t)}剩 ${B?.alive(t).length ?? 0} 辆`).join(' · ');
  if (p) p.textContent = `${summary}` + (MP.host ? ' · 可返回大厅换图或重开' : ' · 房主返回大厅后自动回到准备界面');
  if (again) { again.hidden = !MP.host; again.textContent = '返回房间大厅'; }
  if (home) { home.hidden = false; home.textContent = '退出联机'; }
  tw.show('over');
}

// ---------- Hero ("单车统帅") multiplayer integration ----------
function cleanupMpHero() {
  clearInterval(MP.heroNetTimer); MP.heroNetTimer = 0;
  MP.heroMode = false; MP.heroMap = {}; MP.heroMByPlayer = {};
  try { window.twHero?.exit?.(true); } catch { }
  document.body.classList.remove('hero-ended');
}

function ownerOfUnit(unitId) {
  for (const [name, uid] of Object.entries(MP.heroMap || {})) if (uid === unitId) return name;
  return null;
}

// Deterministic on all clients because B.units creation order and room.players order are identical -> seamless frame-1 camera
function computeInitialHeroMap(B, players, mode) {
  const map = {}, used = new Set();
  for (const p of players || []) {
    const team = mode === 'coop' ? 0 : (p.team ?? 0), want = HERO_TYPE_NAMES[p.heroType] ? p.heroType : 'segol';
    const cand = B.units.filter(u => u.alive && u.team === team && !used.has(u.id));
    const pick = cand.find(u => u.type === want) || cand.find(u => u.air === isAirHeroType(want)) || cand[0];
    if (pick) { map[p.name] = pick.id; used.add(pick.id); }
  }
  return map;
}

function setupMpHero({ G, B, mode, myTeam, teamCount, players, myP }) {
  initHero();
  const twH = window.twHero; twH._tw = MP.tw;
  MP.heroMap = computeInitialHeroMap(B, players, mode);
  MP.heroMByPlayer = {};
  MP.heroMode = true;
  twH.attachMp({
    host: MP.host, myTeam, teamCount, unitId: MP.heroMap[MP.self] ?? null, unitType: myP?.heroType || 'segol', localName: MP.self,
    mpExit: () => leaveMp(),
    mpRequest: kind => { if (MP.host) handleHeroRequest(MP.self, kind, MP.myTeam); else send({ t: 'heroReq', kind }); },
    mpNotify: (owner, msg) => send({ t: 'toPlayer', to: owner, msg: { t: 'heroEv', ev: msg } }),
    resolveUnitOwner: uid => ownerOfUnit(uid),
  });
  twH.otherUnitIds = () => Object.entries(MP.heroMap || {}).filter(([n]) => n !== MP.self).map(([, id]) => id);
  if (MP.host) syncHostManualUnits(true);
  // 20Hz network pump: guests report semantic inputs (never unit IDs or screen coords); host reconciles ownership & stale keys
  clearInterval(MP.heroNetTimer);
  MP.heroNetTimer = setInterval(() => {
    if (!MP.active || !MP.heroMode) return;
    if (MP.host) syncHostManualUnits(false);
    else if (!MP.resultShown && twH.active) {
      const inp = twH.getNetInput();
      if (inp) send({ t: 'heroIn', in: inp });
    }
  }, 50);
}

function syncHostManualUnits(init = false) {
  const B = MP.tw?.game?.battle; if (!B || !MP.host || !MP.heroMode) return;
  const twH = window.twHero, now = performance.now();
  const want = new Map(), activeNames = new Set((MP.room?.players || []).map(p => p.name));
  for (const [name, uid] of Object.entries(MP.heroMap || {})) {
    if (!activeNames.has(name) && name !== MP.self) continue; // disconnected player -> vehicle reverts to AI
    const u = B.units.find(x => x.id === uid); if (!u) continue;
    if (name === MP.self) {
      if (twH?.m && twH.heroId === uid) { want.set(uid, twH.m); MP.heroMByPlayer[name] = twH.m; }
    } else {
      let m = MP.heroMByPlayer[name];
      if (!m) {
        const aimYaw = u.a || 0;
        m = MP.heroMByPlayer[name] = { id: uid, _uid: uid, fwd: 0, turn: 0, strafe: 0, climb: 0, alt: u.y || u.T?.alt0 || 2, aimYaw, aimX: u.x + Math.cos(aimYaw) * 6, aimY: u.y, aimZ: u.z + Math.sin(aimYaw) * 6, fire: false, altSeq: 0, _altDone: 0, lockTarget: null, _at: now };
      }
      m.id = uid; m._uid = uid;
      if (!init && now - (m._at || 0) > 900) { m.fwd = 0; m.turn = 0; m.strafe = 0; m.climb = 0; m.fire = false; } // anti stuck-key
      want.set(uid, m);
    }
  }
  for (const k of [...B.manualUnits.keys()]) if (!want.has(k)) B.manualUnits.delete(k);
  for (const [k, m] of want) if (B.manualUnits.get(k) !== m) B.manualUnits.set(k, m);
}

// Runs ONLY on host. `from` and `team` are stamped by the server from the sender's authenticated socket membership.
// Client packets carry NO unitId: a guest can only ever drive whatever vehicle the host's heroMap currently assigns to `from`.
function applyGuestHeroInput(from, teamStamp, inp) {
  if (!MP.host || !MP.heroMode || !MP.active || !from || !inp) return;
  const p = (MP.room?.players || []).find(x => x.name === from);
  const expectedTeam = p ? (MP.mode === 'coop' ? 0 : (p.team ?? teamStamp)) : null;
  if (expectedTeam == null || (teamStamp != null && teamStamp !== expectedTeam)) return;
  const B = MP.tw?.game?.battle; if (!B) return;
  const uid = MP.heroMap[from]; if (uid == null) return;
  const u = B.units.find(x => x.id === uid);
  if (!u || !u.alive || u.team !== expectedTeam) return;
  const m = MP.heroMByPlayer[from]; if (!m) return;
  m.fwd = +inp.fwd || 0; m.turn = +inp.turn || 0; m.strafe = +inp.strafe || 0; m.climb = +inp.climb || 0;
  if (Number.isFinite(+inp.aimYaw)) m.aimYaw = +inp.aimYaw;
  if (Number.isFinite(+inp.aimX)) m.aimX = +inp.aimX;
  if (Number.isFinite(+inp.aimY)) m.aimY = +inp.aimY;
  if (Number.isFinite(+inp.aimZ)) m.aimZ = +inp.aimZ;
  m.fire = !!inp.fire;
  if (Number.isFinite(inp.altSeq) && (inp.altSeq >>> 0) >= (m.altSeq || 0)) m.altSeq = inp.altSeq >>> 0;
  m.lockTarget = inp.lockId ? (B.units.find(x => x.id === inp.lockId && x.alive && x.team !== u.team) || null) : null;
  m._at = performance.now();
}

// Host-authoritative vehicle switching / dead-unit takeover within the requesting player's own faction.
function handleHeroRequest(from, kind, teamStamp) {
  const B = MP.tw?.game?.battle; if (!B || !MP.host || !MP.heroMode || !MP.active || B.over) return;
  const p = (MP.room?.players || []).find(x => x.name === from);
  const team = p ? (MP.mode === 'coop' ? 0 : (p.team ?? teamStamp ?? 0)) : (from === MP.self ? MP.myTeam : null);
  if (team == null) return;
  const othersUsed = new Set(Object.entries(MP.heroMap || {}).filter(([n]) => n !== from).map(([, id]) => id));
  const pool = B.units.filter(u => u.alive && u.team === team && !othersUsed.has(u.id));
  if (!pool.length) return;
  const prevId = MP.heroMap[from] ?? null;
  const cur = prevId != null ? B.units.find(u => u.id === prevId) : null;
  let next = null;
  if (kind === 'take') {
    if (cur?.alive) return;
    const sameKind = cur ? pool.filter(u => u.air === cur.air) : [];
    next = sameKind[0] || pool[0];
  } else {
    const idx = pool.findIndex(u => u.id === prevId);
    next = pool[(idx + 1) % pool.length];
  }
  if (!next || next.id === prevId) return;
  if (prevId != null) B.manualUnits.delete(prevId);
  MP.heroMap[from] = next.id;
  if (from === MP.self) {
    window.twHero?.setMpHeroUnit?.(next.id);
  } else {
    const m = MP.heroMByPlayer[from];
    if (m) {
      m.id = next.id; m._uid = next.id; m.fwd = 0; m.turn = 0; m.strafe = 0; m.climb = 0; m.fire = false;
      m.alt = next.y || 2; m.aimX = next.x; m.aimY = next.y; m.aimZ = next.z; m._altDone = m.altSeq || 0; m.lockTarget = null; m._at = performance.now();
    }
  }
  syncHostManualUnits(true);
}

function releaseHeroPlayer(name) {
  const B = MP.tw?.game?.battle, uid = MP.heroMap?.[name];
  if (uid != null && B) B.manualUnits.delete(uid);
  delete MP.heroMap[name]; delete MP.heroMByPlayer[name];
}

// ---------- Boot ----------
(async () => {
  try {
    await waitFor(() => window.tw?.game && window.tw.state === 'home', 60000);
    window.tw.mp = { openLobby: lobby, get state() { return MP; } };
    const play = $('#play');
    if (play) { play.textContent = '联机对战 · 创建 / 加入房间'; play.hidden = false; play.onclick = e => { e?.stopImmediatePropagation?.(); lobby(); }; }
    bindMpInput();
    lobby();
    window.twMpReady = true;
  } catch (e) { console.error('mp init', e); }
})();
