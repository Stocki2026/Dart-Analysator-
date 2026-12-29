/* Verbindet lernen.js mit dem Programm: Beispiele merken, Korrekturen übernehmen, Stand je Person anzeigen und zurücksetzen. */
'use strict';
const Lernen = (() => {
  let l = store.get('lernen', []), uhr = 0; const cache = new Map(), offene = new Map(); // offene: gerade beurteilte Bewegungen, auch aussortierte
  if (!Array.isArray(l)) l = [];
  /* Gelerntes gilt nur für denselben Aufbau: Kamera, Position und Bildformat */
  const aufbau = f => { const c = mainCam() || {}; return [c.dev, c.pos, c.pos === 'eigene' ? JSON.stringify(c.own) : '', f ? (f.w / f.h).toFixed(1) : ''].join('|'); };
  function geaendert() { cache.clear(); clearTimeout(uhr); uhr = setTimeout(() => { l = Lernkern.kuerze(l); sichern(() => store.set('lernen', l)); vorbereiten(); }, 1500); } // erst nach dem Wurf rechnen und speichern
  function lerner(p, k) { const s = p + '|' + k; let x = cache.get(s); if (!x) cache.set(s, x = new Lernkern.Lerner(l.filter(q => q.p === p && q.k === k))); return x; }
  function vorbereiten() { const q = l[l.length - 1]; if (q) lerner(q.p, q.k); }
  const setze = (q, y, s) => { l = l.filter(x => x.id !== q.id); l.push(Object.assign(q, { y, s })); geaendert(); };
  /* Ein eingetragener Treffer bestätigt den Wurf */
  function treffer() { const h = new Set(S.throws.filter(t => t.hit).map(t => t.id)); let n = 0; for (const q of l) if (q.y && q.s === 1 && h.has(q.id)) { q.s = 2; n++; } if (n) cache.clear(); }
  return {
    /* Urteil über eine gemeldete Bewegung, null heißt: zählt als Wurf. sicher: Die Scheibe hat schon einen Treffer gemeldet. Geht etwas schief, gilt die feste Regel. */
    pruefe(id, p, g, opt, sicher) {
      const fest = Analysis.keinWurf(g, opt);
      try {
        const x = Lernkern.merkmale(g, opt); if (!x) return sicher ? null : fest;
        treffer(); const k = aufbau(g[0]), w = sicher ? null : lerner(p, k).urteil(x, fest), q = { id, p, k, x, b: fest ? 1 : 0, g: 0 };
        offene.set(id, { q, w }); if (offene.size > 40) offene.delete(offene.keys().next().value);
        if (w !== 'gelernt') setze(q, w ? 0 : 1, sicher ? 2 : 1); // eigenes Urteil bestätigt sich nicht selbst
        return w;
      } catch (e) { console.warn('Lernen:', e.message); return sicher ? null : fest; }
    },
    doch(id) { const o = offene.get(id); if (!o) return; if (o.w === 'gelernt') o.q.g = 1; setze(o.q, 1, 2); },
    kein(id) { const q = l.find(x => x.id === id) || offene.get(id)?.q; if (q) setze({ ...q, g: 0 }, 0, 2); },
    kennt: id => l.some(q => q.id === id),
    weg(ids) { const n = l.length; l = l.filter(q => !ids.has(q.id)); if (l.length < n) geaendert(); },
    gehoert(id, p) { const q = l.find(x => x.id === id); if (q) { q.p = p; geaendert(); } },
    vergiss(p) { l = l.filter(q => q.p !== p); offene.clear(); geaendert(); sichern(() => store.set('lernen', l)); },
    stand(p) {
      const m = l.filter(q => q.p === p); if (!m.length) return null; treffer();
      const k = m[m.length - 1].k, a = m.filter(q => q.k === k), w = a.filter(q => q.y).length, n = a.filter(q => !q.y && q.s > 1).length;
      return `Gelernt aus ${w} ${w === 1 ? 'Wurf' : 'Würfen'} und ${n} ${n === 1 ? 'Fehlwurf' : 'Fehlwürfen'}. ` + (lerner(p, k).aktiv ? 'Ähnliche Fehlwürfe zählen nicht mehr.' : w < Lernkern.MIN_WUERFE || n < Lernkern.MIN_KORREKTUR ? `Aussortiert wird ab ${Lernkern.MIN_WUERFE} Würfen und ${Lernkern.MIN_KORREKTUR} Fehlwürfen, die du mit „War kein Wurf“ markierst.` : 'Fehlwürfe und echte Würfe sind sich noch zu ähnlich, deshalb wird nichts aussortiert.');
    }
  };
})();
document.addEventListener('person', e => { if (e.detail?.geloescht) Lernen.vergiss(e.detail.geloescht); });
