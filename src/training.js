/* Trainingsplan aus den häufigsten Fehlern einer Person. Reine Rechnung ohne Oberfläche. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined';
  const REG = node ? require('./regeln.js') : root.Regeln, F = node ? require('./fortschritt.js') : root.Fortschritt;
  const FENSTER = 28 * 864e5, EINHEITEN = 3, PUNKTE = 3;
  // Von zwei gegensätzlichen Fehlern kommt nur der häufigere in den Plan
  const GEGENTEIL = { zu_langsam: 'zu_schnell', zu_schnell: 'zu_langsam', ellbogen_nach_aussen: 'ellbogen_nach_innen', ellbogen_nach_innen: 'ellbogen_nach_aussen' };

  /* Wie oft tritt eine Regel auf? Bei Wurf-Regeln je Wurf, bei Serien-Regeln je Serie.
     Ohne Vorbild (ref = null) zählen die groben Richtwerte der Sofort-Beobachtungen, Stufe „deutlich“. */
  function haeufigkeit(R, regel, throws, ref, checks) {
    if (!ref) {
      if (!checks) return null;
      let n = 0, k = 0;
      for (const t of throws) {
        const c = checks(t).filter(x => x.gruppe.includes(regel.id)); if (!c.length) continue;
        n++; if (c.some(x => x.regel.id === regel.id && x.stufe === 'r')) k++;
      }
      return n ? { n, k, anteil: k / n, einheit: 'wurf' } : null;
    }
    const z = throws.map(t => F.zeile(t, R)), hat = w => regel.bedingungen.every(b => b.messgroesse === 'treffer' ? w.treffer_x != null : w[b.messgroesse] != null);
    if (regel.ebene === 'wurf') {
      const w = z.filter(hat), k = w.filter(x => REG.erfuellt(regel, x, [], ref)).length;
      return w.length ? { n: w.length, k, anteil: k / w.length, einheit: 'wurf' } : null;
    }
    const s = new Map(); for (const x of z.filter(hat)) s.has(x.session) ? s.get(x.session).push(x) : s.set(x.session, [x]);
    const l = [...s.values()].filter(x => x.length >= R.einstellungen.min_serie), k = l.filter(x => REG.erfuellt(regel, {}, x, ref)).length;
    return l.length ? { n: l.length, k, anteil: k / l.length, einheit: 'serie' } : null;
  }

  const vorbild = (R, throws) => REG.referenz(throws.map(t => F.zeile(t, R)), R.einstellungen);

  /* Häufigste Fehler der letzten vier Wochen, wichtigste zuerst */
  function fehler(R, throws, checks, jetzt) {
    const E = R.einstellungen; let w = throws.filter(t => t.time > jetzt - FENSTER);
    if (w.length < E.min_serie) w = throws.slice(-200);
    if (w.length < E.min_serie) return { grund: 'wuerfe', n: w.length, braucht: E.min_serie, liste: [] };
    return { grund: null, n: w.length, ...bewerte(R, w, throws, checks) };
  }
  /* Fehler in den Würfen w, gemessen am Vorbild aus throws. Auch für die Tagesanalyse. */
  function bewerte(R, w, throws, checks) {
    const E = R.einstellungen, ref = vorbild(R, throws), alle = throws.map(t => F.zeile(t, R));
    let l = [];
    for (const regel of R.regeln) {
      const h = haeufigkeit(R, regel, w, ref, checks); if (!h) continue;
      if (h.einheit === 'wurf' ? h.k < 2 || h.n < E.min_serie || h.anteil < (ref ? 0.2 : 0.3) : h.anteil < 0.5) continue;
      const r = ref ? REG.zusammenhang(regel, alle, E) : null;
      l.push({ regel, ...h, status: r != null && r >= E.ursache_min_korrelation ? 'ursache' : 'auffaellig' });
    }
    l = l.filter(x => !l.some(y => y.regel.id === GEGENTEIL[x.regel.id] && (y.anteil > x.anteil || (y.anteil === x.anteil && y.regel.id < x.regel.id))));
    l.sort((a, b) => (a.status !== 'ursache') - (b.status !== 'ursache') || b.anteil - a.anteil || a.regel.prioritaet - b.regel.prioritaet);
    return { vorlaeufig: !ref, liste: l };
  }
  function neuerPlan(f, arm, klasse, jetzt) {
    return { erstellt: jetzt, arm, klasse, vorlaeufig: f.vorlaeufig, punkte: f.liste.slice(0, PUNKTE).map(x => ({ id: x.regel.id, status: x.status })), i: 0, einheiten: 0, seit: jetzt, einheitSeit: jetzt, geuebt: false };
  }
  /* Einheit abschließen. Nach drei Einheiten kommt der nächste Schwerpunkt. */
  function weiter(plan, jetzt, ueberspringen) {
    const p = { ...plan, einheiten: plan.einheiten + 1, einheitSeit: jetzt, geuebt: false };
    if (ueberspringen || p.einheiten >= EINHEITEN) { p.i++; p.einheiten = 0; p.seit = jetzt; }
    return p;
  }
  /* Tritt der Fehler seit Beginn des Schwerpunkts seltener auf? Beide Zeiträume mit demselben Vorbild gemessen. */
  function wirkung(R, regel, throws, seit, vorlaeufig, checks) {
    const ref = vorlaeufig ? null : vorbild(R, throws);
    if (!vorlaeufig && !ref) return null;
    const a = haeufigkeit(R, regel, throws.filter(t => t.time <= seit && t.time > seit - FENSTER), ref, checks), b = haeufigkeit(R, regel, throws.filter(t => t.time > seit), ref, checks);
    if (!a || !b) return { vorher: a, seither: b, urteil: 'wenig' };
    if (a.einheit === 'serie' || a.n < 9 || b.n < 9) return { vorher: a, seither: b, urteil: a.einheit === 'serie' && b.n >= 2 ? 'offen' : 'wenig' };
    const p = (a.k + b.k) / (a.n + b.n), se = Math.sqrt(p * (1 - p) * (1 / a.n + 1 / b.n)), z = se ? (a.anteil - b.anteil) / se : 0;
    return { vorher: a, seither: b, urteil: z >= 1.96 ? 'besser' : z <= -1.96 ? 'schlechter' : 'offen' };
  }
  const api = { EINHEITEN, haeufigkeit, vorbild, fehler, bewerte, neuerPlan, weiter, wirkung };
  if (node) module.exports = api; else root.Training = api;
})(typeof self !== 'undefined' ? self : this);
