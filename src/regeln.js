/* Serien-Auswertung nach wurfregeln.json. Entspricht der Referenz auswertung.py aus der Wurftechnik-Recherche. */
(function (root) {
  'use strict';
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  const vals = (w, m) => w.map(x => x[m]).filter(v => v != null && isFinite(v));
  const cmp = { '>': (a, b) => a > b, '<': (a, b) => a < b, '>=': (a, b) => a >= b };

  // 5 % Spielraum, weil eine Kamera mit 30 Bildern/s oft 29,97 meldet
  const erlaubt = (R, ansichten, fps) => new Set(R.messgroessen.filter(m => ansichten.includes(m.ansicht) && fps * 1.05 >= m.min_fps).map(m => m.id));

  function referenz(wuerfe, E) {
    const mit = wuerfe.slice(-E.referenz_aus_letzten).filter(w => w.treffer_x != null && w.treffer_y != null);
    const n = Math.min(E.referenz_beste, mit.length >> 1);
    if (n < E.referenz_minimum) return null;
    return [...mit].sort((a, b) => a.treffer_x ** 2 + a.treffer_y ** 2 - b.treffer_x ** 2 - b.treffer_y ** 2).slice(0, n);
  }
  function z(x, ref, m) {
    const r = vals(ref, m);
    if (r.length < 5) return null;
    return (x - mean(r)) / Math.max(sd(r), 0.02 * Math.abs(mean(r)), 1e-6);
  }
  function kennzahl(b, wurf, serie, ref) {
    const m = b.messgroesse;
    switch (b.art) {
      case 'wert': return wurf[m] ?? null;
      case 'z': case 'abs_z': {
        if (wurf[m] == null) return null;
        const q = z(wurf[m], ref, m);
        return q == null ? null : b.art === 'abs_z' ? Math.abs(q) : q;
      }
      case 'streuung': {
        const a = vals(serie, m), r = vals(ref, m);
        return a.length < 5 || r.length < 5 || !sd(r) ? null : sd(a) / sd(r);
      }
      case 'dritter_minus_erste': {
        const d3 = vals(serie.filter(w => w.dart_nr === 3), m), d12 = vals(serie.filter(w => w.dart_nr === 1 || w.dart_nr === 2), m);
        return d3.length >= 3 && d12.length >= 3 ? median(d3) - median(d12) : null;
      }
      case 'versatz_groesser_streuung': {
        const xs = vals(serie, 'treffer_x'), ys = vals(serie, 'treffer_y');
        if (xs.length < 9 || ys.length < 9) return null;
        return Math.hypot(mean(xs), mean(ys)) / Math.max(Math.sqrt((sd(xs) ** 2 + sd(ys) ** 2) / 2), 1);
      }
    }
    return null; // unbekannte Bedingung: Regel entfällt
  }
  const erfuellt = (r, w, serie, ref) => r.bedingungen.every(b => { const k = kennzahl(b, w, serie, ref); return k != null && cmp[b.op](k, b.wert); });
  function raenge(v) {
    const o = v.map((_, i) => i).sort((a, b) => v[a] - v[b]), r = [];
    for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && v[o[j + 1]] === v[o[i]]) j++; for (let k = i; k <= j; k++) r[o[k]] = (i + j) / 2; i = j + 1; }
    return r;
  }
  function spearman(a, b) {
    const x = raenge(a), y = raenge(b), mx = mean(x), my = mean(y); let n = 0, p = 0, q = 0;
    x.forEach((v, i) => { n += (v - mx) * (y[i] - my); p += (v - mx) ** 2; q += (y[i] - my) ** 2; });
    return p && q ? n / Math.sqrt(p * q) : 0;
  }
  function zusammenhang(regel, wuerfe, E) {
    let best = null;
    for (const t of regel.erwarteter_treffer) {
      const ax = 'treffer_' + t.achse, P = wuerfe.filter(w => w[t.messgroesse] != null && w[ax] != null);
      if (P.length < E.ursache_min_wuerfe) continue;
      const r = spearman(P.map(w => w[t.messgroesse]), P.map(w => w[ax])) * t.vorzeichen;
      best = best == null ? r : Math.max(best, r);
    }
    return best;
  }
  function analysiere(R, serie, historie, ansichten, fps) {
    const E = R.einstellungen, mitTreffer = [...historie, ...serie].filter(w => w.treffer_x != null).length;
    const stand = { serie: serie.length, brauchtSerie: E.min_serie, treffer: mitTreffer, brauchtTreffer: 2 * E.referenz_minimum, brauchtUrsache: E.ursache_min_wuerfe };
    if (serie.length < E.min_serie) return { grund: 'serie', stand, befunde: [] };
    const alle = [...historie, ...serie], ref = referenz(alle, E);
    if (!ref) return { grund: 'treffer', stand, befunde: [] };
    const ok = erlaubt(R, ansichten, fps); ok.add('treffer');
    const befunde = [];
    for (const regel of R.regeln) {
      if (regel.bedingungen.some(b => !ok.has(b.messgroesse))) continue;
      let anteil = 1;
      if (regel.ebene === 'wurf') {
        const n = serie.filter(w => erfuellt(regel, w, serie, ref)).length;
        anteil = n / serie.length;
        if (anteil < 0.2 || n < 2) continue;
      } else if (!erfuellt(regel, {}, serie, ref)) continue;
      const r = zusammenhang(regel, alle, E);
      befunde.push({ regel, anteil, zusammenhang: r, status: r != null && r >= E.ursache_min_korrelation ? 'ursache' : 'auffaellig' });
    }
    befunde.sort((a, b) => (a.status !== 'ursache') - (b.status !== 'ursache') || a.regel.prioritaet - b.regel.prioritaet || b.anteil - a.anteil);
    return { grund: null, stand, befunde, ref };
  }
  const api = { analysiere, erlaubt, referenz, spearman, erfuellt, zusammenhang };
  if (typeof module !== 'undefined') module.exports = api; else root.Regeln = api;
})(typeof self !== 'undefined' ? self : this);
