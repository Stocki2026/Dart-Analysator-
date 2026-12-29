/* Lernt je Person und Kameraaufbau aus Korrekturen, welche gemeldeten Bewegungen echte Würfe sind. Alles bleibt auf diesem Rechner.
   Die feste Regel (Analysis.keinWurf) gilt weiter. Das Gelernte ändert ihr Urteil nur, wenn eine Bewegung mehreren ausdrücklich korrigierten
   deutlich ähnlicher ist als allen bestätigten Würfen. Im Zweifel bleibt es beim festen Urteil. */
(function (root) {
  'use strict';
  const A = typeof module !== 'undefined' ? require('./analysis.js') : root.Analysis, { median, jointAngle } = A;
  const MIN_WUERFE = 15, MIN_KORREKTUR = 3, RADIUS = 1.1, STUFEN = [1.25, 1.6, 2.1, 2.8];

  /* Beschreibt eine gemeldete Bewegung mit 15 Zahlen, jede geteilt durch die übliche Schwankung von Wurf zu Wurf. null, wenn zu wenig zu sehen war. */
  function merkmale(frames, { arm, trigger: T }) {
    const k = A.ARM[arm], l = frames.filter(f => f.L && f.L[k.wr][2] > 0.3 && f.L[k.el][2] > 0.4 && f.L[k.sh][2] > 0.4); if (l.length < 12) return null;
    const m3 = f => { const r = l.map(f); return r.map((x, i) => median([r[Math.max(0, i - 1)], x, r[Math.min(r.length - 1, i + 1)]])); };
    const a = m3(f => jointAngle(f.L[k.sh], f.L[k.el], f.L[k.wr])), t = l.map(f => f.t), hebung = m3(f => Math.atan2(f.L[k.sh][1] - f.L[k.el][1], Math.abs(f.L[k.el][0] - f.L[k.sh][0])) * 180 / Math.PI);
    let lo = -1; for (let i = 0; i < l.length; i++) if (t[i] >= T - 700 && t[i] <= T && (lo < 0 || a[i] <= a[lo] + 2)) lo = i;
    if (lo < 0) return null;
    let hi = lo; for (let i = lo; i < l.length && t[i] <= T + 300; i++) if (a[i] > a[hi]) hi = i;
    const hub = a[hi] - a[lo]; if (hub < 25) return null;
    const wann = q => { const z = a[lo] + q * hub; for (let i = lo + 1; i <= hi; i++) if (a[i] >= z) return t[i - 1] + (t[i] - t[i - 1]) * Math.max(0, Math.min(1, (z - a[i - 1]) / (a[i] - a[i - 1] || 1))); return t[hi]; };
    let ende = l.length - 1; for (let i = hi; i < l.length; i++) if (a[i] < a[lo] + 0.6 * hub) { ende = i; break; }
    let n = 0, unten = false; for (let i = 1; i < l.length; i++) { if (Math.max(a[i], a[i - 1]) < a[lo] + 0.35 * hub) unten = true; else if (unten && Math.min(a[i], a[i - 1]) > a[lo] + 0.7 * hub) { unten = false; n++; } }
    const vor = l.map((_, i) => i).filter(i => t[i] > t[lo] - 1000 && t[i] < t[lo] - 250), v = vor.length > 3 ? vor : [lo], q = (r, g) => median(v.map(i => r[i])) / g;
    const nah = l.filter((_, i) => i >= Math.min(lo, v[0]) && i <= hi), P = (n, i) => median(nah.map(f => f.L[n][i])), w = l[0].w || 1280, h = l[0].h || 720;
    const laenge = median(nah.map(f => Math.hypot(f.L[k.sh][0] - f.L[k.el][0], f.L[k.sh][1] - f.L[k.el][1]) + Math.hypot(f.L[k.wr][0] - f.L[k.el][0], f.L[k.wr][1] - f.L[k.el][1]))) || 1;
    const mw = median(v.map(i => a[i]));
    const x = [a[lo] / 10, a[hi] / 10, Math.log(Math.max(15, wann(0.8) - wann(0.2))) / 0.3, hebung[lo] / 10, hebung[hi] / 10, (l[hi].L[k.wr][0] - l[lo].L[k.wr][0]) / laenge / 0.15,
      Math.min(700, t[ende] - t[hi]) / 200, Math.min(4, n) / 0.8, q(a, 13), q(hebung, 13), Math.min(40, median(v.map(i => Math.abs(a[i] - mw)))) / 6,
      P(k.sh, 0) / w / 0.05, P(k.sh, 1) / h / 0.05, Math.log(laenge / h) / 0.15, l[hi].L[k.wr][0] > l[lo].L[k.wr][0] ? 3 : 0];
    return x.every(isFinite) ? x.map(z => +z.toFixed(2)) : null;
  }
  /* Mittlerer Unterschied zweier Bewegungen. 1 entspricht der üblichen Schwankung, ein einzelner falscher Wert zählt höchstens dreifach. */
  const abstand = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.min(9, (a[i] - b[i]) ** 2); return Math.sqrt(s / a.length); };

  /* Beispiel: {id, p Person, k Aufbau, x Merkmale, y 1 Wurf oder 0 keiner, s 2 ausdrücklich bestätigt oder 1 nur nicht korrigiert, b 1 feste Regel sagte kein Wurf, g 1 vom Gelernten zu Unrecht aussortiert} */
  const naechste = (l, x, n) => l.length < n ? Infinity : l.map(q => abstand(q.x, x)).sort((a, b) => a - b)[n - 1];
  class Lerner {
    constructor(l) {
      this.wurf = l.filter(q => q.y); this.kein = l.filter(q => !q.y && q.s > 1); this.gerettet = this.wurf.filter(q => q.b && q.s > 1); this.nicht = l.filter(q => !q.y);
      this.stufe = this.eiche();
    }
    /* Verhältnis: Abstand zum nächsten echten Wurf geteilt durch den zum drittnächsten markierten Fehlwurf. 0, wenn keine drei nah genug sind. */
    verhaeltnis(x, ohne) {
      const d = naechste(this.kein, x, MIN_KORREKTUR); if (d > RADIUS) return 0;
      let w = Infinity; for (const q of this.wurf) if (q !== ohne) w = Math.min(w, abstand(q.x, x));
      return w / Math.max(d, 0.05);
    }
    /* Gegenprobe an den eigenen Würfen: So vorsichtig einstellen, dass keiner davon verloren ginge. Geht das nicht, wird nichts aussortiert.
       Jeder Einspruch gegen das Gelernte macht dauerhaft eine Stufe vorsichtiger. */
    eiche() {
      if (this.wurf.length < MIN_WUERFE || this.kein.length < MIN_KORREKTUR) return -1;
      const v = this.wurf.map(q => [this.verhaeltnis(q.x, q), q.s]);
      for (let s = this.wurf.filter(q => q.g).length; s < STUFEN.length; s++) {
        const weg = v.filter(q => q[0] > STUFEN[s]);
        if (!weg.some(q => q[1] > 1) && weg.length <= 0.02 * v.length) return s;
      }
      return -1;
    }
    get aktiv() { return this.stufe >= 0; }
    /* fest: Urteil der festen Regel, null oder Grund. Liefert dasselbe in derselben Form. */
    urteil(x, fest) {
      if (!x) return fest;
      if (!fest) return this.aktiv && this.verhaeltnis(x) > STUFEN[this.stufe] ? 'gelernt' : null;
      const d = naechste(this.gerettet, x, MIN_KORREKTUR); return d < RADIUS && this.nicht.every(q => abstand(q.x, x) > 1.25 * d) ? null : fest;
    }
  }
  /* Höchstzahl je Person und Aufbau. Ausdrücklich Bestätigtes bleibt länger als nur nicht Korrigiertes. */
  function kuerze(l) {
    const n = {}, max = { 11: 80, 12: 120, 1: 60, 2: 120 };
    return [...l].reverse().filter(q => { const a = q.p + q.k + q.y + q.s; return (n[a] = (n[a] || 0) + 1) <= max[(q.y ? 10 : 0) + q.s]; }).reverse();
  }
  const api = { merkmale, abstand, Lerner, kuerze, MIN_WUERFE, MIN_KORREKTUR };
  if (typeof module !== 'undefined') module.exports = api; else root.Lernkern = api;
})(typeof self !== 'undefined' ? self : this);
