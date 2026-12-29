/* Treffererkennung auf der Dartscheibe, reine Rechnung ohne Oberfläche (läuft im Browser, in Electron und in Node).
   Ein Bild ist {w, h, d} mit d = RGBA-Bytes. Scheibenkoordinaten in mm: Mitte = 0/0, x nach rechts, y nach oben.
   Ablauf: Die Lage der Scheibe im Bild wird einmal bestimmt (Homographie plus eine Linsenverzeichnung). Danach
   zeigt der Unterschied zwischen dem Bild vor und nach dem Wurf den neuen Dart. Die Spitze ist das Ende, das der
   Scheibe zugewandt ist. Welches das ist, folgt aus der Lage der Kamera. */
(function (root) {
  'use strict';
  const RAD = Math.PI / 180, R = 170;
  const NUM = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const polar = (r, grad) => [r * Math.sin(grad * RAD), r * Math.cos(grad * RAD)];
  /* Diese vier Punkte klickt man beim Einrichten an: Draht zwischen zwei Feldern am Außenrand des Doppelrings */
  const ECKEN = [{ name: '5 und 20', p: polar(R, -9) }, { name: '13 und 6', p: polar(R, 81) }, { name: '17 und 3', p: polar(R, 171) }, { name: '8 und 11', p: polar(R, 261) }];
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const median = a => { const s = Float64Array.from(a).sort(); return s.length ? s[s.length >> 1] : NaN; };

  function solve(A, b) { // Gauß mit Pivotsuche
    const n = b.length, M = A.map((z, i) => [...z, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
      if (Math.abs(M[p][c]) < 1e-14) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let i = c + 1; i < n; i++) { const f = M[i][c] / M[c][c]; if (f) for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j]; }
    }
    const x = Array(n);
    for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return x;
  }

  /* Lage der Scheibe: q = [8 Homographiewerte, Verzeichnung]. Rechnet mit Scheibe/170 und Bild/Breite, damit alle Werte ähnlich groß sind. */
  class Lage {
    constructor(q, w, h) { this.q = q; this.w = w; this.h = h; this.inv = null; }
    toImg(x, y) {
      const q = this.q; x /= R; y /= R;
      const n = q[6] * x + q[7] * y + 1, u = (q[0] * x + q[1] * y + q[2]) / n, v = (q[3] * x + q[4] * y + q[5]) / n, f = 1 + q[8] * (u * u + v * v);
      return [u * f * this.w + this.w / 2, v * f * this.w + this.h / 2];
    }
    toBoard(px, py) {
      const q = this.q, a = (px - this.w / 2) / this.w, b = (py - this.h / 2) / this.w;
      let u = a, v = b; for (let i = 0; i < 12; i++) { const f = 1 + q[8] * (u * u + v * v); u = a / f; v = b / f; }
      if (!this.inv) { const [A, B, C, D, E, F, G, H] = q; this.inv = [E - F * H, C * H - B, B * F - C * E, F * G - D, A - C * G, C * D - A * F, D * H - E * G, B * G - A * H, A * E - B * D]; }
      const m = this.inv, n = m[6] * u + m[7] * v + m[8];
      return [R * (m[0] * u + m[1] * v + m[2]) / n, R * (m[3] * u + m[4] * v + m[5]) / n];
    }
    /* Bildpunkt eines Punkts z mm vor der Scheibe. Die Brennweite folgt aus der Homographie, ersatzweise üblicher Webcam-Wert. */
    toImg3(x, y, z) {
      if (!this.P) {
        const [a, b, c, d, e, f, g, h] = this.q; let F = Math.sqrt(-(a * b + d * e) / (g * h));
        if (!(F > 0.45 && F < 3)) { const n = g * g - h * h, F2 = Math.sqrt(-(a * a + d * d - b * b - e * e) / n); F = F2 > 0.45 && F2 < 3 ? F2 : 0.85; }
        const r1 = [a / F, d / F, g], r2 = [b / F, e / F, h], l = Math.sqrt(Math.hypot(...r1) * Math.hypot(...r2));
        const k = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]].map(x => x / l);
        // x rechts, y oben, z zum Werfer: Im Kamerasystem (z vom Betrachter weg) muss die Normale zur Kamera zeigen
        const s = k[0] * c / F + k[1] * f / F + k[2] > 0 ? -1 : 1;
        this.P = [k[0] * F * s, k[1] * F * s, k[2] * s]; this.F = F;
      }
      const q = this.q, P = this.P; x /= R; y /= R; z /= R;
      const n = q[6] * x + q[7] * y + 1 + P[2] * z, u = (q[0] * x + q[1] * y + q[2] + P[0] * z) / n, v = (q[3] * x + q[4] * y + q[5] + P[1] * z) / n, f = 1 + q[8] * (u * u + v * v);
      return [u * f * this.w + this.w / 2, v * f * this.w + this.h / 2];
    }
    /* Bildpunkte je mm an einer Stelle der Scheibe (Mittel beider Richtungen) */
    massstab(x, y) { const a = this.toImg(x - 5, y), b = this.toImg(x + 5, y), c = this.toImg(x, y - 5), d = this.toImg(x, y + 5); return Math.sqrt(Math.abs((b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])) / 100); }
    skaliert(w, h) { return new Lage(this.q.slice(), w, h); }
    /* Spiegelbild oder Rückansicht: Umlaufsinn der vier Eckpunkte prüfen */
    get gespiegelt() { const p = ECKEN.map(e => this.toImg(...e.p)); let s = 0; for (let i = 0; i < 4; i++) { const a = p[i], b = p[(i + 1) % 4]; s += a[0] * b[1] - a[1] * b[0]; } return s < 0; }
    get json() { return { q: this.q, w: this.w, h: this.h }; }
    static aus(j) { return new Lage(j.q, j.w, j.h); }
  }
  function ausPunkten(bild, w, h, brett = ECKEN.map(e => e.p)) {
    const A = [], B = [];
    bild.forEach((p, i) => { const x = brett[i][0] / R, y = brett[i][1] / R, u = (p[0] - w / 2) / w, v = (p[1] - h / 2) / w; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(u, v); });
    const q = solve(A, B); return q && q.every(isFinite) ? new Lage([...q, 0], w, h) : null;
  }

  /* ---------- Lage an Drähten und Ringen nachziehen ---------- */
  function kanaele(img) {
    const n = img.w * img.h, L = new Uint8Array(n), C = new Uint8Array(n), d = img.d;
    for (let i = 0, j = 0; i < n; i++, j += 4) { const r = d[j], g = d[j + 1], b = d[j + 2]; L[i] = (r * 77 + g * 150 + b * 29) >> 8; C[i] = Math.abs(r - g); } // |Rot - Grün|: hoch auf den Ringen, unabhängig von blauem Licht
    return { w: img.w, h: img.h, L, C };
  }
  const probe = (A, w, h, x, y) => {
    if (!(x >= 0 && y >= 0 && x < w - 1 && y < h - 1)) return NaN;
    const i = x | 0, j = y | 0, a = x - i, b = y - j, k = j * w + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + w] * (1 - a) + A[k + w + 1] * a) * b;
  };
  const PROBEN = (() => {
    const s = [];
    for (let k = 0; k < 20; k++) for (const r of [30, 45, 60, 75, 90, 113, 122, 131, 140, 149, 157]) s.push({ typ: 'L', r, w: k * 18 + 9, sig: k % 2 ? -1 : 1 }); // Feld k gerade = dunkel, im Uhrzeigersinn danach hell
    for (const [r, sig] of [[99, 1], [107, -1], [162, 1], [170, -1]]) for (let a = 0; a < 360; a += 4.5) if (Math.abs((a + 9) % 18) > 2 && Math.abs((a + 9) % 18) < 16) s.push({ typ: 'C', r, w: a, sig });
    return s;
  })();
  function verfeinern(img, lage, fenster = [16, 10, 6, 4, 3, 3], mitLinse = true) {
    const K = img.L ? img : kanaele(img), { w, h } = K; let q = lage.q.slice(), letzte = null;
    for (const [runde, mm] of fenster.entries()) {
      const cur = new Lage(q, w, h), pts = [];
      for (const s of PROBEN) {
        const b = polar(s.r, s.w), eps = s.typ === 'L' ? polar(s.r, s.w + 60 / s.r) : polar(s.r + 1, s.w);
        const p = cur.toImg(...b), p2 = cur.toImg(...eps); let nx = p2[0] - p[0], ny = p2[1] - p[1]; const pxmm = Math.hypot(nx, ny) / (s.typ === 'L' ? 60 / 57.2958 : 1);
        if (!(pxmm > 0.15)) continue; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
        const reach = Math.max(1.5, Math.min(mm, s.typ === 'L' ? s.r * 0.13 : mm) * pxmm), step = Math.max(0.5, reach / 24), br = Math.max(1, Math.min(4, 2.5 * pxmm)), A = K[s.typ];
        let best = -1, bo = 0; const val = [];
        for (let o = -reach; o <= reach + 1e-9; o += step) {
          let a = 0, c = 0; for (const f of [0.35, 0.7, 1]) { a += probe(A, w, h, p[0] + nx * (o - f * br), p[1] + ny * (o - f * br)); c += probe(A, w, h, p[0] + nx * (o + f * br), p[1] + ny * (o + f * br)); }
          const e = s.sig * (c - a) / 3; val.push(e); if (e > best) { best = e; bo = o; }
        }
        if (best < 14) continue;
        // Schwerpunkt der Kante statt Spitze: bei Plateaus durch die Mittelung sonst ungenau
        let sw = 0, so = 0; val.forEach((e, i) => { const o = -reach + i * step; if (e > 0.8 * best && Math.abs(o - bo) < 1.5 * br) { sw += e; so += e * o; } });
        pts.push({ b, nx, ny, t: [p[0] + nx * so / sw, p[1] + ny * so / sw], pxmm });
      }
      if (pts.length < 60) return null;
      const linse = mitLinse && runde >= 2, N = linse ? 9 : 8;
      for (let it = 0; it < 6; it++) {
        const c = new Lage(q, w, h), res = pts.map(o => { const p = c.toImg(...o.b); return (p[0] - o.t[0]) * o.nx + (p[1] - o.t[1]) * o.ny; });
        const sc = Math.max(0.3, 1.48 * median(res.map(Math.abs))), J = [];
        for (let k = 0; k < N; k++) { const e = 1e-5, q2 = q.slice(); q2[k] += e; const c2 = new Lage(q2, w, h); J.push(pts.map((o, i) => { const p = c2.toImg(...o.b); return ((p[0] - o.t[0]) * o.nx + (p[1] - o.t[1]) * o.ny - res[i]) / e; })); }
        const A = Array.from({ length: N }, () => Array(N).fill(0)), B = Array(N).fill(0);
        pts.forEach((o, i) => { const z = res[i] / (2.5 * sc); if (Math.abs(z) >= 1) return; const g = (1 - z * z) ** 2; for (let a = 0; a < N; a++) { B[a] -= g * J[a][i] * res[i]; for (let b = 0; b < N; b++) A[a][b] += g * J[a][i] * J[b][i]; } });
        for (let a = 0; a < N; a++) A[a][a] *= 1 + 1e-6;
        if (N === 9) A[8][8] += pts.length * w * w * 1e-5; // Verzeichnung nur, wenn das Bild sie klar zeigt
        const dq = solve(A, B); if (!dq || !dq.every(isFinite)) return null;
        for (let k = 0; k < N; k++) q[k] += dq[k];
        letzte = median(res.map((r, i) => Math.abs(r) / pts[i].pxmm));
      }
    }
    const neu = new Lage(q, w, h); neu.rest = letzte; neu.guete = guete(K, neu); return neu;
  }
  /* Anteil der Stellen, an denen Hell/Dunkel und Ringfarbe zum Gitter passen. Falsch gedrehtes oder verschobenes Gitter liegt um 0,5. */
  function guete(img, lage) {
    const K = img.L ? img : kanaele(img), { w, h, L, C } = K, at = (A, r, a) => { const p = lage.toImg(...polar(r, a)); return probe(A, w, h, p[0], p[1]); };
    let ok = 0, n = 0, aussen = 0;
    for (let k = 0; k < 20; k++) for (const r of [35, 55, 75, 90, 115, 130, 145, 155]) { const a = at(L, r, k * 18 + 4.5), b = at(L, r, k * 18 + 13.5); if (isNaN(a) || isNaN(b)) { aussen++; continue; } n++; if ((k % 2 ? a - b : b - a) > 8) ok++; }
    for (let a = 0; a < 360; a += 9) for (const [r, i, o] of [[103, 94, 112], [166, 157, 176]]) { const c = at(C, r, a), x = at(C, i, a), y = at(C, o, a); if (isNaN(c + x + y)) { aussen++; continue; } n++; if (c > x + 10 && c > y + 10) ok++; }
    return aussen > 0.25 * (n + aussen) ? 0 : ok / (n + aussen);
  }

  /* ---------- Scheibe ohne Klicks finden ---------- */
  function finden(img) {
    const f = Math.max(1, Math.round(img.w / 640)), w = Math.floor(img.w / f), h = Math.floor(img.h / f), M = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * f * img.w + x * f) * 4, r = img.d[i], g = img.d[i + 1], b = img.d[i + 2], m = Math.max(r, g, b);
      if (m > 45 && ((r - Math.max(g, b) > 0.28 * m) || (g - r > 0.22 * m && g >= b * 0.95))) M[y * w + x] = r > g ? 1 : 2;
    }
    // Suche nach Mittelpunkten: Bull = kleiner roter Fleck mit Grün ringsum; für jeden Kandidaten Ellipse der äußeren Ringkante anpassen
    const lab = flecken(M, w, h, v => v === 1).filter(c => c.n >= 3 && c.n < w * h * 0.004 && c.x1 - c.x0 < w * 0.06 && c.y1 - c.y0 < w * 0.06), K = kanaele(img);
    const kand = [];
    for (const c of lab) {
      const cx = c.sx / c.n, cy = c.sy / c.n, rr = Math.max(c.x1 - c.x0, c.y1 - c.y0) / 2 + 1; let gr = 0, tot = 0;
      for (let a = 0; a < 16; a++) { tot++; for (let k = 1; k <= 2.2; k += 0.2) { const x = Math.round(cx + rr * k * Math.cos(a * Math.PI / 8)), y = Math.round(cy + rr * k * Math.sin(a * Math.PI / 8)); if (M[y * w + x] === 2) { gr++; break; } } }
      if (gr >= 0.6 * tot) kand.push([cx, cy, gr / tot]);
    }
    let best = null;
    for (const [cx, cy] of kand.sort((a, b) => b[2] - a[2]).slice(0, 8)) {
      // Von der Mitte nach außen: erst Triple-, dann Doppelring. Ende des zweiten farbigen Abschnitts merken
      const pts = [];
      for (let a = 0; a < 360; a += 2) {
        const dx = Math.cos(a * RAD), dy = Math.sin(a * RAD), runs = []; let on = -1, off = 0;
        for (let r = 8; r < w; r += 0.5) { const x = Math.round(cx + dx * r), y = Math.round(cy + dy * r); if (x < 0 || y < 0 || x >= w || y >= h) break; if (M[y * w + x]) { if (on < 0) on = r; off = r; } else if (on >= 0 && r - off > 1.5) { runs.push([on, off]); on = -1; } }
        for (let i = 1; i < runs.length; i++) { const q = runs[i - 1][1] / runs[i][1]; if (q > 0.5 && q < 0.74 && runs[i][1] - runs[i][0] < 0.16 * runs[i][1]) { pts.push([cx + dx * (runs[i][1] + 0.5), cy + dy * (runs[i][1] + 0.5)]); break; } }
      }
      if (pts.length < 40) continue;
      const C = kegel(pts, w); if (!C) continue;
      const g = ausKegel(C, [(cx + 0.5) * f, (cy + 0.5) * f], f, img.w, img.h); if (!g) continue;
      // Drehung: Raster in 3-Grad-Schritten, dann Lage mit der 20 möglichst weit oben
      let top = [];
      for (let a = 0; a < 36; a += 3) { const l = g(a); top.push([guete(K, l), a]); }
      top.sort((a, b) => b[0] - a[0]);
      let l = null; for (const [, a] of top.slice(0, 3)) { const v = verfeinern(K, g(a)); if (v && (!l || v.guete > l.guete)) l = v; }
      if (!l || l.guete < 0.75) continue;
      const m = l.toImg(0, 0); let bd = null;
      for (let k = 0; k < 10; k++) { const d = drehen(l, k * 36), p = d.toImg(0, R), q = Math.hypot(p[0] - m[0], p[1] - m[1]), c = (m[1] - p[1]) / q; if (!bd || c > bd[0]) bd = [c, d]; }
      bd[1].rest = l.rest; bd[1].guete = l.guete; if (!best || l.guete > best.guete) best = bd[1];
    }
    return best;
  }
  function drehen(l, grad) { // Scheibe im Bild um grad im Uhrzeigersinn weiterdrehen (36 = zwei Felder)
    const c = Math.cos(grad * RAD), s = Math.sin(grad * RAD), q = l.q, r = [q[0] * c - q[1] * s, q[0] * s + q[1] * c, q[2], q[3] * c - q[4] * s, q[3] * s + q[4] * c, q[5], q[6] * c - q[7] * s, q[6] * s + q[7] * c, q[8]];
    const n = new Lage(r, l.w, l.h); n.rest = l.rest; n.guete = l.guete; return n;
  }
  function kegel(P, w) { // robuste Ellipse a x² + b xy + c y² + d x + e y = 1 um den Schwerpunkt
    const mx = P.reduce((s, p) => s + p[0], 0) / P.length, my = P.reduce((s, p) => s + p[1], 0) / P.length; let g = P.map(() => 1), x;
    for (let it = 0; it < 12; it++) {
      const A = Array.from({ length: 5 }, () => Array(5).fill(0)), B = Array(5).fill(0);
      P.forEach((p, i) => { const u = (p[0] - mx) / w, v = (p[1] - my) / w, z = [u * u, u * v, v * v, u, v]; for (let a = 0; a < 5; a++) { B[a] += g[i] * z[a]; for (let b = 0; b < 5; b++) A[a][b] += g[i] * z[a] * z[b]; } });
      x = solve(A, B); if (!x) return null;
      const r = P.map(p => { const u = (p[0] - mx) / w, v = (p[1] - my) / w; return Math.sqrt(Math.max(0, x[0] * u * u + x[1] * u * v + x[2] * v * v + x[3] * u + x[4] * v)) - 1; }), s = Math.max(0.004, 1.48 * median(r.map(Math.abs)));
      g = r.map(q => { const z = q / (3 * s); return Math.abs(z) < 1 ? (1 - z * z) ** 2 : 0; });
    }
    if (4 * x[0] * x[2] - x[1] ** 2 <= 0) return null;
    return { x, mx, my, w };
  }
  function ausKegel(C, bull, f, W, H) { // Kegelschnitt + Bild der Mitte legen die Homographie bis auf eine Drehung fest
    const [a, b, c, d, e] = C.x, t = [[a, b / 2, d / 2], [b / 2, c, e / 2], [d / 2, e / 2, -1]];
    const o = [(bull[0] / f - 0.5 - C.mx) / C.w, (bull[1] / f - 0.5 - C.my) / C.w, 1], mul = v => t.map(z => z[0] * v[0] + z[1] * v[1] + z[2] * v[2]), dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const l = mul(o), k = dot(o, l); if (!(k < 0)) return null; // Mitte muss in der Ellipse liegen
    const auf = v => { const s = dot(v, l) / k; return v.map((x, i) => x - s * o[i]); }; // konjugierte Richtungen
    let u = auf([1, 0, 0]), n = Math.sqrt(dot(u, mul(u)) / -k); u = u.map(x => x / n);
    let v = auf([0, -1, 0]); const s = dot(v, mul(u)) / dot(u, mul(u)); v = v.map((x, i) => x - s * u[i]); n = Math.sqrt(dot(v, mul(v)) / -k); v = v.map(x => x / n);
    if (![...u, ...v].every(isFinite)) return null;
    const bild = (x, y) => { const p = [0, 1, 2].map(i => o[i] + x * u[i] + y * v[i]); return [((p[0] / p[2]) * C.w + C.mx + 0.5) * f, ((p[1] / p[2]) * C.w + C.my + 0.5) * f]; };
    return grad => ausPunkten(ECKEN.map((_, i) => { const p = polar(1, -9 + 90 * i + grad); return bild(p[0], p[1]); }), W, H);
  }
  function flecken(M, w, h, ja) {
    const L = new Int32Array(w * h), out = [], st = [];
    for (let i = 0; i < M.length; i++) {
      if (L[i] || !ja(M[i])) continue;
      const c = { id: out.length + 1, n: 0, sx: 0, sy: 0, x0: w, x1: 0, y0: h, y1: 0 }; out.push(c); L[i] = c.id; st.push(i);
      while (st.length) {
        const k = st.pop(), x = k % w, y = (k / w) | 0; c.n++; c.sx += x; c.sy += y; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b, j = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !L[j] && ja(M[j])) { L[j] = c.id; st.push(j); } }
      }
    }
    out.L = L; return out;
  }

  /* ---------- Neuen Dart finden ---------- */
  /* Unterschied zweier Bilder, Helligkeitsschwankung der Kamera herausgerechnet, leicht geglättet */
  function unterschied(vor, nach, maske) {
    const { w, h } = nach, n = w * h, a = vor.d, b = nach.d, D = new Uint8Array(n), gain = [1, 1, 1], off = [0, 0, 0];
    // Gerade durch dunkle und helle Stellen: Ändert sich das Licht, verschieben sich dunkle Felder anders als helle
    for (let c = 0; c < 3; c++) {
      const q = []; for (let i = 0; i < n; i += 37) { if (maske && !maske[i]) continue; const x = a[i * 4 + c], y = b[i * 4 + c]; if (x > 3 && x < 240 && y > 3 && y < 245) q.push([x, y]); } if (q.length < 200) continue;
      q.sort((u, v) => u[0] + u[1] - v[0] - v[1]); const k = Math.floor(q.length / 3), m = (l, j) => mean(l.map(z => z[j])), mitte = l => { const d = median(l.map(z => z[1] - z[0])), g = l.filter(z => Math.abs(z[1] - z[0] - d) < 12); return [m(g, 0), m(g, 1)]; }, u = mitte(q.slice(0, k)), o = mitte(q.slice(-k));
      gain[c] = o[0] - u[0] > 15 ? Math.min(1.4, Math.max(0.7, (o[1] - u[1]) / (o[0] - u[0]))) : 1; off[c] = Math.min(30, Math.max(-30, (u[1] + o[1]) / 2 - gain[c] * (u[0] + o[0]) / 2));
    }
    const roh = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) { if (maske && !maske[i]) continue; let m = 0; for (let c = 0; c < 3; c++) { const e = Math.abs(Math.max(0, Math.min(255, a[j + c] * gain[c] + off[c])) - b[j + c]); if (e > m) m = e; } roh[i] = m; }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; D[i] = (4 * roh[i] + 2 * (roh[i - 1] + roh[i + 1] + roh[i - w] + roh[i + w]) + roh[i - w - 1] + roh[i - w + 1] + roh[i + w - 1] + roh[i + w + 1]) >> 4; }
    return D;
  }
  /* Bereich, in dem ein steckender Dart zu sehen sein kann: Scheibe bis 215 mm Radius, bis 190 mm davor */
  function bereich(lage) {
    const { w, h } = lage, M = new Uint8Array(w * h), P = [];
    for (let a = 0; a < 360; a += 10) { const [x, y] = polar(215, a); P.push(lage.toImg(x, y), lage.toImg3(x, y, 190)); }
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const hull = [], cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    for (const Q of [P, [...P].reverse()]) { const s = hull.length; for (const p of Q) { while (hull.length >= s + 2 && cr(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop(); hull.push(p); } hull.pop(); }
    for (let y = 0; y < h; y++) { let lo = Infinity, hi = -Infinity; hull.forEach((p, i) => { const q = hull[(i + 1) % hull.length]; if ((p[1] <= y) !== (q[1] <= y)) { const x = p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0]); lo = Math.min(lo, x); hi = Math.max(hi, x); } }); for (let x = Math.max(0, Math.ceil(lo)); x <= Math.min(w - 1, hi); x++) M[y * w + x] = 1; }
    return M;
  }
  function erkennen(vor, nach, lage, opt = {}) {
    const { w, h } = nach, maske = opt.maske || bereich(lage), D = unterschied(vor, nach, maske);
    const hist = new Uint32Array(256); let n = 0; for (let i = 0; i < D.length; i += 3) if (maske[i]) { hist[D[i]]++; n++; }
    let s = 0, med = 0; while (med < 255 && (s += hist[med]) < n / 2) med++;
    const T = Math.max(12, med * 3 + 5), t2 = Math.max(9, med * 2 + 4);
    let voll = 0; const M = new Uint8Array(w * h); for (let i = 0; i < D.length; i++) if (D[i] > T) { M[i] = 1; voll++; }
    const flaeche = maske.reduce((a, b) => a + b, 0);
    if (voll > 0.22 * flaeche) return { grund: 'verdeckt', anteil: voll / flaeche };
    const mitte = lage.massstab(0, 0), fl = flecken(M, w, h, v => v).filter(c => c.n > Math.max(6, 6 * mitte * mitte));
    if (!fl.length) return { grund: 'nichts', anteil: voll / flaeche };
    // Bildpunkte der brauchbaren Flecken, höchstens etwa 2500
    const ids = new Uint8Array(fl.reduce((m, c) => Math.max(m, c.id), 0) + 1); fl.forEach(c => ids[c.id] = 1);
    const LB = flecken(M, w, h, v => v).L, alle = []; for (let i = 0; i < M.length; i++) if (LB[i] && ids[LB[i]]) alle.push(i);
    const st = Math.max(1, Math.floor(alle.length / 2500)), P = alle.filter((_, i) => i % st === 0).map(i => [i % w, (i / w) | 0]);
    // Erwartete Richtung eines Darts an einer Stelle: von der Scheibe weg auf den Werfer zu
    const richtung = (x, y) => { let b = lage.toBoard(x, y); const r = Math.hypot(...b); if (!(r < 230)) b = b.map(v => v / r * 230); const p = lage.toImg(...b), q = lage.toImg3(...b, 130); return [q[0] - p[0], q[1] - p[1]]; };
    let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const laengeBild = Math.hypot(...richtung(...lage.toImg(0, 0))), breit = Math.max(1.6, 3.2 * mitte), luecke = laengeBild * 0.35 / (2 * breit);
    let best = null;
    for (let it = 0; it < 500; it++) {
      const a = P[(rnd() * P.length) | 0], b = P[(rnd() * P.length) | 0]; let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy); if (l < 0.2 * laengeBild || l > 1.8 * laengeBild) continue; dx /= l; dy /= l;
      const e = richtung(a[0], a[1]), el = Math.hypot(...e); let c = (dx * e[0] + dy * e[1]) / el; if (c < 0) { dx = -dx; dy = -dy; c = -c; } if (c < 0.72) continue; // bis 44 Grad im Bild: schräg steckende Darts
      const bins = new Map(); for (const p of P) { const X = p[0] - a[0], Y = p[1] - a[1]; if (Math.abs(X * dy - Y * dx) <= breit) { const k = Math.round((X * dx + Y * dy) / (2 * breit)); bins.set(k, Math.min(3, (bins.get(k) || 0) + 1)); } }
      // längster Abschnitt. Ein schwarzer Schaft ist vor schwarzem Feld unsichtbar, solche Lücken bis etwa 45 mm kosten nur Punkte
      const ks = [...bins.keys()].sort((x, y) => x - y); let cur = 0, von = ks[0], pr = ks[0] - 1, bs = 0, bv = 0, bb = 0; for (const k of ks) { const lu = k - pr - 1; if (lu > 2) { cur -= 0.5 * lu; if (cur < 0 || lu > luecke) { cur = 0; von = k; } } cur += bins.get(k); pr = k; if (cur > bs) { bs = cur; bv = von; bb = k; } }
      const sc = bs * (0.6 + 0.4 * c); if (!best || sc > best.sc) best = { sc, a, dx, dy, von: bv * 2 * breit, bis: bb * 2 * breit };
    }
    if (!best) return { grund: 'form', anteil: voll / flaeche };
    // Achse an den schmalen Querschnitten (Barrel, Schaft) nachziehen, Flights sind breit und oft schief
    let { a, dx, dy, von, bis } = best; const an = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < w && y < h ? D[y * w + x] : 0; };
    const achse = (von, bis, weit, max) => {
      const S = [];
      for (let t = von; t <= bis; t += 1) { let sw = 0, sq = 0, lo = 1e9, hi = -1e9; for (let q = -weit; q <= weit; q += 0.5) { const v = an(a[0] + dx * t - dy * q, a[1] + dy * t + dx * q); if (v > T) { sw += v; sq += v * q; if (q < lo) lo = q; if (q > hi) hi = q; } } if (sw && hi - lo < max) S.push([t, sq / sw, 1 / (1 + (hi - lo) / mitte)]); }
      if (S.length < 6) return false;
      let g = S.map(z => z[2]), m = 0, k = 0;
      for (let r = 0; r < 8; r++) { let A = 0, B = 0, C = 0, E = 0, F = 0; S.forEach((z, i) => { A += g[i]; B += g[i] * z[0]; C += g[i] * z[0] ** 2; E += g[i] * z[1]; F += g[i] * z[0] * z[1]; }); const det = A * C - B * B; if (Math.abs(det) < 1e-9) break; k = (C * E - B * F) / det; m = (A * F - B * E) / det; const rs = S.map(z => z[1] - k - m * z[0]), sg = Math.max(0.4, 1.48 * median(rs.map(Math.abs))); g = rs.map((x, i) => { const z = x / (3 * sg); return Math.abs(z) < 1 ? S[i][2] * (1 - z * z) ** 2 : 0; }); }
      if (Math.abs(m) > 0.5) return false;
      a = [a[0] - dy * k, a[1] + dx * k]; const nx = dx - dy * m, ny = dy + dx * m, l = Math.hypot(nx, ny); dx = nx / l; dy = ny / l; return true;
    };
    for (let it = 0; it < 4; it++) if (!achse(von, bis, 9 * mitte, 11 * mitte)) break;
    // Spitze, Schritt 1: deutliche Abschnitte auf der Achse bis zur Scheibe hin verbinden. Dunkler Schaft vor dunklem Feld oder heller Barrel
    // vor hellem Feld ergibt Lücken, daher sind anfangs etwa 45 mm Dartlänge ohne Unterschied erlaubt.
    const mitteT = von + 0.5 * (bis - von), pq = [a[0] + dx * mitteT, a[1] + dy * mitteT], jeMm = Math.max(0.3 * mitte, Math.hypot(...richtung(...pq)) / 130);
    const auf = t => { let m = 0, su = 0; for (const q of [-0.8, 0, 0.8]) { const v = an(a[0] + dx * t - dy * q, a[1] + dy * t + dx * q); su += v; if (v > m) m = v; } return [m, su / 3]; };
    let spitze = von + 0.6 * (bis - von);
    const vor1 = weit => { let lauf = 0; for (let t = spitze; t > spitze - weit * jeMm; t -= 0.5) { if (auf(t)[0] > T) { if (++lauf >= 5) spitze = t; } else lauf = 0; } };
    vor1(48);
    // Der Barrel zeigt genauer auf die Spitze als der ganze Dart mit seinen Flights: Achse vorn neu bestimmen und noch einmal vorlaufen
    for (let it = 0; it < 2; it++) { achse(spitze, spitze + 62 * jeMm, 6 * mitte, 9 * mitte); spitze += 25 * jeMm; vor1(28); }
    // Schritt 2: Die dünne Stahlspitze ist schwach. Weitergehen, solange die Achse klar stärker ist als ihre Umgebung.
    const fen = (t, d) => { let v = 0; for (let k = -1; k <= 1; k++) v += an(a[0] + dx * (t + k) - dy * d, a[1] + dy * (t + k) + dx * d); return v / 3; }, weg = Math.max(4, 5 * mitte);
    for (let t = spitze, l = 0; t > spitze - 45 * jeMm && l <= Math.max(2, 2 * jeMm); t -= 0.5) { const v = (fen(t, -0.7) + fen(t, 0) + fen(t, 0.7)) / 3, u = (fen(t, weg) + fen(t, -weg) + fen(t, weg + 2) + fen(t, -weg - 2)) / 4; if (v > t2 && v > 1.8 * u + 3) { spitze = t; l = 0; } else l += 0.5; }
    const px = [a[0] + dx * spitze, a[1] + dy * spitze], brett = lage.toBoard(...px), soll = Math.hypot(...richtung(...px)), len = (bis - spitze) / soll;
    const r = Math.hypot(...brett), erw = richtung(...px), winkel = Math.acos(Math.min(1, Math.abs(dx * erw[0] + dy * erw[1]) / soll)) / RAD;
    // Rest: Wie viel der veränderten Fläche gehört nicht zum Dart (Hand, Schatten, zweiter Dart)?
    let drin = 0; for (const p of P) { const X = p[0] - a[0], Y = p[1] - a[1], q = Math.abs(X * dy - Y * dx), u = X * dx + Y * dy; if (q < 26 * mitte && u > spitze - 3 && u < bis + 30 * mitte) drin++; }
    const eigen = drin / P.length;
    if (len < 0.2 || r > 232) return { grund: 'form', px, brett, len, anteil: voll / flaeche };
    // Ein ganzer Dart ist etwa 1,2 bis 2 mal so lang wie soll. Kürzer heißt: Der vordere Teil wurde nicht gesehen.
    const sicher = eigen > 0.6 && len > 1.1 && len < 2.1 && winkel < 35 && r < 215;
    return { x: brett[0], y: brett[1], px, ende: [a[0] + dx * bis, a[1] + dy * bis], sicher, len, winkel, eigen, anteil: voll / flaeche };
  }

  /* ---------- Laufende Beobachtung ---------- */
  const KW = 320;
  /* Kleines Graubild (320 breit) aus RGBA-Daten, nur der Bereich der Scheibe zählt */
  function klein(d, maske) { const g = new Uint8Array(maske.length); for (let i = 0, j = 0; i < g.length; i++, j += 4) if (maske[i]) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; return g; }
  /* Bekommt kleine Graubilder und meldet, wann sich auf der Scheibe etwas geändert hat und wieder Ruhe herrscht. */
  class Waechter {
    constructor(maske) { this.maske = maske; this.n = maske.reduce((a, b) => a + b, 0) || 1; this.reset(); }
    reset() { this.alt = null; this.ruhig = null; this.bewegt = 0; this.still = 0; this.start = 0; }
    /* Antwort: null, 'ruhe' (Bild taugt als neues Vorher-Bild) oder {seit} = Änderung abgeschlossen */
    push(t, g) {
      const alt = this.alt; this.alt = { t, g }; if (!alt) { this.still = t; return null; }
      const jetzt = this.anders(alt.g, g);
      if (jetzt > 0.0012) { if (!this.bewegt) this.start = t; this.bewegt = 1; this.still = t; return null; }
      if (t - this.still < 260) return null;
      if (this.bewegt || !this.ruhig) { const war = this.bewegt; this.bewegt = 0; const neu = this.ruhig ? this.anders(this.ruhig, g) : 0; this.ruhig = g; return war && neu > 0.0008 ? { seit: this.start } : 'ruhe'; }
      if (this.anders(this.ruhig, g) > 0.004) { this.ruhig = g; return { seit: t }; }
      return 'ruhe';
    }
    anders(a, b) { // Anteil deutlich veränderter Punkte, mittlere Helligkeitsänderung abgezogen
      const M = this.maske; let s = 0, n = 0; for (let i = 0; i < a.length; i++) if (M[i]) s += b[i] - a[i]; s /= this.n;
      for (let i = 0; i < a.length; i++) if (M[i] && Math.abs(b[i] - a[i] - s) > 16) n++; return n / this.n;
    }
  }
  const api = { ECKEN, NUM, Lage, ausPunkten, verfeinern, guete, finden, drehen, erkennen, bereich, unterschied, Waechter, klein, KW, polar };
  if (typeof module !== 'undefined') module.exports = api; else root.Scheibe = api;
})(typeof self !== 'undefined' ? self : this);
