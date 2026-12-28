// Schwierige Würfe wie im Alltag: schräge Kamera, wenig Bilder, verwischte Hand, Arm kommt aus dem Hängen, Probeschwünge.
// Jeder gemeldete Wurf muss ein Ergebnis bekommen, und fast jeder Wurf muss gemeldet werden.
const A = require('../src/analysis.js');
let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd()), von = (a, b) => a + (b - a) * rnd();
const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u), D = Math.PI / 180;
const kurve = (t, l) => { let v = l[0][1]; for (let i = 1; i < l.length; i++) if (t > l[i - 1][0]) v = l[i - 1][1] + (l[i][1] - l[i - 1][1]) * ease((t - l[i - 1][0]) / (l[i][0] - l[i - 1][0])); return v; };
function szene(c) {
  const px = c.px, fa = 26, ua = 33, aim = von(85, 100), back = von(40, 70), end = von(150, 175), el0 = von(-5, 20), fwd = von(90, 170), w = [], o = [];
  let t = 700; w.push([0, 165], [t, 165]); o.push([0, -80], [t, -80]); t += von(350, 700); w.push([t, aim]); o.push([t, el0]);
  t += von(...c.ziel); w.push([t, aim]);
  for (let i = 0; i < c.probe; i++) { t += 260; w.push([t, back + 15]); t += 280; w.push([t, aim]); }
  t += von(180, 420); w.push([t, back]); const tB = t; o.push([t, el0 + 3]); t += fwd; w.push([t, end]); o.push([t, el0 + von(4, 22)]); const tE = t;
  t += von(120, 500); w.push([t, end]); o.push([t, el0 + 15]); t += 450; w.push([t, 165]); o.push([t, -80]);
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
const N = +(process.env.N || 80); let fails = 0; const gruende = {};
for (const [n, x] of Object.entries(FAELLE)) {
  const c = { fps: 30, gier: 8, wisch: .25, falsch: .02, weg: .01, ziel: [250, 1200], probe: 0, huefte: .9, px: 3, ...x }; let da = 0, voll = 0, teil = 0, ohne = 0, doppelt = 0, rel = [];
  for (let i = 0; i < N; i++) {
    const s = szene({ ...c, spiegel: i % 2 ? 1 : -1 }), d = new A.ThrowDetector('right'); let hit = null, k = 0;
    for (const f of s.fr) { const h = d.push(f.t, f.L); if (h == null) continue; if (h > s.tB - 30 && h < s.tE + 550) hit ??= h; else k++; }
    if (k) doppelt++; if (hit == null) continue; da++;
    const roh = s.fr.filter(f => f.t > hit - 2000 && f.t < hit + 850), z = A.zeitkarte && !process.env.OHNEKARTE ? A.zeitkarte(roh.map(f => f.t)) : t => t, sf = roh.map(f => ({ ...f, t: z(f.t) })), o = { arm: 'right', height: 178, trigger: z(hit) }, r = (A.analyzeWurf || A.analyzeSide)(sf, o);
    if (r.error) { ohne++; (gruende[n] ||= {})[r.error + ' ' + (r.g || '')] = ((gruende[n] || {})[r.error + ' ' + (r.g || '')] || 0) + 1; continue; }
    r.luecke ? teil++ : voll++; rel.push(Math.abs(r.t.release - (s.tB + s.tE) / 2));
  }
  const p = v => Math.round(100 * v / N), ok = process.env.NURZAHLEN || (ohne === 0 && da >= (/dunkel|zusammen|40/.test(n) ? .85 : .95) * N); if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', n.padEnd(22), `gemeldet ${p(da)} %, alle Werte ${p(voll)} %, Teilwerte ${p(teil)} %, ohne Ergebnis ${p(ohne)} %, Zusatzmeldung ${p(doppelt)} %, Abwurf Median ${A.median(rel).toFixed(0)} ms`);
}
if (process.env.NURZAHLEN) console.log(gruende);
console.log(fails ? fails + ' FEHLER' : 'ALLES OK'); process.exit(fails ? 1 : 0);
