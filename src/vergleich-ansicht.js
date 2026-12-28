'use strict';
/* Vergleich in Zeitlupe: aktueller Wurf und Vorbild übereinander auf der Bühne. Nutzt die Helfer aus app.js. */
const VergleichAnsicht = (() => {
  const V = Vergleich, kl = Fortschritt.klasse, BLAU = '#7fb8e6', SAND = '#dcc9a0';
  const Z = { t: 0, art: 'phasen', deck: 35, wahl: 'best', tempo: 0.1, laeuft: false, vor: null, nr: 0 };
  const temp = new Map(); // Ersatz, falls der Browser keine Datenbank erlaubt (privates Fenster)
  const lies = async k => temp.get(k) || await V.speicher.lies(k).catch(() => null);
  const schreib = async (k, v) => { try { await V.speicher.schreib(k, v); temp.delete(k); } catch { temp.set(k, v); } };
  const loesche = async k => { temp.delete(k); await V.speicher.loesche(k).catch(() => {}); };
  const weite = t => t.hit ? Math.hypot(t.hit.dx, t.hit.dy) : Infinity;
  const paket = (t, c) => ({ id: t.id, p: t.p, arm: t.arm, time: t.time, fps: t.fps, weite: t.hit ? weite(t) : null, m: t.m, r: c.r, frames: c.frames.map(f => ({ t: f.t, L: f.L, blob: f.blob, w: f.w, h: f.h })) });
  const key = (t, art) => V.schluessel(t.p ?? '', t.arm, kl(t), art);
  /* Gehört der gespeicherte Wurf noch dieser Person, und gibt es ihn noch? */
  function gueltig(v, person) {
    const t = S.throws.find(x => x.id === v.id);
    if (t) return (t.p ?? '') === person && t.arm === v.arm;
    return S.throws.length > 0 && v.time < S.throws[0].time; // nur wegen der Speichergrenze herausgefallen
  }
  /* Nach jeder Änderung an den Würfen: Ist ein neuer bester dabei? Nacheinander, damit sich zwei Läufe nicht überholen. */
  let kette = Promise.resolve();
  const pruefe = () => kette = kette.then(async () => {
    const gut = new Map();
    for (const t of S.throws) if (t.hit && t.p !== null && t.q !== 'niedrig' && S.clips.has(t.id)) { const k = key(t, 'best'), a = gut.get(k); if (!a || weite(t) < weite(a)) gut.set(k, t); }
    for (const [k, t] of gut) {
      let v = await lies(k); if (v && !gueltig(v, t.p ?? '')) v = null;
      const alt = v && S.throws.find(x => x.id === v.id), w = alt ? weite(alt) : v ? v.weite : Infinity; // Treffer kann nachträglich geändert sein
      const c = S.clips.get(t.id); if (c && (!v || weite(t) < w)) await schreib(k, paket(t, c));
    }
  }).catch(() => {});
  document.addEventListener('wuerfe', () => { clearTimeout(pruefe.t); pruefe.t = setTimeout(async () => { await pruefe(); if (S.mode === 'vergleich') zeige(); }, 200); });
  document.addEventListener('person', async e => {
    const id = e.detail?.geloescht;
    if (id != null) { for (const k of new Set([...temp.keys(), ...await V.speicher.schluessel().catch(() => [])])) if (k.startsWith(id + '|')) await loesche(k); }
    Z.wahl = 'best'; await pruefe(); if (S.mode === 'vergleich') zeige();
  });

  async function vorbild(t) {
    const person = t.p ?? '', andere = S.throws.filter(x => x.id !== t.id && (x.p ?? '') === person && x.arm === t.arm && S.clips.has(x.id));
    const ok = v => v && v.id !== t.id && gueltig(v, person) ? v : null, best = await lies(key(t, 'best')), merk = await lies(key(t, 'gemerkt'));
    const l = [], tag = x => new Date(x).toLocaleDateString('de-DE');
    let b = ok(best); // ist der gezeigte Wurf selbst der beste, dann gegen den nächstbesten vergleichen
    if (!b) { const n = andere.filter(x => x.hit && kl(x) === kl(t)).sort((x, y) => weite(x) - weite(y))[0]; if (n) b = paket(n, S.clips.get(n.id)); }
    const selbst = best && best.id === t.id && gueltig(best, person);
    if (b) l.push(['best', `${selbst ? 'Zweitbester' : 'Bester'} Wurf, ${de((S.throws.find(x => x.id === b.id)?.hit ? weite(S.throws.find(x => x.id === b.id)) : b.weite) / 10, 1)} cm neben dem Ziel, ${tag(b.time)}`, b]);
    if (ok(merk)) l.push(['gemerkt', `Gemerktes Vorbild, ${tag(merk.time)}`, merk]);
    const s = sess(); for (const x of andere) { const i = s.indexOf(x); if (i >= 0) l.push([x.id, `Wurf ${i + 1} dieser Serie`, null]); }
    return { l, selbst };
  }
  async function zeige() {
    const nr = ++Z.nr, t = cur(), c = t && S.clips.get(t.id), info = $('#cmpInfo'); Z.laeuft = false; Z.vor = null;
    const leer = x => { fit(1280, 720); g.clearRect(0, 0, cv.width, cv.height); say(''); $('#cmpBar').hidden = true; info.replaceChildren(el('h2', { textContent: 'Noch kein Vergleich möglich' }), el('p', { textContent: x })); };
    if (!c) return leer('Wähl unten einen Wurf dieser Serie aus. Von älteren Würfen speichert das Programm keine Bilder, nur vom Vorbild.');
    const { l, selbst } = await vorbild(t); if (nr !== Z.nr || S.mode !== 'vergleich') return;
    if (!l.length) return leer('Es fehlt ein zweiter Wurf. Sobald du Treffer einträgst, merkt sich das Programm deinen besten Wurf als Vorbild.');
    const w = l.find(x => x[0] === Z.wahl) || l[0], x = w[2] || paket(S.throws.find(q => q.id === w[0]), S.clips.get(w[0]));
    $('#cmpRef').replaceChildren(...l.map(q => el('option', { value: q[0], textContent: q[1] }))); $('#cmpRef').value = w[0];
    Z.vor = x; Z.c = c; Z.id = t.id; Z.lage = V.lage(c.r, x.r); $('#cmpBar').hidden = false; say('');
    const A = c.r.t; if (!(Z.fuer === t.id)) { Z.fuer = t.id; Z.t = A.back; }
    werte(t, x, w[0], selbst); zeichne();
  }
  function werte(t, v, art, selbst) {
    const cm = Analysis.FOREARM * t.h / 100, ok = Regeln.erlaubt(R, ['seite'], Math.min(t.fps, v.fps)), ref = Training.vorbild(R, Fortschritt.brauchbar(Personen_.wuerfe(), t.arm, kl(t)));
    const Z_ = [['zielwinkel', 'Winkel beim Zielen', '°', 1, 0, 1], ['ellbogen_winkel_umkehr', 'Winkel am Umkehrpunkt', '°', 1, 0, 1], ['ellbogen_winkel_ende', 'Winkel am Ende', '°', 1, 0], ['ellbogen_hub_ausholen', 'Ellbogen beim Ausholen', ' cm', cm, 1], ['ellbogen_hub_vorschwung', 'Ellbogen im Vorschwung', ' cm', cm, 1], ['ausholzeit', 'Ausholzeit', ' ms', 1, 0], ['vorschwungzeit', 'Vorschwungzeit', ' ms', 1, 0], ['hand_tempo', 'Tempo des Handgelenks', ' m/s', cm, 1]];
    const zahl = (x, n) => de(Math.abs(x) < 0.5 * 10 ** -n ? 0 : x, n), rows = [];
    for (const [id, name, e, f, n, immer] of Z_) {
      const a = t.m[id], b = v.m[id]; if (a == null || b == null || !(immer || ok.has(id))) continue;
      const s = ref ? ref.map(q => q[id]).filter(q => q != null) : [], anders = s.length >= 5 && Math.abs(a - b) > 2 * Math.SQRT2 * Analysis.sd(s), k = f;
      rows.push(el('tr', { className: anders ? 'anders' : '' }, el('td', { textContent: name }), el('td', { className: 'n', textContent: zahl(a * k, n) + e }), el('td', { className: 'n', textContent: zahl(b * k, n) + e }), el('td', { className: 'n', textContent: ((a - b) * k >= 0.5 * 10 ** -n ? '+' : '') + zahl((a - b) * k, n) + (anders ? ' *' : '') })));
    }
    $('#cmpInfo').replaceChildren(el('h2', { textContent: 'Unterschied zum Vorbild' }), selbst && art === 'best' ? el('p', { className: 'note', textContent: 'Dieser Wurf ist dein bester. Verglichen wird er mit deinem zweitbesten.' }) : '',
      el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: 'Messwert' }), el('th', { className: 'n', textContent: 'Dieser' }), el('th', { className: 'n', textContent: 'Vorbild' }), el('th', { className: 'n', textContent: 'Unterschied' }))), el('tbody', {}, ...rows)),
      el('p', { className: 'small', textContent: (ref ? '* Größer als bei deinen besten Würfen üblich. ' : '') + 'Ein einzelner guter Treffer kann auch Glück sein. Wichtig sind Unterschiede, die sich bei vielen Würfen wiederholen.' }),
      el('div', { className: 'row' }, el('button', { textContent: 'Diesen Wurf als Vorbild merken', disabled: t.p === null, on: async e => { const b = e.target; await schreib(key(t, 'gemerkt'), paket(t, S.clips.get(t.id))); b.textContent = 'Gemerkt'; b.disabled = true; } })));
  }
  /* Bilder werden einmal entpackt und behalten, bis das nächste an der Reihe ist */
  const bild = { a: {}, b: {} };
  async function hol(s, f) { if (s.f === f) return s.bmp; const n = s.n = (s.n || 0) + 1, bmp = await createImageBitmap(f.blob); if (s.n !== n) { bmp.close(); return null; } s.bmp && s.bmp.close(); s.f = f; return s.bmp = bmp; }
  async function zeichne() {
    if (!Z.vor || S.mode !== 'vergleich') return;
    const c = Z.c, v = Z.vor, m = Z.lage, F = c.frames, t = Z.t, tb = V.zeit(t, c.r.t, v.r.t, Z.art), fa = V.naechstes(F, t), fb = V.naechstes(v.frames, tb), A = Analysis.ARM[S.arm];
    const [ba, bb] = await Promise.all([hol(bild.a, fa), hol(bild.b, fb)]); if (!ba || !bb || Z.vor !== v || S.mode !== 'vergleich') return;
    const nimm = (L, um) => { const q = { sh: L[A.sh], el: L[A.el], wr: L[A.wr] }; if (um) for (const k in q) q[k] = V.punkt(m, q[k]); return q; }, k = fa.w / 900;
    fit(fa.w, fa.h); g.drawImage(ba, 0, 0);
    if (Z.deck) { g.save(); g.globalAlpha = Z.deck / 100; g.transform(m[0], 0, 0, m[1], m[2], m[3]); g.drawImage(bb, 0, 0); g.restore(); }
    const weg = (fr, r, bis, um) => fr.filter(f => f.L && f.t >= r.aim && f.t <= Math.min(bis, r.end + 120)).map(f => nimm(f.L, um));
    const wb = weg(v.frames, v.r.t, tb, true), wa = weg(F, c.r.t, t), pb = V.pose(v.frames, tb), pa = V.pose(F, t);
    if (pb) wb.push(nimm(pb, true)); if (pa) wa.push(nimm(pa));
    if (wb.length > 1) line(wb.map(q => q.wr), BLAU, 2.5 * k, [6 * k, 6 * k]); if (wa.length > 1) line(wa.map(q => q.wr), SAND, 2.5 * k);
    if (pb) arm(nimm(pb, true), BLAU, k * 0.8, [10 * k, 9 * k]); if (pa) arm(nimm(pa), SAND, k * 0.8);
    $('#cmpScrub').value = 1000 * (t - F[0].t) / (F[F.length - 1].t - F[0].t);
    const T = c.r.t, nah = PH.reduce((a, p) => Math.abs(T[p[0]] - t) < Math.abs(T[a[0]] - t) ? p : a);
    document.querySelectorAll('#cmpPhases button').forEach(b => b.classList.toggle('on', b.dataset.p === nah[0] && Math.abs(T[nah[0]] - t) < 45));
  }
  async function spiele() {
    if (Z.laeuft) { Z.laeuft = false; return; }
    const F = Z.c.frames, ende = F[F.length - 1].t, vor = Z.vor; if (Z.t >= ende - 5) Z.t = F[0].t;
    Z.laeuft = true; $('#cmpPlay').textContent = 'Anhalten'; let l = performance.now();
    while (Z.laeuft && Z.t < ende && S.mode === 'vergleich' && Z.vor === vor) { await new Promise(requestAnimationFrame); if (!Z.laeuft) break; const n = performance.now(); Z.t = Math.min(ende, Z.t + (n - l) * Z.tempo); l = n; await zeichne(); }
    Z.laeuft = false; $('#cmpPlay').textContent = 'Abspielen';
  }
  $('#cmpPlay').onclick = spiele;
  $('#cmpPhases').append(...PH.map(p => el('button', { textContent: p[1], 'data-p': p[0], on: () => { Z.laeuft = false; Z.t = Z.c.r.t[p[0]]; zeichne(); } })));
  $('#cmpScrub').oninput = e => { const F = Z.c.frames; Z.laeuft = false; Z.t = F[0].t + e.target.value / 1000 * (F[F.length - 1].t - F[0].t); zeichne(); };
  $('#cmpRef').onchange = e => { Z.wahl = e.target.value; zeige(); };
  $('#cmpArt').onchange = e => { Z.art = e.target.value; zeichne(); };
  $('#cmpTempo').onchange = e => { Z.tempo = +e.target.value; };
  $('#cmpDeck').oninput = e => { Z.deck = +e.target.value; zeichne(); };
  return { zeige, pruefe, stand: Z };
})();
