// Table Wars multiplayer relay: invite-only rooms of up to 3 players, preset maps, PvP (1v1 / 3-way FFA) & co-op.
// Zero external dependencies (bundled ws). Serves the game files and relays room traffic.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('./vendor/ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = +(process.env.PORT || 8770);
const HOST = process.env.HOST || '0.0.0.0'; // listen on LAN too so invited friends on the same Wi-Fi can join
const MAX_PLAYERS = 3;
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm',
};

const rooms = new Map();
const newCode = () => {
  let s; do { s = Array.from({ length: 6 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join(''); }
  while (rooms.has(s)); return s;
};
const sortedMembers = r => [...r.members.values()].sort((a, b) => a.seat - b.seat);
const HERO_TYPES_OK = new Set(['segol', 'heavy', 'centauro', 'laser', 'rocket', 'flak', 'hornet', 'manta']);
const roomInfo = r => ({
  code: r.code, mode: r.mode, hero: !!r.hero, mapId: r.mapId, started: r.started, maxPlayers: MAX_PLAYERS,
  players: sortedMembers(r).map(m => ({ seat: m.seat, name: m.name, host: m.host, team: m.team, heroType: m.heroType || 'segol' })),
});
const broadcast = (r, msg, except = null) => {
  const txt = JSON.stringify(msg);
  for (const m of r.members.values()) if (m.ws !== except && m.ws.readyState === 1) m.ws.send(txt);
};
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const cleanName = (s, fallback) => String(s || fallback).replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 18) || fallback;
const cleanMap = s => (/^[a-z0-9-]{1,40}$/.test(String(s || '')) ? String(s) : null);

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/api/room' && req.method === 'POST') {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      let name = '房主', mode = 'pvp';
      try { const b = JSON.parse(body || '{}'); name = cleanName(b.name, '房主'); if (b.mode === 'coop') mode = 'coop'; } catch { }
      const code = newCode();
      rooms.set(code, { code, mode, hero: false, mapId: mode === 'pvp' ? 'triad-bastion' : 'crossroads', seed: (Math.random() * 1e9) | 0, started: false, members: new Map(), hostWs: null });
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ code, name, mode }));
    });
    return;
  }
  const m = pathname.match(/^\/api\/room\/([A-Z0-9]{6})$/);
  if (m && req.method === 'GET') {
    const r = rooms.get(m[1]);
    res.writeHead(r ? 200 : 404, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(r ? roomInfo(r) : { error: 'no-room' }));
    return;
  }
  if (pathname === '/api/health') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((a, r) => a + r.members.size, 0), max: MAX_PLAYERS }));
    return;
  }

  let rel = pathname === '/' ? 'mp.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) && file !== ROOT) { res.writeHead(403); res.end('forbidden'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('404'); return; }
    const head = { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' };
    if (req.headers.range && file.endsWith('.bin')) {
      const [a, b] = req.headers.range.replace('bytes=', '').split('-').map(Number);
      const start = a || 0, end = b != null && isFinite(b) ? Math.min(b, st.size - 1) : st.size - 1;
      res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${st.size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 });
      fs.createReadStream(file, { start, end }).pipe(res); return;
    }
    res.writeHead(200, { ...head, 'content-length': st.size });
    fs.createReadStream(file).pipe(res);
  });
});

const wss = new WebSocketServer({ server, path: '/mp', maxPayload: 512 * 1024 });
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://localhost').searchParams;
  const code = String(q.get('code') || '').toUpperCase();
  const name = cleanName(q.get('name'), '玩家');
  const r = rooms.get(code);
  if (!r) { send(ws, { t: 'error', code: 'no-room', msg: '房间不存在或已解散' }); ws.close(); return; }
  if (r.members.size >= MAX_PLAYERS) { send(ws, { t: 'error', code: 'full', msg: '房间已满（最多 3 人）' }); ws.close(); return; }
  if (r.started) { send(ws, { t: 'error', code: 'started', msg: '这局已经开始，请让房主先返回大厅再邀请加入' }); ws.close(); return; }

  let real = name, k = 2;
  while (r.members.has(real)) real = `${name}${k++}`;
  let seat = 0; while ([...r.members.values()].some(m => m.seat === seat)) seat++;
  const member = { ws, name: real, seat, host: seat === 0 && r.hostWs == null, team: r.mode === 'pvp' ? seat : 0, heroType: 'segol' };
  if (member.host) r.hostWs = ws;
  r.members.set(real, member);
  send(ws, { t: 'welcome', self: real, seat, host: member.host, room: roomInfo(r) });
  broadcast(r, { t: 'roster', room: roomInfo(r) }, ws);
  console.log(`[room ${code}] join ${real} (seat ${seat}, ${r.members.size}/${MAX_PLAYERS})`);

  ws.on('message', raw => {
    let d; try { d = JSON.parse(String(raw)); } catch { return; }
    if (!r.members.has(real) || r.members.get(real) !== member) return;
    if (d.t === 'config' && member.host && !r.started) {
      if (d.mode === 'pvp' || d.mode === 'coop') r.mode = d.mode;
      if (typeof d.hero === 'boolean') r.hero = d.hero;
      const mp = cleanMap(d.mapId); if (mp) r.mapId = mp;
      if (d.seed != null) r.seed = (Number(d.seed) | 0) || r.seed;
      for (const m of r.members.values()) m.team = r.mode === 'pvp' ? m.seat : 0;
      broadcast(r, { t: 'config', room: roomInfo(r) });
      return;
    }
    if (d.t === 'heroType' && !r.started) {
      if (HERO_TYPES_OK.has(d.type)) { member.heroType = d.type; broadcast(r, { t: 'roster', room: roomInfo(r) }); }
      return;
    }
    if (d.t === 'start' && member.host) {
      if (r.started) return;
      // mode and map are changed only via 'config' so every client has already acknowledged the same configuration
      const mp = cleanMap(d.mapId); if (mp) r.mapId = mp;
      if (d.seed != null) r.seed = (Number(d.seed) | 0) || ((Math.random() * 1e9) | 0);
      if (r.mode === 'pvp' && r.members.size < 2) {
        send(ws, { t: 'error', code: 'need2', msg: '对战模式至少需要 2 名玩家加入；只有 1 人时可选「合作模式」或先邀请好友' });
        return;
      }
      // Assign contiguous teams 0..N-1 by lobby seat order (pvp) or all team 0 (co-op vs AI team 1).
      const ms = sortedMembers(r);
      ms.forEach((m, idx) => { m.team = r.mode === 'pvp' ? idx : 0; });
      r.started = true;
      broadcast(r, { t: 'start', mapId: r.mapId, seed: r.seed, mode: r.mode, room: roomInfo(r) });
      console.log(`[room ${code}] start mode=${r.mode} map=${r.mapId} seed=${r.seed} players=${ms.length}`);
      return;
    }
    // Authoritative host -> guests broadcasts
    if (d.t === 'state' && member.host && r.started) { broadcast(r, { t: 'state', s: d.s }, ws); return; }
    if (d.t === 'fx' && member.host && r.started) { broadcast(r, { t: 'fx', k: d.k, e: d.e }, ws); return; }
    if (d.t === 'over' && member.host && r.started) { broadcast(r, { t: 'over', winner: d.winner, reason: d.reason, overT: d.overT }, ws); return; }
    if (d.t === 'notice' && member.host) { broadcast(r, { t: 'notice', team: d.team, kind: d.kind, text: String(d.text || '').slice(0, 120) }, ws); return; }
    if (d.t === 'ping' && member.host) { broadcast(r, { t: 'ping', team: d.team, x: d.x, z: d.z, foe: d.foe }, ws); return; }
    // Hero-mode guest input & takeover/switch requests -> forwarded ONLY to the authoritative host, team stamped by server
    if (d.t === 'heroIn' && !member.host) {
      if (!r.started || !r.hero || !r.hostWs || r.hostWs.readyState !== 1 || !d.in || typeof d.in !== 'object') return;
      const inp = d.in, num = (v, a, b, dv) => Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : dv;
      send(r.hostWs, { t: 'heroIn', from: real, team: r.mode === 'pvp' ? member.team : 0, input: {
        fwd: num(inp.fwd, -1, 1, 0), turn: num(inp.turn, -1, 1, 0), strafe: num(inp.strafe, -1, 1, 0), climb: num(inp.climb, -1, 1, 0),
        aimYaw: num(inp.aimYaw, -100, 100, 0), aimX: num(inp.aimX, -80, 80, 0), aimY: num(inp.aimY, -20, 60, 0), aimZ: num(inp.aimZ, -80, 80, 0),
        fire: !!inp.fire, altSeq: (inp.altSeq | 0) >>> 0, lockId: (inp.lockId | 0) >>> 0,
      } });
      return;
    }
    if (d.t === 'heroReq' && !member.host) {
      if (!r.started || !r.hero || !r.hostWs || r.hostWs.readyState !== 1) return;
      send(r.hostWs, { t: 'heroReq', from: real, team: r.mode === 'pvp' ? member.team : 0, kind: d.kind === 'take' ? 'take' : 'switch' });
      return;
    }
    // Authoritative host -> one specific member (hit/kill feedback in hero mode)
    if (d.t === 'toPlayer' && member.host) {
      const target = r.members.get(String(d.to || '')); if (!target || target === member) return;
      send(target.ws, { t: 'toPlayer', msg: d.msg });
      return;
    }
    // Guest -> host commands. The server stamps the authenticated team so a client can never order another faction.
    if (d.t === 'cmd' && !member.host) {
      if (!r.started || !r.hostWs || r.hostWs.readyState !== 1) return;
      send(r.hostWs, { t: 'cmd', from: real, seat: member.seat, team: r.mode === 'pvp' ? member.team : 0, cmd: d.cmd });
      return;
    }
    if (d.t === 'back' && member.host) {
      r.started = false;
      broadcast(r, { t: 'lobby', room: roomInfo(r) });
      console.log(`[room ${code}] back to lobby`);
      return;
    }
    if (d.t === 'chat') { broadcast(r, { t: 'chat', from: real, text: String(d.text || '').slice(0, 80) }); }
  });

  const drop = () => {
    if (!r.members.has(real) || r.members.get(real) !== member) return;
    r.members.delete(real);
    console.log(`[room ${code}] leave ${real} (${r.members.size}/${MAX_PLAYERS})`);
    if (member.host) {
      broadcast(r, { t: 'host-left', msg: '房主已离开，房间解散' });
      rooms.delete(code);
    } else {
      if (r.started) broadcast(r, { t: 'peer-left', name: real, team: member.team, mode: r.mode, room: roomInfo(r) });
      broadcast(r, { t: 'roster', room: roomInfo(r) });
    }
  };
  ws.on('close', drop);
  ws.on('error', drop);
});

const hb = setInterval(() => { for (const ws of wss.clients) if (ws.readyState === 1) ws.ping(); }, 15000);
server.listen(PORT, HOST, () => {
  console.log(`Table Wars multiplayer server: http://127.0.0.1:${PORT}/mp.html`);
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) {
    if (n.family === 'IPv4' && !n.internal) console.log(`  LAN invite address: http://${n.address}:${PORT}/mp.html`);
  }
});
process.on('SIGINT', () => { clearInterval(hb); server.close(); process.exit(0); });
process.on('SIGTERM', () => { clearInterval(hb); server.close(); process.exit(0); });
