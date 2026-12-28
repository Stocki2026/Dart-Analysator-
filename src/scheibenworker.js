/* Rechnet die Scheibenerkennung im Hintergrund, damit die Kamera-Aufnahme flüssig bleibt. */
importScripts('scheibe.js'); importScripts('bildschirm.js');
const daten = b => { const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); const d = x.getImageData(0, 0, b.width, b.height).data; b.close(); return { w: c.width, h: c.height, d }; };
const raus = l => l && { ...l.json, rest: l.rest, guete: l.guete };
let maske = null, mKey = '', leser = null;
onmessage = ({ data: m }) => {
  try {
    let ok = null; const im = daten(m.bild), l = m.lage && Scheibe.Lage.aus({ q: m.lage.q, w: im.w, h: im.h });
    if (m.cmd === 'finden') ok = raus(Scheibe.finden(im));
    else if (m.cmd === 'verfeinern') ok = raus(Scheibe.verfeinern(im, l, m.fenster));
    else if (m.cmd === 'erkennen') { const k = JSON.stringify(l.json); if (k !== mKey) { maske = Scheibe.bereich(l); mKey = k; } ok = Scheibe.erkennen(daten(m.vor), im, l, { maske }); }
    else if (m.cmd === 'ablesen') { if (m.neu || !leser || leser.L.w !== im.w || leser.L.h !== im.h) leser = new Bildschirm.Bildleser(l); ok = leser.push(m.t, im.d); }
    postMessage({ id: m.id, ok });
  } catch (e) { postMessage({ id: m.id, err: String(e && e.message || e) }); }
};
