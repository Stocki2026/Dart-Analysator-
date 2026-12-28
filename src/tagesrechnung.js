/* Tagesanalyse einer Person: ein Tag, ein Tipp. Reine Rechnung ohne Oberfläche. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined';
  const F = node ? require('./fortschritt.js') : root.Fortschritt, T = node ? require('./training.js') : root.Training;

  /* Tage mit Würfen, neuester zuerst */
  const tage = throws => [...new Set(throws.map(t => F.tagStart(t.time)))].sort((a, b) => b - a);

  /* Webcam und Zeitlupe messen verschieden genau: Es zählt die Aufnahmeart, mit der an dem Tag mehr geworfen wurde.
     Verglichen wird mit allem bis zum Ende dieses Tages, damit ein alter Tag sein Ergebnis behält. */
  function analyse(R, throws, tag, arm, checks) {
    const alle = throws.filter(t => F.tagStart(t.time) === tag), min = R.einstellungen.min_serie, hits = alle.filter(t => t.hit);
    const gut = F.brauchbar(alle, arm), zl = gut.filter(t => F.klasse(t) === 'zeitlupe').length, kl = zl > gut.length - zl ? 'zeitlupe' : 'live', w = gut.filter(t => F.klasse(t) === kl);
    const aus = { tag, wuerfe: alle.length, treffer: hits.length, abstand: hits.length ? hits.reduce((s, t) => s + Math.hypot(t.hit.dx, t.hit.dy), 0) / hits.length / 10 : null, n: w.length, braucht: min };
    if (w.length < min) return { ...aus, grund: 'wuerfe', tipp: null, weitere: [] };
    const bis = F.brauchbar(throws, arm, kl).filter(t => F.tagStart(t.time) <= tag), b = T.bewerte(R, w, bis, checks);
    return { ...aus, grund: null, vorlaeufig: b.vorlaeufig, tipp: b.liste[0] || null, weitere: b.liste.slice(1) };
  }
  const api = { tage, analyse };
  if (node) module.exports = api; else root.Tagesrechnung = api;
})(typeof self !== 'undefined' ? self : this);
