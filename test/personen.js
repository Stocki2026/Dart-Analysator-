// Personenerkennung mit künstlichen Personen: falsche Zuordnungen müssen selten sein, im Zweifel wird nachgefragt
const P = require('../src/personen.js');
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
let fails = 0; const check = (n, ok, info = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', n, info); };
const W = 140, H = 150, B = { oberteil: [65, 45, 30, 50], hose: [65, 100, 30, 45], haare: [65, 10, 30, 25], aermel: [97, 45, 30, 15] };
const farbe = () => rnd() < 0.5 ? (v => [v, v, v])(20 + 215 * rnd()) : [0, 0, 0].map(() => 20 + 215 * rnd());
// Bild mit farbigen Flächen und passenden Körperpunkten, damit auch das Auslesen der Farben geprüft wird
function bild(kl) {
  const d = new Uint8ClampedArray(W * H * 4).fill(128), hell = 1 + 0.06 * gauss();
  for (const b in B) { const [x, y, w, h] = B[b]; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) for (let c = 0; c < 3; c++) d[(j * W + i) * 4 + c] = kl[b][c] * hell + 8 * gauss(); }
  const L = Array.from({ length: 33 }, () => [0, 0, 0]); L[12] = L[11] = [80, 47, 1]; L[24] = L[23] = [80, 95, 1]; L[26] = L[25] = [80, 142, 1]; L[8] = L[7] = [80, 30, 1]; L[14] = L[13] = [125, 52, 1];
  return P.farben(d, W, H, L, 'right');
}
const dauer = Object.entries(P.MASSE).filter(([, M]) => !M.tag), tages = Object.entries(P.MASSE).filter(([, M]) => M.tag);
const mensch = () => ({ arm: rnd() < 0.12 ? 'left' : 'right', k: Object.fromEntries(dauer.map(([n, M]) => [n, M.m + M.g * gauss()])), haare: [[25, 20, 18], [70, 48, 30], [150, 115, 70], [175, 172, 168]][Math.floor(4 * rnd())] });
const tag = (m, trikot) => ({ kl: { oberteil: trikot || farbe(), hose: farbe(), haare: m.haare, aermel: null }, k: { hoehe: 0.35 + 0.06 * gauss(), groesse: -1.2 + 0.09 * gauss(), stand: 0.4 + 0.05 * gauss() } });
let nr = 0;
let unruhe = 1; // Vielfaches der angenommenen Schwankung
const wurf = (m, g, t) => { g.kl.aermel = g.kl.oberteil; const k = {}; for (const [n, M] of dauer) k[n] = m.k[n] + unruhe * M.s * gauss(); for (const [n, M] of tages) k[n] = g.k[n] + unruhe * M.s * gauss(); return { w: 'w' + nr++, t, arm: m.arm, k, f: bild(g.kl) }; };

function lauf({ n, tage, trikot, gast }, runden = 25) {
  const z = { richtig: 0, falsch: 0, gefragt: 0, gastFalsch: 0, gast: 0 };
  for (let r = 0; r < runden; r++) {
    const M = Array.from({ length: n }, mensch), prof = M.map((m, i) => ({ id: 'p' + i, arm: m.arm, erkennen: true })), proben = {}, G = mensch();
    for (let d = 0; d < tage; d++) {
      const T = d * 86400e3 + 1e12, hemd = trikot ? farbe() : null, heute = M.map(m => tag(m, hemd)), gH = tag(G, hemd); let t = T;
      if (d === 0) M.forEach((m, i) => { for (let j = 0; j < 3; j++) P.merke(proben, 'p' + i, wurf(m, heute[i], t += 4000), true); });
      for (let a = 0; a < 4; a++) for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
        const q = wurf(M[i], heute[i], t += 4000), e = P.erkenne(q, prof, proben, j ? 'p' + i : null);
        if (!e.id) { z.gefragt++; P.merke(proben, 'p' + i, q, true); } else { e.id === 'p' + i ? z.richtig++ : z.falsch++; if (e.sicher >= P.LERNEN) P.merke(proben, e.id, q, false); }
      }
      if (gast) for (let j = 0; j < 3; j++) { z.gast++; if (P.erkenne(wurf(G, gH, t += 4000), prof, proben, null).id) z.gastFalsch++; }
    }
  }
  return z;
}
for (const [name, c, maxFalsch, maxFrage] of [['2 Personen, 1 Tag', { n: 2, tage: 1, gast: 1 }, 0.01, 0.05], ['4 Personen, 1 Tag', { n: 4, tage: 1, gast: 1 }, 0.01, 0.06], ['4 Personen, 4 Tage, jeden Tag andere Kleidung', { n: 4, tage: 4 }, 0.02, 0.12], ['4 Personen im gleichen Trikot, 2 Tage', { n: 4, tage: 2, trikot: 1 }, 0.03, 0.2], ['4 Personen, 2 Tage, doppelt so unruhige Messwerte', { n: 4, tage: 2, laut: 2 }, 0.03, 0.3]]) {
  unruhe = c.laut || 1;
  const z = lauf(c), a = z.richtig + z.falsch + z.gefragt, p = x => (100 * x / a).toFixed(1) + ' %';
  check(name, z.falsch / a <= maxFalsch && z.gefragt / a <= maxFrage, `richtig ${p(z.richtig)}, nachgefragt ${p(z.gefragt)}, falsch ${p(z.falsch)}` + (z.gast ? `, Gast falsch zugeordnet ${(100 * z.gastFalsch / z.gast).toFixed(1)} %` : ''));
}
unruhe = 1;
// Einzelfälle
{
  const m = mensch(), g = tag(m), pr = {}, prof = [{ id: 'a', arm: m.arm, erkennen: true }, { id: 'b', arm: m.arm, erkennen: false }], q = wurf(m, g, 1e12);
  check('Ohne gelernte Proben wird gefragt', P.erkenne(q, prof, pr).id === null);
  for (let i = 0; i < 40; i++) P.merke(pr, 'a', wurf(m, g, 1e12 + i), i < 3);
  check('Höchstens 24 Proben, bestätigte bleiben', pr.a.length === 24 && pr.a.filter(x => x.hand).length === 3);
  check('Bekannte Person wird erkannt', P.erkenne(q, [prof[0]], pr).id === 'a');
  P.merke(pr, 'b', pr.a[5], true); check('Umordnen verschiebt die Probe', pr.a.length === 23 && pr.b.length === 1);
  check('Ohne Einwilligung keine Zuordnung', P.erkenne(q, [{ ...prof[0], erkennen: false }], pr).id === null);
}
// Aufnahme: Nachbarwürfe helfen, aber höchstens drei Darts lang
{
  const w = (...p) => p.map((x, i) => ({ p: x === '?' ? null : x, session: 1, src: 'live', time: i * 5000 })), a = (l, i) => P.aufnahme(l, i);
  check('Zweiter Dart: gleiche Person', a(w('a', '?'), 1) === 'a');
  check('Offener Dart dazwischen stört nicht', a(w('a', '?', '?'), 2) === 'a');
  check('Nach drei Darts kann jeder dran sein', a(w('a', 'a', 'a', '?'), 3) === null);
  check('Späterer Dart klärt den ersten', a(w('?', 'b'), 0) === 'b');
  check('Verschiedene Nachbarn: kein Hinweis', a(w('a', '?', 'b'), 1) === null);
  const l = w('a', '?'); l[1].time = 60000; check('Lange Pause: neue Aufnahme', a(l, 1) === null);
}
// Links und rechts verwechselt: es zählen die Merkmale des Arms, mit dem die Person wirft
{
  const m = { ...mensch(), arm: 'right' }, g = tag(m), n = mensch(), h = tag(n), pr = {}; for (let i = 0; i < 3; i++) { P.merke(pr, 'a', wurf(m, g, 1e12 + i), true); P.merke(pr, 'b', wurf({ ...n, arm: 'right' }, h, 1e12 + i), true); }
  const echt = wurf(m, g, 1e12 + 9), falsch = { ...echt, arm: 'left', k: { ...echt.k, umkehr: 150, unterarm: 0.1 }, andere: { ...echt } }, prof = ['a', 'b'].map(id => ({ id, arm: 'right', erkennen: true }));
  check('Verwechselter Arm wird aufgefangen', P.erkenne(falsch, prof, pr).id === 'a'); check('Gelernt wird nur der eigene Arm', P.fuerArm(falsch, 'right').k.umkehr === echt.k.umkehr && !P.fuerArm(falsch, 'right').andere);
}
console.log(fails ? `${fails} FEHLER` : 'ALLES OK'); process.exit(fails ? 1 : 0);
