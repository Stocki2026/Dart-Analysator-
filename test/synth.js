// Künstliche Würfe mit bekannter Wahrheit: prüft Messgenauigkeit bei 30, 60 und 240 Bildern/s
const A = require('../src/analysis.js');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
function make({ fps, drop = 0, back = 60, aimA = 90, endA = 165, shift = 0, noise = 0.4, elev = -10, px = 3, mirror = 1, fwd = 200, phase = rnd() }) {
  const H = 180, fa = .146 * H, ua = .186 * H, fr = [];
  const tA = 1500, tB = 1850, tE = tB + fwd;
  for (let i = 0; i < 3.2 * fps; i++) {
    const t = (i + phase) * 1000 / fps;
    const th = t < tA ? aimA : t < tB ? aimA + (back - aimA) * ease((t - tA) / (tB - tA)) : back + (endA - back) * ease((t - tB) / fwd);
    const f = ease((t - tB) / fwd), sx = 100 + shift * f, sy = 100;
    const ex = sx + ua * Math.cos(elev / 57.2958), ey = sy - ua * Math.sin(elev / 57.2958) + drop * f;
    const base = Math.atan2(sy - ey, sx - ex), ang = base + th / 57.2958;
    const P = (x, y) => [mirror * x * px + 300 + gauss() * noise * px, y * px + gauss() * noise * px, .95];
    const L = Array.from({ length: 33 }, () => P(sx, sy));
    L[12] = P(sx, sy); L[14] = P(ex, ey); L[16] = P(ex + fa * Math.cos(ang), ey + fa * Math.sin(ang)); L[8] = P(sx, sy - 25); L[24] = P(sx - 5, sy + 50);
    fr.push({ t, L });
  }
  return { fr, tR: tB + fwd / 2 };
}
let fails = 0;
const check = (n, got, want, tol) => { const ok = Math.abs(got - want) <= tol; if (!ok) fails++; console.log((ok ? 'ok  ' : 'FAIL'), n.padEnd(34), 'Messung', got.toFixed(1), 'Soll', want.toFixed(1)); };
for (const fps of [30, 60, 240]) for (const mirror of [1, -1]) {
  const cfg = { fps, drop: 8, back: 62, shift: 4, mirror };
  const acc = {}; let det = 0, N = 25;
  for (let i = 0; i < N; i++) {
    const { fr, tR } = make(cfg), d = new A.ThrowDetector('right'); let n = 0;
    for (const f of fr) if (d.push(f.t, f.L) != null) n++;
    if (n === 1) det++;
    const r = A.analyzeSide(fr, { arm: 'right', height: 180 });
    if (r.error) { fails++; console.log(r.error); continue; }
    for (const k in r.m) (acc[k] ||= []).push(r.m[k]); (acc.relErr ||= []).push(r.t.release - tR);
  }
  console.log(`--- ${fps} Bilder/s, Richtung ${mirror}; erkannt ${det}/${N}`); if (det !== N) fails++;
  const v = k => A.mean(acc[k]);
  check('Zielwinkel', v('zielwinkel'), 90, 2); check('Umkehrwinkel', v('ellbogen_winkel_umkehr'), 62, 3); check('Endwinkel', v('ellbogen_winkel_ende'), 165, 4);
  check('Ellenbogen sackt bis Abwurf', -v('ellbogen_hub_vorschwung') * .2628, 4, 1.2); check('Schulterbewegung', v('schulter_bewegung') * .2628, 2, 1.5); check('Oberarm', v('oberarm_winkel_zielen'), -10, 2);
  check('Abwurfzeit-Fehler ms', v('relErr'), 0, fps < 50 ? 30 : 15);
  console.log('     Streuung Zielwinkel', A.sd(acc.zielwinkel).toFixed(1), 'Umkehr', A.sd(acc.ellbogen_winkel_umkehr).toFixed(1), 'Absacken', (A.sd(acc.ellbogen_hub_vorschwung) * .2628).toFixed(1), 'cm, Tempo', v('hand_tempo').toFixed(1), 'Unterarmlängen/s, Stocken', v('beschleunigung_einbrueche').toFixed(2));
}
// Unter Last kommen einzelne Bilder mit zu spätem Zeitstempel an. Gute Würfe dürfen deshalb nicht verworfen werden.
{
  let weg = 0, N = 400;
  for (let i = 0; i < N; i++) { const { fr } = make({ fps: 60, drop: 8, back: 58, fwd: 180 }); for (const f of fr) if (rnd() < 0.3) f.t += 5 + 8 * rnd(); if (A.analyzeSide(fr, { arm: 'right', height: 180, trigger: 1970 }).error) weg++; }
  check('Verworfen bei 30 % späten Bildern, %', 100 * weg / N, 0, 2);
}
// Kein Fehlalarm: Arm nur senken, Arm heben
const lower = []; for (let i = 0; i < 60; i++) { const f = ease((i - 20) / 15), L = Array.from({ length: 33 }, () => [300, 300, .9]); L[14] = [300 + 100 * (1 - f), 300 + 100 * f, .9]; L[16] = [300 + 100 * (1 - f), 220 + 260 * f, .9]; lower.push({ t: i * 33, L }); }
const d1 = new A.ThrowDetector('right'); const fa = lower.filter(f => d1.push(f.t, f.L) != null).length + lower.map((f, i) => ({ t: 5000 + i * 33, L: lower[59 - i].L })).filter(f => d1.push(f.t, f.L) != null).length;
check('Fehlalarme beim Senken/Heben', fa, 0, 0);
// Regelwerk: muss dieselben Befunde liefern wie die Python-Referenz
const R = require('../src/wurfregeln.json'), Regeln = require('../src/regeln.js');
const mk = (n, bad) => Array.from({ length: n }, (_, i) => {
  const e = gauss() - (bad ? 3.2 : 0);
  return { ellbogen_hub_ausholen: 2 + 2 * e, schulter_bewegung: 8 + gauss(), kopf_bewegung: 5 + gauss(), ellbogen_winkel_ende: 160 + 3 * gauss(), ellbogen_winkel_umkehr: 45 + 2 * gauss(), oberarm_winkel_zielen: 3 * gauss(), dart_nr: i % 3 + 1, treffer_x: 15 * gauss(), treffer_y: 14 * e + 8 * gauss() };
});
const hist = mk(40, false), ser = mk(12, true);
const res = Regeln.analysiere(R, ser, hist, ['seite', 'scheibe'], 30);
const js = res.befunde.map(b => [b.regel.id, b.status, b.anteil.toFixed(2)].join(':'));
console.log(js);
if (!js.length || !js[0].startsWith('ellbogen_sinkt_ausholen:ursache')) fails++;
if (process.env.REFERENZ) {
  const fs = require('fs'), cp = require('child_process');
  fs.writeFileSync('/tmp/ref-in.json', JSON.stringify({ hist, ser }));
  const py = cp.execFileSync('python3', ['-c', 'import sys,json;sys.path.insert(0,sys.argv[1]);import auswertung as a;d=json.load(open("/tmp/ref-in.json"));r=a.analysiere(a.lade(sys.argv[1]+"/wurfregeln.json"),d["ser"],d["hist"]);print(json.dumps([f"{b[\'id\']}:{b[\'status\']}:{b[\'anteil_wuerfe\']:.2f}" for b in r["befunde"]]))'.replace(/\\'/g, "'"), process.env.REFERENZ]).toString().trim();
  const gleich = py === JSON.stringify(js).replace(/,/g, ', '); console.log('Gleich wie Python-Referenz:', gleich, gleich ? '' : py); if (!gleich) fails++;
}
console.log(fails ? `${fails} FEHLER` : 'ALLES OK'); process.exit(fails ? 1 : 0);
