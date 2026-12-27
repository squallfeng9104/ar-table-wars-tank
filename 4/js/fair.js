// A few invisible battles on this very table: the side that got the worse ground starts with slightly thicker armour.
import { Field } from './field.js';
import { Battle, armies, rng } from './battle.js';
const STEEP = 15, WIDE = .13, M = 81;                        // measured: armour e^z against e^-z moves the odds by e^(15 z); how far the ground of a table usually shifts them
export function fairness({ surface, size, count, drones, seed, viewer, n = 24 }) {
  const F = new Field(surface, size), army = armies(rng(seed), count, drones), at = i => (i / (M - 1) - .5) * .8, W = Array.from({ length: M }, (_, i) => -((at(i) / WIDE) ** 2) / 2), t0 = performance.now(); let z = 0, k = 0;
  for (let i = 0; i < n && performance.now() - t0 < 2600; i++) {
    F.sweep(); const hp = [Math.exp(z), Math.exp(-z)], b = new Battle(F, { seed: seed + 11 * i + 1, viewer, human: -1, army, hp }); while (!b.over && b.t < 150) b.step(1 / 24); const L = b.over ? b.over.winner : -1; if (L < 0) continue; k++;
    // how likely every possible answer is after this fight; the next one is played at the best guess so far
    let top = -1e9; for (let q = 0; q < M; q++) { const x = STEEP * (z - at(q)); W[q] -= Math.log(1 + Math.exp(L === 0 ? -x : x)); top = Math.max(top, W[q]); } let a = 0, c = 0; for (let q = 0; q < M; q++) { const w = Math.exp(W[q] - top); a += w * at(q); c += w; } z = a / c;
  }
  return { army, hp: [Math.exp(z), Math.exp(-z)], z, n: k };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = e => self.postMessage(fairness(e.data));
export const fairAsync = o => new Promise(ok => { const plain = () => ok(fairness({ ...o, n: 2 })); try { const w = new Worker(new URL('./fair.js', import.meta.url), { type: 'module' }), t = setTimeout(() => { w.terminate(); ok({ army: armies(rng(o.seed), o.count, o.drones), hp: [1, 1], z: 0, n: 0 }); }, 9000); w.onmessage = e => { clearTimeout(t); w.terminate(); ok(e.data); }; w.onerror = () => { clearTimeout(t); w.terminate(); plain(); }; const { cell, nx, nz, origin, height, mask } = o.surface; w.postMessage({ ...o, surface: { cell, nx, nz, origin: [...origin], height, mask } }); } catch { plain(); } });
