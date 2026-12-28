'use strict';
/* Ansicht „Tagesanalyse“: der einzige Ort mit Tipps. Gerechnet wird nur, solange sie offen ist. */
const Tagesanalyse = (() => {
  let tag = null;
  const datum = t => new Date(t).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const name = t => t === Fortschritt.tagStart(Date.now()) ? 'Heute' : datum(t);
  const wie = x => `Bei ${x.k} von ${x.n} ${x.einheit === 'serie' ? (x.n === 1 ? 'Serie' : 'Serien') : 'Würfen'}`;
  function tippKarte(a) {
    const x = a.tipp, r = x.regel;
    return el('div', { className: 'main' }, el('h2', { textContent: r.titel }),
      el('p', { className: 'small', textContent: wie(x) + (x.status === 'ursache' ? '. Hängt bei dir mit der Lage der Treffer zusammen, also wahrscheinlich die Ursache.' : '. Ob es dich Treffer kostet, ist noch offen.') }),
      el('p', { className: 'big', textContent: r.tipp }),
      el('div', { className: 'row' }, el('button', { textContent: 'Vorlesen', on: () => speak(`${r.titel}. ${r.tipp}`) }), el('button', { textContent: 'Trainingsplan', on: () => ansicht('training') })),
      el('details', {}, el('summary', { textContent: 'Warum und wie üben?' }), el('p', { textContent: r.ursache }), el('p', { textContent: 'Übung: ' + r.uebung }),
        a.weitere.length ? el('p', { textContent: 'Außerdem aufgefallen: ' + a.weitere.map(y => y.regel.titel).join('; ') + '. Arbeite trotzdem nur am Punkt oben.' }) : null,
        el('p', { className: 'small', textContent: quelle(r) + '. ' + r.einschraenkung })));
  }
  function zeichne() {
    if (!R || $('#v-tag').hidden) return;
    const wuerfe = personThrows(), tage = Tagesrechnung.tage(wuerfe), kids = [];
    if (!tage.includes(tag)) tag = null;
    if (!tage.length) kids.push(el('h2', { textContent: 'Tagesanalyse' }), el('p', { textContent: `Ab ${R.einstellungen.min_serie} Würfen an einem Tag bekommst du hier einen Tipp.` }));
    else {
      const a = Tagesrechnung.analyse(R, wuerfe, tag ?? tage[0], S.arm, Entwicklung.checks);
      const wahl = el('select', { 'aria-label': 'Tag wählen' }, ...tage.slice(0, 60).map(t => el('option', { value: t, textContent: name(t) }))); wahl.value = a.tag; wahl.onchange = () => { tag = +wahl.value; zeichne(); $('#tag select').focus(); };
      kids.push(el('div', { className: 'bar tagwahl' }, el('h2', { textContent: 'Tagesanalyse' }), wahl),
        el('p', { textContent: `${a.wuerfe} ${a.wuerfe === 1 ? 'Wurf' : 'Würfe'}` + (a.treffer ? `, im Mittel ${de(a.abstand, 1)} cm neben dem Ziel` : ', noch keine Treffer eingetragen') + '.' }));
      if (a.grund) kids.push(el('div', { className: 'main' }, el('h2', { textContent: 'Noch zu wenige Würfe' }), el('p', { textContent: `Für einen Tipp braucht es ${a.braucht} auswertbare Würfe an einem Tag, bisher sind es ${a.n}.` })));
      else if (a.tipp) kids.push(tippKarte(a));
      else kids.push(el('div', { className: 'main' }, el('h2', { textContent: 'Nichts Auffälliges' }), el('p', { textContent: 'Wirf genauso weiter.' }), el('button', { textContent: 'Trainingsplan', on: () => ansicht('training') })));
      if (a.vorlaeufig) kids.push(el('p', { className: 'small', textContent: `Nach groben Richtwerten beurteilt. Ab ${2 * R.einstellungen.referenz_minimum} eingetragenen Treffern vergleicht das Programm mit deinen eigenen besten Würfen.` }));
    }
    kids.push(el('div', { className: 'row', style: 'margin-top:22px' }, el('button', { textContent: 'Neue Serie beginnen', on: () => { neueSerie(); ansicht('werfen'); } }), el('button', { textContent: 'Alle Würfe als Tabelle speichern', disabled: !S.throws.length, on: exportCsv })));
    $('#tag').replaceChildren(...kids);
  }
  document.addEventListener('ansicht', () => { tag = null; zeichne(); });
  document.addEventListener('wuerfe', () => { clearTimeout(zeichne.t); zeichne.t = setTimeout(zeichne, 150); });
  document.addEventListener('person', () => { tag = null; zeichne(); });
  return { zeichne };
})();
