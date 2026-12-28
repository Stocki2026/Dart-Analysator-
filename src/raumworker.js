/* Kameraabgleich und Raumrechnung im Hintergrund, damit Aufnahme und Bedienung nicht warten. */
importScripts('analysis.js', 'raum.js');
onmessage = ({ data: m }) => {
  try {
    let ok = null;
    if (m.cmd === 'einmessen') ok = Raum.einmessen(m.kams, m.clips, m.opt);
    else if (m.cmd === 'versatz') { // schon vor dem ersten Einmessen brauchbar, dann nur grob
      ok = {}; const n = m.kal ? Raum.nachfuehren(m.kal, m.clip) : {}, a = new Raum.Spur(m.clip[m.bezug] || []);
      for (const id in m.clip) if (id !== m.bezug) {
        if (m.kal && m.kal.kams[id]) ok[id] = n[id] ? n[id].dt : m.kal.kams[id].dt;
        else { const b = new Raum.Spur(m.clip[id]), d = a.t.length > 8 && b.t.length > 8 ? Raum.grobversatz([[a, b]]) : []; ok[id] = d.length ? d[0] : 0; }
      }
    } else if (m.cmd === 'wurf') ok = Raum.wurf(m.kal, m.clip, m.T, m.arm);
    postMessage({ id: m.id, ok });
  } catch (e) { postMessage({ id: m.id, err: String(e && e.message || e) }); }
};
