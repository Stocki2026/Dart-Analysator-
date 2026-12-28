/* Wer hat geworfen? Reine Logik ohne Oberfläche.
   Verglichen werden Körpermaße, Wurfstil und Wurfarm (gelten dauerhaft) sowie Größe und Standort im Bild
   und die Farben von Kleidung und Haaren (gelten nur für denselben Tag).
   Eine Probe ist {w: Wurf-Kennung, t: Zeit, arm, k: {Maß: Zahl}, f: {Bereich: Farbverteilung}, hand: von Hand bestätigt}.
   Bilder werden nicht gespeichert. Ergibt der Vergleich kein klares Bild, bleibt die Person offen. */
(function (root) {
  'use strict';
  const A = typeof module !== 'undefined' ? require('./analysis.js') : root.Analysis;
  const { median, mean } = A;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const TAG = 12 * 3600e3, MAX = 24;
  const BEIN = { right: 26, left: 25 };

  /* s: übliche Schwankung bei derselben Person, m und g: Mittel und Streuung über viele Personen. Startwerte, keine Messreihe.
     tag: gilt nur bei unveränderter Kamera, also am selben Tag. */
  const MASSE = {
    unterarm: { s: 0.09, m: 0.48, g: 0.1 }, oberarm: { s: 0.07, m: 0.5, g: 0.1 }, hals: { s: 0.05, m: 0.4, g: 0.07 }, oberschenkel: { s: 0.07, m: 0.75, g: 0.11 },
    zielwinkel: { s: 15, m: 95, g: 19 }, umkehr: { s: 7, m: 57, g: 15 }, oberarm_neigung: { s: 11, m: -10, g: 18 }, streckung: { s: 6, m: 170, g: 10 }, ausholzeit: { s: 0.3, m: 6, g: 0.5 },
    hoehe: { s: 0.02, g: 0.09, tag: true }, groesse: { s: 0.05, g: 0.17, tag: true }, stand: { s: 0.03, g: 0.08, tag: true }, groesse_kopf: { s: 0.07, g: 0.17, tag: true } // Ersatz für groesse, wenn die Hüfte nicht zu sehen ist
  };
  const FARBE = { oberteil: 10, aermel: 6, hose: 7, haare: 6 };

  /* Farbverteilung: 5 Graustufen und 8 Farbtöne in je zwei Helligkeiten, weich verteilt, damit Lichtschwankungen wenig ausmachen */
  function verteilung(d, w, h, pts) {
    const b = new Float64Array(21); let n = 0;
    for (const [x, y] of pts) {
      const X = Math.round(x), Y = Math.round(y);
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const i = (Y * w + X) * 4, r = d[i], g = d[i + 1], u = d[i + 2], v = Math.max(r, g, u), c = v - Math.min(r, g, u);
      const bunt = v < 30 ? 0 : clamp((c / v - 0.15) / 0.2, 0, 1), q = v / 255 * 4, q0 = Math.min(3, Math.floor(q));
      b[q0] += (1 - bunt) * (1 - q + q0); b[q0 + 1] += (1 - bunt) * (q - q0);
      if (bunt) {
        const ton = ((v === r ? (g - u) / c : v === g ? 2 + (u - r) / c : 4 + (r - g) / c) + 6) % 6 * 8 / 6, t0 = Math.floor(ton) % 8, tf = ton - Math.floor(ton), hell = clamp((v - 70) / 90, 0, 1);
        for (const [t, a] of [[t0, 1 - tf], [(t0 + 1) % 8, tf]]) { b[5 + 2 * t] += bunt * a * (1 - hell); b[6 + 2 * t] += bunt * a * hell; }
      }
      n++;
    }
    return n < pts.length * 0.6 || n < 20 ? null : Array.from(b, x => Math.round(1000 * x / n));
  }
  function streifen(a, b, von, bis, halb) {
    const L = dist(a, b) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, out = [];
    for (let i = 0; i <= 15; i++) for (let j = -3; j <= 3; j++) { const s = (von + (bis - von) * i / 15) * L, q = halb * j / 3; out.push([a[0] + ux * s - uy * q, a[1] + uy * s + ux * q]); }
    return out;
  }
  /* Schulter, Hüfte und Rumpflänge. Ist die Hüfte nicht im Bild, wird sie aus Hals und Oberarm geschätzt,
     sonst gäbe es bei nah stehender Kamera kaum Merkmale. */
  function rumpf(L, arm, h) {
    const k = A.ARM[arm], sh = L[k.sh], hip = L[k.hip], el = L[k.el], ear = L[k.ear];
    if (!(sh[2] > 0.5)) return null;
    if (hip[2] > 0.5 && hip[1] > sh[1] && (!h || hip[1] < h * 1.02)) { const R = dist(sh, hip); if (R > 20) return { sh, hip, R, echt: true }; }
    const v = []; if (ear[2] > 0.5) v.push(dist(ear, sh) / MASSE.hals.m); if (el[2] > 0.5) v.push(dist(sh, el) / MASSE.oberarm.m);
    const R = v.length ? mean(v) : 0;
    return R > 20 ? { sh, hip: [sh[0], sh[1] + R, 0], R, echt: false } : null;
  }
  /* Farben eines Bildes. d sind RGBA-Werte in Bildgröße w mal h, L die Körperpunkte in Pixeln */
  function farben(d, w, h, L, arm) {
    const k = A.ARM[arm], el = L[k.el], ear = L[k.ear], kn = L[BEIN[arm]], G = rumpf(L, arm, h), f = {};
    if (!G) return f;
    const { sh, hip, R } = G;
    f.oberteil = verteilung(d, w, h, streifen(sh, hip, 0.2, G.echt ? 0.85 : 0.6, 0.1 * R));
    if (el[2] > 0.5) f.aermel = verteilung(d, w, h, streifen(sh, el, 0.15, 0.6, 0.04 * R));
    if (G.echt && kn[2] > 0.5) f.hose = verteilung(d, w, h, streifen(hip, kn, 0.2, 0.85, 0.07 * R));
    if (ear[2] > 0.5) { const p = []; for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) if (i * i + j * j <= 25) p.push([ear[0] + i * 0.028 * R, ear[1] - 0.12 * R + j * 0.028 * R]); f.haare = verteilung(d, w, h, p); }
    for (const b in f) if (!f[b]) delete f[b];
    return f;
  }
  function mittelFarben(liste) {
    const out = {};
    for (const b in FARBE) { const v = liste.map(f => f[b]).filter(Boolean); if (v.length) out[b] = v[0].map((_, i) => Math.round(mean(v.map(x => x[i])))); }
    return out;
  }
  /* Bilder der ruhigen Zielhaltung: dort ist nichts verwischt */
  const zielbilder = (frames, r) => { const f = frames.filter(x => x.L), n = f.filter(x => x.t >= r.t.aim - 350 && x.t <= r.t.aim + 40); return n.length ? n : f.sort((a, b) => Math.abs(a.t - r.t.aim) - Math.abs(b.t - r.t.aim)).slice(0, 3); };
  /* Maße aus der Seitenansicht. r ist das Ergebnis von Analysis.analyzeSide */
  function masse(frames, r, arm) {
    const k = A.ARM[arm], Z = zielbilder(frames, r), out = {};
    if (!Z.length) return out;
    const p = i => { const q = Z.map(f => f.L[i]); return [median(q.map(x => x[0])), median(q.map(x => x[1])), median(q.map(x => x[2]))]; };
    const sh = p(k.sh), el = p(k.el), wr = p(k.wr), hip = p(k.hip), ear = p(k.ear), kn = p(BEIN[arm]), R = dist(sh, hip), { w, h } = Z[0];
    if (hip[2] > 0.5 && R > 20) {
      out.unterarm = dist(el, wr) / R; out.oberarm = dist(sh, el) / R;
      if (ear[2] > 0.5) out.hals = dist(ear, sh) / R;
      if (kn[2] > 0.6 && kn[1] < h) out.oberschenkel = dist(hip, kn) / R;
      if (h) out.groesse = Math.log(R / h);
    }
    if (h && ear[2] > 0.5) out.groesse_kopf = Math.log((dist(ear, sh) + dist(sh, el)) / h);
    if (h) { out.hoehe = sh[1] / h; out.stand = hip[2] > 0.5 ? hip[0] / w : undefined; }
    const m = r.m; out.zielwinkel = m.zielwinkel; out.umkehr = m.ellbogen_winkel_umkehr; out.oberarm_neigung = m.oberarm_winkel_zielen; out.streckung = m.ellbogen_winkel_ende; if (m.ausholzeit > 0) out.ausholzeit = Math.log(m.ausholzeit);
    for (const n in out) if (!Number.isFinite(out[n])) delete out[n]; else out[n] = +out[n].toFixed(4);
    return out;
  }

  /* Abstand zweier Farbverteilungen: 0 gleich, 1 völlig verschieden */
  const abstand = (a, b) => { let s = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { s += Math.sqrt(a[i] * b[i]); x += a[i]; y += b[i]; } return Math.sqrt(Math.max(0, 1 - s / (Math.sqrt(x * y) || 1))); };
  /* Stellwerte, an 58 echten Würfen aus fremden Videos eingestellt. fremd und fremdZu: wie leicht jemand ohne Profil in Frage
     kommt, mit und ohne Gäste. farbe: ab diesem Farbabstand spricht es gegen die Person. stil: Untergrenze für einen einzelnen Wert, der von Wurf zu Wurf schwankt. serie: zweiter oder dritter Dart
     derselben Aufnahme. arm: Die Erkennung verwechselt seitlich ab und zu links und rechts, deshalb kein Ausschluss. */
  const W = { stil: -2, tagTief: -2.5, serie: 2.5, arm: -3, fremd: 0.6, fremdZu: 0.02, farbe: 0.4 };
  /* Logarithmus des Verhältnisses „diese Person“ zu „irgendwer“ */
  function punkte(probe, liste) {
    let sum = 0;
    const heute = liste.filter(q => Math.abs(probe.t - q.t) < TAG);
    for (const n in probe.k) {
      const M = MASSE[n]; if (!M || (n === 'groesse_kopf' && probe.k.groesse != null && heute.some(q => q.k.groesse != null))) continue;
      const v = (M.tag ? heute : liste).map(q => q.k[n]).filter(x => x != null); if (!v.length) continue;
      const mu = mean(v), va = v.length > 1 ? v.reduce((s, x) => s + (x - mu) ** 2, 0) / (v.length - 1) : 0;
      const s2 = (6 * M.s ** 2 + (v.length - 1) * va) / (5 + v.length) * (1 + 1 / v.length), g2 = M.g ** 2 + s2, x = probe.k[n], frei = M.tag ? mu : M.m;
      // Bei Tageswerten gibt es kein allgemeines Mittel: Fremde streuen dort um den eigenen Wert mit der doppelten Breite
      const G2 = M.tag ? 2 * g2 : g2;
      sum += 0.6 * clamp(0.5 * Math.log(G2 / s2) - (x - mu) ** 2 / (2 * s2) + (x - frei) ** 2 / (2 * G2), M.tag ? W.tagTief : W.stil, 2);
    }
    for (const b in FARBE) {
      const p = probe.f[b]; if (!p) continue;
      const nah = l => { const v = l.map(q => q.f[b]).filter(Boolean).map(q => abstand(p, q)).sort((x, y) => x - y).slice(0, 3); return v.length ? mean(v) : null; };
      const h = nah(heute), a = nah(liste.filter(q => !heute.includes(q)));
      if (h != null) sum += clamp((W.farbe - h) * FARBE[b], -3, 2);
      else if (a != null) sum += clamp((0.3 - a) * FARBE[b] * 0.4, 0, 0.6); // andere Kleidung an einem anderen Tag sagt nichts
    }
    return sum;
  }

  const fuerArm = (q, arm) => { const { andere, ...eine } = q; return { ...(andere && andere.arm === arm ? andere : eine), arm }; };
  /* Wer hat die Würfe direkt davor oder danach in derselben Aufnahme geworfen (höchstens 3 Darts, je unter 20 s Abstand)? */
  function aufnahme(wuerfe, i) {
    const nah = (a, b) => a && b && a.session === b.session && a.src === b.src && Math.abs(a.src === 'live' ? a.time - b.time : a.rel - b.rel) < 20000;
    const reihe = schritt => { const out = []; for (let j = i + schritt; out.length < 3 && nah(wuerfe[j], wuerfe[j - schritt]); j += schritt) { const w = wuerfe[j], p = out.find(x => x.p); if (p && w.p && w.p !== p.p) break; out.push(w); } return out; };
    const vor = reihe(-1), nach = reihe(1), a = vor.find(x => x.p), b = nach.find(x => x.p);
    // Schon drei Darts vor diesem Wurf: neue Aufnahme, da kann jeder dran sein
    const va = a && vor.length < 3 ? a.p : null, vb = b && nach.length < 3 ? b.p : null;
    return va && vb && va !== vb ? null : va || vb;
  }

  /* personen: Profile. proben: {Kennung: [Proben]}. zuletzt: Kennung, wenn dieselbe Aufnahme gerade noch lief (weniger als 3 Darts).
     Ergebnis: {id oder null, sicher: 0 bis 1, rang: [{id, p}]} */
  function erkenne(probe, personen, proben, zuletzt, gaeste = true) {
    const bekannt = personen.filter(p => p.erkennen && (proben[p.id] || []).length);
    const l = bekannt.map(p => ({ id: p.id, v: punkte(fuerArm(probe, p.arm), proben[p.id]) + (p.arm === probe.arm ? 0.3 : W.arm) + (p.id === zuletzt ? W.serie : 0) }));
    const fremd = (gaeste ? W.fremd : W.fremdZu) + 0.5 * (personen.length - bekannt.length), top = Math.max(0, ...l.map(x => x.v)), e = l.map(x => Math.exp(x.v - top)), sum = e.reduce((s, x) => s + x, 0) + fremd * Math.exp(-top);
    const rang = l.map((x, i) => ({ id: x.id, p: e[i] / sum })).sort((a, b) => b.p - a.p);
    return { id: rang.length && rang[0].p >= SICHER ? rang[0].id : null, sicher: rang.length ? rang[0].p : 0, rang };
  }
  const SICHER = 0.9, LERNEN = 0.985;

  /* Probe merken. Bestätigte bleiben länger als automatisch zugeordnete. */
  function merke(proben, id, probe, hand) {
    vergiss(proben, probe.w);
    const l = proben[id] ||= []; l.push({ ...probe, hand: !!hand }); l.sort((a, b) => a.t - b.t);
    while (l.length > MAX) { const i = l.findIndex((q, j) => !q.hand && j < l.length - 6); l.splice(Math.max(0, i), 1); }
  }
  function vergiss(proben, wurf) { for (const id in proben) proben[id] = proben[id].filter(q => q.w !== wurf); }

  const api = { farben, mittelFarben, masse, zielbilder, erkenne, merke, vergiss, abstand, punkte, aufnahme, fuerArm, MASSE, FARBE, W, SICHER, LERNEN };
  if (typeof module !== 'undefined') module.exports = api; else root.Personen = api;
})(typeof self !== 'undefined' ? self : this);
