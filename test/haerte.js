// Schwierige Würfe wie im Alltag: schräge Kamera, wenig Bilder, verwischte Hand, Arm kommt aus dem Hängen, Probeschwünge.
// Jeder gemeldete Wurf muss ein Ergebnis bekommen, und fast jeder Wurf muss gemeldet werden.
const A = require('../src/analysis.js');
let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()), von = (a, b) => a + (b - a) * rnd();
const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u), D = Math.PI / 180;
const kurve = (t, l) => { let v = l[0][1]; for (let i = 1; i < l.length; i++) if (t > l[i - 1][0]) v = l[i - 1][1] + (l[i][1] - l[i - 1][1]) * ease((t - l[i - 1][0]) / (l[i][0] - l[i - 1][0])); return v; };
function szene(c) {
  const aim = von(85, 100), back = von(40, 70), end = von(150, 175), el0 = von(-5, 20), fwd = von(90, 170), w = [], o = [];
  let t = 700; w.push([0, 165], [t, 165]); o.push([0, -80], [t, -80]); t += von(350, 700); w.push([t, aim]); o.push([t, el0]);
  t += von(...c.ziel); w.push([t, aim]);
  for (let i = 0; i < c.probe; i++) { t += 260; w.push([t, back + 15]); t += 280; w.push([t, aim]); }
  t += von(180, 420); w.push([t, back]); const tB = t; o.push([t, el0 + 3]); t += fwd; w.push([t, end]); o.push([t, el0 + von(4, 22)]); const tE = t;
  t += von(120, 500); w.push([t, end]); o.push([t, el0 + 15]); t += 450; w.push([t, 165]); o.push([t, -80]);
  return film(c, w, o, t, tB, tE);
}
/* Ellbogenwinkel w und Oberarmneigung o als Stützstellen [ms, Grad] in Bilder umsetzen, mit den Fehlern der Erkennung */
function film(c, w, o, t, tB, tE) {
  const px = c.px, fa = 26, ua = 33;
  const gier = c.gier * D, arm = von(-8, 8) * D, lean = von(0, 6), fr = [], ph = rnd();
  for (let i = 0; ; i++) {
    let z = (i + ph) * 1000 / c.fps; if (z > t + 300) break;
    const th = kurve(z, w) * D, e = kurve(z, o) * D, f = lean * ease((z - tB + 200) / 400), S = [f, 0, 0];
    const P3 = (r, h) => [S[0] + r * Math.cos(arm), r * Math.sin(arm), h], er = ua * Math.cos(e), eh = ua * Math.sin(e), ang = Math.PI + e - th;
    const E = P3(er, eh), W = P3(er + fa * Math.cos(ang), eh + fa * Math.sin(ang)), I = P3(er + 1.3 * fa * Math.cos(ang), eh + 1.3 * fa * Math.sin(ang));
    const Q = (p, v = .95, n = 1) => [400 + (p[0] * Math.cos(gier) + p[1] * Math.sin(gier)) * px * c.spiegel + gs() * .7 * n * px, 200 - p[2] * px + gs() * .7 * n * px, v];
    const schnell = z > tB && z < tE, L = Array.from({ length: 33 }, () => Q([f, 0, 0]));
    L[12] = Q(S); L[11] = Q([f - 3, 30, 0], .8); L[14] = Q(E); L[16] = Q(W); L[20] = Q(I); L[8] = L[7] = Q([f + 3, 0, 25]); L[24] = L[23] = Q([-3 + f / 2, 0, -50], c.huefte);
    L[13] = Q([f - 2, 30, -30], .6); L[15] = Q([f + 5, 30, -52], .6);
    if (schnell && rnd() < c.wisch) { L[16] = [...Q(W, von(.05, .5), 6)]; if (rnd() < .4) L[14] = Q(E, .4, 4); }
    if (rnd() < c.falsch) { L[16] = Q(E, .5, 8); }
    fr.push({ t: z + (rnd() < .2 ? von(0, 12) : 0), L: rnd() < c.weg ? null : L });
  }
  if (c.wlan) { // Bild kommt verspätet und stoßweise, manche fehlen, die Uhr zeigt die Ankunft
    let an = 0, stau = 0; const l = [];
    for (const f of fr) { if (rnd() < c.wlan * .15) continue; if (stau <= f.t && rnd() < c.wlan * .08) stau = f.t + von(80, 260); an = Math.max(an + 3, f.t + Math.abs(gs()) * 14 * c.wlan, stau > f.t ? stau : 0); l.push({ t: an, L: f.L, wahr: f.t }); }
    return { fr: l, tB, tE };
  }
  return { fr, tB, tE };
}
const FAELLE = {
  'gut, 30 Bilder/s': {}, 'gut, 60 Bilder/s': { fps: 60 }, 'dunkel, 15 Bilder/s': { fps: 15, wisch: .5 }, 'schräg 25 Grad': { gier: 25 }, 'schräg 40 Grad': { gier: 40 }, 'schräg -40 Grad': { gier: -40 },
  'Hand verwischt': { wisch: .7 }, 'oft falsch erkannt': { falsch: .12, weg: .08 }, 'kaum gezielt': { ziel: [0, 120] }, 'zwei Probeschwünge': { probe: 2 }, 'klein im Bild': { px: 1 }, 'Handy über WLAN': { wlan: 1 }, 'Handy, WLAN stockt oft': { wlan: 2, wisch: .4 }, 'alles zusammen': { fps: 20, gier: 30, wisch: .5, falsch: .08, weg: .06, ziel: [50, 400], probe: 1, huefte: .2, px: 1.6 }
};
const DIREKT = require.main === module; // sonst nur die nachgestellten Bewegungen für andere Tests
const N = +(process.env.N || 80); const SUMME = []; let fails = 0; const gruende = {};
if (DIREKT) for (const [n, x] of Object.entries(FAELLE)) {
  const c = { fps: 30, gier: 8, wisch: .25, falsch: .02, weg: .01, ziel: [250, 1200], probe: 0, huefte: .9, px: 3, ...x }; let da = 0, voll = 0, teil = 0, ohne = 0, doppelt = 0, rel = [], verworfen = 0; const warum = {};
  for (let i = 0; i < N; i++) {
    const s = szene({ ...c, spiegel: i % 2 ? 1 : -1 }), d = new A.ThrowDetector('right'); let hit = null, k = 0;
    for (const f of s.fr) { const h = d.push(f.t, f.L); if (h == null) continue; if (h > s.tB - 30 && h < s.tE + 550) hit ??= h; else k++; }
    if (k) doppelt++; if (hit == null) continue; da++;
    const roh = s.fr.filter(f => f.t > hit - 2000 && f.t < hit + 850), z = A.zeitkarte && !process.env.OHNEKARTE ? A.zeitkarte(roh.map(f => f.t)) : t => t, sf = roh.map(f => ({ ...f, t: z(f.t) })), o = { arm: 'right', height: 178, trigger: z(hit) }, r = (A.analyzeWurf || A.analyzeSide)(sf, o);
    const kein = A.keinWurf && A.keinWurf(sf, o); if (kein) { verworfen++; (warum[kein] = (warum[kein] || 0) + 1); }
    if (r.error) { ohne++; (gruende[n] ||= {})[r.error + ' ' + (r.g || '')] = ((gruende[n] || {})[r.error + ' ' + (r.g || '')] || 0) + 1; continue; }
    r.luecke ? teil++ : voll++; rel.push(Math.abs(r.t.release - (s.tB + s.tE) / 2));
  }
  const p = v => Math.round(100 * v / N), ok = process.env.NURZAHLEN || (ohne === 0 && verworfen <= Math.max(2, .01 * N) && da >= (/dunkel|zusammen|40|falsch/.test(n) ? .9 : .95) * N); if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', n.padEnd(22), `gemeldet ${p(da)} %, alle Werte ${p(voll)} %, Teilwerte ${p(teil)} %, ohne Ergebnis ${p(ohne)} %, Zusatzmeldung ${p(doppelt)} %, Abwurf Median ${A.median(rel).toFixed(0)} ms, fälschlich kein Wurf ${verworfen}${verworfen ? ' ' + JSON.stringify(warum) : ''}`);
}
/* Bewegungen, die keine Würfe sind: Stützstellen [Ellbogenwinkel, Oberarmneigung, Dauer bis dahin] ab hängendem Arm */
const v = von, KEINE = {
  'winken': () => { const l = [[v(60, 90), v(-30, 20), 500]]; for (let i = 0; i < 4; i++) l.push([v(125, 150), l[0][1] + v(-5, 5), v(150, 260)], [v(60, 90), l[0][1], v(150, 260)]); return l; },
  'winken, nur aus dem Unterarm': () => { const l = [[v(75, 95), v(-20, 10), 500]]; for (let i = 0; i < 4; i++) l.push([v(118, 135), l[0][1], v(130, 220)], [v(75, 95), l[0][1], v(130, 220)]); return l; },
  'Darts reichen': () => [[v(70, 95), v(-75, -50), 500], [v(70, 95), v(-75, -50), v(100, 800)], [v(140, 165), v(-35, -10), v(350, 700)], [v(140, 165), v(-35, -10), 800]],
  'Darts hoch reichen': () => [[v(60, 90), v(-40, -10), 500], [v(60, 90), v(-40, -10), v(100, 800)], [v(140, 165), v(-5, 15), v(350, 700)], [v(140, 165), v(-5, 15), 800]],
  'Darts ziehen': () => [[v(80, 110), v(-20, 20), 400], [v(145, 165), v(0, 15), v(350, 600)], [v(145, 165), v(0, 15), 400], [v(75, 100), v(-30, 0), 300], [v(145, 165), v(0, 15), v(350, 600)], [v(80, 100), -40, 400]],
  'trinken': () => [[v(35, 55), v(-30, 10), 700], [v(30, 45), v(-10, 30), 900], [v(80, 100), -60, 700]],
  'am Kopf kratzen': () => { const l = [[v(30, 45), v(10, 40), 500]]; for (let i = 0; i < 5; i++) l.push([v(45, 60), 20, 120], [v(30, 45), 20, 120]); return l; },
  'zeigen': () => [[v(80, 110), v(-40, 0), 400], [v(155, 172), v(-5, 15), v(300, 550)], [165, 5, 900]],
  'jubeln': () => { const l = [[v(60, 90), v(0, 40), 300]]; for (let i = 0; i < 3; i++) l.push([v(60, 90), v(-30, 0), 170], [v(120, 150), v(30, 60), 170]); return l; }
};
if (DIREKT) for (const [n, mach] of Object.entries(KEINE)) for (const [art, x] of [['', {}], [', Handy über WLAN', { wlan: 1, wisch: .3 }]]) {
  const c = { fps: 30, gier: 8, wisch: .1, falsch: .02, weg: .01, huefte: .9, px: 3, ...x }; let gem = 0, zaehlt = 0;
  for (let i = 0; i < N; i++) {
    const w = [[0, 165], [600, 165]], o = [[0, -80], [600, -80]]; let t = 600; for (const [a, b, d] of mach()) { t += d; w.push([t, a]); o.push([t, b]); } t += 500; w.push([t, 165]); o.push([t, -80]);
    const s = film({ ...c, spiegel: i % 2 ? 1 : -1 }, w, o, t, -1, -1), d = new A.ThrowDetector('right'); let g = 0, z = 0;
    for (const f of s.fr) { const h = d.push(f.t, f.L); if (h == null) continue; g = 1; const roh = s.fr.filter(f => f.t > h - 2000 && f.t < h + 850), u = A.zeitkarte(roh.map(f => f.t)); if (!A.keinWurf || !A.keinWurf(roh.map(f => ({ ...f, t: u(f.t) })), { arm: 'right', trigger: u(h) })) z = 1; }
    gem += g; zaehlt += z;
  }
  if (/winken|jubeln/.test(n) && zaehlt > .3 * N) { fails++; }
  console.log('     ', (n + art).padEnd(46), `gemeldet ${Math.round(100 * gem / N)} %, als Wurf gezählt ${Math.round(100 * zaehlt / N)} %`); SUMME.push(zaehlt / N);
}
module.exports = { film, KEINE, FAELLE, von, gs, rnd };
if (DIREKT) {
console.log('      Falsche Würfe im Mittel', Math.round(100 * A.mean(SUMME)), '%');
if (process.env.NURZAHLEN) console.log(gruende);
console.log(fails ? fails + ' FEHLER' : 'ALLES OK'); process.exit(fails ? 1 : 0);
}
