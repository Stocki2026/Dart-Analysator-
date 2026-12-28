// Ganzes Programm mit zwei künstlichen Kameras in Chromium, die zweite kommt 180 ms zu spät. Braucht Playwright: node test/raum-browser.js [Bildordner]
// Die Punkte liefert statt MediaPipe eine Rechnung, der Zeitpunkt steckt als Strichcode im Bild. Prüft also Ablauf, Abgleich und Tempo, nicht die Erkennung.
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), T = require('./raum.js');
const src = path.join(__dirname, '../src'), art = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const f = path.join(src, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': art[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
const VERZUG = 180, DAUER = 5000;
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1400, height: 900 } }), fehler = [];
  p.on('pageerror', e => fehler.push(e.message)); p.on('console', m => { if (m.type() === 'warning' && /3D|Einmessen/.test(m.text())) fehler.push(m.text()); });
  // Punkte im Voraus rechnen: je Kamera ein Wurf, alle 5 ms
  const v = { ph: 1, aim: 95, back: 55, end: 165, drop: .04, seit: .05, kipp: .1, gier: 8 }, film = {};
  for (const [id, W] of [['seite_wurfarm', 800], ['hinten', 640]]) { const k = T.kamera(id, { fps: 200, dt: 0, W, H: W * 9 / 16, versatz: id === 'hinten' ? [-.2, .15, .1] : [0, .1, 0] }); k.ph = 0; film[id] = T.filme(k, v).slice(0, 560).map(f => f.L.map(q => q.map(x => +x.toFixed(4)))); }
  await p.addInitScript(({ VERZUG, DAUER }) => {
    localStorage.setItem('cams', JSON.stringify([{ id: 'k1', dev: 'A', pos: 'seite_wurfarm' }, { id: 'k2', dev: 'B', pos: 'hinten' }]));
    localStorage.setItem('personen', JSON.stringify([{ id: 'p', name: 'Test', arm: 'right', height: 178, aim: { x: 0, y: 103, name: 'Triple 20' }, erkennen: false }])); localStorage.setItem('person', '"p"');
    const md = navigator.mediaDevices; md.enumerateDevices = async () => ['A', 'B'].map(d => ({ kind: 'videoinput', deviceId: d, label: 'Kamera ' + d }));
    md.getUserMedia = async c => {
      const id = c.video.deviceId?.exact || 'A', cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720; const x = cv.getContext('2d');
      const mal = () => { const t = Math.floor((performance.now() - (id === 'B' ? VERZUG : 0)) % DAUER); x.fillStyle = id === 'A' ? '#404040' : '#505050'; x.fillRect(0, 0, 1280, 720); for (let i = 0; i < 14; i++) { x.fillStyle = i === 13 ? (id === 'B' ? '#fff' : '#000') : t >> i & 1 ? '#fff' : '#000'; x.fillRect(i * 80, 0, 80, 80); } };
      mal(); setInterval(mal, id === 'A' ? 16 : 33); const s = cv.captureStream(id === 'A' ? 60 : 30), tr = s.getVideoTracks()[0]; tr.getSettings = () => ({ deviceId: id }); return s;
    };
  }, { VERZUG, DAUER });
  await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForTimeout(1500);
  await p.evaluate(film => {
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    const c = new OffscreenCanvas(1, 1); window.zahl = { live: 0, fein: 0 };
    Pose.prototype.detect = async function (bmp, ts) {
      const w = bmp.width, h = bmp.height; c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); bmp.close(); const q = w / 16; let t = 0, B = false;
      for (let i = 0; i < 14; i++) { const an = x.getImageData((i + .5) * q | 0, q / 2 | 0, 1, 1).data[0] > 128; if (i === 13) B = an; else if (an) t |= 1 << i; }
      window.zahl[ts == null ? 'fein' : 'live']++; await new Promise(r => setTimeout(r, 12)); const f = film[B ? 'hinten' : 'seite_wurfarm'], L = f[Math.min(f.length - 1, Math.round(t / 5))];
      return { w, h, L: L.map(q => q.slice()) };
    };
    Pose.prototype.reset = async () => true; window.lag = []; let l = performance.now(); setInterval(() => { const n = performance.now(); lag.push(n - l - 20); l = n; }, 20);
  }, film);
  await p.click('#camBtn'); await p.waitForFunction(() => S.running, null, { timeout: 90000 });
  await p.waitForFunction(() => S.throws.length >= 3 && S.throws.filter(t => t.raum).length >= 3, null, { timeout: 90000 }).catch(() => fehler.push('Kein Raumbild für drei Würfe'));
  await p.waitForTimeout(2500); const bild = process.argv[2]; if (bild) await p.screenshot({ path: path.join(bild, 'live.png') });
  const r = await p.evaluate(() => { const K = Raumabgleich.kal, s = lag.slice().sort((a, b) => a - b); return { dt: K && K.kams.k2.dt, cm: K && K.fehlerCm, wuerfe: S.throws.map(t => t.raum), front: S.throws.map(t => t.m.ellbogen_seitlich), fps: side.fps, fps2: extra.get('k2').fps, haenger99: s[s.length * .99 | 0], status: Raumabgleich.status(S.cams[1]), modus: S.mode, meldung: $('#status').textContent, jobs: S.jobs, zahl, zeilen: Raumabgleich.zeilen(S.throws[0]).length }; });
  await p.evaluate(() => { const t = S.throws[S.throws.length - 1]; stopCams(); select(t.id, true); const d = $('#result details'); if (d) d.open = true; }); await p.waitForTimeout(400); if (bild) await p.screenshot({ path: path.join(bild, 'wurf.png') });
  console.log(JSON.stringify(r, null, 1)); if (fehler.length) console.log('Fehler:', fehler);
  const ok = !fehler.length && Math.abs(r.dt - VERZUG) < 15 && r.zeilen; console.log(ok ? 'ALLES OK' : 'FEHLER'); await b.close(); srv.close(); process.exit(ok ? 0 : 1);
})();
