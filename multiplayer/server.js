// Table Wars multiplayer relay: invite-only rooms of up to 3 players, fixed preset maps.
// Zero external dependencies (bundled ws). Serves the game files and relays room traffic.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('./vendor/ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = +(process.env.PORT || 8770);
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
const roomInfo = r => ({
  code: r.code, mapId: r.mapId, started: r.started,
  players: [...r.members.values()].map(m => ({ seat: m.seat, name: m.name, host: m.host })),
});
const broadcast = (r, msg, except = null) => {
  const txt = JSON.stringify(msg);
  for (const m of r.members.values()) if (m.ws !== except && m.ws.readyState === 1) m.ws.send(txt);
};
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/api/room' && req.method === 'POST') {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      let name = '房主';
      try { name = String(JSON.parse(body || '{}').name || '房主').slice(0, 18); } catch { }
      const code = newCode();
      rooms.set(code, { code, mapId: 'oak-classic', seed: (Math.random() * 1e9) | 0, started: false, members: new Map() });
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ code, name }));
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

const wss = new WebSocketServer({ server, path: '/mp' });
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://localhost').searchParams;
  const code = String(q.get('code') || '').toUpperCase();
  const name = String(q.get('name') || '玩家').trim().slice(0, 18) || '玩家';
  const r = rooms.get(code);
  if (!r) { send(ws, { t: 'error', code: 'no-room', msg: '房间不存在或已解散' }); ws.close(); return; }
  if (r.members.size >= MAX_PLAYERS) { send(ws, { t: 'error', code: 'full', msg: '房间已满（最多 3 人）' }); ws.close(); return; }
  if (r.started) { send(ws, { t: 'error', code: 'started', msg: '这局已经开始，无法中途加入' }); ws.close(); return; }

  {
    let real = name, k = 2;
    while ([...r.members.values()].some(m => m.name === real)) real = `${name}${k++}`;
    const seat = r.members.size;
    const member = { ws, name: real, seat, host: seat === 0 };
    r.members.set(real, member);
    if (member.host) r.hostWs = ws;
    send(ws, { t: 'welcome', self: real, seat, host: member.host, room: roomInfo(r) });
    broadcast(r, { t: 'roster', room: roomInfo(r) }, ws);
    console.log(`[room ${code}] join ${real} (seat ${seat}, ${r.members.size}/${MAX_PLAYERS})`);

    ws.on('message', raw => {
      let d; try { d = JSON.parse(String(raw)); } catch { return; }
      if (!r.members.has(real)) return;
      if (d.t === 'config' && member.host && !r.started) {
        if (d.mapId) r.mapId = String(d.mapId);
        if (d.seed != null) r.seed = (Number(d.seed) | 0) || r.seed;
        broadcast(r, { t: 'config', room: roomInfo(r) }); return;
      }
      if (d.t === 'start' && member.host) {
        if (d.mapId) r.mapId = String(d.mapId);
        if (d.seed != null) r.seed = (Number(d.seed) | 0) || r.seed;
        r.started = true;
        broadcast(r, { t: 'start', mapId: r.mapId, seed: r.seed, room: roomInfo(r) });
        console.log(`[room ${code}] start map=${r.mapId} seed=${r.seed}`);
        return;
      }
      if (d.t === 'state' && member.host) { broadcast(r, { t: 'state', s: d.s }, ws); return; }
      if (d.t === 'cam' && member.host) { broadcast(r, { t: 'cam', c: d.c }, ws); return; }
      if (d.t === 'fx' && member.host) { broadcast(r, { t: 'fx', k: d.k, e: d.e }, ws); return; }
      if (d.t === 'cmd' && !member.host) { send(r.hostWs, { t: 'cmd', from: real, cmd: d.cmd }); return; }
      if (d.t === 'over' && member.host) { broadcast(r, { t: 'over', winner: d.winner, reason: d.reason }); return; }
      if (d.t === 'chat') { broadcast(r, { t: 'chat', from: real, text: String(d.text || '').slice(0, 80) }); }
    });

    const drop = () => {
      if (!r.members.has(real)) return;
      r.members.delete(real);
      console.log(`[room ${code}] leave ${real} (${r.members.size}/${MAX_PLAYERS})`);
      if (member.host) {
        broadcast(r, { t: 'host-left', msg: '房主已离开，房间解散' });
        rooms.delete(code);
      } else broadcast(r, { t: 'roster', room: roomInfo(r) });
    };
    ws.on('close', drop);
    ws.on('error', drop);
  }
});

wss.on('headers', (headers, req) => { });
const hb = setInterval(() => { for (const ws of wss.clients) if (ws.readyState === 1) ws.ping(); }, 15000);
server.listen(PORT, '127.0.0.1', () => console.log(`Table Wars multiplayer server: http://127.0.0.1:${PORT}/mp.html`));
process.on('SIGINT', () => { clearInterval(hb); server.close(); process.exit(0); });
