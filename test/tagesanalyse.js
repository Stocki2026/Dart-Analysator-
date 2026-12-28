// Tagesanalyse mit künstlichen Würfen: ein Tag, höchstens ein Tipp
const assert = require('assert'), R = require('../src/wurfregeln.json'), D = require('../src/tagesrechnung.js'), F = require('../src/fortschritt.js');
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const tagX = d => new Date(2026, 11, 20 + d, 18).getTime(), start = d => F.tagStart(tagX(d));
const tag = (d, n, { sinkt = 0, hit = true, fps = 30, arm = 'right' } = {}) => Array.from({ length: n }, (_, i) => {
  const e = gauss() - (rnd() < sinkt ? 8 : 0);
  return { id: d + '-' + i, time: tagX(d) + i * 20000, session: d, arm, h: 178, fps, ffps: 0, q: 'hoch', nr: i % 3 + 1, m: { ellbogen_hub_ausholen: 2 + 2 * e, ausholzeit: 400 + 30 * gauss(), rumpf_vorschub: gauss() }, ...(hit ? { hit: { dx: 15 * gauss(), dy: 14 * e + 5 * gauss() } } : {}) };
});
const ruhig = [0, 1, 2].flatMap(d => tag(d, 24)), schlecht = tag(3, 24, { sinkt: 0.6 }), alle = [...ruhig, ...schlecht];
assert.deepEqual(D.tage(alle), [3, 2, 1, 0].map(start));
// Der Fehler erscheint nur an dem Tag, an dem er auftrat, und mit Zusammenhang zu den Treffern
const a = D.analyse(R, alle, start(3), 'right');
assert.equal(a.tipp.regel.id, 'ellbogen_sinkt_ausholen'); assert.equal(a.tipp.status, 'ursache'); assert.equal(a.wuerfe, 24); assert(!a.vorlaeufig);
assert.notEqual(D.analyse(R, alle, start(2), 'right').tipp?.regel.id, 'ellbogen_sinkt_ausholen');
// Spätere Würfe ändern das Ergebnis eines alten Tages nicht
assert.deepEqual(D.analyse(R, [...alle, ...tag(5, 60, { sinkt: 1 })], start(3), 'right'), a);
// Zu wenige Würfe, auch wenn genug andere Aufnahmen oder ein anderer Arm dabei sind
assert.equal(D.analyse(R, [...ruhig, ...tag(4, 8)], start(4), 'right').grund, 'wuerfe');
const mix = D.analyse(R, [...ruhig, ...tag(4, 8), ...tag(4, 7, { fps: 240 }), ...tag(4, 5, { arm: 'left' })], start(4), 'right'); assert.equal(mix.grund, 'wuerfe'); assert.equal(mix.n, 8); assert.equal(mix.wuerfe, 20);
// Ohne Treffer nur grobe Richtwerte
const chk = () => [{ stufe: 'r', regel: R.regeln[0], gruppe: [R.regeln[0].id] }], g = D.analyse(R, tag(0, 9, { hit: false }), start(0), 'right', chk);
assert(g.vorlaeufig); assert.equal(g.abstand, null); assert.equal(g.tipp.regel.id, R.regeln[0].id);
console.log('TAGESANALYSE OK');
