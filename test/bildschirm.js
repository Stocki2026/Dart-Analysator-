// Ablesen einer gezeichneten Scheibe: schräger Kamerablick, Flimmern, Moiré, Spiegelung, wechselnde Helligkeit
const { Worker, isMainThread, workerData } = require('worker_threads');
if (isMainThread) { for (const teil of ['punkt0', 'punkt1', 'feld', 'einblendung']) new Worker(__filename, { workerData: teil }).on('error', e => { console.error(teil, e); process.exitCode = 1; }); return; }
const S = require('../src/scheibe.js'), B = require('../src/bildschirm.js'), assert = require('assert');
const W = 960, H = 540; let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd());
const L = S.ausPunkten([[435, 75], [655, 225], [525, 455], [290, 290]], W, H), KARTE = new Float32Array(W * H * 2);
for (let i = 0; i < W * H; i++) { const p = L.toBoard(i % W, i / W | 0); KARTE[2 * i] = p[0]; KARTE[2 * i + 1] = p[1]; }
const farbe = (stil, x, y) => {
  const r = Math.hypot(x, y), a = (Math.atan2(x, y) * 180 / Math.PI + 369) % 360, k = Math.floor(a / 18), P = stil ? [[45, 50, 62], [78, 85, 100], [70, 110, 160], [120, 130, 150]] : [[32, 33, 35], [215, 200, 165], [190, 50, 45], [40, 120, 70]];
  if (r > 200) return [18, 20, 26]; if (r > 170) return [12, 13, 16]; if (r < 6.35) return P[2]; if (r < 15.9) return P[3]; return (r > 99 && r < 107) || r > 162 ? P[2 + k % 2] : P[k % 2];
};
const GRUND = [0, 1].map(s => { const o = new Uint8Array(W * H * 3); for (let i = 0; i < W * H; i++) o.set(farbe(s, KARTE[2 * i], KARTE[2 * i + 1]), i * 3); return o; });
function bild(stil, marken, n, { hell = 1, glanz = 0, feld = null } = {}) {
  const d = new Uint8Array(W * H * 4), g = GRUND[stil], ph = n * 1.7;
  for (let i = 0; i < W * H; i++) {
    const x = KARTE[2 * i], y = KARTE[2 * i + 1], px = i % W, py = i / W | 0; let c = [g[i * 3], g[i * 3 + 1], g[i * 3 + 2]];
    if (Math.abs(x) < 210 && Math.abs(y) < 210) { if (feld && feld(x, y)) c = [250, 210, 60]; for (const m of marken) { const q = Math.hypot(x - m[0], y - m[1]); if (q < 5) c = m[2] || [255, 70, 200]; else if (q < 6.5) c = [255, 255, 255]; } }
    const f = hell * (1 + 0.05 * Math.sin(py / 60 + ph) + 0.05 * Math.sin(px * 1.9 + py * 0.7 + ph)), s = glanz * Math.exp(-((px - 520) ** 2 + (py - 200) ** 2) / 9000), r = (rnd() - 0.5) * 14;
    for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.max(0, Math.min(255, c[k] * f + s + r));
  }
  return d;
}
let n = 0, t = 0; const zeig = (b, stil, marken, o = {}, anzahl = 10) => { const out = []; for (let i = 0; i < anzahl; i++) { const r = b.push(t += 150, bild(stil, marken, n++, o)); if (r) out.push(r); } return out; };
const fehler = [];
for (const stil of [0, 1].filter(q => workerData === 'punkt' + q)) {
  const b = new B.Bildleser(L); assert.deepEqual(zeig(b, stil, []), []);
  for (let runde = 0; runde < 2; runde++) {
    const m = []; for (let k = 0; k < 3; k++) {
      const p = S.polar(15 + 145 * rnd(), 360 * rnd()); while (m.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 14)) p[0] += 15;
      m.forEach(q => { q[2] = [150, 90, 200]; }); m.push([...p]); // die älteren Punkte wechseln die Farbe
      const t0 = t, r = zeig(b, stil, m), h = r.flatMap(x => x.neu || []); assert.equal(h.length, 1, `Stil ${stil} Runde ${runde} Dart ${k}: ${JSON.stringify(r)}`); fehler.push(Math.hypot(h[0].x - p[0], h[0].y - p[1])); assert.ok(h[0].sicher && r.find(x => x.neu).seit - t0 < 700);
    }
    const weg = zeig(b, stil, []); assert.ok(weg.every(x => !x.neu) && weg.some(x => x.geleert));
  }
  assert.deepEqual(zeig(b, stil, [], { hell: 0.85 }).filter(x => x.neu), [], 'Helligkeit'); assert.deepEqual(zeig(b, stil, [], { hell: 0.85, glanz: 45 }).filter(x => x.neu), [], 'Spiegelung');
}
if (fehler.length) { fehler.sort((a, b) => a - b); assert.ok(fehler[5] < 4); console.log('ok   6 Treffer abgelesen, Fehler Median', fehler[3].toFixed(1), 'mm, größter', fehler[5].toFixed(1), 'mm'); }
if (workerData === 'feld') { // aufleuchtendes Feld statt Punkt
  const b = new B.Bildleser(L); zeig(b, 0, []); const r = zeig(b, 0, [], { feld: (x, y) => { const q = Math.hypot(x, y); return q > 107 && q < 162 && Math.abs(Math.atan2(x, y)) < Math.PI / 20; } }).flatMap(x => x.neu || []);
  assert.equal(r.length, 1); assert.ok(!r[0].sicher && Math.abs(r[0].x) < 5 && r[0].y > 120 && r[0].y < 150); console.log('ok   aufleuchtendes Feld ergibt ungefähren Treffer');
}
if (workerData === 'einblendung') { // Einblendung über der Scheibe
  const b = new B.Bildleser(L); zeig(b, 0, []); const a = zeig(b, 0, [], { feld: () => true }, 12); assert.ok(a.every(x => !x.neu)); assert.ok(zeig(b, 0, []).every(x => !x.neu)); assert.equal(zeig(b, 0, [[30, 60]]).flatMap(x => x.neu || []).length, 1); console.log('ok   Einblendung wird übergangen');
  // Kamera verrutscht: keine erfundenen Treffer
  const L2 = S.ausPunkten([[435, 75], [655, 225], [525, 455], [290, 290]].map(([x, y]) => [x + 9, y + 5]), W, H); for (let i = 0; i < W * H; i++) { const p = L2.toBoard(i % W, i / W | 0); KARTE[2 * i] = p[0]; KARTE[2 * i + 1] = p[1]; GRUND[0].set(farbe(0, p[0], p[1]), i * 3); }
  const v = zeig(b, 0, [[30, 60]], {}, 45); assert.ok(v.every(x => !x.neu) && v.some(x => x.fremd), JSON.stringify(v)); console.log('ok   verrutschte Kamera wird gemeldet');
}
