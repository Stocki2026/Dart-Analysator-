/* Fortschritt einer Person über Tage und Wochen. Reine Rechnung ohne Oberfläche.
   Alles entsteht bei jedem Aufruf neu aus den gespeicherten Würfen, nichts wird mitgeschrieben. */
(function (root) {
  'use strict';
  const REG = typeof module !== 'undefined' ? require('./regeln.js') : root.Regeln;
  const MIN = 9;       // Würfe je Punkt, sonst schwankt der Punkt selbst zu stark
  const MIN_TAGE = 5;  // Trainingstage, ab denen ein Trend beurteilt wird
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  const gruppen = (a, key) => { const m = new Map(); for (const x of a) { const k = key(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };

  /* Handy-Zeitlupe und Webcam messen verschieden genau und werden deshalb nie gemischt */
  const klasse = t => t.fps >= 95 ? 'zeitlupe' : 'live';
  const brauchbar = (throws, arm, kl) => throws.filter(t => t.arm === arm && t.q !== 'niedrig' && (!kl || klasse(t) === kl)).sort((a, b) => a.time - b.time);

  /* Messwerte eines Wurfs, ohne die, für die seine Bildrate nicht reicht. Links- wie Rechtshänder-Vorzeichen. */
  function zeile(t, R) {
    const seite = REG.erlaubt(R, ['seite'], t.fps), front = REG.erlaubt(R, ['front'], t.ffps || 0), z = { dart_nr: t.nr, session: t.session, time: t.time };
    for (const k in t.m) if (t.m[k] != null && isFinite(t.m[k]) && (seite.has(k) || front.has(k))) z[k] = t.m[k];
    if (t.hit) { z.treffer_x = t.hit.dx * (t.arm === 'left' ? -1 : 1); z.treffer_y = t.hit.dy; }
    return z;
  }

  /* Schwankung innerhalb der Serien. Unterschiede zwischen Serien (Kamera verschoben) zählen nicht mit. */
  function schwankung(zeilen, id) {
    let q = 0, df = 0, n = 0;
    for (const s of gruppen(zeilen.filter(z => z[id] != null), z => z.session).values()) {
      if (s.length < 3) continue;
      const m = mean(s.map(z => z[id])); q += s.reduce((a, z) => a + (z[id] - m) ** 2, 0); df += s.length - 1; n += s.length;
    }
    return n >= MIN ? { wert: Math.sqrt(q / df), n } : null;
  }
  const treffer = z => z.treffer_x != null && z.treffer_y != null;
  function abstand(zeilen) {
    const h = zeilen.filter(treffer);
    return h.length >= MIN ? { wert: mean(h.map(z => Math.hypot(z.treffer_x, z.treffer_y))) / 10, n: h.length } : null;
  }
  function streuung(zeilen) {
    const x = schwankung(zeilen.filter(treffer), 'treffer_x'), y = schwankung(zeilen.filter(treffer), 'treffer_y');
    return x && y ? { wert: Math.hypot(x.wert, y.wert) / 10, n: x.n } : null;
  }
  // Größen, bei denen die Wiederholbarkeit zählt, und Größen, bei denen weniger Bewegung ruhiger ist
  const GLEICH = ['ellbogen_winkel_umkehr', 'ellbogen_winkel_ende', 'oberarm_winkel_zielen', 'ellbogen_hub_ausholen', 'ellbogen_hub_vorschwung', 'ausholzeit', 'vorschwungzeit', 'hand_tempo', 'hand_richtung', 'ellbogen_seitlich', 'nachschwung_seitlich'];
  const RUHE = ['schulter_bewegung', 'kopf_bewegung'];

  const tagStart = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const wochenStart = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7).getTime(); };
  function kalenderwoche(t) {
    const d = new Date(t), do_ = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7 + 3), j = new Date(do_.getFullYear(), 0, 4);
    return 1 + Math.round(((do_ - j) / 864e5 - 3 + (j.getDay() + 6) % 7) / 7);
  }

  /* Werte je Zeitraum. id: 'abstand', 'streuung', 'bewegung' oder eine Messgröße */
  function reihe(zeilen, id, stufe) {
    const g = [...gruppen(zeilen, z => (stufe === 'woche' ? wochenStart : tagStart)(z.time))].sort((a, b) => a[0] - b[0]);
    if (id === 'bewegung') return bewegung(g);
    const f = id === 'abstand' ? abstand : id === 'streuung' ? streuung : RUHE.includes(id)
      ? z => { const v = z.map(x => x[id]).filter(x => x != null); return v.length >= MIN ? { wert: mean(v), n: v.length } : null; }
      : z => schwankung(z, id);
    return g.map(([t, z]) => { const r = f(z); return { t, n: r ? r.n : z.length, wert: r ? r.wert : null }; });
  }
  /* Gesamtwert: je Messgröße Schwankung geteilt durch die eigene übliche Schwankung, davon die Mitte. 100 = üblich */
  function bewegung(g) {
    const sp = GLEICH.map(id => { const v = g.map(([, z]) => schwankung(z, id)), ok = v.filter(x => x && x.wert > 0).map(x => x.wert); return ok.length > 1 ? { v, ref: median(ok) } : null; }).filter(Boolean);
    return g.map(([t, z], i) => {
      const l = sp.map(s => s.v[i]).map((x, j) => x && x.wert > 0 ? Math.log(x.wert / sp[j].ref) : null).filter(x => x != null);
      return { t, n: z.length, wert: l.length >= 3 ? 100 * Math.exp(median(l)) : null };
    });
  }

  /* Trend über Trainingstage: Mann-Kendall-Test (5 % je Richtung), Größe nach Theil-Sen. Weniger ist bei allen Kurven besser. */
  function trend(zeilen, id) {
    const p = reihe(zeilen, id, 'tag').filter(x => x.wert != null), n = p.length;
    if (n < MIN_TAGE) return { urteil: 'wenig', tage: n, brauchtTage: MIN_TAGE };
    let s = 0; const st = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { s += Math.sign(p[j].wert - p[i].wert); st.push((p[j].wert - p[i].wert) / (p[j].t - p[i].t)); }
    const z = (Math.abs(s) - 1) / Math.sqrt(n * (n - 1) * (2 * n + 5) / 18), k = median(st), b = median(p.map(x => x.wert - k * (x.t - p[0].t)));
    return { urteil: z >= 1.645 ? (s < 0 ? 'besser' : 'schlechter') : 'offen', tage: n, von: b, bis: Math.max(0, b + k * (p[n - 1].t - p[0].t)) };
  }
  const api = { MIN, MIN_TAGE, GLEICH, RUHE, klasse, brauchbar, zeile, reihe, trend, wochenStart, tagStart, kalenderwoche };
  if (typeof module !== 'undefined') module.exports = api; else root.Fortschritt = api;
})(typeof self !== 'undefined' ? self : this);
