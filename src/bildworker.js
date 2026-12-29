/* Verkleinert die Kamerabilder und erkennt doppelte, damit der Hauptprozess dafür keine Zeit braucht. Rechnet absichtlich auf dem Prozessor:
   Bilder von der Grafikkarte zurückzulesen müsste jedes Mal auf die laufende Erkennung warten. */
let c = null, g = null, vor = null; const kc = new OffscreenCanvas(80, 45), kg = kc.getContext('2d', { willReadFrequently: true });
onmessage = ({ data: { id, t, bild, w, h, pruefen } }) => {
  try {
    if (!c || c.width !== w || c.height !== h) { c = new OffscreenCanvas(w, h); g = c.getContext('2d', { alpha: false, willReadFrequently: true }); }
    g.drawImage(bild, 0, 0, w, h); bild.close(); const bmp = c.transferToImageBitmap(); let doppelt = false;
    if (pruefen) { kg.imageSmoothingQuality = 'medium'; kg.drawImage(bmp, 0, 0, 80, 45); const d = new Uint32Array(kg.getImageData(0, 0, 80, 45).data.buffer), v = vor; vor = d; doppelt = !!v && d.every((q, i) => q === v[i]); }
    postMessage({ id, t, bmp, doppelt }, [bmp]);
  } catch (e) { try { bild.close(); } catch {} postMessage({ id, t, err: String(e && e.message || e) }); }
};
