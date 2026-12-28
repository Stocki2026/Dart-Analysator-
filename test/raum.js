// Künstliche Würfe vor mehreren Kameras mit bekannter Wahrheit: Zeitversatz, Kameraorte, Raumpunkte, Rechenzeit
const R = require('../src/raum.js'), A = require('../src/analysis.js'), POS = require('../src/kamerapositionen.json').positionen;
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gs = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u), D = Math.PI / 180;
const T = { aim: 1500, back: 1850, release: 1950, end: 2050 };
/* Rechtshänder, Raum wie raum.js: x zur Scheibe, y links, z oben */
function person(t, v) {
  const H = 1.78, X = Array(33).fill(null).map(() => [0, 0, 1.6]), sw = Math.sin(t / 700 + v.ph) * .012, f = ease((t - T.back) / 200);
  const el0 = v.aim + (v.back - v.aim) * ease((t - T.aim) / 350), th = t < T.back ? el0 : v.back + (v.end - v.back) * f;
  const hx = -.05 + sw, sh = [hx + .06 + .02 * f, -.14 + sw / 2, 1.47], sl = [hx - .08, .17 + sw / 2, 1.46], gi = (v.gier || 0) * D;
  const heb = ease((t - 300) / 500), hoch = (-80 + (80 + 8) * heb) * D, ua = .186 * H, fa = .146 * H, seit = v.seit * f; // Arm kommt erst hoch
  const e = [sh[0] + ua * Math.cos(hoch) * Math.cos(gi), sh[1] - ua * Math.cos(hoch) * Math.sin(gi) - seit, sh[2] + ua * Math.sin(hoch) - v.drop * f];
  const d = [sh[0] - e[0], sh[1] - e[1], sh[2] - e[2]], n = Math.hypot(...d), u = d.map(x => x / n);
  let up = [0, v.kipp || 0, 1]; const q = up[0] * u[0] + up[1] * u[1] + up[2] * u[2]; up = up.map((x, i) => x - q * u[i]); const m = Math.hypot(...up); up = up.map(x => x / m);
  const w = e.map((x, i) => x + fa * (Math.cos(th * D) * u[i] + Math.sin(th * D) * up[i]));
  X[12] = sh; X[11] = sl; X[14] = e; X[16] = w; X[13] = [sl[0] + .03, sl[1] + .05, sl[2] - ua * .98]; X[15] = [X[13][0] + .1 + sw, X[13][1], X[13][2] - fa * .92];
  X[0] = [hx + .12, .01 + sw, 1.64]; X[8] = [hx + .02, -.07 + sw, 1.65]; X[7] = [hx + .01, .08 + sw, 1.65];
  X[24] = [hx, -.1, .94]; X[23] = [hx - .04, .1, .94]; X[26] = [.03, -.1, .5]; X[25] = [-.17, .13, .5]; X[28] = [.02, -.1, .07]; X[27] = [-.36, .15, .09];
  return X;
}
function kamera(id, { fps, dt, hfov = 70, versatz = [0, 0, 0], dreh = 0, spiegel = false, W = 800, H = 450 }) {
  const p = POS.find(x => x.id === id), C = [p.position_m[0] + versatz[0], -p.position_m[1] + versatz[1], p.position_m[2] + versatz[2]];
  const Rm = R.blick(C, [p.blickziel_m[0] + dreh, -p.blickziel_m[1] + dreh / 2, p.blickziel_m[2] - .1]); return { id, ort: p.position_m, ziel: p.blickziel_m, C, R: Rm, f: .5 / Math.tan(hfov / 2 * D), fps, dt, spiegel, W, H, ph: rnd() };
}
const TAUSCH = { 7: 8, 8: 7, 11: 12, 12: 11, 13: 14, 14: 13, 15: 16, 16: 15, 23: 24, 24: 23, 25: 26, 26: 25, 27: 28, 28: 27 };
function filme(k, v, jit = 0, rausch = .004) { // rausch in Bildbreiten, dazu je Kamera feste Abweichung der Gelenkpunkte
  const o = []; k.bias ||= Array.from({ length: 33 }, () => [gs() * .003, gs() * .003]); const dj = gs() * jit;
  for (let i = 0; i < 2.9 * k.fps; i++) {
    const t = (i + k.ph) * 1000 / k.fps, X = person(t, v), L = X.map((x, p) => { const q = R.projiziere(k, x); let u = q[0] + k.bias[p][0] + gs() * rausch; if (k.spiegel) u = -u; return [u * k.W + k.W / 2, (q[1] + k.bias[p][1] + gs() * rausch) * k.W + k.H / 2, .95]; });
    o.push({ t: t + k.dt + dj + gs() * 1.5, L: k.spiegel ? L.map((x, p) => L[TAUSCH[p] ?? p]) : L, w: k.W, h: k.H });
  }
  k.wahr = k.dt + dj; return o;
}
let fails = 0; const pr = (n, x, tol) => { const ok = Math.abs(x) <= tol; if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', n.padEnd(50), x.toFixed(2), 'erlaubt', tol); };
const wurf = () => ({ ph: rnd() * 6, aim: 95 + 3 * gs(), back: 55 + 4 * gs(), end: 165 + 2 * gs(), drop: .04 + .01 * gs(), seit: .05 + .02 * gs(), kipp: .1, gier: 8 });
const dreiD = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function fall(name, ks, { n = +(process.env.N || 3), tolT = 8, tolX = 3 } = {}) {
  console.log('---', name); const ks0 = ks[0], clips = [], vs = [];
  for (let i = 0; i < n; i++) { const v = wurf(); vs.push(v); clips.push(Object.fromEntries(ks.map(k => [k.id, filme(k, v)]))); }
  let t0 = performance.now(); const kal = R.einmessen(ks.map(k => ({ id: k.id, ort: k.ort, ziel: k.ziel })), clips, { arm: 'right', height: 178 });
  console.log('    eingemessen in', Math.round(performance.now() - t0), 'ms, Rest', kal.ok ? (kal.rms / R.PX).toFixed(2) + ' Streuungen, ' + kal.fehlerCm.toFixed(1) + ' cm' : JSON.stringify(kal.fehler));
  if (!kal.ok || Object.keys(kal.kams).length < ks.length) { fails++; console.log('FAIL nicht eingemessen', JSON.stringify(kal.fehler)); return; }
  for (const k of ks.slice(1)) pr(`Zeitversatz ${k.id} (${k.dt} ms), Fehler ms`, kal.kams[k.id].dt - k.dt, tolT);
  // Neue Würfe, die beim Einmessen nicht dabei waren, mit schwankender Verzögerung
  const eW = [], eL = [], eV = [], eS = [], eT = [], zeit = [];
  for (let i = 0; i < 12; i++) {
    const v = wurf(), c = Object.fromEntries(ks.map((k, j) => [k.id, filme(k, v, j ? 15 : 0)])); t0 = performance.now(); const TT = Object.fromEntries(Object.entries(T).map(([a, b]) => [a, b + ks0.wahr])), r = R.wurf(kal, c, TT, 'right'); zeit.push(performance.now() - t0);
    if (!r || !r.m) { fails++; console.log('FAIL kein Raumbild'); continue; }
    ks.slice(1).forEach(k => eV.push(Math.abs(r.versatz[k.id] - k.wahr)));
    const P = person(T.back, v), Q = person(T.end, v), wi = X => R.winkel(X[12], X[14], X[16]);
    eW.push(Math.abs(r.m.winkel_umkehr - wi(P)), Math.abs(r.m.winkel_ende - wi(Q)));
    for (const b of r.bilder) { const X = person(b.t - ks0.wahr, v); if (b.X[14] && b.X[12]) eL.push(100 * Math.abs(dreiD(b.X[14], b.X[12]) - dreiD(X[14], X[12]))); }
    const r0 = Q[16].map((x, j) => x - P[16][j]), nn = Math.hypot(r0[0], r0[1]), qu = [r0[1] / nn, -r0[0] / nn], E0 = person(T.aim, v)[14]; const E = person(T.release, v)[14], s = ((E[0] - E0[0]) * qu[0] + (E[1] - E0[1]) * qu[1]) * 100;
    eS.push(Math.abs(r.m.ellbogen_seitlich_cm - s)); let mx = 0; for (let t = T.back; t < T.end; t += 2) mx = Math.max(mx, dreiD(person(t + 1, v)[16], person(t - 1, v)[16]) * 500); eT.push(100 * (r.m.hand_tempo_ms / mx - 1));
  }
  pr('Zeitversatz je Wurf bei Schwankung, Median ms', A.median(eV), tolT); pr('Ellbogenwinkel im Raum, Median Grad', A.median(eW), 5); pr('Oberarmlänge, Median cm', A.median(eL), tolX); pr('Ellbogen seitlich, Median cm', A.median(eS), 1.5); console.log('     Handtempo, Median', A.median(eT).toFixed(1), '%'); pr('Rechenzeit je Wurf ms', A.median(zeit), 150);
  return kal;
}
module.exports = { kamera, filme, wurf, person, T };
if (require.main === module) {
  fall('Seite 60/s, hinten 30/s mit 180 ms Verzögerung', [kamera('seite_wurfarm', { fps: 60, dt: 0, versatz: [.1, .2, .05], dreh: .1 }), kamera('hinten', { fps: 30, dt: 180, versatz: [-.2, .15, -.1], hfov: 62, dreh: -.15 })]);
  fall('Seite 30/s, vorne 30/s, Bezugskamera hinkt', [kamera('seite_wurfarm', { fps: 30, dt: 0, versatz: [-.2, 0, .1], hfov: 65 }), kamera('vorne', { fps: 30, dt: -240, versatz: [0, .2, .1], hfov: 75 })], { tolT: 12 });
  fall('Drei Kameras, eine gespiegelt', [kamera('seite_wurfarm', { fps: 60, dt: 0 }), kamera('hinten', { fps: 30, dt: 90, versatz: [.2, 0, .1] }), kamera('vorne', { fps: 60, dt: 320, spiegel: true, versatz: [0, -.2, 0] })], { tolT: 12 }); // ein Drittel des Bildabstands der langsamsten Kamera
  fall('Seite und Decke', [kamera('seite_wurfarm', { fps: 60, dt: 0 }), kamera('oben', { fps: 30, dt: 60, hfov: 80 })], { tolT: 12 });
  { // Falsche Position gewählt: darf nicht still falsche Werte liefern
    const a = kamera('seite_wurfarm', { fps: 60, dt: 0 }), b = kamera('hinten', { fps: 30, dt: 100 }), f = POS.find(p => p.id === 'vorne'), cl = [1, 2, 3].map(() => { const v = wurf(); return { seite_wurfarm: filme(a, v), hinten: filme(b, v) }; });
    const k = R.einmessen([{ id: a.id, ort: a.ort, ziel: a.ziel }, { id: b.id, ort: f.position_m, ziel: f.blickziel_m }], cl, {}); console.log('    Abstand zur Angabe', k.ok && Object.values(k.kams).map(q => Math.hypot(...q.C.map((x, i) => x - q.ort[i])).toFixed(2))); console.log('--- Falsche Position gewählt:', k.ok ? 'angenommen, Rest ' + (k.rms / R.PX).toFixed(2) : 'abgelehnt'); if (k.ok) fails++;
  }
  console.log(fails ? `${fails} FEHLER` : 'ALLES OK'); process.exit(fails ? 1 : 0);
}
