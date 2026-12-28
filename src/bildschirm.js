/* Liest neue Treffer von einer Dartscheibe ab, die auf einem Bildschirm gezeichnet ist (Kamera auf den Bildschirm oder Freigabe).
   Reine Rechnung, ohne Oberfläche. Das Bild wird über die bekannte Lage der Scheibe entzerrt: 1 Bildpunkt = 1 mm auf der Scheibe.
   Flimmern und Moiré mittelt ein Fenster aus mehreren Bildern weg, langsame Helligkeitswechsel und Spiegelungen ein großflächiger Abzug. */
(function (root) {
  'use strict';
  const N = 400, M = N / 2, FENSTER = 4, NUM = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const INNEN = (() => { const a = new Uint8Array(N * N); for (let i = 0; i < a.length; i++) a[i] = Math.hypot(i % N - M + 0.5, M - 0.5 - (i / N | 0)) < 192 ? 1 : 0; return a; })();
  const FLAECHE = INNEN.reduce((a, b) => a + b, 0);
  const feld = (x, y) => { const r = Math.hypot(x, y); if (r < 15.9) return r < 6.35 ? 'B' : 'b'; if (r > 170) return 'x'; const n = NUM[Math.floor(((Math.atan2(x, y) * 180 / Math.PI + 369) % 360) / 18)]; return (r > 162 ? 'D' : r > 107 ? 'S' : r > 99 ? 'T' : 's') + n; };
  function kasten(a, r) { // gleitender Mittelwert in beide Richtungen, nur innerhalb der Scheibe
    const lauf = (q, s1, s2) => { const o = new Float32Array(N * N); for (let i = 0; i < N; i++) { let s = 0; for (let k = -r; k < N; k++) { if (k + r < N) s += q[i * s1 + (k + r) * s2]; if (k - r - 1 >= 0) s -= q[i * s1 + (k - r - 1) * s2]; if (k >= 0) o[i * s1 + k * s2] = s; } } return o; };
    return lauf(lauf(a, N, 1), 1, N);
  }
  const GEWICHT = kasten(Float32Array.from(INNEN), 28);

  class Bildleser {
    constructor(lage) {
      this.L = lage; this.neuStart();
      const p = this.punkte = new Int32Array(N * N * 4); // vier Abtastpunkte je mm² gegen Moiré
      for (let i = 0; i < N * N; i++) for (let k = 0; k < 4; k++) { const [x, y] = lage.toImg(i % N - M + 0.25 + (k & 1) / 2, M - (i / N | 0) - 0.25 - (k >> 1) / 2), X = Math.round(x), Y = Math.round(y); p[i * 4 + k] = INNEN[i] && X >= 0 && Y >= 0 && X < lage.w && Y < lage.h ? (Y * lage.w + X) * 4 : -1; }
    }
    neuStart() { this.puffer = []; this.ref = this.leer = null; this.marken = []; this.seit = null; this.fremd = 0; }
    entzerren(d) {
      const o = new Float32Array(N * N * 3), p = this.punkte;
      for (let i = 0; i < N * N; i++) { let n = 0, r = 0, g = 0, b = 0; for (let k = 0; k < 4; k++) { const j = p[i * 4 + k]; if (j >= 0) { r += d[j]; g += d[j + 1]; b += d[j + 2]; n++; } } if (n) { o[i * 3] = r / n; o[i * 3 + 1] = g / n; o[i * 3 + 2] = b / n; } }
      return o;
    }
    /* Unterschied zweier entzerrter Bilder ohne großflächige Anteile */
    diff(a, b) {
      const D = new Float32Array(N * N);
      for (let c = 0; c < 3; c++) {
        const roh = new Float32Array(N * N), e = new Float32Array(N * N); let stark = 0;
        for (let i = 0; i < e.length; i++) if (INNEN[i]) { roh[i] = b[i * 3 + c] - a[i * 3 + c]; e[i] = Math.max(-60, Math.min(60, roh[i])); }
        let g = kasten(e, 28), w = GEWICHT;
        // Zweiter Durchgang ohne die deutlich geänderten Stellen, sonst bekommen große Änderungen einen Hof
        const frei = Float32Array.from(INNEN); for (let i = 0; i < e.length; i++) if (INNEN[i] && Math.abs(roh[i] - g[i] / w[i]) > 45) { frei[i] = 0; e[i] = 0; stark++; }
        if (stark > 60) { const g2 = kasten(e, 28), w2 = kasten(frei, 28); for (let i = 0; i < e.length; i++) if (w2[i] < 150) { g2[i] = 0; w2[i] = 1; } g = g2; w = w2; }
        for (let i = 0; i < e.length; i++) if (INNEN[i]) { const v = Math.abs(roh[i] - g[i] / w[i]); if (v > D[i]) D[i] = v; }
      }
      const s = new Float32Array(N * N); for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; if (INNEN[i]) s[i] = (4 * D[i] + 2 * (D[i - 1] + D[i + 1] + D[i - N] + D[i + N]) + D[i - N - 1] + D[i - N + 1] + D[i + N - 1] + D[i + N + 1]) / 16; }
      return s;
    }
    static rauschen(D) { const h = new Uint32Array(512); let n = 0; for (let i = 0; i < D.length; i += 3) if (INNEN[i]) { h[Math.min(511, D[i] * 2 | 0)]++; n++; } let s = 0, k = 0; while (k < 511 && (s += h[k]) < n * 0.5) k++; return k / 2; }
    static flecken(D, T) {
      const L = new Uint8Array(N * N), out = [];
      for (let i = 0; i < D.length; i++) {
        if (L[i] || D[i] <= T) continue; const c = { n: 0, x0: N, x1: 0, y0: N, y1: 0, px: [] }, st = [i]; L[i] = 1;
        while (st.length) { const j = st.pop(), x = j % N, y = j / N | 0; c.n++; c.px.push(j); c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const X = x + a, Y = y + b, k = Y * N + X; if (X >= 0 && Y >= 0 && X < N && Y < N && !L[k] && D[k] > T) { L[k] = 1; st.push(k); } } }
        out.push(c);
      }
      return out;
    }
    /* Ein Bild (RGBA). Antwort: null oder {neu: [{x, y, sicher}], seit} bzw. {geleert: true} bzw. {fremd: true} */
    push(t, d) {
      this.puffer.push(this.entzerren(d)); if (this.puffer.length > 2 * FENSTER) this.puffer.shift(); if (this.puffer.length < 2 * FENSTER) return null;
      const mit = (a, b) => { const o = new Float32Array(N * N * 3), n = b - a; for (let k = a; k < b; k++) { const q = this.puffer[k]; for (let i = 0; i < o.length; i++) o[i] += q[i]; } for (let i = 0; i < o.length; i++) o[i] /= n; return o; };
      const alt = mit(0, FENSTER), jetzt = mit(FENSTER, 2 * FENSTER);
      if (!this.ref) { this.ref = this.leer = jetzt; return null; }
      const D = this.diff(this.ref, jetzt), T2 = Math.max(16, 4.5 * Bildleser.rauschen(D) + 5), F = Bildleser.flecken(D, T2).filter(c => c.n > 10);
      if (!F.length) { this.seit = null; this.fremd = 0; for (let i = 0; i < this.ref.length; i++) this.ref[i] += 0.1 * (jetzt[i] - this.ref[i]); return null; }
      this.seit ??= t; const zwischen = this.diff(alt, jetzt), T = Math.max(16, 4.5 * Bildleser.rauschen(zwischen) + 5);
      if (Bildleser.flecken(zwischen, T).some(c => c.n > 10)) return null; // noch in Bewegung
      const summe = F.reduce((s, c) => s + c.n, 0);
      if (summe > 0.3 * FLAECHE || F.length > 8) { if (!this.fremd) this.fremd = t; return t - this.fremd > 4000 ? { fremd: true } : null; } // Einblendung, Zoom oder verrückte Kamera: abwarten, bis die Scheibe wieder da ist
      this.fremd = 0; const seit = this.seit; this.seit = null; this.ref = jetzt;
      const E = this.diff(this.leer, jetzt), T3 = Math.max(16, 4.5 * Bildleser.rauschen(E) + 5), neu = []; let da = 0;
      this.marken = this.marken.filter(m => { let k = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (E[(Math.round(M - m.y) + b) * N + Math.round(m.x + M) + a] > T3) k++; return k >= 8; });
      for (const c of F) {
        const still = c.px.filter(j => E[j] > T3).length; if (still < 0.4 * c.n) continue; // verschwundene Markierung
        da++; let sx = 0, sy = 0; for (const j of c.px) { sx += j % N; sy += j / N | 0; }
        const b = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, x = sx / c.n - M + 0.5, y = M - 0.5 - sy / c.n;
        if (this.marken.some(m => Math.hypot(m.x - x, m.y - y) < Math.max(4, 0.35 * Math.min(b, h)))) continue; // ältere Markierung hat nur die Farbe gewechselt
        if (b < 42 && h < 42 && Math.max(b, h) < 2.2 * Math.min(b, h) && c.n < 1100) { neu.push({ x: (c.x0 + c.x1 + 1) / 2 - M, y: M - (c.y0 + c.y1 + 1) / 2, sicher: true, n: c.n }); continue; }
        // Kein Punkt, sondern ein aufleuchtendes Feld: dann ist nur das Feld bekannt
        const z = {}; for (const j of c.px) { const f = feld(j % N - M + 0.5, M - 0.5 - (j / N | 0)); z[f] = (z[f] || 0) + 1; } const [f, k] = Object.entries(z).sort((p, q) => q[1] - p[1])[0];
        if (k > 0.7 * c.n && f !== 'x') neu.push({ x, y, sicher: false, n: c.n });
      }
      if (!da) { if (!Bildleser.flecken(E, T3).some(c => c.n > 10)) { this.leer = jetzt; this.marken = []; } return { geleert: true }; }
      neu.sort((p, q) => q.sicher - p.sicher || q.n - p.n); const punkte = neu.some(p => p.sicher) ? neu.filter(p => p.sicher) : neu.slice(0, 1);
      this.marken.push(...punkte.filter(p => p.sicher)); return punkte.length ? { neu: punkte.map(({ x, y, sicher }) => ({ x, y, sicher: sicher && punkte.length === 1 })), seit } : null;
    }
  }
  const api = { Bildleser, N };
  if (typeof module !== 'undefined') module.exports = api; else root.Bildschirm = api;
})(typeof self !== 'undefined' ? self : this);
