// Battle sounds: short clips placed left/right and near/far from the phone, plus two running beds (tracks and rotors).
const FILES = ['cannon', 'heavy', 'laser', 'boom', 'boom2', 'hit', 'clang', 'jet', 'engine', 'drone', 'burst', 'missile'];
const LIMIT = { hit: 3, burst: 4, clang: 4, boom2: 5, missile: 5, cannon: 5, boom: 4 };

export class Audio3 {
  constructor(base) { this.base = base; this.buf = {}; this.live = {}; this.on = true; }
  // must run inside a tap on the phone
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { }
      const c = this.ctx = new C({ latencyHint: 'interactive' }); this.master = c.createGain(); this.master.gain.value = this.on ? .9 : 0; const k = c.createDynamicsCompressor(); k.threshold.value = -16; k.ratio.value = 5; k.attack.value = .004; k.release.value = .22; this.master.connect(k).connect(c.destination);
      this.ready = Promise.all(FILES.map(async n => { try { const r = await fetch(`${this.base}${n}.mp3`); if (!r.ok) return; this.buf[n] = await c.decodeAudioData(await r.arrayBuffer()); } catch (e) { console.warn('sound', n, e?.message); } })).then(() => this.beds());
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => { });
  }
  beds() { for (const n of ['engine', 'drone']) { const b = this.buf[n]; if (!b) continue; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.loop = true; s.loopStart = Math.min(.15, b.duration * .1); s.loopEnd = b.duration - .1; g.gain.value = 0; s.connect(g).connect(this.master); s.start(); this[n + 'G'] = g; this[n + 'S'] = s; } }
  engines(moving, rotors) { if (this.hush || (!this.engineG && !this.droneG)) return; const t = this.ctx.currentTime; this.engineG?.gain.setTargetAtTime(Math.min(.26, moving * .035), t, .35); this.engineS?.playbackRate.setTargetAtTime(.85 + Math.min(.3, moving * .02), t, .5); this.droneG?.gain.setTargetAtTime(Math.min(.12, rotors * .035), t, .4); }
  quiet() { if (this.ctx) { const t = this.ctx.currentTime; this.engineG?.gain.setTargetAtTime(0, t, .3); this.droneG?.gain.setTargetAtTime(0, t, .3); } }
  mute(m) { this.on = !m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : .9, this.ctx.currentTime, .03); }
  play(name, pos, cam, { v = 1, rate = 1, delay = 0 } = {}) {
    const b = this.buf[name], c = this.ctx; if (!b || !this.on || this.hush || c.state !== 'running') return; this.n = (this.n || 0) + 1; const L = this.live[name] || 0; if (L >= (LIMIT[name] || 4)) return;
    const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner?.(); s.buffer = b; s.playbackRate.value = rate; let pan = 0, k = 1;
    if (pos && cam) { const e = cam.matrixWorldInverse.elements, x = e[0] * pos.x + e[4] * pos.y + e[8] * pos.z + e[12], y = e[1] * pos.x + e[5] * pos.y + e[9] * pos.z + e[13], z = e[2] * pos.x + e[6] * pos.y + e[10] * pos.z + e[14], d = Math.hypot(x, y, z) || 1; pan = Math.max(-.85, Math.min(.85, x / d * 1.4)); k = Math.min(1.15, 1 / (.45 + d / 16)); }
    g.gain.value = v * k; s.connect(g); if (p) { p.pan.value = pan; g.connect(p).connect(this.master); } else g.connect(this.master); this.live[name] = L + 1; s.onended = () => { this.live[name]--; }; s.start(c.currentTime + delay);
  }
}
