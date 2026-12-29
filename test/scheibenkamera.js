/* Läuft im Browser: Die Kamera „scheibe“ zeigt eine Dartscheibe. Zu jedem Wurf steckt 250 ms nach dem Abwurf ein Dart an bekannter Stelle,
   nach drei Würfen zieht eine Hand sie heraus. dunkel, wackel (Pixel, zittert nach dem Einschlag) und regel (Helligkeit schwankt) und rausch (Bildrauschen) erschweren das Bild. */
module.exports = ({ takt, dunkel = 1, wackel = 0, regel = 0, rausch = 0 }) => {
  const W = 1280, H = 720, L = Scheibe.ausPunkten([[440, 70], [640, 235], [520, 480], [330, 290]].map(p => [p[0] * 1.2, p[1] * 1.2 + 10]), W, H), mal = f => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); f(x); return c; };
  const leer = mal(x => {
    const im = x.createImageData(W, H), d = im.data;
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
      const [bx, by] = L.toBoard(u, v), r = Math.hypot(bx, by), a = (Math.atan2(bx, by) * 180 / Math.PI + 369) % 360, k = Math.floor(a / 18), o = a % 18, draht = r > 16 && r < 172 && Math.min(o, 18 - o) * r * Math.PI / 180 < .7, f = k % 2 ? [40, 120, 70] : [190, 50, 45];
      const c = r < 6.35 ? [190, 50, 45] : r < 15.9 ? [40, 120, 70] : r > 225 ? [95, 85, 75] : r > 170 ? [24, 25, 27] : draht ? [150, 150, 150] : (r > 99 && r < 107) || r > 162 ? f : k % 2 ? [215, 200, 165] : [32, 33, 35], i = (v * W + u) * 4;
      for (let q = 0; q < 3; q++) d[i + q] = c[q] * dunkel; d[i + 3] = 255;
    } x.putImageData(im, 0, 0);
  });
  window.STECKT = k => Scheibe.polar(25 + (k * 47) % 140, (k * 131 + 20) % 360); // Abstand und Winkel wechseln, Nachbarn liegen weit auseinander
  const dart = (x, p) => { for (let z = 150; z >= 0; z -= .5) { const q = L.toImg3(p[0] + z * .08, p[1] + z * .12, z), m = L.massstab(...p) * (1 + z / 1500); x.fillStyle = `rgb(${(z < 30 ? [170, 165, 150] : z < 80 ? [120, 122, 128] : z < 115 ? [25, 25, 30] : [40, 90, 200]).map(v => v * dunkel)})`; x.beginPath(); x.arc(q[0], q[1], (z < 30 ? 1 : z < 80 ? 3.4 : z < 115 ? 2 : 17) * m, 0, 7); x.fill(); } };
  const fertig = new Map(), bild = (v, n) => { if (!n) return leer; const s = v + '/' + n; if (!fertig.has(s)) { fertig.set(s, mal(x => { x.drawImage(bild(v, n - 1), 0, 0); dart(x, STECKT(v + n - 1)); })); if (fertig.size > 8) fertig.delete(fertig.keys().next().value); } return fertig.get(s); };
  const korn = rausch && mal(x => { const im = x.createImageData(W, H), d = im.data; for (let i = 0; i < d.length; i++) d[i] = i % 4 < 3 ? (Math.random() + Math.random()) * rausch : 255; x.putImageData(im, 0, 0); });
  window.WERFEN = false;
  KAM.male = (g, n, z) => {
    if (n !== 'scheibe') return; const T = z - T0, k = Math.floor(T / takt), t = T - k * takt, v = k - k % 3, ab = window.WERFEN === false ? 1e9 : WERFEN; let da = 0; for (let i = v; i <= k; i++) if (i >= ab && (i < k || t > 1815)) da++;
    const zieht = k % 3 === 2 && t > 3000 && k >= ab; if (zieht && t > 3400) da = 0;
    // Darts vor dem ersten gezählten Wurf fehlen, deshalb zählt die Reihe ab dem ersten sichtbaren
    const von = Math.max(v, ab), zit = t > 1815 && k >= ab ? wackel * Math.exp((1815 - t) / 200) : 0; g.drawImage(bild(von, da), zit * Math.sin(z / 9), zit * Math.cos(z / 13));
    if (zieht) { g.fillStyle = `rgb(${[200, 150, 120].map(c => c * dunkel)})`; const a = (t - 3000) / (takt - 3000); g.beginPath(); g.ellipse(1100 - 700 * Math.sin(a * Math.PI), 350, 190, 90, 0, 0, 7); g.fill(); }
    if (rausch) { const a = Math.random() * W | 0, b = Math.random() * H | 0; g.globalCompositeOperation = 'lighter'; for (const u of [a, a - W]) for (const v of [b, b - H]) g.drawImage(korn, u, v); g.globalCompositeOperation = 'source-over'; }
    if (regel) { g.fillStyle = `rgba(255,255,255,${.04 * regel * (Math.sin(z / 2300) + 1)})`; g.fillRect(0, 0, W, H); }
    return true; // ohne Zeitstreifen, der läge im Bereich der Darts
  };
};
