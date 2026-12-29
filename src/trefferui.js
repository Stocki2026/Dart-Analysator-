/* Trefferquellen in der Oberfläche: Scolia-Automat, Kamera an der Scheibe oder von Hand. */
'use strict';
const T = { quelle: store.get('trefferquelle', null), lagen: store.get('scheibenlagen', {}), vorab: new Map(), wach: new Map(), stand: ['a', ''], setup: null };
const scheibenCam = () => S.cams.find(c => posOf(c.pos)?.rolle === 'treffer');
const trefferQuelle = () => T.quelle || (scheibenCam() ? 'kamera' : 'hand');

/* ---------- Treffer in den Wurf schreiben ---------- */
const alsHit = (h, t) => { const z = (person(t.p) || ich()).aim; return { x: h.x, y: h.y, dx: h.x - z.x, dy: h.y - z.y, auto: true, quelle: h.quelle, sicher: h.sicher }; }; // Ziel der Person, die geworfen hat
function trage(id, h) {
  const t = S.throws.find(x => x.id === id); if (!t) { T.vorab.set(id, h); if (T.vorab.size > 30) T.vorab.delete(T.vorab.keys().next().value); return; }
  if (t.hit || t.skip) return; // von Hand Eingetragenes hat Vorrang
  if (h.daneben) { t.skip = true; t.grund = h.grund || 'Nicht auf der Scheibe'; } else t.hit = alsHit(h, t);
  save(); renderHit(); renderThrows(); if (typeof Entwicklung !== "undefined") Entwicklung.zeichne();
}
const ZEIT = { schirm: { min: 0, max: 8000, typisch: 2000 }, kamera: { min: -100, max: 1800, typisch: 400 }, scolia: { min: 0, max: 7000, typisch: 1500 } };
let zu = new Treffer.Zuordnung(trage, ZEIT.kamera);
const wurfGemeldet = (id, t) => { if (trefferQuelle() !== 'hand') zu.wurf(id, t); };
const wurfVerworfen = id => { zu.weg(id); T.vorab.delete(id); };
const wurfFertig = th => { const h = T.vorab.get(th.id); if (h) { T.vorab.delete(th.id); if (h.daneben) { th.skip = true; th.grund = h.grund || 'Nicht auf der Scheibe'; } else th.hit = alsHit(h, th); save(); } };
const WOHER = { schirm: 'vom Scolia-Bildschirm', scolia: 'vom Automaten', kamera: 'von der Kamera' };
const trefferText = t => t.hit ? `${field(t.hit.x, t.hit.y)}${t.hit.auto ? `, ${WOHER[t.hit.quelle] || 'automatisch'} erkannt` : ', von Hand eingetragen'}${t.hit.auto && t.hit.sicher === false ? '. Die Lage ist unsicher, bitte prüfen' : ''}` : t.grund || '';

/* ---------- Scolia ---------- */
const scolia = new Treffer.Scolia({ treffer: h => { if (trefferQuelle() === 'scolia' && S.running) zu.ein(h, performance.now()); T.letzter = h.daneben ? h.grund : field(h.x, h.y); zeigeStand(); }, stand: (c, x) => { T.stand = [c, x]; zeigeStand(); } });
function zeigeStand() { const p = $('#scStand'); if (!p) return; p.className = 'tag ' + T.stand[0]; p.textContent = T.stand[1] + (T.letzter ? ` Letzter Treffer: ${T.letzter}.` : ''); }
function scoliaStart() { const z = store.get('scolia', null); if (trefferQuelle() === 'scolia' && z && z.an && z.serie && z.schluessel) scolia.verbinde(z.serie, z.schluessel); else scolia.trenne(); }
function setzeQuelle(q) { T.quelle = q; store.set('trefferquelle', q); zu = new Treffer.Zuordnung(trage, ZEIT[q] || ZEIT.kamera); T.wach.clear(); if (q !== 'schirm') Schirm.stopp(); T.setup?.bmp?.close(); T.setup = null; scoliaStart(); renderTreffer(); }

/* ---------- Kamera an der Scheibe ---------- */
const rechner = { n: 0, p: new Map(), ruf(m, tr) { if (!this.w) { this.w = new Worker('scheibenworker.js'); this.w.onmessage = ({ data: d }) => { const q = this.p.get(d.id); this.p.delete(d.id); d.err ? q[1](new Error(d.err)) : q[0](d.ok); }; this.w.onerror = e => { for (const q of this.p.values()) q[1](new Error(e.message)); this.p.clear(); this.w = null; }; } return new Promise((a, b) => { m.id = ++this.n; this.p.set(m.id, [a, b]); this.w.postMessage(m, tr); }); } };
const kopie = b => createImageBitmap(b);
const merkeLage = (c, l) => { T.lagen[c.id] = { ...l, dev: c.dev }; store.set('scheibenlagen', T.lagen); };
/* Seitenverhältnis muss passen, sonst gilt die gespeicherte Lage nicht */
const lageVon = (c, b) => { const l = T.lagen[c.id]; return l && l.dev === c.dev && Math.abs(l.w / l.h - b.width / b.height) < 0.02 ? l : null; };
const gleicheRichtung = (l, alt) => { // nach neuer Suche dieselbe Drehung wie beim Einrichten wählen
  const ziel = Scheibe.Lage.aus(alt).skaliert(l.w, l.h).toImg(0, 170); let best = null;
  for (let k = 0; k < 10; k++) { const d = Scheibe.drehen(Scheibe.Lage.aus(l), k * 36), p = d.toImg(0, 170), e = Math.hypot(p[0] - ziel[0], p[1] - ziel[1]); if (!best || e < best[0]) best = [e, d]; }
  return { ...best[1].json, rest: l.rest, guete: l.guete };
};
function scheibenStand(c, cls, text) { c.scheibe = [cls, text]; }
async function pruefeLage(c, w, bmp) {
  w.pruefen = false; w.rechnet = true; const alt = lageVon(c, bmp);
  try {
    let l = null;
    if (alt) { const b = await kopie(bmp); l = await rechner.ruf({ cmd: 'verfeinern', bild: b, lage: alt, fenster: [9, 6, 4, 3] }, [b]); if (l && l.guete < 0.72) l = null; }
    if (!l) { const b = await kopie(bmp); l = await rechner.ruf({ cmd: 'finden', bild: b }, [b]); if (l && alt) l = gleicheRichtung(l, alt); }
    if (T.wach.get(c.id) !== w) return;
    if (l) { w.lage = l; merkeLage(c, l); const L = Scheibe.Lage.aus(l); w.waechter = new Scheibe.Waechter(Scheibe.bereich(L.skaliert(Scheibe.KW, w.kh))); w.vor?.close(); w.vor = null; scheibenStand(c, 'g', 'Scheibe erkannt, Treffer werden automatisch eingetragen'); }
    else { w.lage = null; scheibenStand(c, 'r', 'Scheibe nicht gefunden. Richte sie unter „Treffer“ ein'); w.erneut = performance.now() + 15000; }
  } catch (e) { w.lage = null; w.erneut = performance.now() + 15000; scheibenStand(c, 'r', 'Scheibenerkennung gestört: ' + e.message); }
  finally { w.rechnet = false; }
}
function scheibenBild(c, t, bmp) {
  if (trefferQuelle() !== 'kamera') return;
  let w = T.wach.get(c.id);
  if (!w) { w = { kh: Math.round(Scheibe.KW * bmp.height / bmp.width), n: 0, pruefen: true }; w.cv = new OffscreenCanvas(Scheibe.KW, w.kh); w.g = w.cv.getContext('2d', { willReadFrequently: true }); T.wach.set(c.id, w); scheibenStand(c, 'a', 'Scheibe wird gesucht'); }
  if (++w.n < 8 || w.rechnet) return; // Kamera regelt am Anfang noch die Helligkeit
  if (!w.lage) { if (w.pruefen || performance.now() > w.erneut) pruefeLage(c, w, bmp); return; }
  w.g.drawImage(bmp, 0, 0, Scheibe.KW, w.kh);
  const r = w.waechter.push(t, Scheibe.klein(w.g.getImageData(0, 0, Scheibe.KW, w.kh).data, w.waechter.maske));
  if (w.nach) { // neuer Dart: noch ein paar ruhige Bilder sammeln, dann rechnen
    if (r) mische(w.nach, bmp); if (r && w.nach.n < 6 && t - w.nach.t < 500) return;
    const m = w.nach; w.nach = null; return neuerDart(c, w, m.seit, t, m.cv);
  }
  if (!r) return;
  if (r === 'ruhe') {
    if (w.verdeckt) { w.verdeckt = false; pruefeLage(c, w, bmp); return; } // nach dem Ziehen der Darts kann die Kamera verrückt sein
    if (!w.mitte && (!w.vor || t - w.vorT > 700)) w.mitte = { t };
    if (w.mitte) {
      if (t - w.mitte.t > 1000) w.mitte = { t }; // dazwischen war Bewegung
      const m = w.mitte; mische(m, bmp); if (m.n < 6 && w.vor) return;
      if (m.n >= 6) w.mitte = null; w.vorT = t; kopie(m.cv).then(b => { if (w.vorT === t) { w.vor?.close(); w.vor = b; } else b.close(); }, () => {});
    }
    return;
  }
  w.mitte = null;
  if (t - r.seit > 1800) { w.vor?.close(); w.vor = null; w.verdeckt = true; return; } // so lange dauert kein Einschlag, das war eine Hand an der Scheibe
  w.nach = { seit: r.seit, t }; mische(w.nach, bmp);
}
/* Mittel aus mehreren ruhigen Bildern: Bei wenig Licht verdeckt das Rauschen sonst die dünne Dartspitze */
function mische(m, bmp) {
  if (!m.cv) { m.cv = new OffscreenCanvas(bmp.width, bmp.height); m.g = m.cv.getContext('2d'); m.n = 0; }
  m.g.globalAlpha = 1 / ++m.n; m.g.drawImage(bmp, 0, 0);
}
async function neuerDart(c, w, seit, t, bmp) {
  const vor = w.vor; w.vor = null; w.vorT = t; w.rechnet = true;
  try {
    const nach = await kopie(bmp), neu = await kopie(bmp); w.vor = neu; if (!vor) return nach.close();
    const e = await rechner.ruf({ cmd: 'erkennen', vor, bild: nach, lage: w.lage }, [vor, nach]);
    if (T.wach.get(c.id) !== w) return;
    if (e.grund === 'verdeckt') { w.verdeckt = true; return; }
    if (!e.grund) zu.ein({ x: e.x, y: e.y, quelle: 'kamera', sicher: e.sicher }, seit);
  } catch (e) { scheibenStand(c, 'r', 'Scheibenerkennung gestört: ' + e.message); }
  finally { w.rechnet = false; }
}
const scheibeAus = id => { const w = T.wach.get(id); if (w) { w.vor?.close(); T.wach.delete(id); } };

/* ---------- Ansicht "Treffer" ---------- */
const einrichtCam = () => trefferQuelle() === 'schirm' ? Schirm.c : scheibenCam();
const QUELLEN = [['scolia', 'Scolia-Automat', 'Genaue Lage direkt vom Automaten. Du brauchst einen Zugang von Scolia.'], ['schirm', 'Kamera auf den Scolia-Bildschirm', 'Eine Webcam filmt den Bildschirm, auf dem Scolia die Treffer zeigt. Ohne Zugangsschlüssel.'], ['kamera', 'Kamera an der Scheibe', 'Eine Webcam schräg vor der Scheibe erkennt, wo der Dart steckt.'], ['hand', 'Von Hand', 'Du klickst nach dem Wurf an, wo der Dart steckt.']];
function renderTreffer() {
  const q = trefferQuelle(), box = $('#treffer'), kids = [el('h2', { textContent: 'Woher kommen deine Treffer?' }), el('p', { textContent: 'Anklicken und Korrigieren von Hand geht immer, egal was du wählst.' }),
    el('div', { className: 'quellen' }, ...QUELLEN.map(([id, n, d]) => { const i = el('input', { type: 'radio', name: 'quelle', value: id, checked: q === id }); i.onchange = () => setzeQuelle(id); return el('label', { className: q === id ? 'on' : '' }, i, el('span', {}, el('b', { textContent: n }), el('span', { className: 'small', textContent: d }))); }))];
  if (q === 'scolia') kids.push(...scoliaFelder());
  if (q === 'schirm') kids.push(...Schirm.felder());
  if (q === 'kamera') kids.push(...kameraFelder());
  box.replaceChildren(...kids); zeigeStand(); if (q === 'schirm') Schirm.zeige(); if (q === 'kamera' || q === 'schirm') malSetup();
}
function scoliaFelder() {
  const z = store.get('scolia', {}), s = el('input', { id: 'scSerie', type: 'text', value: z.serie || '', autocomplete: 'off' }), k = el('input', { id: 'scKey', type: 'password', value: z.schluessel || '', autocomplete: 'off' });
  const an = !!z.an;
  return [el('h2', { textContent: 'Scolia verbinden' }),
    el('div', { className: 'form' }, el('label', { htmlFor: 'scSerie', textContent: 'Seriennummer' }), s, el('label', { htmlFor: 'scKey', textContent: 'Zugangsschlüssel (Access Token)' }), k),
    el('div', { className: 'row' }, el('button', { className: an ? '' : 'primary', textContent: an ? 'Neu verbinden' : 'Verbinden', on: () => { const v = { serie: s.value.trim(), schluessel: k.value.trim(), an: true }; if (!v.serie || !v.schluessel) { T.stand = ['r', 'Trag bitte beides ein.']; return zeigeStand(); } T.letzter = null; store.set('scolia', v); scoliaStart(); renderTreffer(); } }),
      an ? el('button', { textContent: 'Trennen', on: () => { store.set('scolia', { ...z, an: false }); scolia.trenne(); T.letzter = null; T.stand = ['a', 'Getrennt.']; renderTreffer(); } }) : null,
      z.schluessel ? el('button', { textContent: 'Zugangsdaten löschen', on: () => { localStorage.removeItem('scolia'); scolia.trenne(); T.letzter = null; T.stand = ['a', '']; renderTreffer(); } }) : null),
    el('p', { id: 'scStand' }),
    el('p', { className: 'small', textContent: 'Den Zugangsschlüssel vergibt Scolia für private Nutzer auf Anfrage unter info@scoliadarts.com. Dafür kann eine monatliche Gebühr anfallen.' }),
    el('p', { className: 'small', textContent: 'Seriennummer und Schlüssel bleiben auf diesem Gerät und gehen nur an Scolia. Das Programm empfängt nur Treffer. Es sendet keine Bilder, Messwerte oder Würfe.' })];
}
function kameraFelder() {
  const c = scheibenCam();
  if (!c) return [el('h2', { textContent: 'Kamera hinzufügen' }), el('p', { textContent: 'Keine deiner Kameras hängt an der Position „Dartscheibe“. Empfohlen: 97 cm vor der Scheibe, 90 cm neben der Wurflinie auf der Gegenseite des Wurfarms, 1,9 m hoch.' }), el('button', { className: 'primary', textContent: 'Kamera an der Dartscheibe hinzufügen', on: () => { addCam('scheibe'); renderTreffer(); } })];
  return [el('h2', { textContent: 'Scheibe einrichten' }), el('p', { textContent: 'Zieh alle Darts heraus und nimm ein Bild auf. Das Programm sucht die Scheibe selbst. Das ganze gezeichnete Gitter muss auf den Drähten liegen und die 20 oben an der richtigen Stelle stehen.' }), ...einrichten(c),
    el('p', { className: 'small', textContent: 'Die Kamera muss danach fest hängen bleiben. Kleine Verschiebungen gleicht das Programm beim Start aus. Verdeckt ein Dart die Spitze eines anderen, ist die Lage unsicher und du siehst einen Hinweis.' })];
}
function einrichten(c) {
  const u = T.setup; return [
    el('div', { className: 'row' }, el('button', { className: u ? '' : 'primary', textContent: u ? 'Neues Bild' : 'Bild aufnehmen und Scheibe suchen', on: setupStart }),
      u ? el('button', { textContent: 'Vier Punkte selbst anklicken', on: () => { u.klicks = []; u.lage = null; renderTreffer(); } }) : null,
      u && u.lage ? el('button', { textContent: 'Die 20 ist woanders: weiterdrehen', on: () => { const d = Scheibe.drehen(Scheibe.Lage.aus(u.lage), 36); u.lage = { ...d.json, rest: u.lage.rest, guete: u.lage.guete }; renderTreffer(); } }) : null,
      u && u.lage ? el('button', { className: 'primary', textContent: 'Gitter passt, speichern', on: () => { merkeLage(c, u.lage); u.bmp.close(); T.setup = null; T.gespeichert = true; if (c === Schirm.c) Schirm.neu(); else scheibeAus(c.id); renderTreffer(); } }) : null),
    el('p', { id: 'setupText', textContent: setupText(c) }), u ? el('canvas', { id: 'setupCv' }) : ''];
}
function setupText(c) {
  const u = T.setup;
  if (!u) return T.lagen[c.id] ? (T.gespeichert ? 'Gespeichert. Du kannst werfen.' : 'Die Scheibe ist eingerichtet.') : '';
  if (u.fehler) return u.fehler; if (u.sucht) return 'Scheibe wird gesucht …';
  if (u.klicks) return `Punkt ${u.klicks.length + 1} von 4: Klick auf die Linie zwischen ${Scheibe.ECKEN[u.klicks.length].name}, ganz außen am schmalen Doppelring.`;
  if (u.lage.klick) return 'Liegt das Gitter genau auf den Linien? Sonst klick die vier Punkte noch einmal an.';
  return u.lage.guete > 0.72 ? 'Scheibe gefunden. Liegt das Gitter genau auf den Linien?' : 'Das Gitter passt nicht gut. Klick die vier Punkte noch einmal an oder sorg für mehr Licht.';
}
async function setupStart() {
  const c = einrichtCam(); let cam = c === Schirm.c ? Schirm.cam : extra.get(c.id), eigen = null; T.gespeichert = false; T.setup?.bmp?.close(); T.setup = null;
  const aus = $('#setupText'); aus.textContent = 'Bild wird aufgenommen …';
  try {
    if (!cam || !cam.on) { if (!c.dev) throw new Error('Wähl zuerst unter „Kameras“ das Gerät für diese Position.'); const v = document.createElement('video'); v.muted = true; v.playsInline = true; cam = eigen = new Cam(v, 1280, 15); await cam.start(c.dev); }
    for (let i = 0; i < 50 && cam.ring.length < (eigen ? 12 : 1); i++) await sleep(100);
    const f = cam.ring[cam.ring.length - 1]; if (!f) throw new Error('Die Kamera liefert kein Bild.');
    const u = T.setup = { bmp: await kopie(f.bmp), sucht: true }; eigen?.stop(); renderTreffer();
    const b = await kopie(u.bmp), l = await rechner.ruf({ cmd: 'finden', bild: b }, [b]); if (T.setup !== u) return;
    u.sucht = false; if (l) u.lage = l; else u.klicks = []; renderTreffer();
  } catch (e) { eigen?.stop(); if (T.setup) { T.setup.sucht = false; T.setup.klicks = []; renderTreffer(); } else aus.textContent = camError(e); }
}
function malSetup() {
  const u = T.setup, cv = $('#setupCv'); if (!u || !cv) return; const { width: w, height: h } = u.bmp; cv.width = w; cv.height = h; const x = cv.getContext('2d'), k = w / 900; x.drawImage(u.bmp, 0, 0);
  if (u.lage) {
    const L = Scheibe.Lage.aus(u.lage), zug = (p, col, b) => { x.strokeStyle = col; x.lineWidth = b * k; x.beginPath(); p.forEach((q, i) => { const z = L.toImg(...q); i ? x.lineTo(...z) : x.moveTo(...z); }); x.stroke(); }, P = Scheibe.polar;
    for (const r of [15.9, 99, 107, 162, 170]) zug(Array.from({ length: 73 }, (_, i) => P(r, i * 5)), '#4fd6ff', 1.6);
    for (let i = 0; i < 20; i++) zug([P(15.9, i * 18 + 9), P(170, i * 18 + 9)], '#4fd6ff', 1.6);
    zug([P(16, -9), ...Array.from({ length: 10 }, (_, i) => P(170, -9 + 2 * i)), P(16, 9)], '#ff4fd8', 4);
    x.font = `700 ${26 * k}px "Segoe UI",system-ui,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 5 * k; x.strokeStyle = '#000'; x.fillStyle = '#ff4fd8'; const z = L.toImg(0, 134); x.strokeText('20', ...z); x.fillText('20', ...z);
  }
  for (const [i, p] of (u.klicks || []).entries()) { x.fillStyle = '#ff4fd8'; x.beginPath(); x.arc(p[0], p[1], 6 * k, 0, 7); x.fill(); x.font = `700 ${18 * k}px sans-serif`; x.fillText(i + 1, p[0] + 10 * k, p[1] - 8 * k); }
  cv.style.cursor = u.klicks ? 'crosshair' : 'default';
  cv.onclick = async e => {
    if (!u.klicks || u.sucht) return; const r = cv.getBoundingClientRect(); u.klicks.push([(e.clientX - r.left) * w / r.width, (e.clientY - r.top) * h / r.height]);
    if (u.klicks.length < 4) { $('#setupText').textContent = setupText(einrichtCam()); return malSetup(); }
    const roh = Scheibe.ausPunkten(u.klicks, w, h); u.klicks = null;
    if (!roh || roh.gespiegelt) { u.klicks = []; renderTreffer(); $('#setupText').textContent = 'Die Reihenfolge der Punkte passt nicht. Bitte noch einmal. ' + setupText(einrichtCam()); return; }
    const b = await kopie(u.bmp); let l = null; try { l = await rechner.ruf({ cmd: 'verfeinern', bild: b, lage: roh.json }, [b]); } catch { /* dann gelten die Klicks */ }
    if (T.setup !== u) return; u.lage = l && l.guete > 0.6 ? l : { ...roh.json, guete: 0, klick: einrichtCam() === Schirm.c }; renderTreffer();
  };
}
boot.then(() => { renderTreffer(); scoliaStart(); });
