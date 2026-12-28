'use strict';
/* Verbindet raum.js mit dem Programm: Kameras abgleichen, 3D-Messwerte je Wurf. Eine 3D-Ansicht gibt es bewusst nicht (so gewünscht). */
self.Raumabgleich = (() => {
  const w = new Worker('raumworker.js'), offen = new Map(); let nr = 0;
  w.onmessage = ({ data: d }) => { const q = offen.get(d.id); offen.delete(d.id); if (q) d.err ? q[1](new Error(d.err)) : q[0](d.ok); };
  w.onerror = e => { for (const q of offen.values()) q[1](new Error(e.message)); offen.clear(); };
  const ruf = m => new Promise((a, b) => { m.id = ++nr; offen.set(m.id, [a, b]); w.postMessage(m); });
  const nackt = f => f.map(x => ({ t: x.t, L: x.L, w: x.w, h: x.h }));

  /* ---------- Einmessung: gilt, solange Geräte und Positionen gleich bleiben ---------- */
  const koerperCams = () => S.cams.filter(c => c === mainCam() || (posOf(c.pos)?.rolle !== 'treffer' && c.dev));
  const ort = c => { const p = posOf(c.pos); return p ? { id: c.id, ort: p.position_m, ziel: p.blickziel_m } : { id: c.id, ort: [c.own.x, c.own.y, c.own.z], ziel: [.15, 0, 1.5] }; };
  const schluessel = () => { const m = mainCam(); return m ? JSON.stringify([m, ...koerperCams().filter(c => c !== m)].map(c => [c.id, c.dev, c.pos, c.pos === 'eigene' ? c.own : 0])) : ''; };
  let gem = store.get('raum', null), sammlung = [], laeuft = false, schlecht = 0, fuer = '';
  const kal = () => gem && gem.kal && gem.k === schluessel() ? gem.kal : null;
  const versatz = id => kal()?.kams[id]?.dt ?? (gem && gem.k === schluessel() && gem.grob?.[id]) ?? 0;
  function pruefe() { const k = schluessel(); if (fuer !== k) { fuer = k; sammlung = []; schlecht = 0; } if (!gem || gem.k !== k) gem = { k, kal: null, grob: {}, n: 0 }; }

  /* Vor der Auswertung: Zeitstempel der weiteren Kameras auf die Uhr der Seitenkamera umrechnen */
  async function abgleichen(sf, views) {
    if (!views.length || !mainCam()) return; pruefe();
    const bezug = mainCam().id, clip = { [bezug]: nackt(sf) }; for (const v of views) if (v.cam) clip[v.cam] = nackt(v.frames);
    let d = {}; try { d = await ruf({ cmd: 'versatz', kal: kal(), clip, bezug }); } catch { /* ohne Abgleich weiter */ }
    for (const v of views) { const x = d[v.cam] || 0; v.dt = x; if (x) v.frames.forEach(f => { f.t -= x; }); if (v.cam) gem.grob[v.cam] = x; }
    return clip;
  }
  /* Nach der Auswertung: Raumbild rechnen, bei Bedarf (neu) einmessen. Hält den nächsten Wurf nicht auf. */
  async function neu(th, clip) {
    const c = S.clips.get(th.id); if (!clip || !c || Object.keys(clip).length < 2) return;
    const x = { th, clip, T: { ...c.r.t }, arm: th.arm, h: th.h, k: schluessel() }; sammlung = sammlung.filter(y => y.arm === x.arm && y.h === x.h).concat(x).slice(-6);
    if (kal()) { await rechne(x); schlecht = x.gut ? 0 : schlecht + 1; }
    if (!laeuft && (!kal() || (schlecht >= 2) || [3, 6].includes(++gem.n))) einmessen(schlecht >= 2);
  }
  async function einmessen(frisch) {
    laeuft = true; const k = schluessel(), m = mainCam();
    try {
      const l = frisch ? sammlung.slice(-2) : sammlung, cams = [m, ...koerperCams().filter(c => c !== m && l.some(x => x.clip[c.id]))], last = l[l.length - 1];
      const e = await ruf({ cmd: 'einmessen', kams: cams.map(ort), clips: l.map(x => x.clip), opt: { arm: last.arm, height: last.h } });
      if (k === schluessel()) {
        gem.fehler = e.fehler; if (e.ok) { gem.kal = e; schlecht = 0; } else if (frisch) gem.kal = null;
        store.set('raum', gem); if (e.ok) for (const x of l) await rechne(x); renderCams();
      }
    } catch (e) { console.warn('Einmessen:', e.message); }
    laeuft = false;
  }
  async function rechne(x) {
    const K = kal(), c = S.clips.get(x.th.id); if (!K || !c || x.k !== schluessel()) return;
    const r = await ruf({ cmd: 'wurf', kal: K, clip: x.clip, T: x.T, arm: x.arm }); x.gut = !!r && r.abdeckung > .5; if (!x.gut) return;
    for (const id in r.neu) if (K.kams[id]) K.kams[id].dt += .3 * (r.neu[id].dt - K.kams[id].dt); // langsam nachziehen
    x.th.raum = r.m; save(); if (S.sel === x.th.id) renderResult();
  }
  /* Zeilen für „Messwerte“, [Name, Wert, Einheit, Nachkommastellen] */
  function zeilen(t) {
    const m = t.raum; if (!m) return [];
    const seit = v => v == null ? '' : Math.round(Math.abs(v)) < 1 ? '' : v > 0 ? ' nach außen' : ' nach innen';
    return [['Ellbogen zur Seite (3D)', m.ellbogen_seitlich_cm == null ? null : Math.abs(m.ellbogen_seitlich_cm), ' cm' + seit(m.ellbogen_seitlich_cm)], ['Hand zur Seite (3D)', Math.abs(m.hand_seitlich_cm), ' cm' + seit(m.hand_seitlich_cm)]];
  }

  /* Zeile unter jeder Kamera */
  function status(c) {
    if (c === mainCam() || posOf(c.pos)?.rolle === 'treffer' || !mainCam() || !c.dev) return '';
    const K = kal(), f = gem && gem.k === schluessel() && gem.fehler?.[c.id];
    if (K && K.kams[c.id]) { const d = Math.round(K.kams[c.id].dt); return `Für 3D abgeglichen. Bild kommt ${Math.abs(d)} ms ${d < 0 ? 'früher' : 'später'} als von der Seitenkamera, das wird ausgeglichen.`; }
    if (f === 'passt_nicht') return 'Noch kein 3D: Das Bild passt nicht zur gewählten Position. Prüfe, ob die Kamera wirklich dort steht.';
    if (f === 'winkel') return 'Kein 3D mit dieser Kamera: Sie schaut fast aus derselben oder genau aus der Gegenrichtung wie die Seitenkamera.';
    return 'Für 3D wird diese Kamera bei deinem nächsten Wurf von selbst abgeglichen.';
  }
  return { abgleichen, neu, zeilen, versatz, status, get kal() { return kal(); } };
})();
