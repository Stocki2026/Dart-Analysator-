/* Ganzer Körper im Kamerabild und Wurfverlauf nach jedem Wurf. Zeichnet nur, die Körperpunkte kommen fertig aus der Erkennung.
   Eine Haltung ist {t: Millisekunden, L: [[x, y, sichtbarkeit], ...33]} in Pixeln. */
(function (root) {
  'use strict';
  const FARBE = { koerper: '#eef0ea', wurf: '#dcc9a0', arm: '#5cc48a', hand: '#7fb8e6', ellbogen: '#f0655a' };
  const WURF = ['#7fb8e6', '#ff9a3c', '#e86fd6']; // Bögen der drei Würfe, weit weg von Rot (Ellbogen) und Grün (anderer Arm)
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
  /* Linie, die nach hinten durchsichtig wird */
  function schweif(g, l, farbe, breite) {
    g.strokeStyle = farbe; g.lineWidth = breite; g.lineCap = 'round';
    const n = Math.max(1, Math.ceil(l.length / 20)); // 20 Stufen genügen fürs Auge, jeder Strich einzeln kostet spürbar Zeit
    for (let i = 1; i < l.length; i += n) { const e = Math.min(l.length - 1, i + n - 1); g.globalAlpha = (i + e) / 2 / l.length; g.beginPath(); g.moveTo(l[i - 1][0], l[i - 1][1]); for (let j = i; j <= e; j++) g.lineTo(l[j][0], l[j][1]); g.stroke(); }
    g.globalAlpha = 1;
  }
  /* Haltung zu einem Zeitpunkt, zwischen zwei Erkennungen gemittelt. Über größere Lücken wird nicht geraten. */
  function haltung(l, t) {
    let i = 0; for (let e = l.length; i < e;) { const m = (i + e) >> 1; if (l[m].t < t) i = m + 1; else e = m; }
    const a = l[i - 1], b = l[i]; if (!a || !b) { const n = a || b; return n && Math.abs(n.t - t) < 120 ? n.L : null; }
    if (b.t - a.t > 250) return t - a.t < 120 ? a.L : b.t - t < 120 ? b.L : null;
    const u = (t - a.t) / (b.t - a.t || 1); return a.L.map((p, j) => p.map((x, n) => x + (b.L[j][n] - x) * u));
  }
  /* Lückenlose Bahn eines Arms aus den erkannten Haltungen. An jedem Bild mit guter Erkennung liegt sie genau auf dem erkannten Arm.
     Ausreißer und vertauschte Arme werden aussortiert, dazwischen dreht sich der Arm um Schulter und Ellbogen weiter, so bleibt der Weg der Hand
     auch bei wenigen Bildern ein Bogen. pos(t) liefert { sh, el, wr, ha, sicher } oder null, ha ist die Mitte der Hand. */
  const FINGER = { left: [17, 19, 21], right: [18, 20, 22] }, LUECKE = 400;
  const abst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), med = l => l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : NaN;
  function bahn(posen, arm) {
    const nimm = (L, s) => { const q = P[s]; return { sh: L[q.sh], el: L[q.el], wr: L[q.wr], fi: FINGER[s].map(i => L[i]), v: Math.min(L[q.el][2] / 0.3, L[q.wr][2] / 0.15) }; };
    const alle = posen.filter(p => p.L).map(p => ({ t: p.t, a: nimm(p.L, arm), b: nimm(p.L, andere(arm)) })), gut = alle.filter(x => x.a.v >= 1.5), basis = gut.length > 4 ? gut : alle;
    const lo = med(basis.map(x => abst(x.a.sh, x.a.el))), lu = med(basis.map(x => abst(x.a.el, x.a.wr)));
    if (!(lu > 0 && lo > 0)) return { pos: () => null, punkte: [] };
    const passt = x => x.v >= 1 && abst(x.sh, x.el) < 1.6 * lo && abst(x.el, x.wr) > 0.4 * lu && abst(x.el, x.wr) < 1.6 * lu;
    let l = [], vor = null, vorB = null; // letzte Lage von Wurfarm und anderem Arm
    for (const x of alle) {
      // Mehr als etwa 30 Unterarmlängen je Sekunde schafft keine Hand. Eine Länge Spielraum, weil Bilder über WLAN gestaut ankommen
      const weit = y => vor && x.t - vor.t < 200 ? abst(y.wr, vor.wr) / (lu + 0.03 * lu * (x.t - vor.t)) : 0; let y = passt(x.a) ? x.a : null, tausch = false;
      // Vertauscht sind sie nur, wenn beide an der Stelle des jeweils anderen liegen
      if (y && vor && vorB && x.t - vor.t < 200 && passt(x.b) && abst(x.b.wr, vor.wr) + abst(y.wr, vorB) < 0.5 * (abst(y.wr, vor.wr) + abst(x.b.wr, vorB))) { y = x.b; tausch = true; }
      if (!y || weit(y) > 1) continue;
      const zweiter = tausch ? x.a : x.b; if (passt(zweiter)) vorB = zweiter.wr;
      const fi = y.fi.filter(f => f[2] > 0.2 && abst(f, y.wr) < 0.7 * lu && abst(f, y.wr) > 0.02 * lu), n = fi.length + 1;
      const ha = fi.length ? [0, 1].map(i => (y.wr[i] + fi.reduce((a, f) => a + f[i], 0)) / n) : [0, 1].map(i => y.wr[i] + 0.2 * (y.wr[i] - y.el[i]));
      l.push(vor = { t: x.t, sh: y.sh, el: y.el, wr: y.wr, ha, tausch });
    }
    // Einzelne Zacken: Bild weicht stark ab, die Nachbarn sind sich aber einig
    l = l.filter((x, i) => { const a = l[i - 1], b = l[i + 1]; return !a || !b || b.t - a.t > 150 || abst(a.wr, b.wr) > 0.5 * lu || abst(x.wr, mitte([...a.wr.slice(0, 2), 1], [...b.wr.slice(0, 2), 1])) < 0.5 * lu + abst(a.wr, b.wr); });
    // Zerlegt in Drehungen und Längen, Drehungen ohne Sprung bei 360 Grad
    const teile = l.map(x => { const w = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]); return [x.sh[0], x.sh[1], w(x.sh, x.el), abst(x.sh, x.el), w(x.el, x.wr), abst(x.el, x.wr), w(x.wr, x.ha), abst(x.wr, x.ha)]; });
    for (let i = 1; i < teile.length; i++) for (const k of [2, 4, 6]) teile[i][k] -= 2 * Math.PI * Math.round((teile[i][k] - teile[i - 1][k]) / (2 * Math.PI));
    const takt = med(l.slice(1).map((x, i) => x.t - l[i].t)), zurueck = w => { const el = [w[0] + w[3] * Math.cos(w[2]), w[1] + w[3] * Math.sin(w[2])], wr = [el[0] + w[5] * Math.cos(w[4]), el[1] + w[5] * Math.sin(w[4])]; return { sh: [w[0], w[1]], el, wr, ha: [wr[0] + w[7] * Math.cos(w[6]), wr[1] + w[7] * Math.sin(w[6])] }; };
    const steig = (i, k) => { const a = Math.max(0, i - 1), b = Math.min(l.length - 1, i + 1); if (b - a < 2) return b > a ? (teile[b][k] - teile[a][k]) / (l[b].t - l[a].t) : 0; const u = (teile[i][k] - teile[a][k]) / (l[i].t - l[a].t), v = (teile[b][k] - teile[i][k]) / (l[b].t - l[i].t); return u * v <= 0 ? 0 : 2 * u * v / (u + v); }; // ohne Überschwingen
    const pos = t => {
      let i = 0; for (let e = l.length; i < e;) { const m = (i + e) >> 1; if (l[m].t < t) i = m + 1; else e = m; } // erstes Bild ab t
      if (i < l.length && l[i].t === t) return { ...l[i], sicher: true };
      const a = l[i - 1], b = l[i]; if (!a || !b) { const e = a || b; return e && Math.abs(e.t - t) < 40 ? { ...e, sicher: true } : null; }
      const d = b.t - a.t, u = (t - a.t) / d; if (d > LUECKE) return null;
      const h = [2 * u ** 3 - 3 * u ** 2 + 1, u ** 3 - 2 * u ** 2 + u, -2 * u ** 3 + 3 * u ** 2, u ** 3 - u ** 2];
      return { ...zurueck(teile[i].map((_, k) => h[0] * teile[i - 1][k] + h[1] * d * steig(i - 1, k) + h[2] * teile[i][k] + h[3] * d * steig(i, k))), sicher: d < Math.max(2.6 * takt, 45) };
    };
    return { pos, punkte: l };
  }
  /* Weg von Hand oder Ellbogen zwischen zwei Zeitpunkten. Jeder erkannte Punkt ist dabei, dazwischen mindestens sechs weitere:
     Über WLAN gestaute Bilder liegen oft nur 2 ms auseinander, obwohl die Hand weit gekommen ist. */
  function strecke(b, was, von, bis, schritt = 4) {
    const l = [], z = [von, ...b.punkte.map(p => p.t).filter(t => t > von && t < bis), bis];
    for (let i = 1; i < z.length; i++) { const n = Math.max(6, Math.ceil((z[i] - z[i - 1]) / schritt)); for (let k = 0; k < n; k++) { const p = b.pos(z[i - 1] + (z[i] - z[i - 1]) * k / n); if (p) l.push(p[was]); } }
    const e = b.pos(bis); if (e) l.push(e[was]); return l;
  }
  function linie(g, l, farbe, breite) { if (l.length < 2) return; g.strokeStyle = farbe; g.lineWidth = breite; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(l[0][0], l[0][1]); for (const p of l) g.lineTo(p[0], p[1]); g.stroke(); }
  function verlaufslinien(g, b, von, bis, k, farbe = FARBE.hand) { for (const [was, f, w] of [['el', FARBE.ellbogen, 4], ['ha', farbe, 5]]) { const l = strecke(b, was, von, bis); linie(g, l, '#000a', (w + 3) * k); linie(g, l, f, w * k); } }
  /* Haltung mit dem geprüften Wurfarm aus der Bahn */
  function mitArm(L, p, arm, getauscht) {
    if (!L || !p) return L; const q = P[arm], M = L.slice(), o = P[andere(arm)];
    if (getauscht) { for (const k of ['sh', 'el', 'wr']) M[o[k]] = L[q[k]]; M[FINGER[andere(arm)][1]] = L[FINGER[arm][1]]; }
    const v = p.sicher ? 1 : 0.4; for (const [i, x] of [[q.sh, p.sh], [q.el, p.el], [q.wr, p.wr], [FINGER[arm][1], p.ha]]) M[i] = [x[0], x[1], v]; return M;
  }
  const winkel = p => { const { sh: s, el: e, wr: w } = p, d = Math.abs(Math.atan2(s[1] - e[1], s[0] - e[0]) - Math.atan2(w[1] - e[1], w[0] - e[0])) * 180 / Math.PI; return d > 180 ? 360 - d : d; };
  /* Zeitpunkte des Wurfs ohne Auswertung: Umkehrpunkt ist der kleinste Ellbogenwinkel vor der Meldung, Ende der größte kurz danach */
  function grob(b, t) {
    let back = t - 200, end = t + 80, min = 999, max = 0;
    for (let x = t - 450; x <= t; x += 8) { const p = b.pos(x); if (p && winkel(p) < min) { min = winkel(p); back = x; } }
    for (let x = t; x <= t + 250; x += 8) { const p = b.pos(x); if (p && winkel(p) > max + 1) { max = winkel(p); end = x; } }
    return { aim: back - 450, back, end };
  }
  /* Die ganze Bewegung statt nur des Vorschwungs. Beginn: Hand unten, bevor sie zum Zielen gehoben wird
     (oder erstes Bild der Aufnahme, höchstens 4,5 s vor dem Umkehrpunkt).
     Ende: Hand kommt nach der Streckung zur Ruhe oder der Arm wird wieder angewinkelt, höchstens 600 ms danach. */
  function ganze(b, T) {
    const n = b.punkte; let von = T.aim, bis = T.end + 40; if (!n.length) return { von, bis };
    for (let t = T.back, p, tief = -Infinity; t >= Math.max(n[0].t, T.back - 4500) && (p = b.pos(t)); t -= 10) {
      if (p.wr[1] >= p.el[1]) { if (p.wr[1] < tief + 0.01 * abst(p.el, p.wr)) break; tief = p.wr[1]; } // unter dem Ellbogen: solange es rückwärts noch tiefer geht
      von = Math.min(von, t);
    }
    const e = b.pos(T.end); let max = e ? winkel(e) : 0;
    if (e) for (let t = T.end, p, q; t <= Math.min(T.end + 600, n[n.length - 1].t - 60) && (p = b.pos(t)) && (q = b.pos(t + 60)); t += 10) { max = Math.max(max, winkel(p)); if (winkel(p) < max - 20) break; bis = Math.max(bis, t); if (abst(p.ha, q.ha) < 0.06 * abst(p.el, p.wr)) break; }
    return { von, bis };
  }
  /* Ablauf der Anzeige: Ausholen zügig, Vorschwung in starker Zeitlupe, am Ende bleibt der ganze Verlauf stehen.
     u läuft von 0 bis 1 über die eingestellte Dauer. */
  const TEIL = [0.25, 0.65, 0.75];
  function zeitpunkt(T, u) {
    const a = T.von ?? Math.max(T.aim - 150, T.back - 900), b = T.end + 40, c = Math.max(T.end + 250, T.bis || 0), von = (x, y, v) => x + (y - x) * Math.min(1, Math.max(0, v));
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
      this.ids = [...this.ids, id].slice(-6); this.ort = o || this.ort; this.t = t; this.fort = this.da = null;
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

  /* Die Bögen der Wurfhand bleiben während der drei Würfe im Bild stehen, jeder in seiner Farbe. Sobald der dritte zu sehen ist,
     bleiben sie noch 3 Sekunden. Die Farben gelten auch danach in der Wiederholung. */
  const STEHEN = 3000;
  class Boegen {
    constructor(uhr = () => performance.now()) { this.uhr = uhr; this.l = []; this.farben = new Map(); this.bis = Infinity; }
    leere() { this.l = []; this.bis = Infinity; }
    /* Gleich beim Wurf aufrufen, damit Reihenfolge und Farbe feststehen. erster: Beginn einer neuen Aufnahme */
    platz(id, erster) {
      if (erster || this.l.length > 2) this.leere(); const nr = [0, 1, 2].find(n => !this.l.some(x => x.nr === n)); this.l.push({ id, nr, weg: [] });
      this.farben.set(id, WURF[nr]); if (this.farben.size > 60) this.farben.delete(this.farben.keys().next().value);
    }
    get voll() { return this.l.length > 2; }
    /* Ändert sich, sobald die Bögen anders aussehen */
    get stand() { return this.uhr() > this.bis ? '' : this.l.map(x => x.id + x.weg.length + '/' + (x.fassung || 0)).join(); }
    /* Weg eintragen oder durch den genaueren ersetzen. breite: Bildbreite, zu der die Punkte gehören */
    setze(id, b, T, breite) {
      const x = this.l.find(q => q.id === id); if (!x) return; const G = ganze(b, T), weg = strecke(b, 'ha', G.von, G.bis); if ( weg.length < 2) return;
      Object.assign(x, { weg, breite, fassung: (x.fassung || 0) + 1 }); if (this.voll && this.bis === Infinity) this.bis = this.uhr() + STEHEN;
    }
    verwerfe(id) { this.l = this.l.filter(x => x.id !== id); if (!this.voll) this.bis = Infinity; }
    farbe(id) { return this.farben.get(id); }
    /* Die Bögen ändern sich nur mit einem neuen Wurf. Dazwischen liegt eine fertige Folie auf dem Bild. */
    zeichne(g, w, h, ohne) {
      if (this.uhr() > this.bis) this.leere();
      const da = this.l.filter(x => x.weg.length); if (!da.length) return; if (typeof OffscreenCanvas === 'undefined') return this.male(g, w, h, ohne, da);
      const f = this.folie, neu = !f || f.w !== w || f.h !== h || f.ohne !== ohne || f.wege.length !== da.length || da.some((x, i) => f.wege[i] !== x.weg);
      if (neu) { const c = f && f.w === w && f.h === h ? f.c : new OffscreenCanvas(w, h), q = c.getContext('2d'); q.clearRect(0, 0, w, h); this.male(q, w, h, ohne, da); this.folie = { c, w, h, ohne, wege: da.map(x => x.weg) }; }
      g.drawImage(this.folie.c, 0, 0);
    }
    male(g, w, h, ohne, da) {
      const k = w / 900;
      // Ältere breiter: Bei fast gleichen Würfen bleiben alle Farben als Streifen sichtbar
      const lin = da.map((x, i) => { const m = w / (x.breite || w); return x.id !== ohne && [m === 1 ? x.weg : x.weg.map(p => [p[0] * m, p[1] * m]), WURF[x.nr], (3.5 + 4 * (da.length - 1 - i)) * k]; }).filter(Boolean);
      for (const [l, , d] of lin) linie(g, l, '#000a', d + 3 * k); for (const [l, f, d] of lin) linie(g, l, f, d);
      g.font = `600 ${18 * k}px "Segoe UI",system-ui,sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left';
      [...da].sort((a, b) => a.nr - b.nr).forEach((x, i) => { const y = h - (24 + 24 * (da.length - 1 - i)) * k; linie(g, [[14 * k, y], [34 * k, y]], WURF[x.nr], 5 * k); g.lineWidth = 3 * k; g.strokeStyle = '#000a'; g.strokeText('Wurf ' + (x.nr + 1), 42 * k, y); g.fillStyle = '#fff'; g.fillText('Wurf ' + (x.nr + 1), 42 * k, y); });
    }
  }

  /* Zeigt nach einem Wurf die Armbewegung mit Verlauf. Beginnt sofort mit den laufend erkannten Punkten
     und wechselt ohne Neustart auf die genauen, sobald die Auswertung fertig ist. */
  class Verlauf {
    constructor(g, o) { this.g = g; this.o = o; this.posen = []; this.w = null; } // o: { dauer(), sichtbar(), groesse(w, h), boegen, ende() }
    get an() { return !!this.w; }
    /* Jede laufende Erkennung merken, 4 Sekunden reichen für einen Wurf */
    merke(t, L) { if (L) this.posen.push({ t, L }); while (this.posen.length && t - this.posen[0].t > 4000) this.posen.shift(); }
    leere() { this.posen = []; this.stop(); }
    /* Kurze Spur beider Hände im laufenden Bild */
    spur(wurfarm, k) {
      const l = this.posen; if (!l.length) return; const n = l[l.length - 1].t, nah = l.filter(p => n - p.t < 900);
      for (const [s, f] of [[andere(wurfarm), FARBE.arm], [wurfarm, FARBE.hand]]) schweif(this.g, strecke(bahn(nah, s), 'ha', n - 700, n, 8), f, 4 * k);
    }
    /* Anzeige direkt nach dem Wurf. fein: genaue Haltungen der Auswertung. Kommen sie nicht rechtzeitig, zählen die laufend erkannten. */
    start(id, bilder, t, arm, fein) {
      this.lauf = null; const posen = fein || this.posen.filter(p => p.t > t - 2000 && p.t < t + 900);
      return this.zeige({ id, bilder: fein || bilder, posen, arm, T: grob(bahn(posen, arm), t) });
    }
    /* Genaue Auswertung ist da. Läuft dieser Wurf gerade, Punkte austauschen, den Ablauf nur ganz am Anfang, damit nichts springt. */
    genau(id, frames, T, arm) { const w = this.w; if (w && w.id === id) Object.assign(w, { bilder: frames, posen: frames.filter(f => f.L), arm, bahn: null }, w.u < 0.05 ? { T } : {}); }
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
      // Alles gehört zum gezeigten Bild, nicht zur stufenlosen Zeit dazwischen. Sonst läge der Arm neben dem Arm im Bild.
      const b = w.bahn ||= bahn(w.posen, w.arm); if (w.T.von == null) w.T = { ...w.T, ...ganze(b, w.T) };
      const soll = zeitpunkt(w.T, u), f = w.bilder.reduce((a, b) => Math.abs(b.t - soll) < Math.abs(a.t - soll) ? b : a), g = this.g, t = f.t; w.u = u;
      const balken = () => { g.fillStyle = FARBE.wurf; g.fillRect(0, w.b.height - 5 * w.b.width / 900, w.b.width * Math.min(1, u), 5 * w.b.width / 900); };
      if (w.fertig && w.fertig.f === f && w.fertig.b === b && w.fertig.l === (this.o.boegen && this.o.boegen.stand)) return balken(); // gleiches Bild, nur der Balken wächst
      if (w.f !== f) { const b = await createImageBitmap(f.blob); if (this.w !== w) return b.close(); w.b && w.b.close(); w.b = b; w.f = f; }
      const k = w.b.width / 900, jetzt = b.pos(t); this.o.groesse(w.b.width, w.b.height, w.text || ''); g.drawImage(w.b, 0, 0); const bg = this.o.boegen; bg && bg.zeichne(g, w.b.width, w.b.height, w.id);
      // Armhaltungen seit dem Umkehrpunkt als Fächer, höchstens acht, damit das Bild lesbar bleibt
      const schritt = Math.max(1, (w.T.end - w.T.back) / 8);
      g.globalAlpha = 0.35; g.strokeStyle = FARBE.wurf; g.lineWidth = 2.5 * k; g.lineCap = g.lineJoin = 'round';
      for (let x = w.T.back; x <= Math.min(t, w.T.end); x += schritt) { const p = b.pos(x); if (!p) continue; g.beginPath(); for (const i of [p.sh, p.el, p.wr]) g.lineTo(i[0], i[1]); g.stroke(); }
      g.globalAlpha = 1;
      const L = haltung(w.posen, t); if (L) zeichne(g, mitArm(L, jetzt, w.arm, jetzt && jetzt.tausch), w.arm, k);
      verlaufslinien(g, b, w.T.von, Math.min(t, w.T.bis), k, bg && bg.farbe(w.id));
      g.fillStyle = '#ffffff30'; g.fillRect(0, w.b.height - 5 * k, w.b.width, 5 * k); balken(); w.fertig = { f, b, l: bg && bg.stand };
    }
    /* Ohne Kennung immer, sonst nur, wenn gerade dieser Wurf läuft */
    verwerfe(id) { if (this.w && this.w.id === id) this.stop(); }
    stop(still) { if (!still) this.lauf = null; const w = this.w; if (!w) return; this.w = null; w.b && w.b.close(); w.b = null; if (!still) this.o.ende && this.o.ende(); }
  }
  const api = { zeichne, haltung, bahn, strecke, verlaufslinien, mitArm, grob, ganze, zeitpunkt, Runde, Boegen, Verlauf, FARBE, WURF };
  if (typeof module !== 'undefined') module.exports = api; else root.Koerper = api;
})(typeof self !== 'undefined' ? self : this);
