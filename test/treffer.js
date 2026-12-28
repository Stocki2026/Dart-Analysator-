// Trefferzuordnung, Scolia-Anbindung und Scheibenerkennung an einer gerechneten Scheibe
const S = require('../src/scheibe.js'), T = require('../src/treffer.js'), assert = require('assert');
let n = 0; const test = (name, f) => { f(); n++; console.log('ok   ' + name); };
let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

/* ---------- Zuordnung ---------- */
const lauf = opt => { const m = {}; return [new T.Zuordnung((id, h) => { m[id] = h.nr; }, opt), m]; };
const SC = { min: 0, max: 7000, typisch: 1500 };
test('Treffer landet beim richtigen Wurf, auch wenn der nächste schon geworfen ist', () => { const [z, m] = lauf(SC); z.wurf('a', 0); z.wurf('b', 1300); z.ein({ nr: 1 }, 1500); z.ein({ nr: 2 }, 2800); assert.deepEqual(m, { a: 1, b: 2 }); });
test('Fehlt ein Treffer, verschieben sich die folgenden nicht', () => { const [z, m] = lauf(SC); for (let i = 0; i < 4; i++) { z.wurf('w' + i, i * 4000); if (i !== 1) z.ein({ nr: i }, i * 4000 + 1200); } assert.deepEqual(m, { w0: 0, w2: 2, w3: 3 }); });
test('Treffer ohne erkannten Wurf wird verworfen', () => { const [z, m] = lauf(); z.ein({ nr: 9 }, 1000); z.wurf('a', 9000); z.ein({ nr: 1 }, 9400); assert.deepEqual(m, { a: 1 }); assert.equal(z.ohneWurf, 1); });
test('Treffer darf vor der Wurfmeldung ankommen', () => { const [z, m] = lauf(); z.ein({ nr: 1 }, 1400); z.wurf('a', 1000); assert.deepEqual(m, { a: 1 }); });
test('Verworfener Wurf bekommt keinen Treffer', () => { const [z, m] = lauf(); z.wurf('a', 0); z.weg('a'); z.ein({ nr: 1 }, 400); assert.deepEqual(m, {}); });

/* ---------- Scolia ---------- */
test('Lage und Feld aus Scolia-Nachricht', () => {
  assert.deepEqual(T.ausScolia({ sector: 'T20', coordinates: [2, 103], bounceout: false }), { x: 2, y: 103, quelle: 'scolia', sicher: true });
  assert.equal(T.ausScolia({ sector: 'T20', coordinates: [2, 103], bounceout: true }).daneben, true);
  assert.equal(T.ausScolia({ sector: 'None' }).daneben, true);
  const h = T.ausScolia({ sector: 'D6', coordinates: [0, -160] }); assert.equal(h.sicher, false); assert.ok(Math.abs(h.x - 166) < 1 && Math.abs(h.y) < 1); // Widerspruch: Feld gilt
  assert.equal(T.feldOk('S1', 40, 120), true); assert.equal(T.feldOk('S5', 40, 120), false);
});
test('Verbindung: Treffer, Abbruch, Wiederverbinden, falscher Schlüssel', () => {
  const ws = [], hits = [], st = [], warten = []; class WS { constructor(u) { this.u = u; this.readyState = 1; this.raus = []; ws.push(this); } send(x) { this.raus.push(JSON.parse(x).type); } close() { } }
  const s = new T.Scolia({ treffer: h => hits.push(h), stand: (...a) => st.push(a), WS, warte: (f, ms) => warten.push([ms, f]) });
  s.verbinde('AB 1', 'g&h'); assert.ok(ws[0].u.endsWith('?serialNumber=AB%201&accessToken=g%26h')); ws[0].onopen();
  const sag = (w, type, payload) => w.onmessage({ data: JSON.stringify({ type, id: '1', payload }) });
  sag(ws[0], 'HELLO_CLIENT', { boardStatus: 'Ready', boardPhase: 'Throw' }); assert.equal(st.at(-1)[0], 'g');
  sag(ws[0], 'THROW_DETECTED', { sector: 'Bull', coordinates: [1, -2] }); ws[0].onmessage({ data: 'kaputt' }); assert.equal(hits.length, 1);
  warten.find(w => w[0] === 30000)[1](); assert.deepEqual(ws[0].raus, ['GET_SBC_STATUS']); // sonst wird nichts gesendet
  ws[0].onclose({ code: 1006 }); warten.find(w => w[0] === 2000)[1](); assert.equal(ws.length, 2);
  ws[1].onclose({ code: 4102 }); assert.equal(st.at(-1)[0], 'r'); assert.equal(s.an, false); assert.equal(ws.length, 2);
  s.verbinde('A', 'B'); s.trenne(); ws[2].onclose({ code: 1006 }); sag(ws[2], 'THROW_DETECTED', { sector: '25', coordinates: [0, 11] }); assert.equal(hits.length, 1);
});

/* ---------- Scheibe zeichnen: Lage bekannt, Dart mit bekannter Spitze ---------- */
const W = 960, H = 540;
function scheibe(L, dart, hell = 1) {
  const d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [bx, by] = L.toBoard(x, y), r = Math.hypot(bx, by), a = (Math.atan2(bx, by) * 180 / Math.PI + 369) % 360, k = Math.floor(a / 18), o = a % 18, draht = r > 16 && r < 172 && Math.min(o, 18 - o) * r * Math.PI / 180 < 0.7; let c;
    const f = k % 2 ? [40, 120, 70] : [190, 50, 45];
    if (r < 6.35) c = [190, 50, 45]; else if (r < 15.9) c = [40, 120, 70]; else if (r > 225) c = [95, 85, 75]; else if (r > 170) c = [24, 25, 27]; else if (draht) c = [150, 150, 150]; else if ((r > 99 && r < 107) || r > 162) c = f; else c = k % 2 ? [215, 200, 165] : [32, 33, 35];
    const i = (y * W + x) * 4; for (let q = 0; q < 3; q++) d[i + q] = Math.max(0, Math.min(255, c[q] * hell + (rnd() - 0.5) * 8)); d[i + 3] = 255;
  }
  if (dart) for (let z = 0; z <= 150; z += 0.4) { // Spitze 30 mm, Barrel 50 mm, Schaft 35 mm, Flight 35 mm, leicht schräg
    const p = L.toImg3(dart[0] + z * 0.08, dart[1] + z * 0.12, z), m = L.massstab(...dart) * (1 + z / 1500), b = (z < 30 ? 1 : z < 80 ? 3.4 : z < 115 ? 2 : 17) * m, c = z < 30 ? [170, 165, 150] : z < 80 ? [120, 122, 128] : z < 115 ? [25, 25, 30] : [40, 90, 200];
    for (let y = -b; y <= b; y += 0.5) for (let x = -b; x <= b; x += 0.5) if (x * x + y * y <= b * b) { const X = Math.round(p[0] + x), Y = Math.round(p[1] + y); if (X >= 0 && Y >= 0 && X < W && Y < H) for (let q = 0; q < 3; q++) d[(Y * W + X) * 4 + q] = c[q] * hell; }
  }
  return { w: W, h: H, d };
}
const wahr = S.ausPunkten([[440, 70], [640, 235], [520, 480], [330, 290]], W, H), leer = scheibe(wahr), abw = l => Math.max(...[0, 60, 120, 180, 240, 300].map(a => { const b = S.polar(130, a), q = l.toBoard(...wahr.toImg(...b)); return Math.hypot(q[0] - b[0], q[1] - b[1]); }));
test('Scheibe wird ohne Klicks gefunden, 20 oben', () => { const l = S.finden(leer); assert.ok(l && abw(l) < 1.5, l && abw(l)); });
test('Ungenaue Klicks werden nachgezogen', () => { const l = S.verfeinern(leer, S.ausPunkten(S.ECKEN.map(e => wahr.toImg(...e.p).map(v => v + (rnd() - 0.5) * 14)), W, H)); assert.ok(l && abw(l) < 1.5); });
test('Kein Bild ohne Scheibe als Scheibe melden', () => { const d = new Uint8Array(W * H * 4).map(() => rnd() * 255); assert.equal(S.finden({ w: W, h: H, d }), null); });
test('20 Darts, auch bei leicht anderer Helligkeit', () => {
  const l = S.finden(leer), e = []; for (let i = 0; i < 20; i++) { const p = S.polar(20 + 140 * rnd(), 360 * rnd()), r = S.erkennen(leer, scheibe(wahr, p, 1 + (i % 3 - 1) * 0.08), l); assert.ok(!r.grund, r.grund); e.push(Math.hypot(r.x - p[0], r.y - p[1])); }
  e.sort((a, b) => a - b); console.log('     Fehler Median', e[10].toFixed(1), 'mm, größter', e[19].toFixed(1), 'mm'); assert.ok(e[10] < 3 && e[17] < 8);
});
test('Unverändertes Bild ergibt keinen Treffer', () => { assert.ok(S.erkennen(leer, scheibe(wahr, null, 1.05), S.finden(leer)).grund); });
console.log(n + ' Prüfungen bestanden');
