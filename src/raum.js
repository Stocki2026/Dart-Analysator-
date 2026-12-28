/* Mehrere Kameras zeitlich abgleichen und Körperpunkte im Raum berechnen. Reine Rechnung ohne Oberfläche.
   Eine Aufnahme ist {id: [{t, L, w, h}, ...]} je Kamera, L wie in analysis.js (33 Punkte in Pixeln).
   Raum: x zur Scheibe, y nach links (Blick zur Scheibe), z nach oben, in Metern.
   Zeit: Bild der Kamera mit Stempel t zeigt den Augenblick t - dt der Bezugskamera (dt > 0: Kamera hinkt hinterher). */
(function (root) {
  'use strict';
  const A = typeof module !== 'undefined' ? require('./analysis.js') : root.Analysis;
  const PKT = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
  // Knochen mit Länge als Anteil der Körpergröße (Winter). null: nur gleich bleibend, Länge unbekannt
  const KNOCHEN = [[11, 13, .186], [12, 14, .186], [13, 15, .146], [14, 16, .146], [23, 25, .245], [24, 26, .245], [25, 27, .246], [26, 28, .246], [11, 12, null], [23, 24, null], [11, 23, null], [12, 24, null]];
  const TAUSCH = [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 18, 17, 20, 19, 22, 21, 24, 23, 26, 25, 28, 27, 30, 29, 32, 31];
  const F0 = .5 / Math.tan(35 * Math.PI / 180); // Brennweite in Bildbreiten bei 70 Grad
  const SICHT = .5, PX = .006;                  // Mindest-Sichtbarkeit, übliche Streuung der Punkte in Bildbreiten
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const n = len(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  const winkel = (a, b, c) => Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(a, b)), unit(sub(c, b)))))) * 180 / Math.PI;

  /* ---------- Kamera: {R: 3 Achsen (rechts, unten, vorn), C: Ort, f, dt, spiegel} ---------- */
  function blick(C, ziel) {
    const v = unit(sub(ziel, C)); let r = cross(v, [0, 0, 1]);
    r = len(r) < .15 ? [0, -1, 0] : unit(r); // senkrecht nach unten: Bildbreite längs oder quer wird später gedreht
    return [r, cross(v, r), v];
  }
  function drehe(R, w) { // kleine Drehung im Kamerasystem
    const a = len(w); if (a < 1e-12) return R;
    const [x, y, z] = [w[0] / a, w[1] / a, w[2] / a], c = Math.cos(a), s = Math.sin(a), k = 1 - c;
    const M = [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]];
    return M.map(m => [0, 1, 2].map(j => m[0] * R[0][j] + m[1] * R[1][j] + m[2] * R[2][j]));
  }
  function projiziere(K, X) { const d = sub(X, K.C), z = dot(K.R[2], d); return [K.f * dot(K.R[0], d) / z, K.f * dot(K.R[1], d) / z, z]; }
  /* Punkt mit kleinstem gewichtetem Abstand zu allen Sehstrahlen. obs: [{K, u, v, s}] */
  function treffpunkt(obs) {
    let X = null;
    for (let it = 0; it < 2; it++) {
      let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, p = 0, q = 0, r = 0;
      for (const o of obs) {
        const R = o.K.R, F = o.K.f, C = o.K.C, x = R[0][0] * o.u + R[1][0] * o.v + R[2][0] * F, y = R[0][1] * o.u + R[1][1] * o.v + R[2][1] * F, z = R[0][2] * o.u + R[1][2] * o.v + R[2][2] * F, n = 1 / Math.sqrt(x * x + y * y + z * z), i = x * n, j = y * n, k = z * n;
        const T = X ? Math.max(.3, len(sub(X, C))) / F : 1, w = o.s / (T * T);
        const xx = w * (1 - i * i), xy = -w * i * j, xz = -w * i * k, yy = w * (1 - j * j), yz = -w * j * k, zz = w * (1 - k * k);
        a += xx; b += xy; c += xz; d += yy; e += yz; f += zz;
        p += xx * C[0] + xy * C[1] + xz * C[2]; q += xy * C[0] + yy * C[1] + yz * C[2]; r += xz * C[0] + yz * C[1] + zz * C[2];
      }
      const A1 = d * f - e * e, B1 = c * e - b * f, C1 = b * e - c * d, D = a * A1 + b * B1 + c * C1; if (!(Math.abs(D) > 1e-9)) return null;
      X = [(A1 * p + B1 * q + C1 * r) / D, (B1 * p + (a * f - c * c) * q + (b * c - a * e) * r) / D, (C1 * p + (b * c - a * e) * q + (a * d - b * b) * r) / D];
    }
    return X;
  }

  /* ---------- Punktspur einer Kamera, zu beliebiger Zeit abfragbar ---------- */
  class Spur {
    constructor(frames, spiegel) {
      this.f = frames.filter(x => x.L && x.w).sort((a, b) => a.t - b.t); this.t = this.f.map(x => x.t); this.sp = !!spiegel;
      this.ds = this.t.length > 2 ? A.median(this.t.slice(1).map((x, i) => x - this.t[i])) : 33;
    }
    /* [u, v, sichtbarkeit] in Bildbreiten ab Bildmitte, kubisch zwischen den Bildern */
    at(p, t) {
      const T = this.t, n = T.length; if (n < 2 || t < T[0] || t > T[n - 1]) return null;
      let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; T[m] <= t ? a = m : b = m; }
      const h = T[b] - T[a]; if (h > 140) return null;
      const P = i => this.f[i].L[p], q = this.f[a], W = Math.max(q.w, q.h), A0 = P(a), B0 = P(b), s = (t - T[a]) / h, vis = Math.min(A0[2], B0[2]);
      if (vis < SICHT) return null;
      const i = a > 0 && T[a] - T[a - 1] <= 140 ? a - 1 : a, j = b < n - 1 && T[b + 1] - T[b] <= 140 ? b + 1 : b, I = P(i), J = P(j);
      const g = k => { const m0 = (B0[k] - I[k]) / (T[b] - T[i]) * h, m1 = (J[k] - A0[k]) / (T[j] - T[a]) * h, s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * A0[k] + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * B0[k] + (s3 - s2) * m1; };
      const u = (g(0) - q.w / 2) / W; return [this.sp ? -u : u, (g(1) - q.h / 2) / W, vis];
    }
  }
  const gespiegelt = f => f.map(x => x.L ? { ...x, L: TAUSCH.map(i => x.L[i]) } : x); // links und rechts tauschen, u dreht die Spur um

  /* ---------- Schritt 1: grober Zeitversatz aus dem Bewegungsverlauf, ohne Kenntnis der Kameraorte ---------- */
  function grobversatz(paare, max = 700) { // paare: [[SpurBezug, SpurKamera], ...]
    const st = 16, J = [13, 14, 15, 16, 25, 26, 0], kurven = [];
    for (const [a, b] of paare) for (const art of [0, 1]) {
      const t0 = Math.min(a.t[0], b.t[0]), n = Math.ceil((Math.max(a.t[a.t.length - 1], b.t[b.t.length - 1]) - t0) / st);
      const sig = S => J.map(p => Array.from({ length: n }, (_, i) => { const x = S.at(p, t0 + i * st - 24), y = S.at(p, t0 + i * st + 24); return x && y ? art ? Math.hypot(y[0] - x[0], y[1] - x[1]) : y[1] - x[1] : NaN; }));
      const X = sig(a), Y = sig(b), kv = [];
      for (let d = -Math.round(max / st); d <= max / st; d++) {
        let xy = 0, xx = 0, yy = 0, m = 0;
        for (let k = 0; k < J.length; k++) for (let i = Math.max(0, -d); i < Math.min(n, n - d); i++) { const x = X[k][i], y = Y[k][i + d]; if (x === x && y === y) { xy += x * y; xx += x * x; yy += y * y; m++; } }
        kv.push(m > 30 ? xy / Math.sqrt(xx * yy + 1e-12) : 0);
      }
      kurven.push(kv);
    }
    if (!kurven.length) return [];
    const sum = kurven[0].map((_, i) => kurven.reduce((s, k) => s + k[i], 0) / kurven.length), n0 = (sum.length - 1) / 2, sp = [];
    sum.forEach((v, i) => { if (v >= (sum[i - 1] ?? -1) && v > (sum[i + 1] ?? -1)) sp.push([v, (i - n0) * st]); });
    return sp.sort((x, y) => y[0] - x[0]).slice(0, 3).filter((x, i, l) => x[0] > .6 * l[0][0]).map(x => x[1]);
  }

  /* ---------- Ausgleichsrechnung (Levenberg-Marquardt, Ableitungen numerisch) ---------- */
  function loese(M, b) {
    const n = b.length, m = M.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j;
      [m[i], m[p]] = [m[p], m[i]]; if (Math.abs(m[i][i]) < 1e-14) return null;
      for (let j = i + 1; j < n; j++) { const f = m[j][i] / m[i][i]; if (f) for (let k = i; k <= n; k++) m[j][k] -= f * m[i][k]; }
    }
    const x = Array(n); for (let i = n - 1; i >= 0; i--) { let s = m[i][n]; for (let k = i + 1; k < n; k++) s -= m[i][k] * x[k]; x[i] = s / m[i][i]; } return x;
  }
  function minimiere(fn, x, schritt, runden) {
    const n = x.length, q = r => { let s = 0; for (const v of r) s += v * v; return s; };
    let r = fn(x), c = q(r), lam = 1e-2, H = null;
    for (let it = 0; it < runden; it++) {
      const J = x.map((_, i) => { const y = x.slice(); y[i] += schritt[i]; const e = fn(y); for (let k = 0; k < e.length; k++) e[k] = (e[k] - r[k]) / schritt[i]; return e; });
      H = J.map((a, i) => J.map((b, j) => { if (j < i) return 0; let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s; })); for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) H[i][j] = H[j][i];
      const g = J.map(a => { let s = 0; for (let k = 0; k < a.length; k++) s -= a[k] * r[k]; return s; });
      let ok = false, alt = c;
      for (let v = 0; v < 7 && !ok; v++) {
        const d = loese(H.map((h, i) => h.map((y, j) => i === j ? y * (1 + lam) + 1e-9 : y)), g);
        if (d) { const y = x.map((a, i) => a + d[i]), e = fn(y), k = q(e); if (k < c) { x = y; r = e; c = k; lam = Math.max(1e-7, lam / 6); ok = true; continue; } }
        lam *= 6;
      }
      if (!ok || (alt - c) / alt < 1e-5) break;
    }
    return { x, c, H };
  }

  /* ---------- Schritt 2: Kameraorte, Blickrichtung, Brennweite und genauer Zeitversatz in einem Zug ---------- */
  /* kams: [{id, ort: [x,y,z] wie kamerapositionen.json, ziel}], die erste ist die Bezugskamera. clips: Aufnahmen. */
  function einmessen(kams, clips, { arm = 'right', height = 178, start = null } = {}) {
    const sy = arm === 'left' ? 1 : -1, welt = p => [p[0], p[1] * sy, p[2]]; // in der Liste zeigt y zur Wurfarmseite
    clips = clips.slice(-6); const spur = sp => clips.map(c => Object.fromEntries(kams.map(k => [k.id, new Spur(sp[k.id] ? gespiegelt(c[k.id] || []) : c[k.id] || [], sp[k.id])])));
    // Erst jede Kamera einzeln mit der Bezugskamera, dann alle gemeinsam
    const ref = kams[0], fertig = {}, fehler = {};
    const S0 = spur({});
    for (const k of kams.slice(1)) {
      const bl = q => unit(sub(q.ziel, q.ort)), gr = Math.abs(dot(bl(ref), bl(k))); if (gr > .9) { fehler[k.id] = 'winkel'; continue; } // unter 26 Grad Unterschied ist die Tiefe nicht messbar
      const da = S0.filter(s => s[ref.id].t.length > 8 && s[k.id].t.length > 8); if (!da.length) { fehler[k.id] = 'zuwenig'; continue; }
      let best = null;
      const probiere = (spiegel, drehung) => {
        const S = (spiegel ? spur({ [k.id]: true }) : S0).filter(s => s[ref.id].t.length > 8 && s[k.id].t.length > 8);
        for (const d of start && start[k.id] ? [start[k.id].dt] : grobversatz(S.map(s => [s[ref.id], s[k.id]]))) {
          const K0 = [ref, k].map((q, i) => { const s = start && start[q.id], C = s ? s.C : welt(q.ort); let R = s ? s.R : blick(C, welt(q.ziel)); if (i && drehung) R = drehe(R, [0, 0, drehung]); return { id: q.id, R, C, f: s ? s.f : F0, dt: i ? d : 0, spiegel: i ? spiegel : false, ort: welt(q.ort), oben: Math.abs(q.ziel[2] - q.ort[2]) > 1.2 * Math.hypot(q.ziel[0] - q.ort[0], q.ziel[1] - q.ort[1]) }; });
          const e = ausgleich(K0, S, height, 110, 14); if (e && (!best || e.rms < best.rms)) best = e;
        }
      };
      const oben = Math.abs(k.ziel[2] - k.ort[2]) > 1.2 * Math.hypot(k.ziel[0] - k.ort[0], k.ziel[1] - k.ort[1]);
      for (const d of oben && !start ? [0, Math.PI / 2, Math.PI, -Math.PI / 2] : [0]) probiere(!!(start && start[k.id]?.spiegel), d);
      // Manche Kamera-Programme liefern ein Spiegelbild: mitprüfen, wenn es ungespiegelt nicht klar passt
      const taugt = e => e && e.rms <= 2.5 * PX && e.kams.every(q => len(sub(q.C, q.ort)) <= 1);
      if (!start && (!taugt(best) || best.rms > .6 * PX)) { const a = best; best = null; probiere(true, 0); if (a && (!taugt(best) || (taugt(a) && best.rms > .8 * a.rms))) best = a; }
      if (!best) fehler[k.id] = 'zuwenig'; else if (!taugt(best)) fehler[k.id] = 'passt_nicht'; else fertig[k.id] = best;
    }
    const gut = kams.filter(k => fertig[k.id]); if (!gut.length) return { ok: false, fehler };
    let erg = fertig[gut[0].id];
    if (gut.length > 1) {
      const sp = Object.fromEntries(gut.map(k => [k.id, fertig[k.id].kams[1].spiegel])), K0 = [erg.kams[0], ...gut.map(k => fertig[k.id].kams[1])];
      erg = ausgleich(K0, spur(sp), height, 110, 14) || erg;
    }
    // Versatz an den schnellen Bewegungen nachschärfen, danach Kameraorte noch einmal kurz angleichen
    const kal = { ok: true, kams: Object.fromEntries(erg.kams.map(k => [k.id, k])), bezug: ref.id, rms: erg.rms, fehlerCm: erg.cm, fehler, wuerfe: clips.length };
    for (let i = 0; i < 2; i++) {
      const d = {}; for (const c of clips) for (const [id, n] of Object.entries(nachfuehren(kal, c, 60))) (d[id] ||= []).push(n.dt);
      for (const id in d) kal.kams[id].dt = A.median(d[id]);
      if (i) break;
      const sp = Object.fromEntries(erg.kams.map(k => [k.id, k.spiegel])), e = ausgleich(Object.values(kal.kams), spur(sp), height, 110, 6); if (e) { kal.kams = Object.fromEntries(e.kams.map(k => [k.id, k])); kal.rms = e.rms; kal.fehlerCm = e.cm; }
    }
    return kal;
  }
  function ausgleich(K0, clips, height, nMax, runden) {
    // Zeitpunkte wählen: wo sich viel bewegt dichter, sonst gleichmäßig
    const ids = K0.map(k => k.id), roh = [];
    clips.forEach((c, ci) => { const s = c[ids[0]]; s.t.forEach(t => { const a = s.at(16, t - 30) || s.at(15, t - 30), b = s.at(16, t + 30) || s.at(15, t + 30), a2 = s.at(15, t - 30), b2 = s.at(15, t + 30); roh.push({ ci, t, v: .012 + (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0) + (a2 && b2 ? Math.hypot(a2[0] - b2[0], a2[1] - b2[1]) : 0) }); }); });
    if (roh.length < 15) return null;
    const ges = roh.reduce((s, x) => s + x.v, 0), wahl = []; let sum = 0;
    for (const x of roh) { sum += x.v; if (sum >= (wahl.length + .5) * ges / nMax) wahl.push(x); }
    const nP = 8, bau = x => K0.map((k, i) => { const o = i * nP; return { ...k, R: drehe(k.R, [x[o], x[o + 1], x[o + 2]]), C: [k.C[0] + x[o + 3], k.C[1] + x[o + 4], k.C[2] + x[o + 5]], f: k.f * Math.exp(x[o + 6]), dt: i ? k.dt + x[o + 7] * 100 : 0 }; });
    // Bezugspunkte einmal vorab festlegen, damit die Zahl der Gleichungen gleich bleibt
    const eintr = [], sichtbar = (c, t, dt) => PKT.map(p => K0.map((k, i) => !!c[k.id].at(p, t + (i ? k.dt + dt : 0))));
    for (const w of wahl) { const c = clips[w.ci], a = sichtbar(c, w.t, -40), b = sichtbar(c, w.t, 40); eintr.push({ ...w, s: PKT.map((p, j) => K0.map((k, i) => a[j][i] && b[j][i])).map(s => s.filter(Boolean).length > 1 ? s : null) }); }
    const nObs = eintr.reduce((s, e) => s + e.s.reduce((q, x) => q + (x ? x.filter(Boolean).length : 0), 0), 0); if (nObs < 300) return null;
    const hub = (r, k) => { const a = Math.abs(r); return a <= k ? r : Math.sign(r) * Math.sqrt(k * (2 * a - k)); };
    const wOf = (p, spd) => p === 0 || p === 7 || p === 8 ? 1.4 : p >= 23 && p <= 24 ? 1.6 : 1; // Kopf und Hüfte: Ansicht verschiebt den erkannten Punkt stärker
    const rechne = (x, extra) => {
      const K = bau(x), res = [], L = KNOCHEN.map(() => []), pos = eintr.map(() => null);
      eintr.forEach((e, ei) => {
        const c = clips[e.ci], X = pos[ei] = {};
        PKT.forEach((p, j) => {
          const s = e.s[j]; if (!s) return; const obs = [];
          K.forEach((k, i) => { if (s[i]) { const q = c[k.id].at(p, e.t + k.dt); if (q) obs.push({ K: k, u: q[0], v: q[1], s: 1 }); } });
          const n = s.filter(Boolean).length, P = obs.length > 1 ? treffpunkt(obs) : null; if (P) X[p] = P;
          for (let i = 0; i < n; i++) { const o = obs[i]; if (!P || !o) { res.push(3, 3); continue; } const q = projiziere(o.K, P), w = 1 / (PX * wOf(p)); if (q[2] < .2) { res.push(12, 12); continue; } const du = hub((q[0] - o.u) * w, 2), dv = hub((q[1] - o.v) * w, 2); res.push(du, dv); extra && extra.push(Math.hypot(q[0] - o.u, q[1] - o.v), Math.hypot(q[0] - o.u, q[1] - o.v) * q[2] / o.K.f * 100); }
        });
        KNOCHEN.forEach(([a, b], k) => { if (X[a] && X[b]) L[k].push(len(sub(X[a], X[b]))); });
      });
      // Knochen bleiben gleich lang, ihre Länge passt zur Körpergröße (legt den Maßstab fest)
      eintr.forEach((e, ei) => KNOCHEN.forEach(([a, b], k) => { const X = pos[ei], j1 = e.s[PKT.indexOf(a)], j2 = e.s[PKT.indexOf(b)]; if (j1 && j2) { const m = L[k].reduce((s, v) => s + v, 0) / (L[k].length || 1); res.push(X[a] && X[b] ? hub((len(sub(X[a], X[b])) - m) / .025, 2) : 3); } }));
      const g = Math.sqrt(eintr.length); let mass = 0, nm = 0;
      KNOCHEN.forEach(([, , r], k) => { const m = L[k].length ? L[k].reduce((s, v) => s + v, 0) / L[k].length : null; if (r) { res.push(m == null ? 0 : g * .5 * (m / (r * height / 100) - 1) / .08); if (m != null) { mass += m; nm += r * height / 100; } } });
      res.push(nm ? g * (mass / nm - 1) / .02 : 0);
      K.forEach((k, i) => { const p = K0[i]; for (let j = 0; j < 3; j++) res.push(2 * (k.C[j] - k.ort[j]) / .35); res.push(3 * Math.log(k.f / F0) / .2); res.push(k.oben ? 0 : 3 * k.R[0][2] / .05); });
      return res;
    };
    const x0 = Array(K0.length * nP).fill(0), st = x0.map((_, i) => i % nP === 7 ? .02 : 1e-4), e = minimiere(x => rechne(x), x0, st, runden), ex = []; rechne(e.x, ex);
    const px = [], cm = []; for (let i = 0; i < ex.length; i += 2) { px.push(ex[i]); cm.push(ex[i + 1]); }
    return { kams: bau(e.x), rms: A.median(px), cm: A.median(cm) };
  }

  /* ---------- Schritt 3, je Wurf: Zeitversatz nachführen (Funk- und USB-Verzögerung schwankt) ---------- */
  function nachfuehren(kal, clip, weite = 120) {
    const spur = spuren(kal, clip), ref = kal.kams[kal.bezug], s0 = spur[kal.bezug], neu = {}; if (!s0) return neu;
    for (const id in kal.kams) {
      const K = kal.kams[id], s = spur[id]; if (id === kal.bezug || !s || s.t.length < 8) continue;
      // Nur bewegte Punkte sagen etwas über die Zeit
      const pr = []; for (const t of s0.t) for (const p of [13, 14, 15, 16]) { const a = s0.at(p, t), v0 = s0.at(p, t - 25), v1 = s0.at(p, t + 25); if (a && v0 && v1) { const v = Math.hypot(v1[0] - v0[0], v1[1] - v0[1]); if (v > .015) pr.push([p, t, a]); } }
      if (pr.length < 8) continue;
      const kosten = d => { let c = 0, n = 0; for (const [p, t, a] of pr) { const b = s.at(p, t + d); if (!b) continue; const X = treffpunkt([{ K: ref, u: a[0], v: a[1], s: 1 }, { K, u: b[0], v: b[1], s: 1 }]); if (!X) continue; const q = projiziere(ref, X), r = projiziere(K, X), e = Math.hypot(q[0] - a[0], q[1] - a[1]) + Math.hypot(r[0] - b[0], r[1] - b[1]); c += Math.min(e, .06); n++; } return n > pr.length * .5 ? c / n : NaN; };
      let bd = null, bc = Infinity; const kv = new Map(), k = d => { if (!kv.has(d)) kv.set(d, kosten(d)); return kv.get(d); };
      for (let d = -weite; d <= weite; d += 12) { const c = k(K.dt + d); if (c < bc) { bc = c; bd = d; } }
      for (const w of [6, 3, 1.5]) for (const d of [bd - w, bd + w]) { const c = k(K.dt + d); if (c < bc) { bc = c; bd = d; } }
      const schaerfe = Math.min(kosten(K.dt + bd - 40) || 9, kosten(K.dt + bd + 40) || 9) - bc;
      if (bd != null && Math.abs(bd) < weite - 6 && schaerfe > .002) neu[id] = { dt: K.dt + bd, rest: bc, schaerfe };
    }
    return neu;
  }
  function spuren(kal, clip) { const o = {}; for (const id in kal.kams) if (clip[id] && clip[id].length > 1) { const s = kal.kams[id].spiegel; o[id] = new Spur(s ? gespiegelt(clip[id]) : clip[id], s); } return o; }
  const mitVersatz = (kal, neu) => ({ ...kal, kams: Object.fromEntries(Object.entries(kal.kams).map(([id, k]) => [id, neu[id] ? { ...k, dt: neu[id].dt } : k])) });

  /* ---------- Schritt 4: Körper im Raum. Ein Zeitpunkt kostet weit unter einer Millisekunde. ---------- */
  function koerper(kal, spur, t, pkt = PKT) {
    const X = Array(33).fill(null); let n = 0;
    for (const p of pkt) {
      let obs = []; for (const id in spur) { const K = kal.kams[id], q = spur[id].at(p, t + K.dt); if (q) obs.push({ K, u: q[0], v: q[1], s: q[2] }); }
      while (obs.length > 1) {
        const P = treffpunkt(obs); if (!P) break;
        const r = obs.map(o => { const q = projiziere(o.K, P); return q[2] < .2 ? 1 : Math.hypot(q[0] - o.u, q[1] - o.v); }), m = Math.max(...r);
        if (m < 5 * PX) { X[p] = P; n++; break; }
        if (obs.length < 3) break;
        let raus = 0, best = Infinity; // die Kamera weglassen, ohne die der Rest am besten zusammenpasst
        obs.forEach((_, i) => { const l = obs.filter((_, j) => j !== i), Q = treffpunkt(l); if (!Q) return; const e = Math.max(...l.map(o => { const q = projiziere(o.K, Q); return q[2] < .2 ? 1 : Math.hypot(q[0] - o.u, q[1] - o.v); })); if (e < best) { best = e; raus = i; } });
        obs = obs.filter((_, i) => i !== raus);
      }
    }
    return n ? X : null;
  }
  /* Ganzer Wurf: Versatz nachführen, Punkte berechnen, glätten, messen. T sind die Phasen aus analyzeSide. */
  function wurf(kal, clip, T, arm) {
    const neu = nachfuehren(kal, clip); kal = mitVersatz(kal, neu);
    const spur = spuren(kal, clip), ref = spur[kal.bezug]; if (!ref || Object.keys(spur).length < 2) return null;
    const roh = ref.t.map(t => ({ t, X: koerper(kal, spur, t) })).filter(f => f.X); if (roh.length < 8) return null;
    const grob = Math.max(...Object.values(spur).map(s => s.ds)), half = Math.max(24, 1.6 * grob), bahn = {};
    for (const p of PKT) {
      const f = roh.filter(x => x.X[p]); if (f.length < 6) continue; const ts = f.map(x => x.t), g = [0, 1, 2].map(k => A.smoother(ts, A.clean(ts, f.map(x => x.X[p][k]), .06), half));
      bahn[p] = t => { let a = 0, b = ts.length - 1; if (t < ts[0] - 40 || t > ts[b] + 40) return null; while (b - a > 1) { const m = (a + b) >> 1; ts[m] <= t ? a = m : b = m; } if (ts[b] - ts[a] > 160) return null; const q = g.map(h => h(t)); return { p: q.map(x => x[0]), v: q.map(x => x[1]) }; };
    }
    const bilder = roh.map(f => ({ t: f.t, X: f.X.map((_, p) => { const q = bahn[p] && bahn[p](f.t); return q ? q.p : null; }) }));
    return { bilder, versatz: Object.fromEntries(Object.entries(kal.kams).filter(([i]) => i !== kal.bezug).map(([i, k]) => [i, k.dt])), neu, m: T ? messwerte(bahn, T, arm) : null, abdeckung: roh.filter(f => f.X[A.ARM[arm].wr] && f.X[A.ARM[arm].el]).length / ref.t.length };
  }
  function messwerte(bahn, T, arm) {
    const k = A.ARM[arm], q = (n, t) => { const f = bahn[k[n]]; return f && f(t); }, wi = t => { const s = q('sh', t), e = q('el', t), w = q('wr', t); return s && e && w ? winkel(s.p, e.p, w.p) : null; };
    const w0 = q('wr', T.back), w1 = q('wr', T.end), e0 = q('el', T.back); if (!w0 || !w1 || !e0) return null;
    const r = [w1.p[0] - w0.p[0], w1.p[1] - w0.p[1]], n = Math.hypot(...r); if (n < .1) return null;
    const quer = [r[1] / n, -r[0] / n], aus = arm === 'left' ? -1 : 1, seit = (a, b) => ((a[0] - b[0]) * quer[0] + (a[1] - b[1]) * quer[1]) * 100; // plus = rechts
    // Mittelwerte statt Höchstwerte: ein Höchstwert würde das Rauschen der Erkennung mitzählen
    const mittel = (n, a, b) => { const l = []; for (let t = a; t <= b; t += 4) { const f = q(n, t); if (f) l.push(f.p); } return l.length ? [0, 1, 2].map(i => A.median(l.map(p => p[i]))) : null; };
    const elA = mittel('el', T.aim - 200, T.aim), elR = mittel('el', T.release - 12, T.release + 12), el = elA && elR ? seit(elR, elA) : null;
    let hand = 0, tempo = 0;
    for (let t = T.back; t <= T.end; t += 4) { const w = q('wr', t); if (!w) continue; const d = seit(w.p, w0.p); if (Math.abs(d) > Math.abs(hand)) hand = d; tempo = Math.max(tempo, len(w.v) * 1000); }
    return { winkel_zielen: wi(T.aim), winkel_umkehr: wi(T.back), winkel_abwurf: wi(T.release), winkel_ende: wi(T.end), ellbogen_seitlich_cm: el == null ? null : el * aus, hand_seitlich_cm: hand * aus, hand_tempo_ms: tempo }; // seitlich: plus = nach außen
  }

  const api = { PKT, KNOCHEN, Spur, blick, projiziere, treffpunkt, grobversatz, einmessen, nachfuehren, mitVersatz, koerper, spuren, wurf, winkel, PX };
  if (typeof module !== 'undefined') module.exports = api; else root.Raum = api;
})(typeof self !== 'undefined' ? self : this);
