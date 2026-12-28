/* Erkennung im Hintergrund, damit die Kamera-Aufnahme flüssig bleibt. */
/* Die Bibliothek von Google meldet sonst jede Minute Nutzungsstatistik an Google. Hier darf nur geladen werden, was zum Programm gehört.
   Die CSP der Seite gilt in diesem Hintergrundprozess nicht. */
{
  const eigen = u => new URL(u, location.href).origin === location.origin, holen = self.fetch.bind(self), oeffnen = XMLHttpRequest.prototype.open;
  self.fetch = (u, o) => eigen(u instanceof Request ? u.url : u) ? holen(u, o) : Promise.reject(new TypeError('Fremde Adresse gesperrt'));
  XMLHttpRequest.prototype.open = function (m, u, ...r) { if (!eigen(u)) throw new TypeError('Fremde Adresse gesperrt'); return oeffnen.call(this, m, u, ...r); };
}
importScripts('vendor/vision_bundle.js');
let lm = null, mode = 'VIDEO', lastTs = 0;

const leer = new OffscreenCanvas(64, 64); leer.getContext('2d').fillRect(0, 0, 64, 64);

/* Bei zwei Grafikchips den schnelleren verlangen. Die Bibliothek bietet dafür keine Einstellung. */
{ const holen = OffscreenCanvas.prototype.getContext; OffscreenCanvas.prototype.getContext = function (art, o) { return holen.call(this, art, /^webgl/.test(art) ? { ...o, powerPreference: 'high-performance' } : o); }; }
let gpu = '';
function realGpu() {
  try {
    const gl = new OffscreenCanvas(8, 8).getContext('webgl2');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gpu = name.replace(/^ANGLE \((?:[^,]*, )?/, '').replace(/ ?(\(0x| Direct3D| vs_).*$/, '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|basic render|llvmpipe|software/i.test(name);
  } catch { return false; }
}
async function init(model, runningMode, forceCpu) {
  const buf = new Uint8Array(await (await fetch('vendor/' + model + '.task')).arrayBuffer());
  const files = { wasmLoaderPath: 'vendor/vision_wasm_internal.js', wasmBinaryPath: 'vendor/vision_wasm_internal.wasm' };
  mode = runningMode; runningMode = 'VIDEO';
  const make = delegate => Vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: buf.slice(), delegate }, runningMode, numPoses: 1,
    minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4,
    canvas: new OffscreenCanvas(16, 16)
  });
  const probe = leer;
  if (!forceCpu && realGpu()) {
    try { lm = await make('GPU'); run(probe, 1); return { ort: 'GPU', name: 'Grafikkarte ' + gpu }; } catch (e) { try { lm && lm.close(); } catch {} }
  }
  lm = await make('CPU'); run(probe, 2); return { ort: 'CPU', name: 'Prozessor' };
}
function run(img, ts) {
  // FEIN: Personenverfolgung ja, eingebaute Glättung nein. Große Zeitabstände schalten den Glättungsfilter praktisch ab,
  // sonst hinkt die Hand im schnellen Vorschwung etwa ein Bild hinterher. Einzelbild-Erkennung verliert dagegen verwischte Arme.
  lastTs = mode === 'FEIN' ? lastTs + 100000 : Math.max(lastTs + 1, Math.round(ts));
  return lm.detectForVideo(img, lastTs);
}
onmessage = async ev => {
  const d = ev.data;
  try {
    if (d.cmd === 'init') return postMessage({ id: d.id, ok: await init(d.model, d.mode, d.forceCpu) });
    if (d.cmd === 'reset') { run(leer, lastTs + 1); return postMessage({ id: d.id, ok: true }); } // leeres Bild beendet die Verfolgung
    const w = d.bmp.width, h = d.bmp.height, t0 = performance.now(), r = run(d.bmp, d.ts), ms = performance.now() - t0;
    d.bmp.close();
    const p = r.landmarks && r.landmarks[0];
    // Pixel statt normierter Werte, sonst stimmen die Winkel nicht
    postMessage({ id: d.id, ok: { w, h, ms, L: p ? p.map(q => [q.x * w, q.y * h, q.visibility ?? 1]) : null } });
  } catch (e) { try { d.bmp && d.bmp.close(); } catch {} postMessage({ id: d.id, err: String(e && e.message || e) }); }
};
