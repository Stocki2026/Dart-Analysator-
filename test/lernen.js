// Lernen aus Korrekturen: simulierte Personen mit eigenem Stil und eigenen Fehlbewegungen. Verglichen wird immer mit der festen Regel allein.
// Kein echter Wurf darf durch das Lernen öfter verloren gehen, auch nicht bei falschen Korrekturen oder verschobener Kamera. PERS=60 für genauere Zahlen, ein Wort als Angabe wählt einzelne Fälle.
const A = require('../src/analysis.js'), H = require('./haerte.js'), M = require('../src/lernen.js'), { von, gs, rnd } = H, PERS = +(process.env.PERS || 5);
/* Eine Person wirft immer ähnlich, aber nie gleich */
function stil() { return { aim: von(85, 100), back: von(42, 66), end: von(152, 172), el0: von(-3, 18), fwd: von(95, 160), hoch: von(5, 20), lang: von(400, 1100), nach: von(150, 450), gier: von(-15, 15), px: von(1.8, 3.2), fps: rnd() < .3 ? 60 : 30, wlan: rnd() < .5 ? 1 : 0, x: von(-60, 60) }; }
function wurf(p) {
  const w = [[0, 165], [500, 165]], o = [[0, -80], [500, -80]], aim = p.aim + 3 * gs(), e = p.el0 + 3 * gs(); let t = 950 + 80 * gs(); w.push([t, aim]); o.push([t, e]);
  t += Math.max(60, p.lang * (1 + .3 * gs())); w.push([t, aim]); if (rnd() < .15) { t += 260; w.push([t, p.back + 15]); t += 280; w.push([t, aim]); }
  t += 300 + 40 * gs(); w.push([t, p.back + 4 * gs()]); o.push([t, e + 3]); const tB = t; t += p.fwd * (1 + .1 * gs()); w.push([t, p.end + 4 * gs()]); o.push([t, e + p.hoch + 4 * gs()]); const tE = t;
  t += Math.max(60, p.nach * (1 + .3 * gs())); w.push([t, p.end]); o.push([t, e + 15]); t += 450; w.push([t, 165]); o.push([t, -80]);
  return melde(p, w, o, t, tB, tE, 0);
}
/* Fehlbewegung einer Art. Auch sie hat bei jeder Person eine eigene Form. dx: steht dabei etwas anders im Bild */
function neben(p, art) {
  const w = [[0, 165], [600, 165]], o = [[0, -80], [600, -80]]; let t = 600; for (const [a, b, d] of art.form) { t += d * (1 + .12 * gs()); w.push([t, a + 5 * gs()]); o.push([t, b + 5 * gs()]); }
  t += 500; w.push([t, 165]); o.push([t, -80]); return melde(p, w, o, t, -1, -1, art.dx);
}
function melde(p, w, o, t, tB, tE, dx) {
  const s = H.film({ px: p.px, gier: p.gier, spiegel: 1, fps: p.fps, wlan: p.wlan, wisch: .25, falsch: .02, weg: .01, huefte: .9 }, w, o, t, tB, tE), d = new A.ThrowDetector('right');
  for (const f of s.fr) if (f.L) f.L = f.L.map(q => [q[0] + (p.x + dx) * p.px, q[1] + 60, q[2]]);
  let h = null; for (const f of s.fr) { const x = d.push(f.t, f.L); if (x != null && (tB < 0 || (x > tB - 30 && x < tE + 550))) h ??= x; } if (h == null) return null;
  const roh = s.fr.filter(f => f.t > h - 2000 && f.t < h + 850), u = A.zeitkarte(roh.map(f => f.t)), fr = roh.map(f => ({ t: u(f.t), L: f.L, w: 800, h: 450 })), opt = { arm: 'right', trigger: u(h) };
  return { echt: tB >= 0, fest: A.keinWurf(fr, opt), x: M.merkmale(fr, opt) };
}
const ARTEN = ['Darts reichen', 'Darts hoch reichen', 'Darts ziehen', 'zeigen', 'winken', 'jubeln', 'trinken'];
/* Trainieren wie im Programm: Bewegung melden, urteilen lassen, Person korrigiert. fehl: Anteil falscher Klicks, faul: Anteil vergessener Klicks */
function lauf({ fehl = 0, faul = 0, umzug = false, ort = 25, allesFalsch = false, treffer = 0, langsam = false }) {
  const z = { echtFest: 0, echtNeu: 0, echt: 0, nebenFest: 0, nebenNeu: 0, neben: 0, klicks: 0, aus: 0 };
  for (let P = 0; P < PERS; P++) {
    const p = stil(); if (langsam) p.fwd = von(250, 330); const arten = [0, 1, 2].map(() => { const n = ARTEN[Math.floor(rnd() * ARTEN.length)]; return { form: H.KEINE[n](), dx: rnd() < .5 ? 0 : ort * gs() }; });
    let l = [], L = new M.Lerner(l);
    for (let i = 0; i < 260; i++) {
      if (umzug && i === 160) { p.x += von(30, 60) * (rnd() < .5 ? -1 : 1); p.gier += 10 * gs(); p.px *= von(.85, 1.2); }
      const q = rnd() < .75 ? wurf(p) : neben(p, arten[Math.floor(rnd() * 3)]); if (!q) continue;
      const neu = L.urteil(q.x, q.fest);
      if (i >= 160) { if (q.echt) { z.echt++; z.echtFest += !!q.fest; z.echtNeu += !!neu; } else { z.neben++; z.nebenFest += !q.fest; z.nebenNeu += !neu; } }
      if (!q.x) continue;
      const klick = allesFalsch ? q.echt : rnd() < fehl ? true : (q.echt ? !!neu : !neu) && rnd() >= faul, y = klick ? (neu ? 1 : 0) : neu ? 0 : 1; z.klicks += klick;
      if (neu === 'gelernt' && !klick) continue; // eigenes Urteil bestätigt sich nicht selbst
      l.push({ p: 1, k: 1, x: q.x, y, s: klick || (y && q.echt && rnd() < treffer) ? 2 : 1, b: q.fest ? 1 : 0, g: klick && neu === 'gelernt' ? 1 : 0 }); l = M.kuerze(l); L = new M.Lerner(l);
    }
    z.aus += !L.aktiv;
  }
  return z;
}
module.exports = { lauf };
if (require.main === module) {
  let fails = 0; const pr = (a, b) => (100 * a / b).toFixed(1) + ' %';
  for (const [n, o] of Object.entries({ 'sorgfältig korrigiert': {}, 'jede zweite Korrektur vergessen': { faul: .5 }, 'Fehlbewegung am selben Platz': { ort: 0 }, 'jeder zehnte Klick falsch': { fehl: .1 }, 'jeder vierte Klick falsch': { fehl: .25 }, 'Kamera verschoben': { umzug: true }, 'nur echte Würfe als Fehlwurf markiert': { allesFalsch: true }, 'nie korrigiert': { faul: 1 }, 'wirft sehr langsam': { langsam: true } }).filter(([n]) => n.includes(process.argv[2] || ''))) {
    const z = lauf(o), ok = z.echtNeu - z.echtFest <= .005 * z.echt && z.nebenNeu <= z.nebenFest + .02 * z.neben; if (!ok) fails++;
    console.log(ok ? 'ok  ' : 'FAIL', n.padEnd(38), `echte verloren: fest ${z.echtFest}, gelernt ${z.echtNeu} von ${z.echt}. Fehlwürfe gezählt: fest ${pr(z.nebenFest, z.neben)}, gelernt ${pr(z.nebenNeu, z.neben)}. Lernen aus bei ${z.aus} von ${PERS}`);
  }
  console.log(fails ? fails + ' FEHLER' : 'LERNEN OK'); process.exit(fails ? 1 : 0);
}
