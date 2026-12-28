/* Lader der Ein-Datei-Fassung. Über file:// sind Worker-Dateien und fetch gesperrt, deshalb kommt hier alles aus der Seite selbst.
   Große Dateien liegen gepackt (gzip, base64) in <script type="text/plain">, sie werden erst bei Bedarf entpackt. */
(() => {
  'use strict';
  const roh = n => document.querySelector(`script[data-datei="${n}"]`), holen = window.fetch.bind(window), fertig = new Map();
  const text = n => new TextDecoder().decode(Uint8Array.from(atob(roh(n).textContent), c => c.charCodeAt(0)));
  /* Entpackt eine Datei, als Blob. Bleibt fertig liegen, weil mehrere Hintergrundprozesse dasselbe Modell laden. */
  const datei = n => {
    if (!fertig.has(n)) fertig.set(n, (async () => {
      const e = roh(n); if (!e) throw new TypeError('Datei fehlt: ' + n);
      const r = await holen('data:application/octet-stream;base64,' + e.textContent); e.textContent = '';
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'content-type': e.dataset.art } }).blob();
    })());
    return fertig.get(n);
  };
  window.fetch = (u, o) => typeof u === 'string' && roh(u) ? datei(u).then(b => new Response(b)) : holen(u, o);

  /* Läuft im Hintergrundprozess vor dessen eigenem Code */
  function vorspann(skripte) {
    const wartet = new Map(), holen = self.fetch.bind(self), laden = self.importScripts.bind(self), adresse = {};
    // Adressen erst hier erzeugen: Über file:// gelten blob:-Adressen der Seite im Hintergrundprozess als fremd
    for (const n in skripte) adresse[n] = URL.createObjectURL(new Blob([skripte[n]], { type: 'text/javascript' }));
    self.EIGEN = u => { u = String(u); return /^(blob|data):/.test(u) || !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(u); };
    self.importScripts = (...l) => laden(...l.map(n => adresse[n] || n));
    self.fetch = (u, o) => { u = u instanceof Request ? u.url : String(u); if (/^(blob|data):/.test(u)) return holen(u, o); return new Promise((a, b) => { const l = wartet.get(u); if (l) return l.push([a, b]); wartet.set(u, [[a, b]]); self.postMessage({ __hol: u }); }); };
    self.addEventListener('message', e => {
      const d = e.data && e.data.__datei; if (!d) return; e.stopImmediatePropagation();
      const l = wartet.get(d.n) || []; wartet.delete(d.n); for (const [a, b] of l) d.blob ? a(new Response(d.blob, { headers: { 'content-type': d.blob.type } })) : b(new TypeError('Datei fehlt: ' + d.n));
    });
  }
  const Echt = window.Worker;
  window.Worker = class extends Echt {
    constructor(n) {
      const code = text(n), skripte = {};
      for (const e of document.querySelectorAll('script[data-skript]')) if (code.includes(`'${e.dataset.datei}'`)) skripte[e.dataset.datei] = text(e.dataset.datei);
      const u = URL.createObjectURL(new Blob([`(${vorspann})(${JSON.stringify(skripte)});\n`, code], { type: 'text/javascript' }));
      super(u);
      this.addEventListener('message', e => {
        const h = e.data && e.data.__hol; if (!h) return; e.stopImmediatePropagation();
        datei(h).then(blob => this.postMessage({ __datei: { n: h, blob } }), () => this.postMessage({ __datei: { n: h } }));
      });
    }
  };
  /* Über file:// bekommt jede Kamera bei jedem Start eine neue Kennung. Gespeichert wird deshalb der Gerätename,
     bei baugleichen Kameras mit laufender Nummer. Namen gibt es erst nach der Kamerafreigabe. */
  const M = navigator.mediaDevices;
  if (M) {
    const liste = M.enumerateDevices.bind(M), oeffnen = M.getUserMedia.bind(M), echt = new Map(), fest = new Map(), einstellungen = MediaStreamTrack.prototype.getSettings;
    M.enumerateDevices = async () => {
      const n = {}, l = await liste(); echt.clear(); fest.clear();
      return l.map(d => {
        if (d.kind !== 'videoinput' || !d.label || !d.deviceId) return d;
        n[d.label] = (n[d.label] || 0) + 1; const id = `geraet:${d.label}#${n[d.label]}`; echt.set(id, d.deviceId); fest.set(d.deviceId, id);
        return { kind: d.kind, label: d.label, groupId: d.groupId, deviceId: id };
      });
    };
    M.getUserMedia = async o => {
      const id = o.video && o.video.deviceId && o.video.deviceId.exact;
      if (id && id.startsWith('geraet:')) {
        await M.enumerateDevices();
        if (!echt.has(id)) { const s = await oeffnen({ video: true }); await M.enumerateDevices(); s.getTracks().forEach(t => t.stop()); } // erst freigeben lassen, dann sind die Namen da
        o = { ...o, video: { ...o.video, deviceId: { exact: echt.get(id) || id } } };
      }
      const s = await oeffnen(o); await M.enumerateDevices(); return s;
    };
    MediaStreamTrack.prototype.getSettings = function () { const e = einstellungen.call(this); return fest.has(e.deviceId) ? { ...e, deviceId: fest.get(e.deviceId) } : e; };
  }
  try { localStorage.setItem('geladen', 'true'); } catch { /* Es wird nichts heruntergeladen, der Hinweis darauf entfällt */ }
})();
