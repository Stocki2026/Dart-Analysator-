// Mitschnitt in Chromium mit künstlicher Kamera: node test/mitschnitt-browser.js [seite.html] [Bild.png]. Ohne Seite läuft src/ über einen kleinen Server (wie in der EXE).
// Statt MediaPipe antwortet eine leere Erkennung. Prüft Aufnehmen, Abschnitte, Abspielen, Löschen, Grenze, Abschalten und Weiterleben nach Neustart.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url'), { chromium } = require('playwright');
const src = path.join(__dirname, '../src'), art = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const f = path.join(src, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': art[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
(async () => {
  const datei = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : '', url = datei ? pathToFileURL(path.resolve(datei)).href : `http://127.0.0.1:${srv.address().port}/`, profil = fs.mkdtempSync(path.join(os.tmpdir(), 'mit-'));
  let fehler = 0; const ok = (n, x, d = '') => { console.log(x ? 'ok    ' : 'FEHLER', n, d); if (!x) fehler++; }, aus = [];
  const auf = async () => {
    const c = await chromium.launchPersistentContext(profil, { viewport: { width: 1400, height: 900 }, args: ['--use-fake-device-for-media-stream=fps=60', '--use-fake-ui-for-media-stream'] }), p = c.pages()[0];
    p.on('pageerror', e => aus.push(e.message)); p.on('console', m => { if (/Mitschnitt|Content Security/.test(m.text())) aus.push(m.text()); });
    await p.goto(url); await p.waitForTimeout(1200);
    await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); Pose.prototype.detect = async bmp => { const w = bmp.width, h = bmp.height; bmp.close(); return { w, h, L: null, ms: 10 }; }; Mitschnitt.TAKT = 1000; Mitschnitt.ABSCHNITT = 4000; Mitschnitt.VORLAUF = 500; Mitschnitt.hardware = async () => true; });
    return [c, p];
  };
  let [c, p] = await auf();
  await p.click('#camBtn'); await p.waitForFunction(() => Mitschnitt.rec, null, { timeout: 60000 }); ok('Aufnahme sichtbar', await p.isVisible('#mitBtn.rec') && await p.isVisible('#mitHinweis'));
  await p.click('#mitOk'); await p.waitForTimeout(9000);
  const eins = await p.evaluate(() => { const t = Mitschnitt.teile[0]; S.throws.push({ id: 'x', time: t.start + 3000, src: 'live', session: S.session, p: S.person, m: {}, warn: [], fps: 30, q: 'gut' }); return { n: Mitschnitt.teile.length, typ: t.typ, fps: side.fps }; });
  ok('Neuer Abschnitt begonnen', eins.n >= 2, JSON.stringify(eins));
  await p.click('#mitBtn'); await p.waitForSelector('#mitschnitt .karte'); await p.click('#mitschnitt .karte .phases button'); await p.waitForFunction(() => Mitschnitt.spieler?.currentTime > 0.3, null, { timeout: 8000 }).catch(() => {});
  await p.click('#mitSpieler .phases button'); await p.waitForTimeout(400);
  const film = await p.evaluate(() => ({ t: Mitschnitt.spieler.currentTime, d: Mitschnitt.spieler.duration, w: Mitschnitt.spieler.videoWidth })); ok('Abspielen und zum Wurf springen', film.t > 0.9 && film.t < 2.5 && film.w === 1280, JSON.stringify(film));
  if (process.argv[3]) await p.screenshot({ path: process.argv[3] });
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=Als Videodatei speichern')]); ok('Als Datei speichern', /\.(mp4|webm)$/.test(d.suggestedFilename()) && fs.statSync(await d.path()).size > 1e5, d.suggestedFilename());
  // Kleines Bild als Ausweichstufe, Kamera selbst bleibt unverändert
  const klein = await p.evaluate(async () => { Mitschnitt.hardware = async () => false; await Mitschnitt.start(); await sleep(2500); return { a: Mitschnitt.strom.getVideoTracks()[0].getSettings().height, k: side.track.getSettings().height, rec: !!Mitschnitt.rec }; }); ok('Kleine Stufe ohne Grafikkarte', klein.a === 360 && klein.k === 720 && klein.rec, JSON.stringify(klein));
  const spur = await p.evaluateHandle(() => Mitschnitt.strom.getVideoTracks()[0]);
  await p.click('#mitschnitt input[type=checkbox]'); await p.waitForTimeout(500); ok('Abschalten beendet Aufnahme, Kamera läuft weiter', await p.evaluate(s => !Mitschnitt.rec && s.readyState === 'ended' && side.track.readyState === 'live', spur));
  await p.click('#mitschnitt input[type=checkbox]'); await p.waitForFunction(() => Mitschnitt.rec); await p.waitForTimeout(1500);
  await c.close(); // ohne Stopp schließen, wie beim Absturz
  [c, p] = await auf(); const n = await p.evaluate(() => Mitschnitt.teile.length); ok('Nach Neustart noch da', n >= 3, n);
  await p.click('#mitBtn'); await p.waitForSelector('#mitschnitt .karte'); await p.evaluate(() => Mitschnitt.spiele([...Mitschnitt.teile].sort((a, b) => b.start - a.start)[0])); ok('Abgebrochener Abschnitt spielbar', await p.waitForFunction(() => Mitschnitt.spieler?.currentTime > 0.2, null, { timeout: 5000 }).then(() => true, () => false));
  const gr = await p.evaluate(async () => { Mitschnitt.zu(); const v = Mitschnitt.belegt(), alt = [...Mitschnitt.teile].sort((a, b) => a.start - b.start)[0].id; await Mitschnitt.reihe(() => Mitschnitt.aufraeumen(v * 0.8)); return { v, n: Mitschnitt.belegt(), alt: Mitschnitt.teile.some(t => t.id === alt) }; }); ok('Grenze löscht das Älteste', gr.n <= gr.v * 0.8 && gr.n > 0 && !gr.alt, JSON.stringify(gr));
  await p.evaluate(() => Mitschnitt.seite()); await p.click('text=Alle Mitschnitte löschen'); await p.click('#mitDlg button[value=ok]'); await p.waitForTimeout(500); ok('Alles gelöscht, auch die Bilddaten', await p.evaluate(async () => !Mitschnitt.teile.length && !(await Mitschnitt.tx('readonly', (t, s) => s.count())) && !(await Mitschnitt.tx('readonly', t => t.count()))));
  // Löschen während der Aufnahme: das letzte Stück darf nicht wieder auftauchen
  await p.evaluate(() => { S.cams[0].dev = ''; return startCams(); }); await p.waitForFunction(() => Mitschnitt.rec && Mitschnitt.teile.length, null, { timeout: 20000 }).catch(async () => { throw new Error('Zweiter Start: ' + JSON.stringify(await p.evaluate(() => ({ lauf: S.running, st: $('#status').textContent, rec: !!Mitschnitt.rec, f: Mitschnitt.fehler, n: Mitschnitt.teile.length, z: Mitschnitt.z, bytes: Mitschnitt.teil?.bytes, ruhe: Mitschnitt.kette, stufe: Mitschnitt.stufe }))) + aus.join('|')); });
  const lauf = await p.evaluate(async () => { const id = Mitschnitt.teil.id, d = Mitschnitt.loesche([Mitschnitt.teil], 'x'); document.querySelector('#mitDlg button[value=ok]').click(); await d; await sleep(1500); stopCams(); await sleep(500); return { da: Mitschnitt.teile.some(t => t.id === id), reste: await Mitschnitt.tx('readonly', (t, s) => s.count(Mitschnitt.bereich(id))), neu: Mitschnitt.teile.length }; }); ok('Laufenden Abschnitt löschen', !lauf.da && !lauf.reste && lauf.neu === 1, JSON.stringify(lauf));
  ok('Keine Fehlermeldungen', !aus.length, aus.join(' | ')); await c.close(); srv.close(); fs.rmSync(profil, { recursive: true, force: true }); console.log(fehler ? 'FEHLER' : 'ALLES OK'); process.exit(fehler ? 1 : 0);
})().catch(e => { console.log('FEHLER', e.message); process.exit(1); });
