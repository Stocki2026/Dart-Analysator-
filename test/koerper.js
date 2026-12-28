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
ok('Umkehrpunkt aus laufender Erkennung', Math.abs(K.grob(K.bahn(posen, 'right'), 1450).back - 1300) <= 10);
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
// Bahn der Wurfhand gegen die bekannte Wahrheit: Vorschwung in 180 ms, Schulter fest
const sanft = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
const wahr = t => { const w = (t < 600 ? 90 : t < 950 ? 90 - 32 * sanft((t - 600) / 350) : 58 + 107 * sanft((t - 950) / 180)) / 57.2958, el = [400, 212 + 8 * sanft((t - 950) / 180)], a = Math.atan2(200 - el[1], 300 - el[0]) + w; return { el, wr: [el[0] + 80 * Math.cos(a), el[1] + 80 * Math.sin(a)], ha: [el[0] + 95 * Math.cos(a), el[1] + 95 * Math.sin(a)] }; };
const figur = t => { const w = wahr(t), l = Array.from({ length: 33 }, () => [290, 330, .9]); l[12] = [300, 200, .95]; l[14] = [...w.el, .95]; l[16] = [...w.wr, .95]; for (const i of [18, 20, 22]) l[i] = [w.wr[0] + (w.ha[0] - w.wr[0]) * 4 / 3, w.wr[1] + (w.ha[1] - w.wr[1]) * 4 / 3, .9]; l[11] = [285, 203, .8]; l[13] = [270, 280, .7]; l[15] = [280, 355, .7]; for (const i of [17, 19, 21]) l[i] = [283, 372, .7]; return l; };
const reihe = (dt, stoer) => { const l = []; for (let t = 0, n = 0; t < 1500; t += dt, n++) { const L = stoer ? stoer(figur(t), t, n) : figur(t); l.push({ t, L }); } return l; };
const fehler = b => { let m = 0, luecken = 0; for (let t = 400; t <= 1300; t += 3) { const p = b.pos(t); if (!p) { luecken++; continue; } const w = wahr(t).ha; m = Math.max(m, Math.hypot(p.ha[0] - w[0], p.ha[1] - w[1])); } return [m, luecken]; };
const unterarm = 80, pruef = (n, b, max) => { const [m, x] = fehler(b); ok(`${n}: höchstens ${(100 * m / unterarm).toFixed(0)} % der Unterarmlänge daneben, ${x} Lücken`, m <= max * unterarm && !x); };
pruef('60 Bilder/s', K.bahn(reihe(1000 / 60), 'right'), .03);
pruef('30 Bilder/s', K.bahn(reihe(1000 / 30), 'right'), .12);
pruef('Arm beim Abwurf in 3 Bildern verwischt', K.bahn(reihe(1000 / 60, (L, t) => { if (t > 1010 && t < 1060) L[14][2] = L[16][2] = .05; return L; }), 'right'), .15);
pruef('Körper in 3 Bildern gar nicht erkannt', K.bahn(reihe(1000 / 60, (L, t) => t > 1010 && t < 1060 ? null : L), 'right'), .15);
pruef('Hand springt in einzelnen Bildern weg', K.bahn(reihe(1000 / 60, (L, t, n) => { if (n % 9 === 4) L[16] = [L[16][0] + 60, L[16][1] + 70, .9]; return L; }), 'right'), .12);
pruef('Arme in einzelnen Bildern vertauscht', K.bahn(reihe(1000 / 60, (L, t, n) => { if (n % 7 === 3) for (const [a, b] of [[11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22]]) [L[a], L[b]] = [L[b], L[a]]; return L; }), 'right'), .05);
// Handy über WLAN: 30 Bilder/s, Bilder fehlen, kommen doppelt oder im Stau kurz hintereinander an. Hier zählt der Weg, nicht die Uhrzeit.
// Wo Bilder ganz fehlen, kennt niemand den Weg dazwischen: Dort darf die Linie abkürzen (fehlt), sonst nicht (loch).
{
  let z = 7, schlimm = 0, loch = 0, fehlt = 0; const r = () => (z = z * 16807 % 2147483647) / 2147483647, kurve = [], nah = (p, l) => Math.min(...l.map(q => Math.hypot(p[0] - q[0], p[1] - q[1])));
  for (let t = 620; t <= 1130; t += 2) kurve.push(wahr(t).ha);
  for (let i = 0; i < 60; i++) {
    const f = [], echt = []; let stau = 0, uhr = 0, alt = null;
    for (let t = 33 * r(); t < 1500; t += 33.3) { if (r() < .08) continue; if (r() < .15) stau = 40 + 60 * r(); stau = Math.max(0, stau - 33); uhr = Math.max(uhr + 2, t + stau); const L = r() < .1 && alt ? alt : figur(t).map(q => [q[0] + 2 * r() - 1, q[1] + 2 * r() - 1, q[2]]); if (t > 1000 && t < 1080 && r() < .4) L[14][2] = L[16][2] = .05; if (L !== alt && L[16][2] > .1) echt.push(t); f.push({ t: uhr, L: alt = L }); }
    const l = K.strecke(K.bahn(f, 'right'), 'ha', 600, 1300); schlimm = Math.max(schlimm, ...l.map(p => nah(p, kurve))); kurve.forEach((p, q) => { const t = 620 + 2 * q, v = echt.filter(x => x <= t).pop(), n = echt.find(x => x >= t), d = nah(p, l); if (n - v < 34) loch = Math.max(loch, d); else fehlt = Math.max(fehlt, d); });
  }
  ok(`Handy über WLAN, 60 Würfe: Linie höchstens ${(100 * schlimm / unterarm).toFixed(0)} % der Unterarmlänge neben der Hand, größte Lücke ${(100 * loch / unterarm).toFixed(0)} % (wo Bilder fehlen ${(100 * fehlt / unterarm).toFixed(0)} %)`, schlimm < .15 * unterarm && loch < .15 * unterarm);
}
{ const f = reihe(1000 / 30), b = K.bahn(f, 'right'); ok('Bahn geht durch jede erkannte Hand', f.filter(x => x.t > 400 && x.t < 1300).every(x => { const p = b.pos(x.t), w = wahr(x.t).ha; return Math.hypot(p.ha[0] - w[0], p.ha[1] - w[1]) < .5; })); }
// Ganze Bewegung: Arm heben (300 bis 700), zielen, ausholen ab 1300, werfen ab 1650, Nachschwung nach unten bis 2050, dann Ruhe
{
  const lage = t => { const ob = (t < 1830 ? 70 * (1 - sanft((t - 300) / 400)) : 12 * sanft((t - 1830) / 220)) / 57.2958, el = [300 + 100 * Math.cos(ob), 200 + 100 * Math.sin(ob)], w = t < 700 ? 180 - 90 * sanft((t - 300) / 400) : t < 1300 ? 90 : t < 1650 ? 90 - 32 * sanft((t - 1300) / 350) : 58 + 107 * sanft((t - 1650) / 180), a = Math.atan2(200 - el[1], 300 - el[0]) + w / 57.2958, z = r => [el[0] + r * Math.cos(a), el[1] + r * Math.sin(a), .95]; const l = figur(0); l[14] = [...el, .95]; l[16] = z(80); for (const i of [18, 20, 22]) l[i] = z(100); return l; };
  const p = []; for (let t = 0; t < 2600; t += 1000 / 30) p.push({ t, L: lage(t).map(q => [q[0] + Math.sin(t * 7 + q[1]), q[1] + Math.cos(t * 5 + q[0]), q[2]]) });
  const b = K.bahn(p, 'right'), T = K.grob(b, 1780), G = K.ganze(b, T); ok(`Ganze Bewegung von ${Math.round(G.von)} bis ${Math.round(G.bis)}: ab dem Heben bis zur Ruhe`, G.von > 250 && G.von < 450 && G.bis > 1900 && G.bis < 2150);
  ok('Wiederholung zeigt sie von Anfang bis Ende', K.zeitpunkt({ ...T, ...G }, 0) === G.von && K.zeitpunkt({ ...T, ...G }, 1) >= G.bis);
}
// Bögen der drei Würfe
{
  const nichts = () => {}, G = new Proxy({}, { get: () => nichts, set: () => true }), T = { aim: 620, end: 1130 }, b = K.bahn(reihe(1000 / 30), 'right'); let n = 0;
  const B = new K.Boegen(() => n), wurf = (id, erster) => { B.platz(id, erster); B.setze(id, b, T, 900); }, da = () => { B.zeichne(G, 900, 600); return B.l.map(x => x.id).join(''); };
  wurf('a', true); wurf('b'); n = 60000; ok('Nach zwei Würfen bleiben die Bögen stehen', da() === 'ab');
  wurf('c'); n += 2900; ok('Drei Würfe, drei Farben, knapp 3 s später noch da', da() === 'abc' && new Set(['a', 'b', 'c'].map(x => B.farbe(x))).size === 3 && B.l.every(x => x.weg.length > 20));
  B.setze('c', b, T, 900); n += 200; ok('3 s nach dem dritten weg, genauere Auswertung verlängert nicht', da() === '');
  B.setze('c', b, T, 900); ok('Späte Auswertung holt nichts zurück, Farbe bleibt für die Wiederholung', da() === '' && B.farbe('c') === K.WURF[2]);
  wurf('d', true); wurf('e'); B.verwerfe('d'); wurf('f'); n += 9000; ok('Gelöschter Wurf macht Platz und Farbe frei', da() === 'ef' && B.farbe('f') === K.WURF[0]);
  wurf('g'); wurf('h'); ok('Schneller vierter Wurf beginnt neu', da() === 'h' && B.farbe('h') === K.WURF[0]);
}
console.log(fails ? `${fails} FEHLER` : 'ALLES OK'); process.exit(fails ? 1 : 0);
