'use strict';
/* Oberfläche für Fortschrittskurven und Trainingsplan der aktiven Person. Nutzt die Helfer aus app.js. */
const Personen_ = { // Rückfall, solange es keine Profile gibt
  id: () => S.person ?? '', gehoert: (t, id) => t.p === undefined ? id === (S.person ?? '') : t.p === id,
  wuerfe: () => typeof personThrows === 'function' ? personThrows() : S.throws
};
const Entwicklung = (() => {
  const F = Fortschritt, T = Training, tag = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' }), lang = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  const opt = { stufe: null, klasse: null, mess: null };
  const KL = { live: 'Kamera', zeitlupe: 'Zeitlupenvideo' };
  /* Vorauswahl: die Aufnahmeart, mit der zuletzt mehr geworfen wurde */
  function auswahl() {
    const alle = F.brauchbar(Personen_.wuerfe(), S.arm), n = { live: 0, zeitlupe: 0 };
    alle.slice(-200).forEach(t => n[F.klasse(t)]++);
    const kl = opt.klasse && n[opt.klasse] ? opt.klasse : n.zeitlupe > n.live ? 'zeitlupe' : 'live';
    return { kl, beide: n.live > 0 && n.zeitlupe > 0, throws: alle.filter(t => F.klasse(t) === kl) };
  }
  const checks = t => Checks.evaluate(t.m, t.fps, R, t.h, t.ffps).filter(x => x.regel).map(x => ({ stufe: x.stufe, regel: x.regel, gruppe: typeof x.c.regel === 'function' ? [x.c.regel(1), x.c.regel(-1)] : [x.c.regel] }));

  /* ---------- Kurve ---------- */
  function schritte(max) { const r = max / 4, p = 10 ** Math.floor(Math.log10(r)), s = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= r), a = []; for (let v = 0; v < max + s * 0.999; v += s) a.push(+v.toFixed(6)); return a; }
  function kurve(punkte, o) {
    const p = punkte.filter(x => x.wert != null), W = 760, H = 210, L = 46, Rr = o.wert(100).length > 6 ? 96 : 58, O = 14, U = 28;
    const y = schritte(Math.max(...p.map(x => x.wert)) * 1.04), yM = y[y.length - 1], t0 = p[0].t, t1 = p[p.length - 1].t;
    const X = t => t1 > t0 ? L + 12 + (t - t0) / (t1 - t0) * (W - L - Rr - 12) : (L + W - Rr) / 2, Y = v => O + (1 - v / yM) * (H - O - U), nk = y[1] % 1 ? (y[1] * 10 % 1 ? 2 : 1) : 0;
    const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'kurve', role: 'img', tabindex: 0, 'aria-label': `${o.titel}. ${p.length} Punkte, zuletzt ${o.wert(p[p.length - 1].wert)}. Mit den Pfeiltasten durch die Punkte gehen.` });
    for (const v of y) s.append(sv('line', { x1: L, x2: W - Rr, y1: Y(v), y2: Y(v), class: 'gitter' }), sv('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, de(v, nk)));
    if (o.linie) s.append(sv('line', { x1: L, x2: W - Rr, y1: Y(o.linie), y2: Y(o.linie), class: 'bezug' }));
    let frei = -1e9; for (const x of p) if (X(x.t) - frei > 58 && (x === p[p.length - 1] || X(t1) - X(x.t) > 58)) { frei = X(x.t); s.append(sv('text', { x: frei, y: H - 8, 'text-anchor': 'middle' }, o.kurz(x.t))); }
    const strich = sv('line', { y1: O, y2: H - U, class: 'faden', visibility: 'hidden' });
    s.append(strich, sv('path', { d: p.map((x, i) => (i ? 'L' : 'M') + X(x.t).toFixed(1) + ' ' + Y(x.wert).toFixed(1)).join(''), class: 'linie' }));
    const pt = p.map(x => { const c = sv('circle', { cx: X(x.t), cy: Y(x.wert), r: 5, class: 'pkt' }); s.append(c); return c; });
    const e = p[p.length - 1]; s.append(sv('text', { x: X(e.t) + 11, y: Y(e.wert) + 5, class: 'ende' }, o.wert(e.wert)));
    const tip = el('div', { className: 'tipp', hidden: true }), box = el('div', { className: 'kbox' }, s, tip); let i = -1;
    const zeig = k => { i = k; pt.forEach((c, j) => c.setAttribute('r', j === k ? 7 : 5)); strich.setAttribute('visibility', k < 0 ? 'hidden' : 'visible'); tip.hidden = k < 0; if (k < 0) return; const x = X(p[k].t); strich.setAttribute('x1', x); strich.setAttribute('x2', x); tip.replaceChildren(el('b', { textContent: o.wert(p[k].wert) }), el('span', { textContent: `${o.lang(p[k].t)}, ${p[k].n} Würfe` })); tip.style.left = Math.min(84, Math.max(16, 100 * x / W)) + '%'; };
    s.onpointermove = ev => { const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(s.getScreenCTM().inverse()).x; zeig(p.reduce((a, x, j) => Math.abs(X(x.t) - q) < Math.abs(X(p[a].t) - q) ? j : a, 0)); };
    s.onpointerleave = s.onblur = () => zeig(-1); s.onfocus = () => { if (i < 0) zeig(p.length - 1); };
    s.onkeydown = ev => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); zeig(Math.max(0, Math.min(p.length - 1, i + d))); } };
    return box;
  }
  function karte(z, id, titel, erklaerung, wert, extra = {}) {
    const woche = opt.stufe === 'woche', kurz = t => woche ? 'KW ' + F.kalenderwoche(t) : tag(t), lg = t => woche ? `Woche ab ${lang(t)}` : lang(t);
    const r = F.reihe(z, id, opt.stufe), ok = r.filter(x => x.wert != null), tr = F.trend(z, id), aus = r.length - ok.length;
    const urteil = { besser: ['g', extra.gut || 'Wird besser'], schlechter: ['r', extra.schlecht || 'Wird schlechter'], offen: ['m', 'Noch kein klarer Trend'], wenig: ['m', `Trend ab ${F.MIN_TAGE} Trainingstagen`] }[tr.urteil];
    const kids = [el('div', { className: 'top' }, el('h3', { textContent: titel }), extra.wahl || null, el('span', { className: 'tag ' + urteil[0], textContent: urteil[1] })), el('p', { className: 'small', textContent: erklaerung })];
    if (tr.urteil === 'besser' || tr.urteil === 'schlechter') kids.push(el('p', { textContent: `Über ${tr.tage} Trainingstage von etwa ${wert(tr.von)} auf ${wert(tr.bis)}.` }));
    if (ok.length) kids.push(kurve(r, { titel, wert, kurz, lang: lg, linie: extra.linie }));
    else kids.push(el('p', { className: 'note', textContent: extra.leer || `Dafür brauchst du mindestens ${F.MIN} auswertbare Würfe ${woche ? 'in einer Woche' : 'an einem Tag'}.` }));
    if (ok.length && aus) kids.push(el('p', { className: 'small', textContent: `${aus} ${woche ? (aus > 1 ? 'Wochen haben' : 'Woche hat') : (aus > 1 ? 'Tage haben' : 'Tag hat')} zu wenige Werte und ${aus > 1 ? 'fehlen' : 'fehlt'} in der Kurve.` }));
    if (ok.length) kids.push(el('details', {}, el('summary', { textContent: 'Werte als Tabelle' }), el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: woche ? 'Woche' : 'Tag' }), el('th', { className: 'n', textContent: 'Würfe' }), el('th', { className: 'n', textContent: 'Wert' }))), el('tbody', {}, ...ok.map(x => el('tr', {}, el('td', { textContent: lg(x.t) }), el('td', { className: 'n', textContent: x.n }), el('td', { className: 'n', textContent: wert(x.wert) })))))));
    return el('section', { className: 'karte' }, ...kids);
  }
  const seg = (werte, ist, klick) => el('div', { className: 'seg' }, ...werte.map(([v, t]) => el('button', { textContent: t, className: v === ist ? 'on' : '', 'aria-pressed': String(v === ist), on: () => klick(v) })));
  function zeichneFortschritt() {
    const box = $('#fortschritt'), a = auswahl(), kids = [el('h2', { textContent: 'Wirst du gleichmäßiger?' })];
    if (!a.throws.length) { box.replaceChildren(...kids, el('p', { textContent: `Sobald du an einem Tag mindestens ${F.MIN} Würfe aufgenommen hast, erscheint hier dein erster Punkt. Nach ${F.MIN_TAGE} Trainingstagen sagt dir das Programm, ob sich etwas verändert.` })); return; }
    const z = a.throws.map(t => F.zeile(t, R));
    opt.stufe ||= z[z.length - 1].time - z[0].time > 21 * 864e5 ? 'woche' : 'tag';
    kids.push(el('div', { className: 'bar' }, seg([['tag', 'Tage'], ['woche', 'Wochen']], opt.stufe, v => { opt.stufe = v; zeichneFortschritt(); }), a.beide ? seg(Object.entries(KL), a.kl, v => { opt.klasse = v; zeichneFortschritt(); }) : null, el('span', { textContent: `${z.length} Würfe seit ${lang(z[0].time)}` })));
    kids.push(karte(z, 'abstand', 'Abstand zum Ziel', 'Wie weit deine Darts im Mittel neben dem Zielpunkt stecken. Weniger ist besser.', v => de(v, 1) + ' cm', { gut: 'Du triffst genauer', schlecht: 'Du triffst ungenauer', leer: `Trag deine Treffer ein. Ab ${F.MIN} Treffern erscheint hier der erste Punkt.` }));
    kids.push(karte(z, 'streuung', 'Streuung der Treffer', 'Wie eng deine Darts beieinander liegen, egal ob am Ziel oder daneben. Weniger ist besser.', v => de(v, 1) + ' cm', { gut: 'Du wirfst enger', schlecht: 'Du streust mehr', leer: `Trag deine Treffer ein. Ab ${F.MIN} Treffern erscheint hier der erste Punkt.` }));
    kids.push(karte(z, 'bewegung', 'Schwankung deiner Armbewegung', 'Alle Winkel, Wege und Zeiten zusammen. 100 % ist deine übliche Schwankung, darunter wirfst du gleichmäßiger.', v => Math.round(v) + ' %', { gut: 'Dein Wurf wird gleichmäßiger', schlecht: 'Dein Wurf wird ungleichmäßiger', linie: 100, leer: `Der Vergleich beginnt, sobald es zwei ${opt.stufe === 'woche' ? 'Wochen' : 'Tage'} mit je ${F.MIN} Würfen gibt.` }));
    const da = [...F.GLEICH, ...F.RUHE].filter(id => F.reihe(z, id, opt.stufe).some(x => x.wert != null));
    if (da.length) {
      if (!da.includes(opt.mess)) opt.mess = da[0];
      const m = R.messgroessen.find(x => x.id === opt.mess), ruhe = F.RUHE.includes(m.id), e = m.einheit;
      const wahl = el('select', { 'aria-label': 'Messwert wählen' }, ...da.map(id => el('option', { value: id, textContent: R.messgroessen.find(x => x.id === id).name }))); wahl.value = opt.mess; wahl.onchange = () => { opt.mess = wahl.value; zeichneFortschritt(); $('#fortschritt select').focus(); };
      kids.push(karte(z, m.id, 'Einzelner Messwert', ruhe ? `${m.name}: mittlere Bewegung je Wurf. Weniger ist ruhiger.` : `${m.name}: So stark schwankt der Wert von Wurf zu Wurf. Weniger ist gleichmäßiger.`, v => (ruhe ? '' : '± ') + de(v, e === 'ms' ? 0 : 1) + (e === '% Unterarm' ? ' % Unterarm' : ' ' + e), { wahl, gut: ruhe ? 'Wird ruhiger' : 'Wird gleichmäßiger', schlecht: ruhe ? 'Wird unruhiger' : 'Wird ungleichmäßiger' }));
    }
    kids.push(el('p', { className: 'small', textContent: 'Ein Trend erscheint nur, wenn er sich deutlich vom Zufall abhebt. Stell die Kamera immer gleich hin, sonst können sich die Bewegungswerte allein dadurch ändern.' }));
    box.replaceChildren(...kids);
  }

  /* ---------- Trainingsplan ---------- */
  const plaene = () => store.get('trainingsplan', {}), setze = p => { const a = plaene(); p ? a[Personen_.id()] = p : delete a[Personen_.id()]; store.set('trainingsplan', a); zeichneTraining(); };
  const proz = h => h ? `${Math.round(100 * h.anteil)} % (${h.k} von ${h.n} ${h.einheit === 'serie' ? 'Serien' : 'Würfen'})` : 'noch nichts gemessen';
  function zeichneTraining() {
    const box = $('#training'), a = auswahl(), jetzt = Date.now(), kids = [el('h2', { textContent: 'Dein Trainingsplan' })], alle = plaene(), plan = alle[Personen_.id()];
    const passt = plan && plan.arm === S.arm, throws = passt ? F.brauchbar(Personen_.wuerfe(), plan.arm, plan.klasse) : a.throws, f = T.fehler(R, throws, checks, jetzt);
    const neu = t => el('button', { className: 'primary', textContent: t, on: () => setze(T.neuerPlan(f, S.arm, passt ? plan.klasse : a.kl, Date.now())) });
    if (!passt) {
      if (f.grund) kids.push(el('p', { textContent: `Für einen Plan braucht das Programm mindestens ${f.braucht} auswertbare Würfe. Bisher sind es ${f.n}.` }), el('div', { className: 'meter' }, el('i', { style: `width:${100 * f.n / f.braucht}%` })), el('p', { className: 'small', textContent: 'Wirf vor der Kamera und trag deine Treffer ein. Mit Treffern wird der Plan genauer.' }));
      else if (!f.liste.length) kids.push(el('div', { className: 'main' }, el('h2', { textContent: 'Kein Fehler tritt häufig auf' }), el('p', { textContent: `In deinen letzten ${f.n} Würfen wiederholt sich nichts Auffälliges. Ändere nichts und wirf in jeder Einheit zwei Serien zu ${R.einstellungen.min_serie} Darts auf dasselbe Feld.` }), f.vorlaeufig ? el('p', { className: 'small', textContent: 'Das ist nach groben Richtwerten beurteilt. Mit 20 eingetragenen Treffern vergleicht das Programm mit deinen eigenen besten Würfen.' }) : null));
      else kids.push(el('p', { textContent: `Das trat in deinen letzten ${f.n} Würfen am häufigsten auf:` }), haeufig(f), el('div', { className: 'row' }, neu('Plan daraus erstellen')));
      return box.replaceChildren(...kids);
    }
    if (plan.i >= plan.punkte.length) {
      kids.push(el('div', { className: 'main' }, el('h2', { textContent: 'Plan geschafft' }), el('p', { textContent: 'Du hast alle Schwerpunkte durchtrainiert.' + (f.liste.length ? ' Aus deinen letzten Würfen kann das Programm jetzt den nächsten Plan machen.' : ' Zurzeit wiederholt sich kein Fehler häufig. Wirf einfach weiter.') }), f.liste.length ? haeufig(f) : null, el('div', { className: 'row' }, f.liste.length ? neu('Nächsten Plan erstellen') : el('button', { textContent: 'Plan schließen', on: () => setze(null) }))));
      return box.replaceChildren(...kids);
    }
    const punkt = plan.punkte[plan.i], regel = R.regeln.find(r => r.id === punkt.id), min = R.einstellungen.min_serie;
    if (!regel) { kids.push(neu('Plan neu erstellen')); return box.replaceChildren(...kids); }
    if (plan.vorlaeufig) kids.push(el('p', { className: 'note' }, !f.vorlaeufig && !f.grund ? 'Es gibt jetzt genug Treffer für einen Vergleich mit deinen eigenen besten Würfen. Ein neuer Plan wäre genauer. ' : 'Vorläufiger Plan nach groben Richtwerten. Mit 20 eingetragenen Treffern vergleicht das Programm mit deinen eigenen besten Würfen.', !f.vorlaeufig && !f.grund && f.liste.length ? el('button', { textContent: 'Plan neu erstellen', on: () => setze(T.neuerPlan(f, plan.arm, plan.klasse, Date.now())) }) : null));
    kids.push(el('ol', { className: 'weg' }, ...plan.punkte.map((x, i) => el('li', { className: i < plan.i ? 'fertig' : i === plan.i ? 'jetzt' : '' }, el('b', { textContent: R.regeln.find(r => r.id === x.id)?.titel || x.id }), el('span', { textContent: i < plan.i ? 'Erledigt' : i === plan.i ? `Einheit ${plan.einheiten + 1} von ${T.EINHEITEN}` : 'Kommt danach' })))));
    const n = throws.filter(t => t.time > plan.einheitSeit).length, w = T.wirkung(R, regel, throws, plan.seit, plan.vorlaeufig, checks), bereit = plan.geuebt && n >= min;
    const haken = el('input', { type: 'checkbox', checked: plan.geuebt }); haken.onchange = () => setze({ ...plan, geuebt: haken.checked });
    kids.push(el('div', { className: 'main' }, el('p', { className: 'tag ' + (punkt.status === 'ursache' ? 'r' : 'a'), textContent: punkt.status === 'ursache' ? 'Schwerpunkt, wahrscheinliche Ursache' : 'Schwerpunkt' }), el('h2', { textContent: regel.titel }), el('p', { textContent: regel.tipp }),
      el('ol', { className: 'einheit' }, el('li', {}, el('b', { textContent: 'Einwerfen' }), el('div', { textContent: '9 lockere Würfe ohne Kamera. Die Treffer zählen nicht.' })),
        el('li', {}, el('b', { textContent: 'Übung' }), el('div', { textContent: regel.uebung }), el('p', { className: 'small', textContent: 'Lass die Kamera aus, sonst zählen die Übungswürfe als normale Würfe.' }), el('label', { className: 'chk' }, haken, 'Übung gemacht')),
        el('li', {}, el('b', { textContent: 'Kontrollserie' }), el('div', { textContent: `Kamera an, dann ${min} normale Würfe. Trag die Treffer ein. Das Programm zählt mit.` }), el('div', { className: 'meter' }, el('i', { style: `width:${Math.min(100, 100 * n / min)}%` })), el('div', { className: 'small', textContent: `${Math.min(n, min)} von ${min} Würfen` + (n >= min ? ', fertig' : '') }))),
      el('div', { className: 'row' }, el('button', { className: 'primary', textContent: 'Einheit abschließen', disabled: !bereit, on: () => setze(T.weiter(plan, Date.now())) }), el('button', { textContent: 'Schwerpunkt überspringen', on: () => setze(T.weiter(plan, Date.now(), true)) })),
      el('p', { className: 'small', textContent: quelle(regel) + '. ' + regel.einschraenkung })));
    if (w) kids.push(el('h2', { textContent: 'Wirkt es?' }), el('table', {}, el('tbody', {}, el('tr', {}, el('td', { textContent: 'Fehler vor diesem Schwerpunkt' }), el('td', { className: 'n', textContent: proz(w.vorher) })), el('tr', {}, el('td', { textContent: 'Fehler seit Beginn' }), el('td', { className: 'n', textContent: proz(w.seither) })))),
      el('p', { textContent: { besser: 'Der Fehler ist deutlich seltener geworden.', schlechter: 'Der Fehler tritt häufiger auf als vorher. Lass die Übung weg und wirf eine Serie, ohne an die Technik zu denken.', offen: 'Noch kein klarer Unterschied.', wenig: 'Nach der nächsten Kontrollserie lässt sich das beurteilen.' }[w.urteil] }));
    kids.push(el('div', { className: 'row', style: 'margin-top:22px' }, el('button', { textContent: 'Plan verwerfen', on: () => { if (confirm('Den Trainingsplan verwerfen? Deine Würfe bleiben erhalten.')) setze(null); } })));
    box.replaceChildren(...kids);
  }
  function haeufig(f) {
    return el('div', { className: 'balken' }, ...f.liste.slice(0, 5).map(x => el('div', {}, el('div', { textContent: x.regel.titel + (x.status === 'ursache' ? ' (wahrscheinliche Ursache)' : '') }), el('div', { className: 'bz' }, el('i', { style: `width:${Math.max(2, 78 * x.anteil)}%` }), el('span', { textContent: Math.round(100 * x.anteil) + ' %' })), el('div', { className: 'small', textContent: `bei ${x.k} von ${x.n} ${x.einheit === 'serie' ? 'Serien' : 'Würfen'}` }))),
      el('p', { className: 'small', textContent: (f.vorlaeufig ? 'Beurteilt nach groben Richtwerten, weil noch keine 20 Treffer eingetragen sind. ' : 'Gemessen an deinen eigenen besten Würfen. ') + 'Der Plan nimmt höchstens drei Punkte und übt sie nacheinander.' }));
  }
  function zeichne() { if (!R) return; if (!$('#v-fortschritt').hidden) zeichneFortschritt(); if (!$('#v-training').hidden) zeichneTraining(); }
  document.querySelector('nav').addEventListener('click', zeichne);
  document.addEventListener('wuerfe', () => { clearTimeout(zeichne.t); zeichne.t = setTimeout(zeichne, 150); });
  document.addEventListener('person', e => { const id = e.detail?.geloescht; if (id != null) { const a = plaene(); delete a[id]; store.set('trainingsplan', a); } opt.stufe = opt.klasse = null; zeichne(); });
  return { zeichne };
})();
