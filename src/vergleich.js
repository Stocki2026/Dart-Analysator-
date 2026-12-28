/* Zwei Würfe zeitlich und räumlich übereinanderlegen, dazu der Speicher für das Vorbild. */
(function (root) {
  'use strict';
  const PHASEN = ['aim', 'back', 'release', 'end'];
  /* Zeit im aktuellen Wurf -> Zeit im Vorbild.
     'phasen': Zielen, Umkehr, Abwurf und Ende fallen zusammen. 'tempo': echte Zeit, nur der Abwurf fällt zusammen. */
  function zeit(t, a, b, art) {
    if (art === 'tempo') return b.release + t - a.release;
    if (t <= a.aim) return b.aim + t - a.aim;
    for (let i = 1; i < PHASEN.length; i++) {
      const p = PHASEN[i - 1], q = PHASEN[i];
      if (t <= a[q]) return a[q] > a[p] ? b[p] + (t - a[p]) / (a[q] - a[p]) * (b[q] - b[p]) : b[q];
    }
    return b.end + t - a.end;
  }
  /* Vorbild auf dieselbe Größe bringen, bei Bedarf spiegeln und an der Schulter beim Zielen ausrichten. Liefert [a, d, e, f]. */
  function lage(cur, best) {
    const s = cur.pxcm / best.pxcm, sx = cur.dir === best.dir ? s : -s, c = cur.pose.aim.sh, b = best.pose.aim.sh;
    return [sx, s, c[0] - sx * b[0], c[1] - s * b[1]];
  }
  const punkt = (m, p) => [m[0] * p[0] + m[2], m[1] * p[1] + m[3]];
  /* Körperpunkte zwischen zwei Bildern gerade verbinden, damit 30 Bilder/s keine Scheinunterschiede erzeugen */
  function pose(frames, t) {
    let a = null, b = null;
    for (const f of frames) { if (!f.L) continue; if (f.t <= t) a = f; else { b = f; break; } }
    if (!a || !b) { const x = a || b; return x && Math.abs(x.t - t) < 80 ? x.L : null; }
    if (b.t - a.t > 150) return t - a.t < b.t - t ? a.L : b.L;
    const u = (t - a.t) / (b.t - a.t);
    return a.L.map((p, i) => [p[0] + (b.L[i][0] - p[0]) * u, p[1] + (b.L[i][1] - p[1]) * u, Math.min(p[2], b.L[i][2])]);
  }
  const naechstes = (frames, t) => frames.reduce((a, f) => Math.abs(f.t - t) < Math.abs(a.t - t) ? f : a);
  const schluessel = (person, arm, klasse, art) => [person ?? '', arm, klasse, art].join('|');

  /* Das Vorbild muss einen Neustart überleben. Bilder passen nicht in localStorage, deshalb IndexedDB. */
  let db = null;
  const oeffnen = () => db ||= new Promise((a, b) => { const r = indexedDB.open('dartwurf', 1); r.onupgradeneeded = () => r.result.createObjectStore('vorbild'); r.onsuccess = () => a(r.result); r.onerror = () => { db = null; b(r.error); }; });
  async function tx(mode, f) { const d = await oeffnen(); return new Promise((a, b) => { const x = d.transaction('vorbild', mode), r = f(x.objectStore('vorbild')); x.oncomplete = () => a(r && r.result); x.onerror = x.onabort = () => b(x.error); }); }
  const speicher = {
    lies: k => tx('readonly', s => s.get(k)), schreib: (k, v) => tx('readwrite', s => s.put(v, k)), loesche: k => tx('readwrite', s => s.delete(k)),
    schluessel: () => tx('readonly', s => s.getAllKeys())
  };
  const api = { PHASEN, zeit, lage, punkt, pose, naechstes, schluessel, speicher };
  if (typeof module !== 'undefined') module.exports = api; else root.Vergleich = api;
})(typeof self !== 'undefined' ? self : this);
