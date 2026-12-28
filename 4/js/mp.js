// Invite-only multiplayer mode (up to 3 players, shared preset maps).
// Host runs the battle authoritatively; guests mirror the same snapshot and forward commands.
// Loaded only by mp.html; single-player index.html behaves exactly as before.
import { MAPS, getMap } from './maps.js';
import { createDemo } from './demo.js';

const $ = s => document.querySelector(s);
const el = (tag, html, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const waitFor = (fn, ms = 30000) => new Promise((ok, no) => {
  const t0 = performance.now();
  const tick = () => { if (fn()) return ok(fn()); if (performance.now() - t0 > ms) return no(new Error('游戏初始化超时')); setTimeout(tick, 80); };
  tick();
});
const MP_FX = new Set(['fire', 'impact', 'burst', 'skill', 'cluster', 'mine', 'ricochet', 'bump', 'hqdown',
  'inter', 'launch', 'round', 'beam', 'mgburst', 'mground', 'jetdown', 'jetcrash', 'jetgun', 'jet']);

const MP = window.twMp = {
  ws: null, code: '', self: '', seat: -1, host: false, room: null,
  active: false, demo: null, mapId: 'oak-classic', seed: 0,
  snap: null, lastSnap: 0, lastCam: 0, patched: false, origOnEvent: null,
  aliveSeen: new Map(), hostTimer: 0, name: '玩家',
  get tw() { return window.tw; },
};

function css() {
  if ($('#mpStyle')) return;
  const s = el('style', `
#mpLobby{position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(6,8,10,.76);backdrop-filter:blur(8px);font:14px/1.5 system-ui,-apple-system,"Microsoft YaHei",sans-serif;color:#eef0f2}
#mpLobby.on{display:flex}
#mpLobby .box{width:min(520px,94vw);max-height:92vh;overflow:auto;background:#17191c;border:1px solid #343840;border-radius:18px;padding:22px 24px;box-shadow:0 24px 80px rgba(0,0,0,.55)}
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
#mpLobby .card{background:#202329;border:1px solid #353a43;border-radius:12px;padding:12px 14px;margin:12px 0}
#mpLobby .seats{display:grid;gap:7px;margin:10px 0}
#mpLobby .seat{display:flex;justify-content:space-between;align-items:center;background:#25282e;border:1px solid #363b44;border-radius:9px;padding:8px 12px;font-size:13px}
#mpLobby .seat.empty{color:#7b828c;border-style:dashed}
#mpLobby .tag{font-size:10px;padding:2px 7px;border-radius:6px;background:#2f6fd0;color:#fff;font-weight:800}
#mpLobby .err{color:#ff9f8f;font-size:12px;min-height:18px}
#mpLobby .hint{color:#9aa1aa;font-size:11.5px}
#mpLobby a{color:#7db3ff}
#mpBar{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:30;display:none;align-items:center;gap:8px;background:rgba(18,20,23,.88);border:1px solid #3a4049;border-radius:999px;padding:5px 13px;color:#e7ebf0;font:600 11.5px/1.4 system-ui,"Microsoft YaHei",sans-serif;pointer-events:auto}
#mpBar.on{display:flex}
#mpBar b{color:#8fd0ff;font-family:ui-monospace,Consolas,monospace;letter-spacing:.1em}
#mpBar span{color:#9aa1aa}
#mpBar button{background:#2b2f36;color:#eef0f2;border:1px solid #4a505a;border-radius:999px;padding:3px 10px;font-size:11px;cursor:pointer}
`, '');
  s.id = 'mpStyle'; document.head.append(s);
}

function lobby() {
  css();
  const old = $('#mpLobby'); old?.remove();
  const root = el('div'); root.id = 'mpLobby'; document.body.append(root);
  const q = new URLSearchParams(location.search);
  root.innerHTML = `<div class="box">
    <h2>餐桌坦克战 · 联机房间</h2>
    <p class="sub">邀请制 · 最多 3 人同桌联机 · 使用固定桌面地图，所有人看到同一局战斗</p>
    <div class="card">
      <div class="f"><input id="mpName" type="text" maxlength="18" placeholder="你的昵称" value="${(q.get('name') || MP.name || '玩家').replace(/"/g, '&quot;')}"></div>
      <div class="f"><button class="pri" id="mpCreate">创建房间（成为房主）</button></div>
      <div class="f"><input id="mpCode" type="text" maxlength="6" placeholder="输入 6 位邀请码" style="flex:1;min-width:140px;text-transform:uppercase;letter-spacing:.16em" value="${(q.get('code') || '').toUpperCase()}"><button id="mpJoin">加入房间</button></div>
      <div class="err" id="mpErr"></div>
    </div>
    <div id="mpRoom" style="display:none">
      <div class="card">
        <div class="hint">邀请码（发给朋友，或分享下方链接）</div>
        <div class="f"><span class="code" id="mpRoomCode"></span><button id="mpCopy">复制邀请链接</button></div>
        <div class="hint" id="mpInviteUrl" style="word-break:break-all;margin-top:6px"></div>
      </div>
      <div class="card"><div class="hint" style="margin-bottom:6px">房间成员（最多 3 人）</div><div class="seats" id="mpSeats"></div></div>
      <div class="card" id="mpSetup"><div class="hint" style="margin-bottom:6px">战场地图（房主选择）</div>
        <div class="f"><select id="mpMap" style="flex:1">${MAPS.map(m => `<option value="${m.id}">${m.nameZh}</option>`).join('')}</select><button class="pri" id="mpStart" disabled>开始联机战斗</button></div>
        <div class="hint" style="margin-top:6px">房主推进战局，其余玩家同步画面并共同指挥蓝方；所有人共享同一镜头与操作。</div>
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
      if (MP.active) { MP.active = false; $('#mpBar')?.classList.remove('on'); }
      if ($('#mpLobby')) err('连接已断开');
    };
    ws.onerror = () => err('无法连接到联机服务，请确认服务已启动');
  };

  $r('#mpCreate').onclick = async () => {
    err(''); MP.name = $r('#mpName').value.trim() || '房主';
    try {
      const r = await fetch('/api/room', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: MP.name }) }).then(x => x.json());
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

function renderRoom(root) {
  const r = MP.room; if (!r) return;
  root.querySelector('#mpRoom').style.display = '';
  root.querySelector('#mpRoomCode').textContent = MP.code;
  const url = `${location.origin}/mp.html?code=${MP.code}`;
  root.querySelector('#mpInviteUrl').textContent = url;
  root.querySelector('#mpCopy').onclick = () => navigator.clipboard?.writeText(url).then(() => { root.querySelector('#mpCopy').textContent = '已复制 ✓'; }).catch(() => { });
  const seats = root.querySelector('#mpSeats'); seats.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const p = r.players[i];
    seats.append(el('div', p
      ? `<span>${i + 1} 号位 · ${p.name.replace(/</g, '&lt;')} ${p.host ? '<span class="tag">房主</span>' : ''} ${p.name === MP.self ? '<span class="tag" style="background:#3a7d5c">你</span>' : ''}</span><span class="hint">${p.host ? '可开始战斗' : '已加入'}</span>`
      : `<span>${i + 1} 号位 · 空位</span><span class="hint">等待邀请</span>`, 'seat' + (p ? '' : ' empty')));
  }
  root.querySelector('#mpMap').value = r.mapId || MP.mapId;
  root.querySelector('#mpMap').disabled = !MP.host;
  root.querySelector('#mpMap').onchange = e => send({ t: 'config', mapId: e.target.value });
  root.querySelector('#mpStart').disabled = !MP.host || r.started;
  root.querySelector('#mpStart').textContent = r.started ? '战斗中…' : '开始联机战斗';
  root.querySelector('#mpStart').onclick = () => send({ t: 'start', mapId: root.querySelector('#mpMap').value, seed: (Math.random() * 1e9) | 0 });
  root.querySelector('#mpLeave').onclick = () => { closeWs(); MP.room = null; root.querySelector('#mpRoom').style.display = 'none'; };
}

function closeWs() { try { MP.ws?.close(); } catch { } MP.ws = null; }

function bar(text) {
  let b = $('#mpBar'); if (!b) { b = el('div', '', ''); b.id = 'mpBar'; document.body.append(b); }
  b.innerHTML = `联机房间 <b>${MP.code}</b> · <span>${text}</span> <button id="mpBarLeave">退出</button>`;
  b.classList.add('on');
  b.querySelector('#mpBarLeave').onclick = () => { closeWs(); MP.active = false; b.classList.remove('on'); location.href = '/mp.html'; };
}

async function onMsg(d, root) {
  if (d.t === 'error') {
    const map = { 'no-room': '房间不存在或已解散', full: '房间已满（最多 3 人）', started: '这局已经开始，无法中途加入' };
    root.querySelector('#mpErr').textContent = map[d.code] || d.msg || '加入失败';
    return;
  }
  if (d.t === 'welcome') {
    MP.self = d.self; MP.seat = d.seat; MP.host = d.host; MP.room = d.room;
    if (!MP.host) root.querySelector('#mpCreate').disabled = true;
    renderRoom(root); return;
  }
  if (d.t === 'roster' || d.t === 'config') { MP.room = d.room; if (root) renderRoom(root); return; }
  if (d.t === 'host-left') { MP.active = false; $('#mpBar')?.classList.remove('on'); lobby(); $('#mpErr').textContent = d.msg; return; }
  if (d.t === 'start') { MP.room.started = true; await enterBattle(d.mapId, d.seed); return; }
  if (d.t === 'state') { if (!MP.host) MP.snap = d.s; return; }
  if (d.t === 'cam') { if (!MP.host && MP.demo?.orb) Object.assign(MP.demo.orb, d.c); return; }
  if (d.t === 'fx') { if (!MP.host) playFx(d.k, d.e); return; }
  if (d.t === 'cmd') { if (MP.host) runCmd(d.cmd); return; }
  if (d.t === 'over') { if (!MP.host) MP.tw?.toast(`联机结束 · ${d.winner === 0 ? '蓝方胜利' : d.winner === 1 ? '红方胜利' : '平局'}`, 'msg', 4000); }
}

const send = o => { if (MP.ws?.readyState === 1) MP.ws.send(JSON.stringify(o)); };

async function enterBattle(mapId, seed) {
  await waitFor(() => !!(window.tw?.game && window.tw?.renderer));
  const tw = window.tw;
  MP.mapId = mapId; MP.seed = seed;
  document.querySelector('#mpLobby')?.classList.remove('on');
  $('#panel')?.classList.remove('on');
  tw.toast('正在载入联机战场…', 'load');
  await tw.stopAr(); tw.setDemoMode(false); tw.setPaused(false);
  const demo = await createDemo({ renderer: tw.renderer, base: tw.base, mapId });
  MP.demo = demo;
  tw.setAr(demo); demo.onFrame = tw.tick; tw.resize(); await demo.start();
  const surface = await demo.finishScan();
  const def = getMap(mapId);
  tw.setSurface(surface, .062);
  const G = tw.game;
  G.world.scene.environment = demo.env; G.world.envReal = true;
  const count = def.maxGround || 6, drones = def.drones ?? 2;
  G.start({ seed, viewer: [0, 0], count, drones, human: 0, prep: 5, mode: 'annihilation' });
  tw.show('fight'); tw.hudTactical(); tw.toast(null, 'load');
  MP.active = true; MP.snap = null; MP.aliveSeen.clear();
  bar(`${MP.host ? '房主' : '队员'} · ${def.nameZh} · ${MP.room?.players?.length || 1}/3 人`);

  if (!MP.patched) {
    MP.patched = true;
    const origUpdate = G.update.bind(G);
    G.update = function (dtReal) {
      if (!MP.active) return origUpdate(dtReal);
      if (!MP.host) applySnap();
      const B = this.battle, step = B?.step;
      if (!MP.host && B) B.step = () => { };
      try { return origUpdate(dtReal); } finally { if (B) B.step = step; }
    };
    MP.origOnEvent = G.onEvent;
    G.onEvent = (k, e) => {
      MP.origOnEvent?.(k, e);
      if (MP.host && MP.active && k !== 'start') {
        const p = packFx(k, e); if (p) send({ t: 'fx', k, e: p });
        if (k === 'over') send({ t: 'over', winner: e?.winner, reason: e?.reason });
      }
    };
  }

  if (MP.host) startHostLoop(); else bindGuestInput();
  window.twMp = MP;
}

function packFx(k, e) {
  if (!e || !MP_FX.has(k) || k === 'kill') return null;
  const o = {};
  for (const [key, v] of Object.entries(e)) {
    if (v == null) continue;
    if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') o[key] = v;
    else if (key === 'g') o.g = { big: !!v.big, id: v.id };
    else if (v.id != null) o[key] = v.id;
    else if (key === 'missile') o.missile = 1;
  }
  return o;
}
function playFx(k, e) {
  const G = MP.tw?.game, B = G?.battle; if (!G || !B || !e) return;
  const byId = id => B.units.find(u => u.id === id) || { id };
  if ('u' in e && typeof e.u === 'number') e.u = byId(e.u);
  if ('by' in e && typeof e.by === 'number') e.by = byId(e.by);
  if ('hq' in e && typeof e.hq === 'number') e.hq = B.hq?.find(h => h.id === e.hq) || { id: e.hq, team: 0 };
  if ('jet' in e && typeof e.jet === 'number') e.jet = { id: e.jet };
  try { G['on_' + k]?.(e); } catch { }
}
function applySnap() {
  const s = MP.snap, G = MP.tw?.game, B = G?.battle; if (!s || !B) return;
  for (const a of s.u) {
    const u = B.units.find(v => v.id === a[0]); if (!u) continue;
    const wasAlive = u.alive;
    [u.x, u.y, u.z, u.a, u.tur, u.gp, u.hp] = a.slice(1, 8);
    u.alive = !!a[8]; u.v = a[9]; u.roll = a[10]; u.pitch = a[11]; u.air = !!a[12];
    if (wasAlive && !u.alive && G.vis.has(u.id)) { G.on_kill({ u, dx: 0, dz: 0, dmg: 0 }); MP.aliveSeen.delete(u.id); }
  }
  if (s.c && B.charges) B.charges[0] = { ...(B.charges[0] || {}), ...s.c };
  if (s.sel) G.sel = new Set(s.sel);
  if (s.t != null) B.t = s.t;
  if (s.phase) B.phase = s.phase;
  if (s.over) B.over = { ...(B.over || {}), ...s.over };
  MP.tw.hudTactical?.();
}
function startHostLoop() {
  const snap = () => {
    if (!MP.active) return;
    const G = MP.tw.game, B = G?.battle;
    if (B) send({ t: 'state', s: {
      t: +B.t.toFixed(2), phase: B.phase,
      over: B.over ? { winner: B.over.winner, reason: B.over.reason, t: B.over.t } : null,
      c: B.charges?.[0] ? Object.fromEntries(Object.entries(B.charges[0]).filter(([, v]) => typeof v === 'number')) : null,
      sel: [...G.sel],
      u: B.units.map(u => [u.id, +u.x.toFixed(3), +u.y.toFixed(3), +u.z.toFixed(3),
        +u.a.toFixed(3), +(u.tur || 0).toFixed(3), +(u.gp || 0).toFixed(3), +u.hp.toFixed(2),
        u.alive ? 1 : 0, +(u.v || 0).toFixed(3), +(u.roll || 0).toFixed(3), +(u.pitch || 0).toFixed(3), u.air ? 1 : 0]),
    } });
    const o = MP.demo?.orb; if (o) send({ t: 'cam', c: { taz: o.taz, tel: o.tel, td: o.td, tx: o.tx, tz: o.tz } });
  };
  MP.hostTimer = setInterval(snap, 100);
}
const CMD_BTNS = new Set(['#strike', '#all', '#grpAll', '#grpA', '#grpB', '#actMode', '#stAssault', '#stHold', '#stSpread', '#stWatch', '#ucHold', '#ucDisperse', '#ucCancel', '#pause', '#resume']);
function bindGuestInput() {
  const cv = MP.tw.renderer.domElement;
  cv.addEventListener('pointerup', e => {
    if (!MP.active) return;
    const r = cv.getBoundingClientRect();
    send({ t: 'cmd', cmd: { k: 'tap', x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } });
  }, true);
  cv.addEventListener('wheel', e => { if (MP.active) send({ t: 'cmd', cmd: { k: 'zoom', d: Math.exp(e.deltaY * .0012) } }); }, { capture: true, passive: false });
  document.addEventListener('click', e => {
    if (!MP.active) return;
    const b = e.target?.closest?.('button'); if (!b) return;
    const id = '#' + b.id;
    if (CMD_BTNS.has(id)) { send({ t: 'cmd', cmd: { k: 'btn', id } }); }
  }, true);
}
function runCmd(cmd) {
  if (!cmd || !MP.active) return;
  const tw = MP.tw, W = innerWidth, H = innerHeight;
  if (cmd.k === 'tap') tw.tap(cmd.x * W, cmd.y * H);
  else if (cmd.k === 'zoom') MP.demo?.zoom(cmd.d);
  else if (cmd.k === 'btn') $(cmd.id)?.click();
}

(async () => {
  try {
    await waitFor(() => window.tw?.game);
    window.tw.mp = { openLobby: lobby, get state() { return MP; } };
    $('#play').textContent = '联机对战 · 创建 / 加入房间';
    $('#play').hidden = false;
    if (new URLSearchParams(location.search).get('code')) lobby();
    window.twMpReady = true;
  } catch (e) { console.error('mp init', e); }
})();
