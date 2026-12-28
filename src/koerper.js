/* Ganzer Körper im Kamerabild und Wurfverlauf nach jedem Wurf. Zeichnet nur, die Körperpunkte kommen fertig aus der Erkennung.
   Eine Haltung ist {t: Millisekunden, L: [[x, y, sichtbarkeit], ...33]} in Pixeln. */
(function (root) {
  'use strict';
  const FARBE = { koerper: '#eef0ea', wurf: '#dcc9a0', arm: '#5cc48a', hand: '#7fb8e6', ellbogen: '#f0655a' };
  const RUMPF = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32]];
  const ARME = { left: [[11, 13], [13, 15], [15, 19]], right: [[12, 14], [14, 16], [16, 20]] };
  const P = { left: { sh: 11, el: 13, wr: 15 }, right: { sh: 12, el: 14, wr: 16 } };
  const andere = a => a === 'left' ? 'right' : 'left';
  const mitte = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.min(a[2], b[2])];

  /* Schlecht sichtbare Teile (verdeckter Arm) blass, geratene gar nicht */
  const deck = v => v >= 0.5 ? 1 : v >= 0.2 ? 0.4 : 0;
  function strich(g, a, b, farbe, breite) {
    const d = deck(Math.min(a[2], b[2])); if (!d) return;
    g.globalAlpha = d; g.lineCap = 'round';
    for (const [f, w] of [['#000a', breite * 1.6], [farbe, breite]]) { g.strokeStyle = f; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    g.globalAlpha = 1;
  }
  function punkt(g, a, farbe, r) { const d = deck(a[2]); if (!d) return; g.globalAlpha = d; g.fillStyle = farbe; g.beginPath(); g.arc(a[0], a[1], r, 0, 7); g.fill(); g.globalAlpha = 1; }
  function zeichne(g, L, wurfarm, k) {
    for (const [a, b] of RUMPF) strich(g, L[a], L[b], FARBE.koerper, 2.5 * k);
    strich(g, mitte(L[11], L[12]), mitte(L[7], L[8]), FARBE.koerper, 2.5 * k);
    for (const i of [23, 24, 25, 26, 27, 28]) punkt(g, L[i], FARBE.koerper, 3.5 * k);
    punkt(g, mitte(L[7], L[8]), FARBE.koerper, 5 * k);
    for (const [seite, farbe, w] of [[andere(wurfarm), FARBE.arm, 4], [wurfarm, FARBE.wurf, 5]]) {
      for (const [a, b] of ARME[seite]) strich(g, L[a], L[b], farbe, w * k);
      for (const i of Object.values(P[seite])) punkt(g, L[i], farbe, (w + 2) * k);
    }
  }
  /* Weiche Linie durch die Punkte, mit ausblenden = true wird sie nach hinten durchsichtig */
  function weg(g, l, farbe, breite, ausblenden) {
    if (l.length < 2) return;
    g.strokeStyle = farbe; g.lineWidth = breite; g.lineCap = g.lineJoin = 'round';
    if (!ausblenden) {
      g.beginPath(); g.moveTo(l[0][0], l[0][1]);
      for (let i = 1; i < l.length - 1; i++) { const m = mitte(l[i], l[i + 1]); g.quadraticCurveTo(l[i][0], l[i][1], m[0], m[1]); }
      const e = l[l.length - 1]; g.lineTo(e[0], e[1]); return g.stroke();
    }
    for (let i = 1; i < l.length; i++) { g.globalAlpha = i / l.length; g.beginPath(); g.moveTo(l[i - 1][0], l[i - 1][1]); g.lineTo(l[i][0], l[i][1]); g.stroke(); }
    g.globalAlpha = 1;
  }
  /* Haltung zu einem Zeitpunkt, zwischen zwei Erkennungen gemittelt. Über größere Lücken wird nicht geraten. */
  function haltung(l, t) {
    let i = 0; while (i < l.length && l[i].t < t) i++;
    const a = l[i - 1], b = l[i]; if (!a || !b) { const n = a || b; return n && Math.abs(n.t - t) < 120 ? n.L : null; }
    if (b.t - a.t > 250) return t - a.t < 120 ? a.L : b.t - t < 120 ? b.L : null;
    const u = (t - a.t) / (b.t - a.t || 1); return a.L.map((p, j) => p.map((x, n) => x + (b.L[j][n] - x) * u));
  }
  const winkel = (L, q) => { const s = L[q.sh], e = L[q.el], w = L[q.wr], d = Math.abs(Math.atan2(s[1] - e[1], s[0] - e[0]) - Math.atan2(w[1] - e[1], w[0] - e[0])) * 180 / Math.PI; return d > 180 ? 360 - d : d; };
  /* Zeitpunkte des Wurfs, solange die genaue Auswertung noch läuft: Umkehrpunkt ist der kleinste Ellbogenwinkel vor der Meldung */
  function grob(posen, t, arm) {
    let back = t - 200, min = 999;
    for (const p of posen) if (p.t >= t - 450 && p.t <= t) { const w = winkel(p.L, P[arm]); if (w < min) { min = w; back = p.t; } }
    return { aim: back - 450, back, end: t + 80 };
  }
  /* Ablauf der Anzeige: Ausholen zügig, Vorschwung in starker Zeitlupe, am Ende bleibt der ganze Verlauf stehen.
     u läuft von 0 bis 1 über die eingestellte Dauer. */
  const TEIL = [0.25, 0.65, 0.75];
  function zeitpunkt(T, u) {
    const a = Math.max(T.aim - 150, T.back - 900), b = T.end + 40, c = T.end + 250, von = (x, y, v) => x + (y - x) * Math.min(1, Math.max(0, v));
    return u < TEIL[0] ? von(a, T.back, u / TEIL[0]) : u < TEIL[1] ? von(T.back, b, (u - TEIL[0]) / (TEIL[1] - TEIL[0])) : von(b, c, (u - TEIL[1]) / (TEIL[2] - TEIL[1]));
  }

  /* Verfolgt eine Aufnahme: geworfen, von der Abwurfstelle weg (Darts ziehen) und wieder zurück. push() meldet einmal
     { wann: 'ziehen', ids } und danach einmal { wann: 'zurueck', ids }. Ab zwei Würfen, falls einer nicht erkannt wurde. */
  const FORT = 2, FORT_MS = 2000, DA_MS = 400; // Abstand in Rumpflängen, etwa 1 m
  class Runde {
    constructor() { this.leere(); }
    leere() { this.ids = []; this.ort = null; this.fort = this.da = null; this.gegangen = false; }
    static stelle(L) { if (!L || (L[11][2] + L[12][2] + L[23][2] + L[24][2]) / 4 < 0.4) return null; const s = mitte(L[11], L[12]), h = mitte(L[23], L[24]); return { x: h[0], l: Math.hypot(s[0] - h[0], s[1] - h[1]) || 1 }; }
    weit(o) { return !!this.ort && Math.abs(o.x - this.ort.x) > FORT * this.ort.l; }
    wurf(id, t, L) {
      const o = Runde.stelle(L); if (o && this.weit(o) && t - this.t < 60000) return; // Armbewegung an der Scheibe, kein Wurf
      if (this.gegangen) this.leere();
      this.ids = [...this.ids, id].slice(-3); this.ort = o || this.ort; this.t = t; this.fort = this.da = null;
    }
    verwerfe(id) { this.ids = this.ids.filter(x => x !== id); }
    push(t, L) {
      if (!this.ort || this.ids.length < 2) return null;
      const o = Runde.stelle(L);
      if (!o || this.weit(o)) { this.da = null; this.fort ??= t; if (this.gegangen || t - this.fort < FORT_MS) return null; this.gegangen = true; return { wann: 'ziehen', ids: this.ids }; }
      this.da ??= t; if (t - this.da < DA_MS) return null; // kurzes Aufflackern der Erkennung zählt nicht
      this.fort = null; if (!this.gegangen) return null;
      const ids = this.ids; this.leere(); return { wann: 'zurueck', ids };
    }
  }

  /* Zeigt nach einem Wurf die Armbewegung mit Verlauf. Beginnt sofort mit den laufend erkannten Punkten
     und wechselt ohne Neustart auf die genauen, sobald die Auswertung fertig ist. */
  class Verlauf {
    constructor(g, o) { this.g = g; this.o = o; this.posen = []; this.w = null; } // o: { dauer(), sichtbar(), groesse(w, h), ende() }
    get an() { return !!this.w; }
    /* Jede laufende Erkennung merken, 4 Sekunden reichen für einen Wurf */
    merke(t, L) { if (L) this.posen.push({ t, L }); while (this.posen.length && t - this.posen[0].t > 4000) this.posen.shift(); }
    leere() { this.posen = []; this.stop(); }
    /* Kurze Spur beider Hände im laufenden Bild */
    spur(wurfarm, k) {
      const l = this.posen, n = l.length && l[l.length - 1].t;
      for (const [s, f] of [[andere(wurfarm), FARBE.arm], [wurfarm, FARBE.hand]]) weg(this.g, l.filter(p => n - p.t < 700 && p.L[P[s].wr][2] > 0.4).map(p => p.L[P[s].wr]), f, 4 * k, true);
    }
    start(id, bilder, t, arm) {
      this.lauf = null;
      const posen = this.posen.filter(p => p.t > t - 2000 && p.t < t + 900);
      this.zeige({ id, bilder, posen, arm, T: grob(posen, t, arm) });
    }
    /* Genaue Auswertung ist da. Läuft dieser Wurf gerade, nur die Punkte austauschen. */
    genau(id, frames, T, arm) { const w = this.w; if (w && w.id === id) Object.assign(w, { bilder: frames, posen: frames.filter(f => f.L), arm, T }); }
    /* Mehrere Würfe nacheinander. hole(gilt) liefert sie, sobald sie ausgewertet sind. Klick, neuer Wurf oder eine andere Ansicht beenden die ganze Reihe. */
    async reihe(hole) { const lauf = this.lauf = {}, l = await hole(() => this.lauf === lauf); for (const w of l) if (this.lauf !== lauf || !await this.zeige(w)) break; if (this.lauf === lauf) this.lauf = null; }
    /* true, wenn die Anzeige bis zum Ende lief */
    async zeige(w) {
      const s = (w.dauer || this.o.dauer()) * 1000; if (!s || w.posen.length < 5 || w.bilder.length < 5 || !this.o.sichtbar()) return;
      this.stop(true); this.w = w; const t0 = performance.now(); let u = 0;
      try { while (this.w === w && this.o.sichtbar() && (u = (performance.now() - t0) / s) < 1) { await this.bild(w, u); await new Promise(requestAnimationFrame); } } catch { /* Bild nicht lesbar, zurück zum Livebild */ }
      const ganz = this.w === w && u >= 1; if (this.w === w) this.stop(true); return ganz;
    }
    async bild(w, u) {
      const t = zeitpunkt(w.T, u), f = w.bilder.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), g = this.g;
      if (w.f !== f) { const b = await createImageBitmap(f.blob); if (this.w !== w) return b.close(); w.b && w.b.close(); w.b = b; w.f = f; }
      const k = w.b.width / 900, q = P[w.arm]; this.o.groesse(w.b.width, w.b.height, w.text || ''); g.drawImage(w.b, 0, 0);
      const bis = w.posen.filter(p => p.t >= w.T.aim && p.t <= t), jetzt = haltung(w.posen, t);
      // Armhaltungen seit dem Umkehrpunkt als Fächer, höchstens acht, damit das Bild lesbar bleibt
      const schritt = Math.max(1, (w.T.end - w.T.back) / 8);
      g.globalAlpha = 0.35; g.strokeStyle = FARBE.wurf; g.lineWidth = 2.5 * k; g.lineCap = g.lineJoin = 'round';
      for (let x = w.T.back; x <= Math.min(t, w.T.end); x += schritt) { const L = haltung(w.posen, x); if (!L) continue; g.beginPath(); for (const i of [q.sh, q.el, q.wr]) g.lineTo(L[i][0], L[i][1]); g.stroke(); }
      g.globalAlpha = 1;
      if (jetzt) zeichne(g, jetzt, w.arm, k);
      const l = bis.map(p => p.L); if (jetzt && t >= w.T.aim) l.push(jetzt);
      for (const [i, f2, b] of [[q.el, FARBE.ellbogen, 4], [q.wr, FARBE.hand, 5]]) { const z = l.map(L => L[i]); weg(g, z, '#000a', (b + 3) * k); weg(g, z, f2, b * k); }
      g.fillStyle = '#ffffff30'; g.fillRect(0, w.b.height - 5 * k, w.b.width, 5 * k); g.fillStyle = FARBE.wurf; g.fillRect(0, w.b.height - 5 * k, w.b.width * Math.min(1, u), 5 * k);
    }
    /* Ohne Kennung immer, sonst nur, wenn gerade dieser Wurf läuft */
    verwerfe(id) { if (this.w && this.w.id === id) this.stop(); }
    stop(still) { if (!still) this.lauf = null; const w = this.w; if (!w) return; this.w = null; w.b && w.b.close(); w.b = null; if (!still) this.o.ende && this.o.ende(); }
  }
  const api = { zeichne, weg, haltung, grob, zeitpunkt, Runde, Verlauf, FARBE };
  if (typeof module !== 'undefined') module.exports = api; else root.Koerper = api;
})(typeof self !== 'undefined' ? self : this);
