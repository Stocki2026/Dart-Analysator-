// Wurfverlauf: Zeitablauf, Zwischenhaltungen und Zeichnen ohne Browser
const K = require('../src/koerper.js'); let fails = 0;
const ok = (n, x) => { if (!x) fails++; console.log(x ? 'ok  ' : 'FAIL', n); };
const L = (x, w = 0) => Array.from({ length: 33 }, (_, i) => i === 16 ? [x + 50 * Math.cos(w), 100 - 50 * Math.sin(w), .9] : i === 14 ? [x, 100, .9] : i === 12 ? [x - 50, 100, .9] : [x, 200, .9]);
const T = { aim: 1000, back: 1400, end: 1600 }; let vor = -1, steigt = true;
for (let u = 0; u <= 1; u += .01) { const t = K.zeitpunkt(T, u); if (t < vor) steigt = false; vor = t; }
ok('Zeit läuft nur vorwärts', steigt);
ok('Umkehrpunkt nach einem Viertel', Math.abs(K.zeitpunkt(T, .25) - 1400) < 1);
ok('Am Ende bleibt das letzte Bild stehen', K.zeitpunkt(T, .8) === K.zeitpunkt(T, 1) && vor > T.end);
ok('Langes Zielen wird gekürzt', K.zeitpunkt({ ...T, aim: -2000 }, 0) === 500);
const l = [{ t: 0, L: L(0) }, { t: 100, L: L(10) }, { t: 900, L: L(90) }];
ok('Haltung dazwischen gemittelt', K.haltung(l, 50)[14][0] === 5);
ok('Große Lücke wird nicht erfunden', K.haltung(l, 500) === null);
// Ellbogenwinkel (Schulter links vom Ellbogen): 180° - w. Kleinster Winkel bei t = 1300
const posen = Array.from({ length: 40 }, (_, i) => ({ t: i * 50, L: L(300, Math.PI * (i * 50 < 1300 ? .4 + .3 * i * 50 / 1300 : Math.max(.1, .7 - (i * 50 - 1300) / 300))) }));
ok('Umkehrpunkt aus laufender Erkennung', K.grob(posen, 1450, 'right').back === 1300);
const auf = []; const g = new Proxy({}, { get: (o, k) => k in o ? o[k] : (...a) => auf.push([k, ...a]), set: (o, k, v) => (o[k] = v, true) });
K.zeichne(g, L(100), 'right', 1); ok('Beide Arme und Körper gezeichnet', auf.filter(a => a[0] === 'stroke').length === 34);
auf.length = 0; const blind = L(100).map((p, i) => i === 13 || i === 15 || i === 19 ? [p[0], p[1], .1] : p); K.zeichne(g, blind, 'right', 1); ok('Unsichtbarer Arm wird nicht geraten', auf.filter(a => a[0] === 'stroke').length === 28);
// Aufnahme zu Ende: weg von der Abwurfstelle und zurück
const M = (x, v = .9) => Array.from({ length: 33 }, (_, i) => [x, i === 11 || i === 12 ? 100 : 200, v]);
const lauf = (würfe, wege) => { const r = new K.Runde(), aus = []; for (const [id, t, x] of würfe) r.wurf(id, t, M(x ?? 300)); for (const [a, b, x] of wege) for (let t = a; t < b; t += 33) { const e = r.push(t, x == null ? null : M(x)); if (e) aus.push([t, e.wann + ':' + e.ids.join('')]); } return aus; };
const drei = [['a', 1000], ['b', 4000], ['c', 7000]];
let e = lauf(drei, [[7100, 9000, 300], [9000, 15000, null], [15000, 20000, 320]]); ok('Beim Ziehen und nach dem Zurückkommen je einmal alle drei', e.map(x => x[1]).join() === 'ziehen:abc,zurueck:abc' && e[0][0] < 11100 && e[1][0] < 15500);
e = lauf(drei, [[7100, 9000, 300], [9000, 15000, 900], [15000, 16000, 600], [16000, 18000, 310]]); ok('Auch wenn die Scheibe im Bild ist, erst an der Abwurflinie', e.length === 2 && e[1][0] >= 16300);
ok('Stehen bleiben löst nichts aus', !lauf(drei, [[7100, 30000, 330]]).length);
ok('Kurz nicht erkannt löst nichts aus', !lauf(drei, [[7100, 9000, 300], [9000, 10500, null], [10500, 15000, 300]]).length);
ok('Ein einzelner Wurf wird nicht wiederholt', !lauf([['a', 1000]], [[1100, 9000, null], [9000, 12000, 300]]).length);
e = lauf([...drei, ['x', 12000, 900]], [[12100, 16000, 900], [16000, 18000, 300]]); ok('Armbewegung an der Scheibe zählt nicht mit', e.length === 2 && e.every(x => x[1].endsWith(':abc')));
{ const r = new K.Runde(); drei.forEach(w => r.wurf(w[0], w[1], M(300))); for (let t = 8000; t < 14000; t += 33) r.push(t, null); r.wurf('d', 14100, M(300)); ok('Neuer Wurf vor der Wiederholung beginnt eine neue Aufnahme', r.ids.join() === 'd'); }
console.log(fails ? `${fails} FEHLER` : 'ALLES OK'); process.exit(fails ? 1 : 0);
