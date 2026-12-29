// Ganze Aufnahmen mit vielen Personen: verschiedene Größen, Wurfstile, Links- und Rechtshänder, Kameras, Licht und WLAN. Zwischen den Würfen
// nächsten Dart nehmen, danach zur Scheibe gehen, Darts ziehen, zurückgehen, reichen, winken, trinken; manchmal läuft jemand durchs Bild.
// Gezählt wird, was das Programm eintragen würde. Aufruf: N=100 node test/vielfalt.js [Fall]. JSON=datei speichert Einzelheiten.
const fs = require('fs'), path = require('path'), A = require('../src/analysis.js'), K = require('../src/koerper.js');
global.Analysis = A; const app = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8'), hole = n => app.slice(app.indexOf(n), app.indexOf('\n}\n', app.indexOf(n)) + 2);
const Wurfmelder = eval('(' + hole('class Wurfmelder') + ')'), tauschZeile = app.split('\n').find(z => z.startsWith('const seitenTausch')), seitenTausch = eval(tauschZeile.replace('const seitenTausch =', '').replace(/;\s*$/, ''));
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()), von = (a, b) => a + (b - a) * rnd(), D = Math.PI / 180;
const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u), kurve = (t, l) => { let v = l[0][1]; for (let i = 1; i < l.length; i++) if (t > l[i - 1][0]) v = l[i - 1][1] + (l[i][1] - l[i - 1][1]) * ease((t - l[i - 1][0]) / (l[i][0] - l[i - 1][0])); return v; };
/* w Ellbogenwinkel, o Hebung des Oberarms, x Ort in cm ab Abwurflinie, r Blickrichtung (1 zur Scheibe) */
function drehbuch(c) {
  const w = [[0, 165]], o = [[0, -80]], x = [[0, 0]], r = [], wahr = [], anders = []; let t = 800;
  const stil = { aim: von(75, 105), back: von(35, 72), end: von(140, 176), el: von(-15, 25), hub: von(2, 26), fwd: von(75, 190), aus: von(150, 450), halt: von(60, 600), ziel: c.ziel || [150, 1500] }; for (const k in c.stil || {}) stil[k] = von(...c.stil[k]);
  const zu = (d, a, b) => { w.push([t, w.at(-1)[1]]); o.push([t, o.at(-1)[1]]); t += d; w.push([t, a]); o.push([t, b]); }, geh = (d, z) => { x.push([t, x.at(-1)[1]]); const t0 = t, a = w.at(-1)[1]; for (let i = 0; i < d / 500; i++) zu(d / Math.ceil(d / 500), von(145, 170), -80 + von(-20, 20) * (i % 2 ? 1 : -1)); t = Math.max(t, t0 + d); x.push([t, z]); };
  const ruhe = d => zu(d, w.at(-1)[1], o.at(-1)[1]), merke = (n, f) => { const a = t; f(); anders.push([a, t, n]); };
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 3; i++) {
      merke('Dart nehmen', () => { zu(von(250, 500), von(60, 85), von(-70, -50)); ruhe(von(150, 500)); }); // nächster Dart aus der anderen Hand
      const j = n => von(-n, n), aim = stil.aim + j(4), el = stil.el + j(3), back = Math.min(aim - 12, stil.back + j(4)); zu(von(280, 650), aim, el); ruhe(von(...stil.ziel));
      if (rnd() < .2) { zu(240, back + 12, el); zu(260, aim, el); ruhe(200); } // Probeschwung
      zu(stil.aus + j(40), back, el + 3); if (rnd() < .3) ruhe(von(20, 90)); const tB = t; zu(stil.fwd + j(10), stil.end + j(4), el + stil.hub); wahr.push([tB, t]); ruhe(stil.halt); if (i === 2 || rnd() < .5) zu(von(250, 500), 160, -78);
    }
    if (rnd() < .5) merke('winken', () => { zu(400, 75, 10); for (let i = 0; i < 3; i++) { zu(von(150, 260), 138, 12); zu(von(150, 260), 75, 10); } zu(400, 165, -80); });
    const fort = c.fort ?? 215; geh(fort * 11, fort);
    merke('ziehen', () => { for (let i = 0; i < 3; i++) { zu(von(300, 550), von(145, 168), von(0, 20)); ruhe(von(200, 500)); zu(von(200, 400), von(70, 105), von(-35, -5)); ruhe(100); } zu(300, 165, -80); });
    r.push(t); geh(fort * 11, 0); r.push(t); ruhe(300);
    if (rnd() < .5) merke('reichen', () => { zu(450, 80, -60); ruhe(200); zu(von(350, 650), 155, von(-35, 0)); ruhe(600); zu(400, 165, -80); });
    if (rnd() < .4) merke('trinken', () => { zu(600, 45, 10); ruhe(900); zu(600, 165, -80); });
    if (rnd() < .4) merke('zeigen', () => { zu(350, 95, -15); zu(von(280, 500), 164, 8); ruhe(700); zu(400, 165, -80); });
  }
  return { w, o, x, r, wahr, anders, ende: t + 900 };
}
function film(c, b) {
  const gr = c.gr / 178, ua = 33 * gr, fa = 26 * gr, gier = c.gier * D, fr = [], links = c.arm === 'left', seite = c.seite; let quer = c.gast ? von(2000, b.ende * .6) : 1e9, an = 0, stau = 0, unten = c.nick * D;
  for (let i = 0; ; i++) {
    const z = i * 1000 / c.fps; if (z > b.ende) break; const th = kurve(z, b.w) * D, e = kurve(z, b.o) * D, X = kurve(z, b.x), rueck = b.r.some((q, i) => i % 2 === 0 && z >= q && z < b.r[i + 1]) ? -1 : 1, ang = Math.PI + e - th;
    const Q = (h, q, v, n = 1) => [c.mx + ((h * rueck + X) * Math.cos(gier) + q * Math.sin(gier)) * c.px * seite + gs() * .7 * n * c.px, c.my - v * Math.cos(unten) * c.px + gs() * .7 * n * c.px];
    const E = [ua * Math.cos(e), 0, ua * Math.sin(e)], W = [E[0] + fa * Math.cos(ang), 0, E[2] + fa * Math.sin(ang)], I = [E[0] + 1.3 * fa * Math.cos(ang), 0, E[2] + 1.3 * fa * Math.sin(ang)], L = Array(33), qw = links ? -18 : 18;
    const p = (i, h, q, v, s = .95, n) => { const y = Q(h, q, v, n); L[i] = [y[0], y[1], s]; };
    const [sh, el, wr, ix, so, eo, wo, io] = links ? [11, 13, 15, 19, 12, 14, 16, 20] : [12, 14, 16, 20, 11, 13, 15, 19];
    const schnell = b.wahr.some(([a, q]) => z > a && z < q) && rnd() < c.wisch;
    p(sh, 0, qw, 0); p(so, -3, -qw, 0, .7); p(el, E[0], qw, E[2], schnell ? .6 : .95, schnell ? 2 : 1); p(wr, W[0], qw, W[2], schnell ? von(.1, .5) : .95, schnell ? 6 : 1); p(ix, I[0], qw, I[2], .8); p(eo, 6, -qw, -28 * gr, .6); p(wo, 24, -qw + 8, -34 * gr, .6); p(io, 28, -qw + 8, -34 * gr, .5);
    for (const [q, s] of [[23, 1], [24, 1]]) p(q, -3, 0, -50 * gr, c.huefte); p(25, -2, 0, -92 * gr, .7); p(26, -2, 0, -92 * gr, .7); for (const q of [27, 28, 29, 30, 31, 32]) p(q, 0, 0, -132 * gr, .6); for (let q = 0; q < 11; q++) p(q, 6, 0, 24 * gr);
    for (const q of [17, 18, 21, 22]) L[q] = L[q % 2 ? 19 : 20];
    if (rnd() < c.falsch) { const y = Q(E[0], qw, E[2], 8); L[wr] = [y[0], y[1], .5]; }
    let P = L; if (rnd() < c.tausch) P = seitenTausch(L);
    if (z > quer && z < quer + 1100) { const v = (z - quer) / 1100; P = L.map(q => [q[0] + (v - .5) * 500 * c.px / 3, q[1] + 10, q[2]]); P[el] = [P[sh][0] + 5, P[sh][1] + 30 * c.px, .8]; P[wr] = [P[sh][0] + 12 * Math.sin(z / 150), P[sh][1] + 55 * c.px, .8]; } // Erkennung springt auf eine Person, die vorbeigeht
    const raus = L[sh][0] < 0 || L[sh][0] > c.breite || rnd() < c.weg; let t = z;
    if (c.wlan) { if (rnd() < c.wlan * .12) continue; if (stau <= z && rnd() < c.wlan * .05) stau = z + von(80, 260); an = Math.max(an + 3, z + Math.abs(gs()) * 12 * c.wlan, stau > z ? stau : 0); t = an; }
    fr.push({ t, L: raus ? null : P, w: c.breite, h: 720, wahr: z });
  }
  return fr;
}
const zufall = () => { const g = von(2.2, 4), px = von(1.3, 3.2); return { gr: von(140, 200), arm: rnd() < .5 ? 'left' : 'right', seite: rnd() < .5 ? 1 : -1, fps: [24, 30, 30, 60][Math.floor(rnd() * 4)], gier: von(-30, 30), nick: von(-15, 15), px, breite: 1280, mx: von(350, 930), my: von(200, 330), wisch: .25, falsch: .015, weg: .01, tausch: 0, huefte: .9 }; };
const FAELLE = { gemischt: {}, 'kleine und große': () => ({ gr: rnd() < .5 ? von(125, 150) : von(190, 210) }), 'wenig Licht': () => ({ fps: von(12, 18), wisch: .5, falsch: .04 }), 'Handy über WLAN': { wlan: 1 }, 'WLAN stockt oft': { wlan: 2, wisch: .4 }, 'jemand läuft durchs Bild': { gast: 1 }, 'schräge Kamera': () => ({ gier: von(30, 45) * (rnd() < .5 ? -1 : 1) }), 'kaum gezielt': { ziel: [0, 150] }, 'Arme verwechselt': { tausch: .06 }, 'alles zusammen': () => ({ wlan: 1, fps: 24, gast: 1, wisch: .4, falsch: .03, tausch: .02, gier: von(-35, 35) }) };
/* Entspricht dem Ablauf in app.js: Meldung, dann Prüfung nach 850 ms */
function werte(c, fr) {
  const d = new Wurfmelder(c.arm), aus = [], stand = A.Standort ? new A.Standort() : null;
  for (const f of fr) {
    const h = f.L ? d.push(f.t, f.L) : null; if (h == null) continue; const tausch = d.tausch, roh = fr.filter(g => g.t > h - 2000 && g.t < h + 850), u = A.zeitkarte(roh.map(g => g.t)), sf = roh.map(g => ({ ...g, t: u(g.t), L: tausch && g.L ? seitenTausch(g.L) : g.L })), T = u(h);
    const nein = A.keinWurf(sf, { arm: c.arm, trigger: T }) || (stand && stand.pruefe(sf, T)); if (!nein && stand) stand.wurf(sf, T);
    const r = nein ? null : A.analyzeWurf(sf, { arm: c.arm, height: c.gr, trigger: T }); aus.push({ t: roh.find(g => g.t >= h)?.wahr ?? h, nein, fehler: r && r.error, voll: r && !r.error && !r.luecke, sf, T });
  }
  return aus;
}
module.exports = { drehbuch, film, zufall, werte, FAELLE, setze: s => { seed = s; } };
if (require.main === module) {
  const N = +(process.env.N || 40), nur = process.argv[2]; let fails = 0;
  for (const [i, [n, x]] of Object.entries(FAELLE).entries()) {
    if (nur && nur !== n) continue; seed = 1000 + 77 * i; let soll = 0, da = 0, aussortiert = 0, falsch = 0, doppelt = 0, voll = 0; const welche = {}, gruende = {}, einzeln = [];
    for (let k = 0; k < N; k++) {
      const c = { ...zufall(), ...(typeof x === 'function' ? x() : x) }, b = drehbuch(c), l = werte(c, film(c, b)); soll += b.wahr.length;
      for (const [a, e] of b.wahr) { const p = l.filter(q => q.t > a - 60 && q.t < e + 500), g = p.filter(q => !q.nein); if (g.length) { da++; if (g[0].voll) voll++; doppelt += g.length - 1; } else if (p.length) { aussortiert++; gruende[p[0].nein] = (gruende[p[0].nein] || 0) + 1; } else gruende['nicht gemeldet'] = (gruende['nicht gemeldet'] || 0) + 1; if (!g.length) einzeln.push([k, a, c, p[0]?.nein]); }
      for (const q of l) if (!q.nein && !b.wahr.some(([a, e]) => q.t > a - 60 && q.t < e + 500)) { falsch++; const m = b.anders.find(([a, e]) => q.t > a && q.t < e + 300), w = m ? m[2] : 'sonst'; welche[w] = (welche[w] || 0) + 1; }
    }
    const ok = da >= (/jemand|alles/.test(n) ? .93 : .97) * soll && falsch <= .12 * soll; if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', n.padEnd(26), `erkannt ${(100 * da / soll).toFixed(1)} % von ${soll}, alle Werte ${Math.round(100 * voll / soll)} %, doppelt ${doppelt}, zu viel ${falsch}`, JSON.stringify(welche), 'verloren', JSON.stringify(gruende)); if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(einzeln));
  }
  console.log(fails ? fails + ' FEHLER' : 'ALLES OK'); process.exit(fails ? 1 : 0);
}
