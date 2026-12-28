/* Reine Auswertung ohne Oberfläche: Wurferkennung, Phasen, Messwerte, Statistik.
   Ein Bild ist {t: Millisekunden, L: [[x, y, sichtbarkeit], ...33]} mit x und y in Pixeln. */
(function (root) {
  'use strict';
  const ARM = {
    right: { sh: 12, el: 14, wr: 16, idx: 20, ear: 8, hip: 24, osh: 11 },
    left: { sh: 11, el: 13, wr: 15, idx: 19, ear: 7, hip: 23, osh: 12 }
  };
  // Unterarmlänge als Anteil der Körpergröße (Winter, Biomechanics and Motor Control)
  const FOREARM = 0.146;
  const DEG = 180 / Math.PI;
  const median = a => {
    if (!a.length) return NaN;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function jointAngle(s, e, w) {
    const a = Math.atan2(s[1] - e[1], s[0] - e[0]), b = Math.atan2(w[1] - e[1], w[0] - e[0]);
    let d = Math.abs(a - b) * DEG;
    return d > 180 ? 360 - d : d;
  }

  /* Laufende Wurferkennung auf der Seitenansicht. push() liefert den Zeitpunkt eines erkannten Wurfs oder null. */
  class ThrowDetector {
    constructor(arm) { this.setArm(arm); }
    setArm(arm) { this.k = ARM[arm]; this.h = []; this.last = -1e9; }
    push(t, L) {
      const k = this.k;
      if (!L || L[k.el][2] < 0.4 || L[k.wr][2] < 0.3 || L[k.sh][2] < 0.4) return null;
      const s = L[k.sh], e = L[k.el], w = L[k.wr];
      const cur = { t, s, e, w, a: jointAngle(s, e, w), ua: dist(s, e), fa: dist(e, w) };
      this.h.push(cur);
      while (this.h.length && t - this.h[0].t > 1500) this.h.shift();
      if (t - this.last < 1200) return null;
      const win = this.h.filter(x => t - x.t <= 450);
      let lo = win[0];
      for (const x of win) if (x.a < lo.a) lo = x;
      const len = Math.max(median(this.h.map(x => x.fa)), median(this.h.map(x => x.ua)) * 0.7);
      const ok = lo.a <= 115 && cur.a >= 125 && cur.a - lo.a >= 42 &&
        lo.w[1] < lo.e[1] - 0.25 * len &&                 // Hand war über dem Ellenbogen
        cur.e[1] - lo.e[1] < 0.6 * len &&                 // Arm wird nicht einfach gesenkt
        Math.abs(cur.w[0] - lo.w[0]) > 0.5 * len &&       // Hand bewegt sich nach vorn
        cur.w[1] < cur.e[1] + 0.75 * len &&
        dist(cur.s, lo.s) < 0.9 * len;
      if (!ok) return null;
      this.last = t;
      return t;
    }
  }

  /* Örtliche quadratische Regression: glättet ohne Zeitversatz und verträgt ungleiche Bildabstände. */
  function smoother(ts, vs, half) {
    return function (t) {
      let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, T0 = 0, T1 = 0, T2 = 0, n = 0, h = half;
      for (let tries = 0; tries < 6; tries++, h *= 1.5) {
        S0 = S1 = S2 = S3 = S4 = T0 = T1 = T2 = n = 0;
        for (let i = 0; i < ts.length; i++) {
          const u = (ts[i] - t) / h, au = Math.abs(u);
          if (au >= 1) continue;
          const w = (1 - au ** 3) ** 3, v = vs[i];
          S0 += w; S1 += w * u; S2 += w * u * u; S3 += w * u ** 3; S4 += w * u ** 4;
          T0 += w * v; T1 += w * u * v; T2 += w * u * u * v; n++;
        }
        if (n >= 4) break;
      }
      const D = S0 * (S2 * S4 - S3 * S3) - S1 * (S1 * S4 - S3 * S2) + S2 * (S1 * S3 - S2 * S2);
      if (n < 3 || Math.abs(D) < 1e-9) return [S0 ? T0 / S0 : NaN, 0];
      const a = (T0 * (S2 * S4 - S3 * S3) - S1 * (T1 * S4 - S3 * T2) + S2 * (T1 * S3 - S2 * T2)) / D;
      const b = (S0 * (T1 * S4 - T2 * S3) - T0 * (S1 * S4 - S3 * S2) + S2 * (S1 * T2 - T1 * S2)) / D;
      return [a, b / h]; // Wert und Steigung je ms
    };
  }
  /* Einzelne Ausreißer der Erkennung entfernen (Hampel-Filter) */
  function clean(ts, vs, tol) {
    return vs.map((v, i) => {
      const nb = [];
      for (let j = i - 2; j <= i + 2; j++) if (j !== i && j >= 0 && j < vs.length && Math.abs(ts[j] - ts[i]) < 160) nb.push(vs[j]);
      if (nb.length < 3) return v;
      const m = median(nb), lo = Math.min(...nb), hi = Math.max(...nb);
      return (v < lo - tol || v > hi + tol) ? m : v;
    });
  }
  function tracks(frames, ids, tol) {
    const ts = frames.map(f => f.t);
    const dts = ts.slice(1).map((t, i) => t - ts[i]);
    const dt = Math.min(...[median(dts), quantile(dts, 0.25)]);
    const half = Math.max(22, 2.3 * dt);
    const out = {};
    for (const [n, i] of Object.entries(ids)) {
      const x = smoother(ts, clean(ts, frames.map(f => f.L[i][0]), tol), half);
      const y = smoother(ts, clean(ts, frames.map(f => f.L[i][1]), tol), half);
      out[n] = t => { const a = x(t), b = y(t); return { p: [a[0], b[0]], v: [a[1], b[1]] }; };
    }
    return { at: out, dt };
  }
  function quantile(a, q) { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }
  const med2 = (fn, a, b) => {
    const xs = [], ys = [], n = 12;
    for (let i = 0; i <= n; i++) { const p = fn(a + (b - a) * i / n).p; xs.push(p[0]); ys.push(p[1]); }
    return [median(xs), median(ys)];
  };

  /* Hauptauswertung eines Wurfs von der Seite */
  function analyzeSide(frames, opt) {
    const k = ARM[opt.arm];
    frames = frames.filter(f => f.L && f.L[k.wr][2] > 0.2 && f.L[k.el][2] > 0.3).sort((a, b) => a.t - b.t);
    if (frames.length < 10) return { error: 'Der Arm war in zu wenigen Bildern zu sehen.' };
    // Bilder verwerfen, in denen der Arm offensichtlich falsch erkannt wurde
    const uaM = median(frames.map(f => dist(f.L[k.sh], f.L[k.el]))), faM = median(frames.map(f => dist(f.L[k.el], f.L[k.wr])));
    const all = frames.length, fits = (x, m) => x > 0.5 * m && x < 1.6 * m;
    frames = frames.filter(f => fits(dist(f.L[k.sh], f.L[k.el]), uaM) && fits(dist(f.L[k.el], f.L[k.wr]), faM));
    if (frames.length < 10 || frames.length < 0.6 * all) return { error: 'Der Arm wurde nicht sicher erkannt.' };
    const rough = faM;
    const { at, dt } = tracks(frames, { sh: k.sh, el: k.el, wr: k.wr, idx: k.idx, ear: k.ear, hip: k.hip }, rough * 0.35);
    const T0 = frames[0].t, T1 = frames[frames.length - 1].t, step = 4;
    const g = [];
    for (let t = T0; t <= T1; t += step) {
      const s = at.sh(t), e = at.el(t), w = at.wr(t);
      g.push({ t, s: s.p, e: e.p, w: w.p, v: Math.hypot(w.v[0], w.v[1]), a: jointAngle(s.p, e.p, w.p) });
    }
    for (let i = 1; i < g.length - 1; i++) g[i].da = (g[i + 1].a - g[i - 1].a) / (2 * step) * 1000;
    g[0].da = g[g.length - 1].da = 0;
    // Schnellste Streckung, bei der die Hand oberhalb des Ellenbogens startet
    let pk = -1;
    const near = opt.trigger != null ? x => x.t > opt.trigger - 500 && x.t < opt.trigger + 250 : () => true;
    g.forEach((x, i) => { if (near(x) && (pk < 0 || x.da > g[pk].da)) pk = i; });
    if (pk < 0 || g[pk].da < 150) return { error: 'Keine schnelle Wurfbewegung gefunden.' };
    let bk = pk;
    for (let i = pk; i >= 0 && g[pk].t - g[i].t <= 450; i--) if (g[i].a < g[bk].a) bk = i;
    // Kurzes Verharren am Umkehrpunkt: Vorwärtsbewegung beginnt beim letzten Bild nahe am Minimum
    let fs = bk;
    while (fs < pk && g[fs].a < g[bk].a + 2.5) fs++;
    const fa0 = Math.max(median(g.slice(Math.max(0, bk - 60), bk + 1).map(x => dist(x.e, x.w))), 1);
    // Ende der Streckung
    let en = pk;
    for (let i = pk; i < g.length && g[i].t - g[pk].t <= 420; i++) {
      if (g[i].a > g[en].a) en = i;
      if (i > pk + 5 && g[i].da < 0.06 * g[pk].da) { if (g[i].a >= g[en].a - 1) en = i; break; }
    }
    // Abwurf: größte Geschwindigkeit der Hand (Definition wie in arXiv 2604.01130; Smeets 2002: 2 bis 11 ms davor)
    // Gesucht im Mittel über einen Bildabstand nach beiden Seiten: Ein einzelnes zu spät gestempeltes Bild täuscht sonst eine Spitze vor
    const nb = Math.max(1, Math.round(dt / step)), ruhig = i => mean(g.slice(Math.max(0, i - nb), i + nb + 1).map(x => x.v));
    let rl = fs;
    for (let i = fs, hoch = -1; i <= en; i++) { const v = ruhig(i); if (v > hoch) { hoch = v; rl = i; } }
    const faEnd = median(g.slice(en, Math.min(g.length, en + 20)).map(x => dist(x.e, x.w)));
    const pxcm = Math.max(fa0, faEnd) / (FOREARM * opt.height);
    // Zielhaltung: letzte ruhige Stelle vor dem Ausholen
    const slow = 22 * pxcm / 1000;
    let ai = -1, top = 0;
    for (let i = bk; i >= 0 && g[bk].t - g[i].t < 900; i--) if (g[i].w[1] < g[i].e[1] && g[i].a < 150) top = Math.max(top, g[i].a);
    const lift = Math.max(5, 0.7 * (top - g[bk].a)); // nicht den Umkehrpunkt für die Zielhaltung halten
    for (let i = bk; i >= 0 && g[bk].t - g[i].t < 2200; i--)
      if (g[i].v < slow && g[i].a - g[bk].a > lift && g[i].w[1] < g[i].e[1]) { ai = i; break; }
    let calm = ai >= 0;
    if (!calm) {
      ai = bk;
      for (let i = bk; i >= 0 && g[bk].t - g[i].t < 900; i--) if (g[i].w[1] < g[i].e[1] && g[i].a > g[ai].a && g[i].a < 150) ai = i;
    }
    const tA = g[ai].t, a0 = Math.max(T0, tA - (calm ? 200 : 20));
    const aim = { sh: med2(at.sh, a0, tA), el: med2(at.el, a0, tA), wr: med2(at.wr, a0, tA), ear: med2(at.ear, a0, tA), hip: med2(at.hip, a0, tA) };
    const tB = g[bk].t, tF = g[fs].t, tR = g[rl].t, tE = g[en].t;
    const dir = Math.sign(g[en].w[0] - g[bk].w[0]) || 1;
    const P = (n, t) => at[n](t).p;
    const rel = P('el', tR), elB = P('el', tB), shR = P('sh', tR), shB = P('sh', tB);
    let headMax = 0, elBackMax = 0;
    for (let i = ai; i <= rl; i++) headMax = Math.max(headMax, dist(P('ear', g[i].t), aim.ear));
    for (let i = ai; i <= bk; i++) elBackMax = Math.max(elBackMax, dist(g[i].e, aim.el));
    // Bildrate in der schnellen Phase zählt
    const fast = frames.filter(f => f.t >= tB - 60 && f.t <= tE + 60);
    const fps = fast.length > 2 ? 1000 * (fast.length - 1) / (fast[fast.length - 1].t - fast[0].t) : 1000 / dt;
    const vis = median(fast.flatMap(f => [f.L[k.wr][2], f.L[k.el][2], f.L[k.sh][2]]));
    const skew = Math.abs(fa0 - faEnd) / Math.max(fa0, faEnd);
    const hipVis = median(frames.map(f => f.L[k.hip][2])), earVis = median(frames.map(f => f.L[k.ear][2]));
    const L = Math.max(fa0, faEnd), pct = px => 100 * px / L; // Längen in Prozent der Unterarmlänge
    // Zeit ab der größten Streckung, bis das Handgelenk um 15 % der Unterarmlänge sinkt
    let sink = T1;
    for (let i = en; i < g.length; i++) if (g[i].w[1] - g[en].w[1] > 0.15 * L) { sink = g[i].t; break; }
    let calmStart = ai;
    for (let i = ai, miss = 0; i >= 0; i--) { if (g[i].v < slow * 1.3 && dist(g[i].w, aim.wr) < 0.3 * L) { calmStart = i; miss = 0; } else if (++miss > 12) break; }
    let shMax = 0;
    for (let i = ai; i <= rl; i++) shMax = Math.max(shMax, dist(g[i].s, aim.sh)); // größte Auslenkung, Weglänge würde Bildrauschen aufsummieren
    // Stocken: Tempo fällt vor der Spitze um mehr als 10 % der Spitze und steigt dann wieder
    let dips = 0, hi = 0, low = Infinity, inDip = false;
    for (let i = fs; i <= rl; i++) {
      const v = g[i].v / g[rl].v;
      if (!inDip) { hi = Math.max(hi, v); if (hi - v > 0.1) { inDip = true; low = v; } }
      else { low = Math.min(low, v); if (v - low > 0.1) { dips++; inDip = false; hi = v; } }
    }
    const wv = at.wr(tR).v, ix = P('idx', tE), eE = P('el', tE), wE = P('wr', tE);
    const hipOk = hipVis > 0.6, headOk = earVis > 0.5;
    const m = {
      ellbogen_hub_ausholen: pct(aim.el[1] - elB[1]),
      ellbogen_hub_vorschwung: pct(elB[1] - rel[1]),
      oberarm_winkel_zielen: Math.atan2(aim.sh[1] - aim.el[1], Math.abs(aim.el[0] - aim.sh[0])) * DEG,
      ellbogen_winkel_umkehr: g[bk].a,
      ellbogen_winkel_ende: g[en].a,
      nachschwung_haltezeit: sink - tE,
      rumpf_vorschub: hipOk ? pct((P('hip', tR)[0] - aim.hip[0]) * dir) : null,
      schulter_bewegung: pct(shMax),
      kopf_bewegung: headOk ? pct(headMax) : null,
      zielzeit: calm ? tA - g[calmStart].t : null,
      ausholzeit: tB - tA,
      vorschwungzeit: tR - tF,
      hand_tempo: g[rl].v * 1000 / L,
      hand_richtung: Math.atan2(-wv[1], wv[0] * dir) * DEG,
      beschleunigung_einbrueche: dips,
      handgelenk_winkel_ende: 180 - jointAngle(eE, wE, ix),
      // zusätzlich für die Anzeige, nicht Teil des Regelwerks
      zielwinkel: jointAngle(aim.sh, aim.el, aim.wr),
      ellbogen_unruhe: pct(elBackMax)
    };
    m.ausholweg = m.zielwinkel - m.ellbogen_winkel_umkehr;
    if (m.vorschwungzeit < 35 || m.ellbogen_winkel_umkehr < 15 || m.ellbogen_winkel_ende < 110 || m.schulter_bewegung > 60 ||
      Math.max(Math.abs(m.ellbogen_hub_ausholen), Math.abs(m.ellbogen_hub_vorschwung)) > 80 || Math.abs(m.rumpf_vorschub) > 60) return { error: 'Der Arm wurde nicht sicher erkannt.' };
    const warn = [];
    if (skew > 0.18) warn.push('Die Kamera steht nicht genau seitlich zum Wurfarm. Der Unterarm wirkt im Bild unterschiedlich lang.');
    if (pxcm < 1.1) warn.push('Du bist im Bild sehr klein. Stell die Kamera näher heran.');
    if (vis < 0.6) warn.push('Der Arm ist schlecht zu erkennen. Mehr Licht und ein ruhiger Hintergrund helfen.');
    if (!calm) warn.push('Vor dem Wurf war keine ruhige Zielhaltung zu sehen. Die Werte dazu sind ungenauer.');
    if (m.vorschwungzeit > 330) warn.push('Die Wurfbewegung wirkt sehr langsam. Falls das eine Zeitlupe ist, stell die Verlangsamung beim Öffnen ein.');
    const quality = (skew > 0.18 || pxcm < 1.1 || vis < 0.6) ? 'niedrig' : (fps < 50 || skew > 0.1 || pxcm < 2 || !calm) ? 'mittel' : 'hoch';
    return {
      m, fps, quality, warn, dir, pxcm, calm,
      t: { aim: tA, back: tB, forward: tF, release: tR, end: tE },
      pose: { aim, back: { sh: shB, el: elB, wr: P('wr', tB) }, release: { sh: shR, el: rel, wr: P('wr', tR) }, end: { sh: P('sh', tE), el: P('el', tE), wr: P('wr', tE) } }
    };
  }

  /* Zweite Ansicht von vorn oder hinten. Phasen kommen aus der Seitenansicht. */
  function analyzeFront(frames, side, opt) {
    const k = ARM[opt.arm];
    frames = frames.filter(f => f.L && f.L[k.wr][2] > 0.3 && f.L[k.el][2] > 0.3).sort((a, b) => a.t - b.t);
    if (frames.length < 10) return null;
    const rough = median(frames.map(f => dist(f.L[k.sh], f.L[k.osh])));
    const { at } = tracks(frames, { sh: k.sh, el: k.el, wr: k.wr, osh: k.osh }, Math.max(rough * 0.4, 10));
    const T = side.t, P = (n, t) => at[n](t).p;
    const aim = { sh: med2(at.sh, T.aim - 150, T.aim), el: med2(at.el, T.aim - 150, T.aim), wr: med2(at.wr, T.aim - 150, T.aim), osh: med2(at.osh, T.aim - 150, T.aim) };
    const top = opt.view === 'oben', ax = top ? 1 : 0; // von oben liegt die Seite in der Bildhöhe
    // Maßstab: Unterarm, von oben ersatzweise der waagerechte Oberarm
    const len = top ? dist(aim.sh, aim.el) * FOREARM / 0.186 : dist(aim.el, aim.wr);
    if (!(len > 0.8 * FOREARM * opt.height)) return null;
    const out = Math.sign(aim.sh[ax] - aim.osh[ax]) || 1;
    const wE = P('wr', T.end);
    let big = 0;
    for (let t = T.aim; t <= T.release; t += 8) { const d = P('el', t)[ax] - aim.el[ax]; if (Math.abs(d) > Math.abs(big)) big = d; }
    const fps = 1000 * (frames.length - 1) / (frames[frames.length - 1].t - frames[0].t);
    return {
      m: {
        ellbogen_seitlich: big * out * 100 / len,          // positiv = nach außen
        nachschwung_seitlich: (wE[ax] - aim.wr[ax]) * out * 100 / len,
        unterarm_neigung: top ? null : Math.atan2((aim.wr[0] - aim.el[0]) * out, aim.el[1] - aim.wr[1]) * DEG
      }, fps
    };
  }

  const api = { ARM, smoother, clean, ThrowDetector, analyzeSide, analyzeFront, jointAngle, median, mean, sd, FOREARM };
  if (typeof module !== 'undefined') module.exports = api; else root.Analysis = api;
})(typeof self !== 'undefined' ? self : this);
