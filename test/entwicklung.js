// Fortschritt, Trainingsplan und Vergleich mit künstlichen Würfen bekannter Wahrheit
const assert = require('assert'), R = require('../src/wurfregeln.json');
const F = require('../src/fortschritt.js'), T = require('../src/training.js'), V = require('../src/vergleich.js');
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const TAG = 864e5, jetzt = new Date(2026, 11, 28, 18).getTime();
/* tage: Trainingstage, sp(d): Streuung am Tag d, sinkt(d): Anteil Würfe mit sinkendem Ellbogen */
function wuerfe({ tage = 10, abstand = 3, n = 15, sp = () => 1, sinkt = () => 0, hit = true, fps = 30, arm = 'right', schub = 0 }) {
  const out = [];
  for (let d = 0; d < tage; d++) for (let i = 0; i < n; i++) {
    const s = sp(d), bad = rnd() < sinkt(d), e = gauss() * s - (bad ? 6 : 0);
    out.push({ id: d + '-' + i, time: jetzt - (tage - 1 - d) * abstand * TAG + i * 20000, session: d, arm, h: 178, fps, ffps: 0, q: 'hoch', nr: i % 3 + 1,
      m: { ellbogen_hub_ausholen: 2 + 2 * e, ellbogen_winkel_ende: 160 + 3 * gauss() * s, oberarm_winkel_zielen: 3 * gauss() * s, ausholzeit: 400 + 30 * gauss() * s, schulter_bewegung: 8 + gauss(), rumpf_vorschub: schub + gauss(), hand_tempo: 14 + gauss() },
      ...(hit ? { hit: { dx: 15 * gauss() * s, dy: 14 * e + 5 * gauss() } } : {}) });
  }
  return out;
}
const z = w => w.map(t => F.zeile(t, R));
// Trend: Verbesserung, Verschlechterung, Stillstand
const besser = z(wuerfe({ sp: d => 2 - d * 0.12 }));
for (const id of ['abstand', 'streuung', 'bewegung']) assert.equal(F.trend(besser, id).urteil, 'besser', id);
let erkannt = 0; for (let i = 0; i < 100; i++) if (F.trend(z(wuerfe({ sp: d => 2 - d * 0.12 })), 'ausholzeit').urteil === 'besser') erkannt++;
console.log('Halbierte Schwankung eines einzelnen Messwerts erkannt:', erkannt, '%'); assert(erkannt > 85);
assert.equal(F.trend(z(wuerfe({ sp: d => 1 + d * 0.12 })), 'streuung').urteil, 'schlechter');
let falsch = 0; for (let i = 0; i < 400; i++) if (F.trend(z(wuerfe({ tage: 6, n: 9 })), 'abstand').urteil !== 'offen') falsch++;
console.log('Fehlalarm beim Trend ohne Veränderung:', (falsch / 4).toFixed(1), '%'); assert(falsch / 400 < 0.14);
assert.equal(F.trend(z(wuerfe({ tage: 4 })), 'abstand').urteil, 'wenig');
// Bei 30 Bildern/s darf kein Tempo erscheinen, bei 240 schon
assert(F.reihe(besser, 'hand_tempo', 'tag').every(x => x.wert == null)); assert(F.reihe(z(wuerfe({ fps: 240 })), 'hand_tempo', 'tag').every(x => x.wert > 0.5));
// Versetzte Kamera zwischen zwei Serien am selben Tag ist keine Schwankung
const a = wuerfe({ tage: 1 }), b = wuerfe({ tage: 1 }).map(t => ({ ...t, session: 9, m: { ...t.m, ausholzeit: t.m.ausholzeit + 500 } }));
assert(F.reihe(z([...a, ...b]), 'ausholzeit', 'tag')[0].wert < 50);
// Kalenderwochen und Zeitumstellung
assert.equal(F.kalenderwoche(new Date(2026, 11, 28)), 53); assert.equal(F.kalenderwoche(new Date(2027, 0, 4)), 1); assert.equal(F.kalenderwoche(new Date(2024, 11, 30)), 1); assert.equal(F.kalenderwoche(new Date(2026, 2, 30)), 14);
assert.equal(new Date(F.wochenStart(new Date(2026, 2, 29, 12).getTime())).getDate(), 23);
// Linkshänder: seitliche Treffer gespiegelt
assert.equal(F.zeile({ m: {}, fps: 30, arm: 'left', hit: { dx: 5, dy: 1 } }, R).treffer_x, -5);
// Plan: sinkender Ellbogen ist der häufigste Fehler und hängt mit tiefen Treffern zusammen
const w1 = wuerfe({ tage: 8, sinkt: () => 0.4 }), f1 = T.fehler(R, w1, null, jetzt + TAG);
console.log(f1.liste.map(x => `${x.regel.id} ${x.status} ${(x.anteil * 100).toFixed(0)} %`));
assert.equal(f1.liste[0].regel.id, 'ellbogen_sinkt_ausholen'); assert.equal(f1.liste[0].status, 'ursache'); assert(!f1.vorlaeufig);
const egal = wuerfe({ tage: 8 }).map(t => ({ ...t, hit: { dx: 15 * gauss(), dy: 15 * gauss() } })); // Treffer unabhängig von der Bewegung: kein Fehler
assert.equal(T.fehler(R, egal, null, jetzt + TAG).liste.length, 0);
assert.equal(T.fehler(R, wuerfe({ tage: 1, n: 5 }), null, jetzt).grund, 'wuerfe');
// Ohne Treffer zählen nur die groben Richtwerte
const chk = t => [{ stufe: t.m.rumpf_vorschub > 20 ? 'r' : 'g', regel: R.regeln[0], gruppe: ['koerper_schiebt'] }];
const f2 = T.fehler(R, wuerfe({ hit: false, schub: 25 }), chk, jetzt + TAG); assert(f2.vorlaeufig); assert.deepEqual(f2.liste.map(x => x.regel.id), ['koerper_schiebt']);
// Ablauf und Wirkung
let p = T.neuerPlan(f1, 'right', 'live', 0); p = T.weiter(p, 1); p = T.weiter(p, 2); assert.equal(p.i, 0); assert.equal(p.einheiten, 2); p = T.weiter(p, 3); assert.equal(p.i, 1); assert.equal(p.seit, 3); assert.equal(T.weiter(p, 4, true).i, 2);
const w2 = wuerfe({ tage: 10, sinkt: d => d < 6 ? 0.5 : 0.03 }), re = R.regeln.find(r => r.id === 'ellbogen_sinkt_ausholen');
assert.equal(T.wirkung(R, re, w2, jetzt - 4 * 3 * TAG + 0.5 * TAG, false).urteil, 'besser');
assert.equal(T.wirkung(R, re, w1, jetzt - 4 * 3 * TAG, false).urteil, 'offen');
// Vergleich: Phasen fallen zusammen, echte Zeit nur beim Abwurf
const A = { aim: 1000, back: 1300, release: 1400, end: 1500 }, B = { aim: 200, back: 700, release: 780, end: 900 };
for (const k of V.PHASEN) assert.equal(V.zeit(A[k], A, B, 'phasen'), B[k]); assert.equal(V.zeit(1350, A, B, 'phasen'), 740); assert.equal(V.zeit(1400, A, B, 'tempo'), 780); assert.equal(V.zeit(1300, A, B, 'tempo'), 680);
const m = V.lage({ pxcm: 4, dir: 1, pose: { aim: { sh: [100, 50] } } }, { pxcm: 2, dir: -1, pose: { aim: { sh: [300, 80] } } });
assert.deepEqual(V.punkt(m, [300, 80]), [100, 50]); assert.deepEqual(V.punkt(m, [290, 85]), [120, 60]);
assert.deepEqual(V.pose([{ t: 0, L: [[0, 0, 1]] }, { t: 33, L: null }, { t: 40, L: [[10, 20, 1]] }], 20), [[5, 10, 1]]);
console.log('ENTWICKLUNG OK');
