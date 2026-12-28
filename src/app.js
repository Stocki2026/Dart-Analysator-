'use strict';
const $ = s => document.querySelector(s), el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) n === 'on' ? e.addEventListener('click', v) : n in e ? e[n] = v : e.setAttribute(n, v); e.append(...k.filter(x => x != null)); return e; };
const de = Checks.de, sleep = ms => new Promise(r => setTimeout(r, ms));
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const S = {
  voice: store.get('voice', { mode: 'serie', name: '', rate: 1 }),
  personen: store.get('personen', []), person: store.get('person', null), auto: store.get('personAuto', true), proben: store.get('erkennung', {}), lernen: null, // Arm, Größe und Ziel siehe Personen
  throws: store.get('throws', []), session: Date.now(), clips: new Map(), sel: null, mode: 'live', running: false, jobs: 0, t: 0, playing: false, setAim: false
};
let R = null, POS = null;
/* Höchstens 2000 Würfe je Person und 5000 insgesamt, die ältesten fallen weg */
function save() {
  const n = {}; let k = 5000;
  const keep = [...S.throws].reverse().filter(t => (n[t.p] = (n[t.p] || 0) + 1) <= 2000 && k-- > 0).reverse();
  if (keep.length < S.throws.length) S.throws = keep;
  sichern(() => localStorage.setItem('throws', JSON.stringify(S.throws, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(3) : v)));
  document.dispatchEvent(new Event('wuerfe'));
}
function sichern(f) { try { f(); } catch { say('Der Speicher des Programms ist voll. Lösche alte Personen oder speichere die Würfe als Tabelle.'); } }

/* ---------- Personen: jede hat ein eigenes Profil, S.arm, S.height und S.aim gehören zur aktiven Person ---------- */
const person = id => S.personen.find(p => p.id === id), ich = () => person(S.person);
const savePersonen = () => sichern(() => { store.set('personen', S.personen); store.set('person', S.person); store.set('personAuto', S.auto); });
const saveProben = () => sichern(() => store.set('erkennung', S.proben)); // biometrisch: nie exportieren
const neuePerson = d => ({ id: crypto.randomUUID(), name: 'Person ' + (S.personen.length + 1), arm: 'right', height: 178, aim: { x: 0, y: 103, name: 'Triple 20' }, erkennen: false, zustimmung: null, angelegt: Date.now(), ...d });
for (const [k, f] of [['arm', 'arm'], ['height', 'height'], ['aim', 'aim']]) Object.defineProperty(S, k, { get: () => ich()[f], set: v => { ich()[f] = v; savePersonen(); } });
S.erststart = !S.personen.length;
if (S.erststart) { // Einstellungen und Würfe aus der Zeit vor den Profilen gehören der ersten Person
  const p = neuePerson({ arm: store.get('arm', 'right'), height: store.get('height', 178), aim: store.get('aim', { x: 0, y: 103, name: 'Triple 20' }) });
  S.personen.push(p); S.person = p.id; S.throws.forEach(t => { t.p = p.id; }); save(); savePersonen(); ['arm', 'height', 'aim'].forEach(k => localStorage.removeItem(k));
}
if (!ich()) S.person = S.personen[0].id;
const proben = new Map(); // Wurf -> Merkmale, nur bis zur Zuordnung und zum Umordnen im Arbeitsspeicher
const personThrows = () => S.throws.filter(t => t.p === S.person);
const arme = () => S.auto && !S.lernen ? [...new Set([S.arm, ...S.personen.map(p => p.arm)])] : [S.arm];

/* ---------- Erkennung in zwei Hintergrundprozessen: schnell für live, genau für die Auswertung ---------- */
class Pose {
  constructor(model, mode) { this.model = model; this.w = new Worker('worker.js'); this.n = 0; this.p = new Map(); this.w.onmessage = e => { const q = this.p.get(e.data.id); this.p.delete(e.data.id); e.data.err ? q[1](new Error(e.data.err)) : q[0](e.data.ok); }; this.w.onerror = e => { for (const q of this.p.values()) q[1](new Error(e.message)); this.p.clear(); }; this.ready = this.call({ cmd: 'init', model, mode }); }
  call(m, tr) { return new Promise((a, b) => { m.id = ++this.n; this.p.set(m.id, [a, b]); this.w.postMessage(m, tr || []); }); }
  async reset() { await this.ready; return this.call({ cmd: 'reset' }); }
  async detect(bmp, ts) { await this.ready; return this.call({ cmd: 'detect', bmp, ts }, [bmp]); }
}
let live, fine;
const poses = () => { live ||= new Pose('full', 'VIDEO'); fine ||= new Pose(store.get('fein', 'heavy'), 'FEIN'); return Promise.all([live.ready, fine.ready]); };

/* Meldet Würfe mit jedem Arm, der gerade vorkommen kann */
class Wurfmelder {
  constructor(arme) { this.d = arme.map(a => new Analysis.ThrowDetector(a)); this.key = arme.join(); }
  push(t, L) { let hit = null; for (const d of this.d) if (d.push(t, L) != null) hit = t; if (hit != null) this.d.forEach(d => { d.last = t; }); return hit; }
}

/* ---------- Kamera mit Ringpuffer ---------- */
const KEEP = 2900;
class Cam {
  constructor(video, width, fps, keep = KEEP) { this.keep = keep; this.v = video; this.width = width; this.want = fps; this.ring = []; this.on = false; this.onframe = null; }
  async start(id) {
    this.stop();
    const base = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: this.want } };
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: id ? { ...base, deviceId: { exact: id } } : base });
    this.track = this.stream.getVideoTracks()[0];
    this.track.addEventListener('ended', () => { if (this.on) { this.stop(); this.onend && this.onend(); } });
    this.v.srcObject = this.stream; await this.v.play();
    this.on = true; const run = this.run = {}; this.ring = [];
    const step = async (now, meta) => {
      if (!this.on || this.run !== run) return;
      this.v.requestVideoFrameCallback(step);
      const t = meta.captureTime ?? now;
      const w = Math.min(this.width, this.v.videoWidth), h = Math.round(w * this.v.videoHeight / this.v.videoWidth);
      try {
        const bmp = await createImageBitmap(this.v, { resizeWidth: w, resizeHeight: h });
        if (!this.on || this.run !== run) return bmp.close();
        const last = this.ring[this.ring.length - 1];
        if (last && t <= last.t) return bmp.close();
        this.ring.push({ t, bmp });
        while (this.ring.length && t - this.ring[0].t > this.keep) this.ring.shift().bmp.close();
        this.onframe && this.onframe(t, bmp);
      } catch { /* einzelnes Bild verloren */ }
    };
    this.v.requestVideoFrameCallback(step);
  }
  get fps() { const r = this.ring.slice(-40); return r.length > 5 ? 1000 * (r.length - 1) / (r[r.length - 1].t - r[0].t) : 0; }
  /* Bilder eines Zeitraums als JPEG sichern. So belegt auch eine lange Warteschlange kaum Speicher.
     Vor dem schnellen Teil reichen etwa 15 Bilder/s. */
  async grab(a, b, dense = a) {
    let last = -1e9;
    const pickd = this.ring.filter(f => { if (f.t < a || f.t > b || (f.t < dense && f.t - last < 60)) return false; last = f.t; return true; });
    const copies = await Promise.all(pickd.map(async f => ({ t: f.t, bmp: await createImageBitmap(f.bmp) })));
    const out = [];
    for (const f of copies) { out.push({ t: f.t, blob: await jpeg(f.bmp) }); f.bmp.close(); }
    return out;
  }
  stop() { this.on = false; this.stream && this.stream.getTracks().forEach(t => t.stop()); this.stream = null; this.v.srcObject = null; this.ring.forEach(f => f.bmp.close()); this.ring = []; }
  get id() { return this.track && this.track.getSettings().deviceId; }
}
/* Kameras als freie Liste: jede hat ein Gerät und eine Position. Nur die Seitenansicht erkennt Würfe. */
const side = new Cam($('#vSide'), 800, 60), extra = new Map(); // extra: Kennung -> Cam
let det = new Wurfmelder(arme()), lastPose = null, liveBusy = false, lastCheck = 0, flash = 0, devices = [];
S.cams = store.get('cams', [{ id: 'k1', dev: '', pos: 'seite_wurfarm' }]);
const saveCams = () => store.set('cams', S.cams);
const posOf = id => POS.positionen.find(p => p.id === id);
/* Freie Position: Messgrößen der nächsten festen Position, wenn die Blickrichtung höchstens 15 Grad abweicht */
function viewOf(c) {
  if (c.pos !== 'eigene') return posOf(c.pos);
  const o = c.own, dirv = p => { const d = [0.15 - p[0], -p[1], 1.5 - p[2]], n = Math.hypot(...d) || 1; return d.map(x => x / n); }, me = dirv([o.x, o.y, o.z]);
  let best = null, ba = 15;
  for (const p of POS.positionen) { if (p.rolle !== 'koerper') continue; const d = dirv(p.position_m), a = Math.acos(Math.min(1, d[0] * me[0] + d[1] * me[1] + d[2] * me[2])) * 180 / Math.PI; if (a <= ba) { ba = a; best = p; } }
  return best;
}
const camName = c => c.pos === 'eigene' ? 'Eigene Position' : posOf(c.pos).name;
const mainCam = () => S.cams.find(c => viewOf(c)?.id === 'seite_wurfarm');
async function listDevices() {
  devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  const m = mainCam(); if (m && !m.dev && devices[0]?.deviceId) { m.dev = devices[0].deviceId; saveCams(); }
}

const IM_BROWSER = !window.pc;
const camError = e => ({ NotAllowedError: IM_BROWSER ? 'Der Kamerazugriff ist gesperrt. Klick links neben der Adresse auf das Symbol und erlaube die Kamera.' : 'Der Kamerazugriff ist gesperrt. Schalte ihn in Windows unter Einstellungen, Datenschutz und Sicherheit, Kamera für Desktop-Apps ein.', NotFoundError: 'Es wurde keine Kamera gefunden.', OverconstrainedError: 'Die gewählte Kamera ist nicht angeschlossen.', NotReadableError: 'Die Kamera wird gerade von einem anderen Programm benutzt.' })[e.name] || e.message;
async function startCams() {
  const m = mainCam();
  if (!m) { say('Keine Kamera steht seitlich am Wurfarm. Wähle unter „Kameras“ für eine Kamera die Position „Seite (Wurfarm)“.'); return; }
  $('#camBtn').disabled = true; say(IM_BROWSER && !store.get('geladen', false) ? 'Erkennung wird einmalig geladen, etwa 55 MB …' : 'Kamera und Erkennung starten …');
  try {
    await side.start(m.dev); await listDevices();
    if (!m.dev) { m.dev = side.id; saveCams(); }
    await poses(); store.set('geladen', true);
    S.running = true; navigator.wakeLock?.request('screen').then(l => { S.wake = l; }, () => {}); $('#camBtn').textContent = 'Kameras stoppen'; $('#empty').hidden = true; setMode('live'); if (S.voice.mode === 'serie' || S.voice.mode === 'wurf') speak('Kamera bereit. Du kannst werfen.');
    const bad = [];
    for (const c of S.cams) if (c !== m) { try { await startExtra(c); } catch (e) { c.err = camError(e); bad.push(camName(c) + ': ' + c.err); } }
    S.camNote = bad.join(' ');
  } catch (e) { stopCams(); say(camError(e)); }
  $('#camBtn').disabled = false; renderCams();
}
async function startExtra(c) {
  c.err = null;
  if (!c.dev) throw new Error('Es ist kein Gerät gewählt.');
  if (S.cams.some(x => x !== c && x.dev === c.dev)) throw new Error('Dieses Gerät ist schon einer anderen Position zugeordnet.');
  const v = document.createElement('video'); v.muted = true; v.playsInline = true;
  const box = el('figure', {}, v, el('figcaption', { textContent: camName(c) }));
  const scheibe = posOf(c.pos)?.rolle === 'treffer', cam = scheibe ? new Cam(v, 1280, 15, 1000) : new Cam(v, 640, 60);
  if (scheibe) cam.onframe = (t, bmp) => scheibenBild(c, t, bmp);
  await cam.start(c.dev); cam.onend = () => dropExtra(c.id); cam.box = box; extra.set(c.id, cam); $('#thumbs').append(box);
}
function dropExtra(id) { const x = extra.get(id); if (x) { x.stop(); x.box.remove(); extra.delete(id); scheibeAus(id); } }
function stopCams() { S.running = false; S.wake?.release().catch(() => {}); S.wake = null; side.stop(); [...extra.keys()].forEach(dropExtra); $('#camBtn').textContent = 'Kameras starten'; $('#checks').replaceChildren(); lastPose = null; if (S.mode === 'live') { const c = $('#cv'); c.getContext('2d').clearRect(0, 0, c.width, c.height); $('#empty').hidden = false; } }
side.onend = () => { stopCams(); say('Die Seitenkamera wurde getrennt.'); };

side.onframe = async (t, bmp) => {
  if (S.mode === 'live') drawLive(bmp);
  if (liveBusy || !S.running) return;
  liveBusy = true;
  try {
    const r = await live.detect(await createImageBitmap(bmp), t);
    lastPose = r; checkSetup(t, r);
    if (r.L && det.push(t, r.L) != null) { flash = performance.now(); beep(); captureLive(t); }
  } catch (e) { say('Erkennung gestört: ' + e.message); }
  liveBusy = false;
};
async function captureLive(t) {
  const id = crypto.randomUUID(); wurfGemeldet(id, t); S.jobs++;
  await sleep(Math.max(0, 850 - (performance.now() - t)) + 60);
  const a = t - 2000, b = t + 850;
  const [s, ex] = [await side.grab(a, b, t - 750), []];
  for (const c of S.cams) {
    const cam = extra.get(c.id); if (!cam || !cam.on) continue;
    const v = viewOf(c);
    if (v && v.rolle === 'treffer') { const f = (await cam.grab(t + 300, Infinity)).pop(); if (f) ex.push({ c, name: camName(c), shot: f }); }
    else ex.push({ c, name: camName(c), view: v && v.id, f: await cam.grab(a, b, t - 750) });
  }
  queue = queue.then(() => evaluate(s, ex, t, 'live', id)).then(th => { if (!th) wurfVerworfen(id); }).catch(e => { wurfVerworfen(id); say('Auswertung fehlgeschlagen: ' + e.message); }).finally(() => { S.jobs--; progress(null); });
}
let queue = Promise.resolve(), cancelled = false;

const jpeg = async bmp => { const c = new OffscreenCanvas(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0); return c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }); };
async function detectAll(frames, onp) {
  const out = []; await fine.reset(); const t0 = performance.now();
  for (const [i, f] of frames.entries()) {
    if (cancelled) throw new Error('abgebrochen');
    const r = await fine.detect(await createImageBitmap(f.blob));
    out.push({ t: f.t, L: r.L, blob: f.blob, w: r.w, h: r.h }); onp && onp((i + 1) / frames.length);
  }
  // Auf langsamen Rechnern dauerhaft auf das kleinere Modell wechseln, damit die Auswertung mit dem Werfen mithält
  if (S.running && frames.length > 30 && fine.model === 'heavy' && (performance.now() - t0) / frames.length > 110) { store.set('fein', 'full'); fine.w.terminate(); fine = new Pose('full', 'FEIN'); }
  return out;
}
async function evaluate(sideF, ex, trigger, src, id) {
  const body = ex.filter(x => x.f), total = sideF.length + body.reduce((n, x) => n + x.f.length, 0); let done = 0;
  const go = async (f, name) => { const r = await detectAll(f, p => progress(name + ' wird ausgewertet', (done + p * f.length) / total)); done += f.length; return r; };
  const sf = await go(sideF, 'Wurf'), views = [];
  for (const x of body) views.push({ name: x.name, view: x.view, frames: await go(x.f, x.name) });
  const shot = ex.find(x => x.shot); let board = null;
  if (shot) { board = shot.shot.blob; }
  return finish(sf, views, trigger, src, board, id);
}
const LATERAL = ['hinten', 'vorne', 'oben']; // Reihenfolge = Vorrang für seitliche Messwerte
/* Seitenansicht auswerten. Kommen zwei Wurfarme in Frage, zählt der besser sichtbare Arm mit gültigem Wurf. */
function seite(sf, trigger, liste, height) {
  const l = liste.map(arm => ({ arm, r: Analysis.analyzeSide(sf, { arm, height, trigger }) })), ok = l.filter(x => !x.r.error);
  if (ok.length < 2) return ok[0] || l[0];
  const sicht = x => { const k = Analysis.ARM[x.arm]; return Analysis.median(sf.filter(f => f.L && f.t >= x.r.t.back && f.t <= x.r.t.end).map(f => Math.min(f.L[k.el][2], f.L[k.wr][2]))) || 0; };
  return ok.sort((a, b) => sicht(b) - sicht(a))[0];
}
async function finish(sf, views, trigger, src, board, id = crypto.randomUUID()) {
  const { r, arm } = seite(sf, trigger, arme(), S.height);
  if (r.error) { S.miss = performance.now(); S.missText = 'Wurf nicht auswertbar: ' + r.error; say(S.missText); return null; }
  const now = src === 'live' ? performance.timeOrigin + r.t.release : Date.now();
  const th = { id, time: now, rel: r.t.release, session: S.session, src, arm, h: S.height, q: r.quality, warn: r.warn, nr: 1, m: {}, p: null };
  const probe = await merkmale(sf, r, arm, th), cut = f => f.filter(x => x.t >= r.t.aim - 350);
  S.clips.set(th.id, { frames: cut(sf), r, board, trigger, roh: { sf, views }, views: [] });
  if (probe) proben.set(th.id, probe);
  if (S.clips.size > 40) { const k = S.clips.keys().next().value; S.clips.delete(k); proben.delete(k); }
  messen(th); wurfFertig(th); S.throws.push(th);
  const wer = werWar(th, probe);
  if (wer.id) { if (S.lernen) { S.lernen.rest--; S.lernen.rest > 0 ? renderPerson() : lernenEnde(true); } zuordnen(th, wer.id, wer.von, wer.sicher); }
  else { save(); frage(); if (offene().length === 1 && src === 'live' && (S.voice.mode === 'serie' || S.voice.mode === 'wurf')) speak('Wer hat gerade geworfen?'); }
  return th;
}
/* Messwerte mit Arm und Größe der Person. Solange die Bilder da sind, geht das auch nach dem Umordnen. */
function messen(th) {
  const c = S.clips.get(th.id), P = person(th.p); if (!c) { if (P) th.h = P.height; return; }
  if (P && P.arm !== th.arm) { const r = Analysis.analyzeSide(c.roh.sf, { arm: P.arm, height: P.height, trigger: c.trigger }); if (!r.error) { c.r = r; th.arm = P.arm; } }
  if (P) th.h = P.height;
  const opt = { arm: th.arm, height: th.h, trigger: c.trigger }, { views } = c.roh, r = c.r; let fr = null, frName = '';
  for (const id of LATERAL) for (const v of views) if (!fr && v.view === id) { fr = Analysis.analyzeFront(v.frames, r, { ...opt, view: id }); if (fr) frName = v.name; }
  Object.assign(th, { rel: r.t.release, q: r.quality, warn: r.warn, fps: r.fps, ffps: fr ? fr.fps : 0, fview: frName, m: { ...r.m, ...(fr ? fr.m : {}) } });
  const cut = f => f.filter(x => x.t >= r.t.aim - 350); c.frames = cut(c.roh.sf);
  c.views = [{ name: 'Seite', frames: c.frames, main: true }, ...views.map(v => ({ name: v.name, frames: cut(v.frames) })).filter(v => v.frames.length > 5)];
}
/* Nummer in der Aufnahme (1 bis 3) und Abstand zum vorigen Wurf. Ein Personenwechsel beginnt eine neue Aufnahme. */
function zaehlen(ab) {
  for (let i = ab; i < S.throws.length; i++) {
    const t = S.throws[i], v = S.throws[i - 1]; if (t.session !== S.session) continue;
    const gap = v && v.p === t.p && v.src === t.src && v.session === t.session ? (t.src === 'live' ? t.time - v.time : t.rel - v.rel) : Infinity, folgt = gap > 0 && gap < 20000;
    t.nr = folgt && v.nr < 3 ? v.nr + 1 : 1; if (folgt) t.m.wurfabstand = gap; else delete t.m.wurfabstand;
  }
}

/* ---------- Wer hat geworfen? ---------- */
async function merkmale(sf, r, arm, th) {
  if (!S.personen.some(p => p.erkennen)) return null; // ohne Einwilligung wird nichts berechnet
  const z = Personen.zielbilder(sf, r), nimm = z.length > 3 ? [0, z.length >> 1, z.length - 1].map(i => z[i]) : z, f = [];
  for (const x of nimm) {
    const b = await createImageBitmap(x.blob), c = new OffscreenCanvas(b.width, b.height), g2 = c.getContext('2d', { willReadFrequently: true }); g2.drawImage(b, 0, 0); b.close();
    f.push(Personen.farben(g2.getImageData(0, 0, c.width, c.height).data, c.width, c.height, x.L, arm));
  }
  return { w: th.id, t: th.time, arm, k: Personen.masse(sf, r, arm), f: Personen.mittelFarben(f) };
}
function werWar(th, probe) {
  if (S.lernen) return { id: S.lernen.id, von: 'hand' };
  if (!S.auto) return { id: S.person, von: 'hand' };
  if (S.personen.length === 1) return { id: S.person, von: 'auto', sicher: 0 };
  if (!probe) return { id: null };
  const v = S.throws[S.throws.indexOf(th) - 1], folgt = v && v.p && v.session === th.session && v.src === th.src && v.nr < 3 && (th.src === 'live' ? th.time - v.time : th.rel - v.rel) < 20000;
  const e = Personen.erkenne(probe, S.personen, S.proben, folgt ? v.p : null); th.rang = e.rang.map(x => x.id);
  return { id: e.id, von: 'auto', sicher: e.sicher };
}
/* Wurf einer Person geben, daraus lernen und anzeigen */
function zuordnen(th, id, von, sicher, still) {
  const P = person(id), q = proben.get(th.id); Personen.vergiss(S.proben, th.id);
  if (q && P.erkennen && (von === 'hand' || sicher >= Personen.LERNEN)) { q.arm = P.arm; Personen.merke(S.proben, id, q, von === 'hand'); }
  saveProben(); th.p = id; th.pvon = von; delete th.rang; if (th.hit) { th.hit.dx = th.hit.x - P.aim.x; th.hit.dy = th.hit.y - P.aim.y; }
  messen(th); zaehlen(S.throws.indexOf(th)); save(); frage();
  if (still) return;
  const neu = id !== S.person; if (neu) wechseln(id, true);
  select(th.id, th.src !== 'live'); announce(th, neu);
}
const offene = () => S.throws.filter(t => t.p === null);
/* Nach einer Antwort lassen sich weitere offene Würfe oft von selbst zuordnen */
function antwort(th, id) {
  zuordnen(th, id, 'hand', 1, th.session !== S.session);
  for (const t of offene()) { const q = proben.get(t.id); if (!q) continue; const e = Personen.erkenne(q, S.personen, S.proben, null); if (e.id) zuordnen(t, e.id, 'auto', e.sicher, true); }
  renderAll(); renderPerson(); meldePerson();
}
let frageFuer = null;
async function frage() {
  const l = offene(), t = l[0], box = $('#werFrage'); box.hidden = !t; frageFuer = t && t.id; if (!t) return box.replaceChildren();
  const c = S.clips.get(t.id), bild = c && c.frames.reduce((a, f) => Math.abs(f.t - c.r.t.aim) < Math.abs(a.t - c.r.t.aim) ? f : a), im = bild ? el('canvas', { width: 160, height: Math.round(160 * bild.h / bild.w) }) : null;
  const reihe = [...S.personen].sort((a, b) => ((t.rang || []).indexOf(a.id) + 1 || 99) - ((t.rang || []).indexOf(b.id) + 1 || 99));
  box.replaceChildren(...[im, el('div', {}, el('b', { textContent: 'Wer hat hier geworfen?' }), el('span', { className: 'small', textContent: (l.length > 1 ? ` ${l.length} Würfe sind offen.` : '') + (c ? '' : ` Wurf vom ${new Date(t.time).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}, das Bild ist nicht mehr da.`) }),
    el('div', { className: 'row' }, ...reihe.map(p => el('button', { textContent: p.name, on: () => antwort(t, p.id) })), el('button', { textContent: 'Neue Person', on: async () => { const p = await bearbeiten(null); if (p) antwort(t, p.id); } }),
      el('button', { textContent: 'Wurf verwerfen', on: () => { loeschen([t]); frage(); } })))].filter(Boolean));
  if (im) { const b = await createImageBitmap(bild.blob); if (frageFuer === t.id) im.getContext('2d').drawImage(b, 0, 0, im.width, im.height); b.close(); }
}
function loeschen(l) { const w = new Set(l); l.forEach(t => { S.clips.delete(t.id); proben.delete(t.id); Personen.vergiss(S.proben, t.id); }); S.throws = S.throws.filter(t => !w.has(t)); save(); saveProben(); }

const meldePerson = detail => document.dispatchEvent(new CustomEvent('person', { detail }));
function armeNeu() { const a = arme(); if (det.key !== a.join()) det = new Wurfmelder(a); }
function wechseln(id, still) {
  S.person = id; savePersonen(); armeNeu(); S.setAim = false; S.sel = null; renderPerson(); if (R) renderCams();
  if (!still) { const l = sess(); if (l.length) select(l[l.length - 1].id); else { clipModes(false); if (S.mode === 'replay') setMode('live'); } renderAll(); }
  meldePerson();
}
function einlernen(id) { S.lernen = { id, rest: 3 }; wechseln(id); renderPerson(); }
function lernenEnde(fertig) { const p = person(S.lernen.id); S.lernen = null; armeNeu(); renderPerson(); if (fertig && p.erkennen && S.voice.mode !== 'aus' && S.voice.mode !== 'ton') S.gelernt = p.name; }
function renderPerson() {
  const s = $('#wer'); s.replaceChildren(...S.personen.map(p => el('option', { value: p.id, textContent: p.name }))); s.value = S.person; $('#werAuto').checked = S.auto;
  const L = S.lernen, fehlt = S.auto && S.personen.length > 1 && !L ? S.personen.filter(p => !p.erkennen || !(S.proben[p.id] || []).length) : [];
  $('#lernHinweis').hidden = !L && !fehlt.length;
  if (L) $('#lernHinweis').replaceChildren(`${person(L.id).name} wird eingelernt. Jetzt darf nur ${person(L.id).name} werfen, noch ${L.rest} ${L.rest === 1 ? 'Dart' : 'Darts'}. `, el('button', { textContent: 'Abbrechen', on: () => lernenEnde() }));
  else if (fehlt.length) $('#lernHinweis').replaceChildren(`Noch nicht eingelernt: ${fehlt.map(p => p.name).join(', ')}. Bis dahin fragt das Programm bei diesen Würfen nach. `, el('button', { textContent: 'Personen öffnen', on: () => zeigePersonen() }));
}
$('#wer').onchange = e => { if (S.lernen) lernenEnde(); wechseln(e.target.value); };
$('#werAuto').onchange = e => { S.auto = e.target.checked; savePersonen(); armeNeu(); renderPerson(); };

function zeigePersonen() {
  const d = $('#persDlg');
  $('#persList').replaceChildren(...S.personen.map(p => {
    const n = S.throws.filter(t => t.p === p.id).length, k = (S.proben[p.id] || []).length;
    return el('li', {}, el('b', { textContent: p.name }), el('div', { className: 'small', textContent: `Wirft ${p.arm === 'left' ? 'links' : 'rechts'}, ${p.height} cm, ${n} ${n === 1 ? 'Wurf' : 'Würfe'}. ` + (!p.erkennen ? 'Automatische Erkennung aus.' : k ? `Erkennung gelernt aus ${k} ${k === 1 ? 'Wurf' : 'Würfen'}.` : 'Noch nicht eingelernt.') }),
      el('div', { className: 'row' }, p.erkennen ? el('button', { type: 'button', textContent: k ? 'Neu einlernen' : 'Einlernen', on: () => { d.close(); S.proben[p.id] = []; saveProben(); einlernen(p.id); } }) : null,
        el('button', { type: 'button', textContent: 'Bearbeiten', on: async () => { await bearbeiten(p); zeigePersonen(); } }),
        el('button', { type: 'button', textContent: 'Löschen', disabled: S.personen.length < 2, title: S.personen.length < 2 ? 'Die letzte Person lässt sich nicht löschen' : '', on: () => entfernen(p) })));
  }));
  if (!d.open) d.showModal();
}
$('#persBtn').onclick = zeigePersonen;
$('#persNeu').onclick = async () => { const p = await bearbeiten(null); if (!p) return; if (p.erkennen) { $('#persDlg').close(); einlernen(p.id); } else zeigePersonen(); };
const schliesst = d => new Promise(r => d.addEventListener('close', () => r(d.returnValue), { once: true }));
async function bearbeiten(p, erst) {
  const d = $('#editDlg'); $('#editTitel').textContent = erst ? 'Wer wirft?' : p ? 'Person bearbeiten' : 'Neue Person';
  $('#pName').value = p && !erst ? p.name : ''; $('#arm').value = p ? p.arm : 'right'; $('#height').value = p ? p.height : 178; $('#pOk').checked = !!(p && p.erkennen);
  d.returnValue = 'no'; d.showModal(); if (await schliesst(d) !== 'ok') return null;
  const neu = { name: $('#pName').value.trim(), arm: $('#arm').value, height: +$('#height').value, erkennen: $('#pOk').checked };
  if (!p) { p = neuePerson({}); S.personen.push(p); }
  const armWeg = p.arm !== neu.arm; Object.assign(p, neu, { zustimmung: neu.erkennen ? p.zustimmung || Date.now() : null });
  if (!p.erkennen || armWeg) { delete S.proben[p.id]; saveProben(); } // Einwilligung zurückgenommen oder Arm gewechselt: Gelerntes löschen
  savePersonen(); armeNeu(); renderPerson(); if (R) { renderAll(); renderCams(); frage(); } meldePerson(); return p;
}
async function entfernen(p) {
  const d = $('#delDlg'); $('#delText').textContent = `${p.name} mit allen Würfen, Treffern und Erkennungsdaten löschen? Das lässt sich nicht rückgängig machen.`;
  d.returnValue = 'no'; d.showModal(); if (await schliesst(d) !== 'ok') return;
  if (S.lernen && S.lernen.id === p.id) S.lernen = null;
  loeschen(S.throws.filter(t => t.p === p.id)); delete S.proben[p.id]; saveProben(); S.personen = S.personen.filter(x => x !== p); meldePerson({ geloescht: p.id });
  if (S.person === p.id) wechseln(S.personen[0].id); else { savePersonen(); armeNeu(); renderPerson(); } frage(); zeigePersonen();
}

/* ---------- Video ---------- */
const seek = (v, t) => new Promise((a, b) => { const to = setTimeout(() => b(new Error('Das Video lässt sich nicht lesen.')), 15000); v.onseeked = () => { clearTimeout(to); a(); }; v.currentTime = Math.min(t, Math.max(0, v.duration - 0.001)); });
async function openVideo(blob) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(blob);
  await new Promise((a, b) => { v.onloadeddata = a; v.onerror = () => b(new Error('Dieses Videoformat wird nicht unterstützt. Wandle es in MP4 (H.264) um oder stell die Handykamera auf „Maximale Kompatibilität“.')); });
  if (!v.videoWidth) throw new Error('Die Datei enthält kein lesbares Bild.');
  // Bildrate der Datei aus echten Zeitstempeln bestimmen
  const ts = [];
  await new Promise(done => { const stop = setTimeout(done, 6000); const f = (n, m) => { ts.push([m.mediaTime, m.presentedFrames]); if (ts.length > 24) { clearTimeout(stop); done(); } else v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); v.onended = () => { clearTimeout(stop); done(); }; v.playbackRate = 0.25; v.play().catch(done); });
  v.pause(); v.onended = null;
  const d = ts.slice(1).map((x, i) => (x[0] - ts[i][0]) / Math.max(1, x[1] - ts[i][1])).filter(x => x > 0.0005);
  v.fileFps = d.length ? 1 / Analysis.median(d) : 30;
  return v;
}
async function analyzeVideo(v, slow) {
  await poses(); cancelled = false;
  const w = Math.min(960, v.videoWidth), size = { resizeWidth: w, resizeHeight: Math.round(w * v.videoHeight / v.videoWidth) };
  const dt = 1 / v.fileFps, real = t => t * 1000 / slow, n = Math.floor(v.duration * v.fileFps);
  const at = async i => { await seek(v, (i + 0.5) * dt); return createImageBitmap(v, size); };
  const stride = Math.max(1, Math.round(v.fileFps * slow / 30)), det2 = new Wurfmelder(arme()), hits = [];
  S.mode = 'scan'; $('#empty').hidden = true; await live.reset();
  const off = (live.off = (live.off || 0) + 1e7);
  for (let i = 0; i < n; i += stride) {
    if (cancelled) throw new Error('abgebrochen');
    const bmp = await at(i); if ((i / stride) % 5 === 0) drawLive(bmp, true);
    const r = await live.detect(bmp, off + real(i * dt));
    if (r.L && det2.push(real(i * dt), r.L) != null) hits.push(real(i * dt));
    progress(`Würfe werden gesucht, ${hits.length} gefunden`, i / n);
  }
  const res = [];
  for (const [k, t] of hits.entries()) {
    const fr = [], a = Math.max(0, Math.floor((t - 2000) / 1000 * slow / dt)), b = Math.min(n - 1, Math.ceil((t + 850) / 1000 * slow / dt));
    for (let i = a; i <= b; i++) { const x = real(i * dt); if ((x > t - 700 && x < t + 350) || i % stride === 0) fr.push([i, x]); }
    const out = []; await fine.reset();
    for (let j = 0; j < fr.length; j++) {
      if (cancelled) throw new Error('abgebrochen');
      const bmp = await at(fr[j][0]), blob = await jpeg(bmp), r = await fine.detect(bmp);
      out.push({ t: fr[j][1], L: r.L, blob, w: r.w, h: r.h });
      progress(`Wurf ${k + 1} von ${hits.length} wird genau ausgewertet`, j / fr.length);
    }
    const th = await finish(out, [], t, 'video'); if (th) res.push(th);
  }
  return { hits, res };
}
$('#fileBtn').onclick = () => $('#file').click();
$('#file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let v;
  try {
    say('Video wird geöffnet …'); if (S.running) stopCams();
    v = await openVideo(f); say('');
    $('#vidInfo').textContent = `${f.name}, ${de(v.duration, 1)} Sekunden`;
    const upd = () => { const s = +document.querySelector('[name=slow]:checked').value, r = v.fileFps * s; $('#vidFps').textContent = `Aufgenommen wurde demnach mit etwa ${Math.round(r)} Bildern pro Sekunde. ` + (r < 100 ? 'Tempo und Wurfrichtung lassen sich damit nicht messen.' : 'Das reicht für die genaue Analyse der Wurfphase.'); };
    document.querySelectorAll('[name=slow]').forEach(x => x.onchange = upd); document.querySelector('[name=slow][value="1"]').checked = true; upd();
    const dlg = $('#vidDlg'); dlg.returnValue = 'no'; dlg.showModal(); await new Promise(r => dlg.onclose = r);
    if (dlg.returnValue !== 'ok') { $('#empty').hidden = false; return; }
    const { hits, res } = await analyzeVideo(v, +document.querySelector('[name=slow]:checked').value);
    say(res.length ? '' : hits.length ? 'Die Würfe ließen sich nicht auswerten. Ist der Arm von der Seite ganz zu sehen?' : 'Kein Wurf gefunden. Stimmt der Wurfarm im Profil der Person, und ist der Arm von der Seite zu sehen?');
  } catch (err) { say(err.message === 'abgebrochen' ? 'Auswertung abgebrochen.' : err.message); }
  finally { progress(null); if (v) URL.revokeObjectURL(v.src); if (S.mode === 'scan') setMode('live'); }
};
$('#cancel').onclick = () => { cancelled = true; };

/* ---------- Anzeige der Bühne ---------- */
const cv = $('#cv'), g = cv.getContext('2d');
function fit(w, h) { if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } }
const line = (p, col, wd, dash) => { g.strokeStyle = col; g.lineWidth = wd; g.lineJoin = g.lineCap = 'round'; g.setLineDash(dash || []); g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke(); g.setLineDash([]); };
const dot = (q, col, r) => { g.fillStyle = col; g.beginPath(); g.arc(q[0], q[1], r, 0, 7); g.fill(); };
function arm(p, col, k, dash) { line([p.sh, p.el, p.wr], '#000a', 5 * k + 3, dash); line([p.sh, p.el, p.wr], col, 5 * k, dash); if (!dash) [p.sh, p.el, p.wr].forEach(q => dot(q, col, 7 * k)); }
const pick = L => { const k = Analysis.ARM[S.arm]; return { sh: L[k.sh], el: L[k.el], wr: L[k.wr] }; };
function drawLive(bmp, plain) {
  fit(bmp.width, bmp.height); g.drawImage(bmp, 0, 0);
  if (!plain && lastPose && lastPose.L) { const p = pick(lastPose.L); if (p.el[2] > 0.4) arm(p, '#dcc9a0', cv.width / 900); }
  if (!plain) { const n = performance.now(); say(n - flash < 1300 ? 'Wurf erkannt' : n - (S.miss || -1e9) < 5000 ? S.missText : S.jobs ? 'Wird ausgewertet …' : n - (S.bigT || -1e9) < 9000 ? S.big : ''); }
}
function checkSetup(t, r) {
  if (t - lastCheck < 500) return; lastCheck = t;
  const li = [], add = (c, x) => li.push(el('li', { className: c, textContent: x })), k = Analysis.ARM[S.arm];
  if (!r.L) add('r', 'Keine Person im Bild');
  else {
    const inside = i => r.L[i][2] > 0.5 && r.L[i][0] > 0 && r.L[i][0] < r.w && r.L[i][1] > 0 && r.L[i][1] < r.h;
    const miss = [['ear', 'Kopf'], ['sh', 'Schulter'], ['el', 'Ellbogen'], ['wr', 'Hand'], ['hip', 'Hüfte']].filter(([q]) => !inside(k[q])).map(q => q[1]);
    miss.length ? add('a', 'Nicht gut zu sehen: ' + miss.join(', ')) : add('g', 'Arm und Körper im Bild');
    const len = Math.hypot(r.L[k.sh][0] - r.L[k.hip][0], r.L[k.sh][1] - r.L[k.hip][1]);
    if (!miss.length && len < r.h * 0.18) add('a', 'Kamera näher heran');
  }
  const f = side.fps; add(f >= 50 ? 'g' : f >= 24 ? 'a' : 'r', `${Math.round(f)} Bilder/s` + (f < 24 ? ', mehr Licht hilft' : ''));
  const last = side.ring[side.ring.length - 1];
  if (last) { const c = checkSetup.c ||= new OffscreenCanvas(32, 18), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(last.bmp, 0, 0, 32, 18); const d = x.getImageData(0, 0, 32, 18).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; s /= d.length * 0.75; add(s < 45 ? 'r' : s < 75 ? 'a' : 'g', s < 75 ? 'Zu dunkel' : 'Licht reicht'); }
  for (const c of S.cams) { const x = extra.get(c.id); if (x && c.scheibe && trefferQuelle() === 'kamera' && posOf(c.pos)?.rolle === 'treffer') add(...c.scheibe); else if (x) add(x.fps >= 24 || posOf(c.pos)?.rolle === 'treffer' ? 'g' : 'a', `${camName(c)}: ${Math.round(x.fps)} Bilder/s`); }
  if (S.camNote) add('a', S.camNote);
  $('#checks').replaceChildren(...li);
}
function setMode(m) {
  S.mode = m; S.playing = false; const rep = m === 'replay', cmp = m === 'vergleich';
  document.querySelectorAll('#mode button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $('#replayBar').hidden = !rep; $('#checks').hidden = $('#thumbs').hidden = rep || cmp; $('#cmpInfo').hidden = !cmp; $('#result').hidden = cmp; if (!cmp) $('#cmpBar').hidden = true;
  if (rep) { $('#empty').hidden = true; say(''); drawReplay(); }
  else if (cmp) { $('#empty').hidden = true; VergleichAnsicht.zeige(); }
  else if (!S.running) { g.clearRect(0, 0, cv.width, cv.height); $('#empty').hidden = false; }
}
$('#mode').onclick = e => { if (e.target.dataset.m && !e.target.disabled) setMode(e.target.dataset.m); };
const PH = [['aim', 'Zielen'], ['back', 'Umkehrpunkt'], ['release', 'Abwurf (ungefähr)'], ['end', 'Ende']];
let img = { i: -1 };
async function drawReplay() {
  const c = S.clips.get(S.sel); if (!c || S.mode !== 'replay') return;
  const V = c.views[S.view] || c.views[0], F = V.frames, T = c.r.t, sel = S.sel + '/' + c.views.indexOf(V); let i = 0;
  const same = () => S.mode === 'replay' && sel === S.sel + '/' + Math.max(0, c.views.indexOf(c.views[S.view]));
  F.forEach((f, j) => { if (Math.abs(f.t - S.t) < Math.abs(F[i].t - S.t)) i = j; });
  if (img.i !== i || img.id !== sel) { const b = await createImageBitmap(F[i].blob); if (!same()) return b.close(); img.b && img.b.close(); img = { i, id: sel, b }; }
  const f = F[i]; fit(f.w, f.h); g.drawImage(img.b, 0, 0); const k = f.w / 900;
  const upto = F.filter(q => q.L && q.t >= T.aim && q.t <= Math.min(f.t, T.end + 120)).map(q => pick(q.L));
  if (V.main) arm(c.r.pose.aim, '#ffffffcc', k * 0.5, [7 * k, 9 * k]);
  if (upto.length > 1) { line(upto.map(q => q.wr), '#7fb8e6', 3 * k); line(upto.map(q => q.el), '#f0655a', 4 * k); }
  if (f.L) arm(pick(f.L), '#dcc9a0', k * 0.9);
  const cur = f.L ? pick(f.L) : null;
  if (V.main && cur && f.t > T.aim) { const a = c.r.pose.aim.el; if (Math.hypot(cur.el[0] - a[0], cur.el[1] - a[1]) > 10 * k) { line([a, cur.el], '#f0655a', 2 * k, [4 * k, 4 * k]); dot(a, '#ffffff', 5 * k); } }
  $('#scrub').value = 1000 * (f.t - F[0].t) / (F[F.length - 1].t - F[0].t);
  const near = PH.reduce((a, p) => Math.abs(T[p[0]] - f.t) < Math.abs(T[a[0]] - f.t) ? p : a);
  document.querySelectorAll('#phases button').forEach(b => b.classList.toggle('on', b.dataset.p === near[0] && Math.abs(T[near[0]] - f.t) < 45));
}
function jump(p, lateral) { const c = S.clips.get(S.sel); if (!c) return; const t = S.throws.find(x => x.id === S.sel); S.view = lateral && t ? Math.max(0, c.views.findIndex(v => v.name === t.fview)) : 0; renderViews(); S.playing = false; S.t = c.r.t[p]; S.mode === 'replay' ? drawReplay() : setMode('replay'); }
$('#phases').append(...PH.map(p => el('button', { textContent: p[1], 'data-p': p[0], on: () => jump(p[0]) })));
function renderViews() { const c = S.clips.get(S.sel); $('#views').replaceChildren(...(c && c.views.length > 1 ? c.views.map((v, i) => el('button', { textContent: v.name, className: i === (S.view || 0) ? 'on' : '', on: () => { S.view = i; renderViews(); drawReplay(); } })) : [])); }
$('#scrub').oninput = e => { const F = S.clips.get(S.sel).frames; S.playing = false; S.t = F[0].t + e.target.value / 1000 * (F[F.length - 1].t - F[0].t); drawReplay(); };
$('#play').onclick = async () => {
  if (S.playing) { S.playing = false; return; }
  const F = S.clips.get(S.sel).frames, end = F[F.length - 1].t; if (S.t >= end - 5) S.t = F[0].t;
  S.playing = true; $('#play').textContent = 'Anhalten'; let last = performance.now();
  while (S.playing && S.t < end && S.mode === 'replay') { await new Promise(requestAnimationFrame); if (!S.playing) break; const n = performance.now(); S.t += (n - last) * 0.2; last = n; await drawReplay(); }
  S.playing = false; $('#play').textContent = 'Abspielen';
};

/* ---------- Ergebnisse ---------- */
const TAG = { r: ['r', 'deutlich'], a: ['a', 'leicht'], g: ['g', 'unauffällig'] };
const quelle = r => ({ hinweis: 'Durch Messungen an wenigen Personen gestützt', physik: 'Aus der Flugbahn berechnet', trainer: 'Trainermeinung, nicht durch Messung belegt' })[r.beleg];
function rule(regel, folge) {
  return el('dl', {}, el('dt', { textContent: 'Woran es liegt' }), el('dd', { textContent: regel.ursache }), folge ? el('dt', { textContent: 'Was dadurch passiert' }) : null, folge ? el('dd', { textContent: folge }) : null,
    el('dt', { textContent: 'So änderst du es' }), el('dd', { textContent: regel.tipp }), el('dt', { textContent: 'Übung' }), el('dd', { textContent: regel.uebung }),
    el('dd', { className: 'small', textContent: quelle(regel) + '. ' + regel.einschraenkung }));
}
const cur = () => S.throws.find(t => t.id === S.sel);
const sess = () => personThrows().filter(t => t.session === S.session);
const clipModes = on => document.querySelectorAll('[data-m=replay],[data-m=vergleich]').forEach(b => { b.disabled = !on; });
function select(id, replay) {
  S.sel = id; S.fix = false; const c = S.clips.get(id); S.t = c ? c.r.t.aim : 0; clipModes(!!c);
  if (S.mode === 'vergleich') VergleichAnsicht.zeige(); else if (c && (replay || S.mode === 'replay')) setMode('replay');
  S.view = 0; renderViews(); renderResult(); renderThrows(); renderHit();
}
function renderThrows() {
  $('#throws').replaceChildren(...sess().map((t, i) => el('button', { textContent: 'Wurf ' + (i + 1), className: (t.id === S.sel ? 'on ' : '') + (t.hit ? 'hit' : ''), title: t.hit ? 'Treffer eingetragen' : 'Treffer fehlt', on: () => select(t.id, true) })));
  $('#throws').scrollTop = 1e6;
}
function renderResult() {
  const t = cur(), box = $('#result');
  if (!t) { box.replaceChildren(el('h2', { textContent: 'Noch kein Wurf' }), el('p', { textContent: 'Hier siehst du nach jedem Wurf, was dein Arm gemacht hat und woran es liegen kann.' }), el('p', { className: 'small', textContent: `Nach ${R.einstellungen.min_serie} Würfen und ${2 * R.einstellungen.referenz_minimum} eingetragenen Treffern vergleicht das Programm deine Würfe mit deinen eigenen besten. Erst das zeigt zuverlässig, was dich Punkte kostet.` })); return; }
  const nr = sess().findIndex(x => x.id === t.id) + 1, list = Checks.evaluate(t.m, t.fps, R, t.h, t.ffps), bad = list.filter(x => x.stufe !== 'g'), good = list.filter(x => x.stufe === 'g');
  const item = (x, open) => el('div', { className: 'find' }, el('div', { className: 'top' }, el('h3', { textContent: x.c.name }), el('span', { className: 'tag ' + TAG[x.stufe][0], textContent: TAG[x.stufe][1] })),
    el('div', {}, x.text + (x.grob ? ' (grob gemessen) ' : ' '), S.clips.has(t.id) ? el('button', { textContent: 'Im Bild zeigen', on: () => jump(x.c.phase, x.c.id === 'ellbogen_seitlich') }) : null), open && x.regel ? rule(x.regel, x.c.folge) : null);
  const top = bad[0];
  const more = bad.slice(1);
  const rows = [['Winkel beim Zielen', t.m.zielwinkel, ' Grad'], ['Winkel am Umkehrpunkt', t.m.ellbogen_winkel_umkehr, ' Grad'], ['Ausholzeit', t.m.ausholzeit, ' ms'], ['Zielzeit', t.m.zielzeit, ' ms']];
  const ok = Regeln.erlaubt(R, ['seite'], t.fps);
  if (ok.has('hand_tempo')) rows.push(['Tempo des Handgelenks', t.m.hand_tempo * Analysis.FOREARM * t.h / 100, ' m/s', 1], ['Vorschwungzeit', t.m.vorschwungzeit, ' ms'], ['Wurfrichtung der Hand', t.m.hand_richtung, ' Grad']);
  box.replaceChildren(
    el('h2', { textContent: `Wurf ${nr}: ` + (top ? (top.stufe === 'r' ? 'Das fällt am meisten auf' : 'Kleine Auffälligkeit') : 'Nichts Auffälliges') }),
    ...t.warn.map(w => el('p', { className: 'note', textContent: w })),
    top ? item(top, true) : el('p', { textContent: 'Dein Wurf liegt bei allen Beobachtungen im üblichen Bereich.' }),
    more.length ? el('details', {}, el('summary', { textContent: `${more.length} weitere Auffälligkeit${more.length > 1 ? 'en' : ''}` }), ...more.map(x => item(x, true))) : '',
    el('details', {}, el('summary', { textContent: 'Alle Messwerte' }), ...good.map(x => item(x)), el('table', {}, el('tbody', {}, ...rows.filter(r => r[1] != null).map(r => el('tr', {}, el('td', { textContent: r[0] }), el('td', { className: 'n', textContent: de(r[1], r[3] || 0) + r[2] })))))),
    el('p', { className: 'small', textContent: `Messqualität ${t.q}, ${Math.round(t.fps)} Bilder pro Sekunde. Die Bewertung einzelner Würfe nutzt grobe Richtwerte. Ob das bei dir Treffer kostet, zeigt „Serie und Ursachen“.` }),
    S.personen.length > 1 ? el('p', {}, el('label', {}, 'Geworfen von ', (() => { const w = el('select', {}, ...S.personen.map(p => el('option', { value: p.id, textContent: p.name }))); w.value = t.p; w.onchange = () => { zuordnen(t, w.value, 'hand'); renderAll(); meldePerson(); }; return w; })()), t.pvon === 'auto' ? ' automatisch erkannt' : '') : '',
    el('button', { textContent: 'Diesen Wurf löschen', on: () => { loeschen([t]); const l = sess(); l.length ? select(l[l.length - 1].id) : (S.sel = null, setMode('live'), clipModes(false), renderResult(), renderThrows(), renderHit()); } }));
}

/* ---------- Trefferscheibe ---------- */
const NUM = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5], NS = 'http://www.w3.org/2000/svg';
const sv = (t, a, x) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (x) e.textContent = x; return e; };
function buildBoard() {
  const b = $('#board'), pt = (r, a) => [r * Math.sin(a), -r * Math.cos(a)].map(x => x.toFixed(1)).join(' '), D = Math.PI / 180;
  b.append(sv('circle', { r: 224, fill: '#0c0f10' }));
  NUM.forEach((n, i) => {
    const a = (i * 18 - 9) * D, z = (i * 18 + 9) * D, seg = (r0, r1, f) => b.append(sv('path', { d: `M${pt(r0, a)}L${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, z)}L${pt(r0, z)}A${r0} ${r0} 0 0 0 ${pt(r0, a)}Z`, fill: f, stroke: '#8d958f', 'stroke-width': .6 }));
    const dk = i % 2 === 0;
    seg(15.9, 99, dk ? '#20272a' : '#dcc9a0'); seg(99, 107, dk ? '#b8433a' : '#2f7d53'); seg(107, 162, dk ? '#20272a' : '#dcc9a0'); seg(162, 170, dk ? '#b8433a' : '#2f7d53');
    b.append(sv('text', { x: 194 * Math.sin(i * 18 * D), y: -194 * Math.cos(i * 18 * D) + 7, 'text-anchor': 'middle', fill: '#eef0ea', 'font-size': 20 }, n));
  });
  b.append(sv('circle', { r: 15.9, fill: '#2f7d53', stroke: '#8d958f' }), sv('circle', { r: 6.35, fill: '#b8433a' }), sv('g', { id: 'marks' }));
  b.onclick = e => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(b.getScreenCTM().inverse());
    if (S.setAim) { S.aim = { x: p.x, y: -p.y, name: field(p.x, -p.y) }; S.setAim = false; return renderHit(); }
    const t = S.fix ? cur() : pending(); S.fix = false; if (!t) return;
    delete t.skip; delete t.grund; t.hit = { x: p.x, y: -p.y, dx: p.x - S.aim.x, dy: -p.y - S.aim.y }; save();
    const n = pending(); if (n) select(n.id); else { renderHit(); renderThrows(); } renderSerie();
  };
}
function field(x, y) {
  const r = Math.hypot(x, y); if (r < 6.35) return 'Bullseye'; if (r < 15.9) return 'Single Bull'; if (r > 170) return 'neben der Wertung';
  const n = NUM[Math.floor((((Math.atan2(x, y) * 180 / Math.PI + 369) % 360) / 18))]; return (r > 162 ? 'Doppel ' : r > 99 && r < 107 ? 'Triple ' : '') + n;
}
const pending = () => { const c = cur(); return c && !c.hit && !c.skip ? c : sess().find(t => !t.hit && !t.skip); };
function renderHit() {
  const s = sess(); $('#hitbox').hidden = !s.length; if (!s.length) return;
  const sel = cur(), t = S.fix ? sel : pending(), nr = t ? s.indexOf(t) + 1 : 0, da = !S.fix && sel && (sel.hit || sel.grund);
  $('#hitText').textContent = S.setAim ? 'Klick auf den Punkt, auf den du zielst.' : (da ? `Wurf ${s.indexOf(sel) + 1}: ${trefferText(sel)}. ` : '') + (t ? `Klick an, wo Wurf ${nr} steckt. ` : 'Alle Treffer sind eingetragen. ') + `Dein Ziel: ${S.aim.name}.`;
  $('#skipHit').disabled = !t; $('#fixHit').hidden = !da;
  const c = (da ? sel : t) && S.clips.get((da ? sel : t).id), im = $('#shot'); if (im.src) URL.revokeObjectURL(im.src); im.hidden = !(c && c.board); if (c && c.board) im.src = URL.createObjectURL(c.board); else im.removeAttribute('src');
  $('#marks').replaceChildren(sv('circle', { cx: S.aim.x, cy: -S.aim.y, r: 9, fill: 'none', stroke: '#fff', 'stroke-width': 2.5 }), ...s.filter(x => x.hit).slice(-30).map(x => sv('circle', { cx: x.hit.x, cy: -x.hit.y, r: x.id === S.sel ? 7 : 4.5, fill: x.id === S.sel ? '#7fb8e6' : '#fff', stroke: '#000', 'stroke-width': 1.5 })));
}
$('#aimBtn').onclick = () => { S.setAim = !S.setAim; renderHit(); };
$('#fixHit').onclick = () => { S.fix = true; renderHit(); };
$('#skipHit').onclick = () => { const t = pending(); if (t) { t.skip = true; save(); const n = pending(); n ? select(n.id) : renderHit(); } };

/* ---------- Serie und Ursachen ---------- */
function rows(list) { const f = S.arm === 'left' ? -1 : 1; return list.map(t => ({ ...t.m, dart_nr: t.nr, ...(t.hit ? { treffer_x: t.hit.dx * f, treffer_y: t.hit.dy } : {}) })); }
function seriesResult() {
  // Nur Würfe mit gleichem Arm und gleicher Aufnahmeart vergleichen: Handy-Zeitlupe und Webcam messen verschieden genau
  const s = sess(); if (!s.length) return null;
  const last = s[s.length - 1], cls = t => t.arm === S.arm && (t.fps >= 95) === (last.fps >= 95) && t.q !== 'niedrig';
  const serie = s.filter(cls), hist = personThrows().filter(t => t.session !== S.session && cls(t)).slice(-200);
  if (!serie.length) return { res: Regeln.analysiere(R, [], [], ['seite', 'scheibe'], 30), serie };
  const fps = Math.min(...serie.map(t => t.fps)), hasBack = serie.filter(t => t.ffps).length >= serie.length * 0.7;
  const ok = Regeln.analysiere(R, rows(serie), rows(hist), ['seite', 'scheibe', ...(hasBack && Math.min(...serie.filter(t => t.ffps).map(t => t.ffps)) >= fps * 0.95 ? ['front'] : [])], fps);
  return { res: ok, serie, fps };
}
function renderSerie() {
  const box = $('#serie'), q = seriesResult(), kids = [], E = R.einstellungen;
  const st = q ? q.res.stand : { serie: 0, treffer: 0, brauchtSerie: E.min_serie, brauchtTreffer: 2 * E.referenz_minimum, brauchtUrsache: E.ursache_min_wuerfe };
  const step = (a, b, t, d) => el('div', {}, el('b', { textContent: `${Math.min(a, b)} von ${b}` }), el('div', { className: 'meter' }, el('i', { style: `width:${Math.min(100, 100 * a / b)}%` })), el('div', { textContent: t }), el('div', { className: 'small', textContent: d }));
  kids.push(el('div', { className: 'steps' }, step(st.serie, st.brauchtSerie, 'Würfe in dieser Serie', 'Genug für einen Vergleich'), step(st.treffer, st.brauchtTreffer, 'Würfe mit Treffer', 'Genug für dein persönliches Vorbild'), step(st.treffer, st.brauchtUrsache, 'Würfe mit Treffer', 'Genug, um Ursachen zu prüfen')));
  if (!q || q.res.grund) kids.push(el('div', { className: 'main' }, el('h2', { textContent: 'Noch zu wenige Würfe' }), el('p', { textContent: q && q.res.grund === 'treffer' ? 'Trag nach jeder Aufnahme auf der Scheibe ein, wo deine Darts stecken. Aus deinen besten Würfen entsteht dein persönliches Vorbild.' : `Wirf mindestens ${E.min_serie} Darts vor der Kamera und trag die Treffer ein.` })));
  else if (!q.res.befunde.length) kids.push(el('div', { className: 'main' }, el('h2', { textContent: 'Dein Wurf ist so wie an deinen guten Tagen' }), el('p', { textContent: 'In dieser Serie weicht nichts deutlich von deinen besten Würfen ab. Wirf weiter und ändere nichts.' })));
  else {
    const b = q.res.befunde[0], anteil = x => x.regel.ebene === 'wurf' ? `Bei ${Math.round(x.anteil * 100)} % deiner Würfe. ` : '';
    const head = x => x.status === 'ursache' ? 'Diese Abweichung hängt bei dir mit der Lage deiner Treffer zusammen. Deshalb ist sie wahrscheinlich der Grund, ein Beweis ist das nicht.' : 'Das ist anders als bei deinen guten Würfen. Ob es Treffer kostet, ist noch nicht belegt.';
    kids.push(el('div', { className: 'main' }, el('p', { className: 'tag ' + (b.status === 'ursache' ? 'r' : 'a'), textContent: b.status === 'ursache' ? 'Wahrscheinliche Ursache' : 'Auffällig' }), el('h2', { textContent: b.regel.titel }), el('p', { textContent: anteil(b) + head(b) }), rule(b.regel)));
    if (q.res.befunde.length > 1) kids.push(el('h2', { textContent: 'Außerdem aufgefallen' }), el('p', { className: 'small', textContent: 'Arbeite zuerst nur am Punkt oben. Mehrere Änderungen auf einmal machen den Wurf meist schlechter.' }), ...q.res.befunde.slice(1).map(x => el('details', {}, el('summary', { textContent: x.regel.titel + (x.status === 'ursache' ? ' (wahrscheinliche Ursache)' : '') }), el('p', { textContent: anteil(x) + head(x) }), rule(x.regel))));
  }
  if (q && q.serie.length >= 3) {
    const ok = Regeln.erlaubt(R, ['seite'], q.fps || 30), ref = q.res.ref, sdv = a => a.length > 1 ? Analysis.sd(a) : null;
    const tr = R.messgroessen.filter(m => ok.has(m.id)).map(m => { const v = q.serie.map(t => t.m[m.id]).filter(x => x != null), r = ref ? ref.map(t => t[m.id]).filter(x => x != null) : []; if (v.length < 3) return null; const f = a => a.length > 1 ? `${de(Analysis.mean(a), 1)} ± ${de(sdv(a), 1)}` : ''; return el('tr', {}, el('td', { textContent: m.name }), el('td', { className: 'n', textContent: f(v) }), el('td', { className: 'n', textContent: f(r) }), el('td', { textContent: m.einheit })); }).filter(Boolean);
    kids.push(el('details', {}, el('summary', { textContent: 'Alle Werte dieser Serie' }), el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: 'Messwert' }), el('th', { className: 'n', textContent: 'Diese Serie' }), el('th', { className: 'n', textContent: 'Deine besten Würfe' }), el('th', { textContent: 'Einheit' }))), el('tbody', {}, ...tr))));
  }
  kids.push(el('div', { className: 'row', style: 'margin-top:22px' }, el('button', { textContent: 'Neue Serie beginnen', on: () => { S.session = Date.now(); S.sel = null; S.clips.clear(); clipModes(false); setMode('live'); renderAll(); } }), el('button', { textContent: 'Alle Würfe als Tabelle speichern', disabled: !S.throws.length, on: exportCsv })));
  box.replaceChildren(...kids);
}
function exportCsv() {
  const ids = [...new Set(S.throws.flatMap(t => Object.keys(t.m)))], n = x => x == null ? '' : typeof x === 'number' ? de(x, 2) : x;
  const out = [['Person', 'Zeit', 'Quelle', 'Bilder/s', 'Messqualität', 'Dart', ...ids, 'treffer_x_mm', 'treffer_y_mm'].join(';'), ...S.throws.map(t => [(person(t.p)?.name || 'offen').replace(/^[=+@-]|[;"\r\n]/g, ' '), new Date(t.time).toLocaleString('de-DE'), t.src, Math.round(t.fps), t.q, t.nr, ...ids.map(i => n(t.m[i])), n(t.hit?.dx), n(t.hit?.dy)].join(';'))].join('\r\n');
  if (window.pc) return window.pc.saveText('dartwuerfe.csv', out);
  const url = URL.createObjectURL(new Blob(['\ufeff' + out], { type: 'text/csv' })); el('a', { href: url, download: 'dartwuerfe.csv' }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* ---------- Kameras und Positionen ---------- */
const MISST = { ellbogenwinkel: 'Ellbogenwinkel', ellbogen_hoehe: 'Ellbogenhöhe', ausholen: 'Ausholen', nachschwingen: 'Nachschwung', rhythmus: 'Rhythmus', armtempo: 'Armtempo (ab 100 Bildern/s)', oberkoerper_neigung: 'Körper nach vorn', kopf_vor_zurueck: 'Kopf', ellbogen_seitlich: 'Ellbogen seitlich', wurflinie_seitlich: 'Hand seitlich' };
let planSel = 'seite_wurfarm';
function camEffect(c) {
  const v = viewOf(c); if (!v) return 'Nur Video in der Wiederholung. Diese Richtung passt zu keiner festen Position, deshalb gibt es keine Messwerte.';
  if (v.rolle === 'treffer') return 'Erkennt nach jedem Wurf, wo der Dart steckt, und macht ein Foto der Scheibe. Einrichten kannst du das unter „Treffer“.';
  const near = c.pos === 'eigene' ? `Wird wie „${v.name}“ ausgewertet. ` : '';
  if (v.id === 'seite_wurfarm') return near + 'Erkennt deine Würfe und misst Winkel, Ausholen, Ellbogenhöhe, Körper, Kopf und Nachschwung.';
  if (LATERAL.includes(v.id)) return near + 'Misst, ob Ellbogen und Hand zur Seite ausweichen.' + (v.id === 'oben' ? ' Von oben ist die Erkennung unzuverlässiger.' : '');
  return near + 'Nur Video in der Wiederholung, keine Messwerte.';
}
function renderCams() {
  if (!POS) return;
  const restart = async () => { saveCams(); renderCams(); if (S.running) { stopCams(); await startCams(); } };
  const num = (c, k, label, a, b) => el('label', {}, label + ' ', (() => { const i = el('input', { type: 'number', min: a, max: b, step: 0.1, value: c.own[k] }); i.onchange = () => { const v = +i.value; if (i.value !== '' && v >= a && v <= b) { c.own[k] = v; restart(); } else i.value = c.own[k]; }; return i; })(), ' m');
  $('#camList').replaceChildren(...S.cams.map((c, i) => {
    const dev = el('select', {}, el('option', { value: '', textContent: i ? 'Gerät wählen' : 'Standardkamera' }), ...devices.map((d, j) => el('option', { value: d.deviceId, textContent: d.label || 'Kamera ' + (j + 1) })));
    if (c.dev && !devices.some(d => d.deviceId === c.dev)) dev.append(el('option', { value: c.dev, textContent: 'Nicht angeschlossen' }));
    dev.value = c.dev; dev.onchange = () => { c.dev = dev.value; restart(); };
    const pos = el('select', {}, ...POS.positionen.map(p => el('option', { value: p.id, textContent: p.name })), el('option', { value: 'eigene', textContent: 'Eigene Position' }));
    pos.value = c.pos; pos.onchange = () => { c.pos = pos.value; if (c.pos === 'eigene') c.own ||= { x: 0.2, y: 2, z: 1.5 }; else planSel = c.pos; restart(); };
    const cam = c === mainCam() ? side : extra.get(c.id);
    return el('li', {}, el('div', { className: 'row' }, el('b', { textContent: 'Kamera ' + (i + 1) }), el('label', {}, 'Gerät ', dev), el('label', {}, 'Hängt an Position ', pos),
      el('button', { textContent: 'Entfernen', disabled: S.cams.length < 2, on: () => { S.cams = S.cams.filter(x => x !== c); restart(); } })),
      c.pos === 'eigene' ? el('div', { className: 'row' }, num(c, 'x', 'Vor der Abwurflinie (dahinter: minus)', -5, 3), num(c, 'y', 'Neben der Wurflinie, Wurfarmseite (andere Seite: minus)', -5, 5), num(c, 'z', 'Höhe', 0, 4)) : null,
      c.pos === 'eigene' ? el('p', { className: 'small', textContent: 'Die Kamera muss auf dich gerichtet sein.' }) : null,
      el('p', { className: 'small', textContent: camEffect(c) }), cam && cam.on ? el('p', { className: 'small', textContent: `Läuft mit ${Math.round(cam.fps)} Bildern pro Sekunde.` }) : c.err ? el('p', { className: 'tag a', textContent: c.err }) : null);
  }));
  $('#camWarn').hidden = !!mainCam();
  $('#camAllow').hidden = devices.some(d => d.label);
  drawPlan();
}
function drawPlan() {
  const svg = $('#plan'), f = S.arm === 'left' ? -1 : 1, X = x => 215 + x * 100, Y = y => 260 + y * f * 95; // Blick zur Scheibe nach rechts: rechte Hand ist unten
  const used = id => S.cams.filter(c => c.pos === id).length;
  svg.replaceChildren(sv('line', { x1: X(0), y1: Y(-.4), x2: X(0), y2: Y(.4), class: 'oche' }), sv('text', { x: X(0) - 8, y: Y(-.42 * f) - 4, 'text-anchor': 'middle' }, 'Abwurflinie'), sv('rect', { x: X(2.37), y: Y(0) - 23, width: 8, height: 46, class: 'b' }), sv('text', { x: X(2.37) + 16, y: Y(0) + 5 }, 'Scheibe'),
    sv('circle', { cx: X(-.12), cy: Y(0), r: 21, class: 'p' }), sv('text', { x: X(-.12), y: Y(0) + 5, 'text-anchor': 'middle', class: 'me' }, 'Du'));
  const mark = (x, y, tx, ty, label, cls, click) => {
    const d = Math.hypot(tx - x, ty - y) || 1, k = 0.42, g2 = sv('g', { class: 'cam ' + cls, tabindex: click ? 0 : -1, role: 'button' });
    if (d > .15) g2.append(sv('line', { x1: X(x), y1: Y(y), x2: X(x + (tx - x) / d * k), y2: Y(y + (ty - y) / d * k) }));
    g2.append(sv('circle', { cx: X(x), cy: Y(y), r: 14 }), sv('text', { x: X(x), y: Y(y) + 5, 'text-anchor': 'middle' }, label));
    if (click) { g2.onclick = click; g2.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(); } }; } svg.append(g2);
  };
  for (const p of POS.positionen) mark(p.position_m[0], p.position_m[1], p.blickziel_m[0], p.blickziel_m[1], p.rang, (used(p.id) ? 'used ' : '') + (planSel === p.id ? 'sel' : ''), () => { planSel = p.id; drawPlan(); });
  S.cams.forEach((c, i) => { if (c.pos === 'eigene') mark(c.own.x, c.own.y, 0.15, 0, 'K' + (i + 1), 'used'); });
  const p = posOf(planSel), n = used(p.id);
  $('#posInfo').replaceChildren(el('h2', { textContent: `${p.rang}. ${p.name}` }), el('p', { textContent: p.beschreibung }), el('table', {}, el('tbody', {}, ...[['Höhe', `${de(p.position_m[2], 2)} m (möglich ${de(p.toleranz.hoehe_m[0], 1)} bis ${de(p.toleranz.hoehe_m[1], 1)} m)`], ['Abstand zu dir', p.rolle === 'treffer' ? 'zählt hier zur Scheibe: ' + `${de(p.toleranz.abstand_m[0], 1)} bis ${de(p.toleranz.abstand_m[1], 1)} m` : `${de(p.toleranz.abstand_m[0], 1)} bis ${de(p.toleranz.abstand_m[1], 1)} m`], ['Empfohlene Bildrate', p.empfohlene_bildrate + ' Bilder/s']].map(r => el('tr', {}, el('td', { textContent: r[0] }), el('td', { textContent: r[1] }))))),
    el('p', { textContent: camEffect({ pos: p.id }) }), el('p', { className: 'small', textContent: p.hinweis }), n ? el('p', { className: 'tag g', textContent: n > 1 ? `${n} Kameras zugeordnet` : 'Kamera zugeordnet' }) : el('button', { textContent: 'Kamera hier hinzufügen', on: () => addCam(p.id) }));
}
function addCam(pos) {
  const free = devices.find(d => d.deviceId && !S.cams.some(c => c.dev === d.deviceId));
  S.cams.push({ id: crypto.randomUUID(), dev: free ? free.deviceId : '', pos }); saveCams(); renderCams();
  if (S.running) { const c = S.cams[S.cams.length - 1]; if (viewOf(c)?.id !== 'seite_wurfarm') startExtra(c).catch(e => { c.err = camError(e); }).finally(renderCams); }
}
// Browser nennen Kameras erst beim Namen, wenn der Zugriff einmal erlaubt wurde
$('#camAllow').onclick = async () => { try { const st = await navigator.mediaDevices.getUserMedia({ video: true }); st.getTracks().forEach(t => t.stop()); await listDevices(); renderCams(); } catch (e) { alertCam(camError(e)); } };
const alertCam = t => { const w = $('#camWarn'); w.textContent = t; w.hidden = false; };
$('#addCam').onclick = () => addCam(POS.positionen.find(p => !S.cams.some(c => c.pos === p.id))?.id || 'hinten');

/* ---------- Ton und Sprachausgabe ---------- */
const MODES = [['aus', 'Stumm'], ['ton', 'Nur ein Ton je Wurf'], ['serie', 'Tipp nach jeder Serie (empfohlen)'], ['wurf', 'Rückmeldung nach jedem Wurf']];
function beep() { if (S.voice.mode === 'aus') return; const a = beep.a ||= new AudioContext(), o = a.createOscillator(), v = a.createGain(); o.frequency.value = 880; v.gain.setValueAtTime(0.12, a.currentTime); v.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.15); o.connect(v).connect(a.destination); o.start(); o.stop(a.currentTime + 0.16); }
const voices = () => speechSynthesis.getVoices().filter(v => /^de/i.test(v.lang));
function speak(text) {
  const u = new SpeechSynthesisUtterance(text), l = voices(), v = l.find(x => x.name === S.voice.name) || l.find(x => x.localService) || l[0];
  u.lang = 'de-DE'; if (v) u.voice = v; u.rate = S.voice.rate; speechSynthesis.cancel(); speechSynthesis.speak(u);
}
function announce(th, neu) {
  const list = Checks.evaluate(th.m, th.fps, R, th.h, th.ffps), top = list.find(x => x.stufe !== 'g');
  S.big = top ? `${top.c.name}: ${top.text}` : 'Unauffälliger Wurf'; S.bigT = performance.now();
  if (th.src !== 'live' || S.voice.mode === 'aus' || S.voice.mode === 'ton') return;
  const wer = S.gelernt ? `${S.gelernt} ist eingelernt. ` : neu ? `${ich().name}. ` : ''; S.gelernt = null;
  const n = sess().length, E = R.einstellungen;
  if (n % E.min_serie === 0) {
    const q = seriesResult(), b = q && q.res.befunde[0];
    return speak(wer + `${n} Würfe. ` + (b ? `${b.status === 'ursache' ? 'Wahrscheinliche Ursache' : 'Auffällig'}: ${b.regel.titel}. ${b.regel.tipp}` : q.res.grund === 'treffer' ? 'Trag bitte deine Treffer ein, dann kann ich dir sagen, woran es liegt.' : q.res.grund ? 'Wirf weiter.' : 'Dein Wurf ist so wie bei deinen besten. Wirf genauso weiter.'));
  }
  if (S.voice.mode === 'wurf') speak(wer + (top ? `${top.c.name} ${top.text.replace(/ cm/, ' Zentimeter').replace(/ \(.*\)/, '')}.` : 'Unauffällig.')); else if (wer) speak(wer);
}
function openSettings() {
  const d = $('#setDlg'), l = voices();
  $('#vMode').replaceChildren(...MODES.map(([v, t]) => el('option', { value: v, textContent: t }))); $('#vMode').value = S.voice.mode;
  $('#vName').replaceChildren(el('option', { value: '', textContent: 'Automatisch' }), ...l.map(v => el('option', { value: v.name, textContent: v.name }))); $('#vName').value = S.voice.name;
  $('#vRate').value = S.voice.rate; $('#vNone').hidden = !!l.length; d.showModal();
}
speechSynthesis.getVoices(); // stößt das Laden der Windows-Stimmen an
$('#setBtn').onclick = openSettings;
for (const [id, k, f] of [['#vMode', 'mode', String], ['#vName', 'name', String], ['#vRate', 'rate', Number]]) $(id).onchange = e => { S.voice[k] = f(e.target.value); store.set('voice', S.voice); };
$('#vTest').onclick = () => speak('Halte den Ellbogen beim Zurückholen auf seiner Höhe.');

/* ---------- Rahmen ---------- */
function say(x) { const s = $('#status'); if (s.textContent !== x) s.textContent = x; }
function progress(txt, p) { $('#prog').hidden = !txt; if (txt) { $('#prog .pt').textContent = txt; $('#prog i').style.width = 100 * p + '%'; $('#cancel').hidden = S.running; } }
function renderAll() { renderResult(); renderThrows(); renderHit(); renderSerie(); if (typeof Entwicklung !== "undefined") Entwicklung.zeichne(); }
document.querySelector('nav').onclick = async e => { const v = e.target.dataset.view; if (!v) return; document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b === e.target)); document.querySelectorAll('.view').forEach(x => x.hidden = x.id !== 'v-' + v); if (v === 'serie') renderSerie(); if (v === 'treffer') renderTreffer(); if (v === 'kameras') { await listDevices(); renderCams(); } };
$('#camBtn').onclick = () => S.running ? stopCams() : (cancelled = false, startCams());
const boot = (async () => {
  R = await (await fetch('wurfregeln.json')).json();
  POS = await (await fetch('kamerapositionen.json')).json();
  S.cams = S.cams.filter(c => c.pos === 'eigene' || posOf(c.pos)); buildBoard(); await listDevices(); renderCams();
  navigator.mediaDevices.ondevicechange = async () => { await listDevices(); renderCams(); };
  $('#nicht').append(...R.nicht_messbar.map(x => el('li', {}, el('b', { textContent: x.thema + ': ' }), x.grund.replace(/ ?\(Q[^)]*\)/g, ''))));
  $('#quellen').append(...Object.values(R.quellen).filter(q => q.url).map(q => el('li', {}, el('a', { href: q.url, target: '_blank', textContent: q.text }), ' ' + q.aussage)));
  renderPerson(); renderAll(); frage();
  if (S.erststart) bearbeiten(ich(), true);
})();
if (IM_BROWSER && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) say('Bitte öffne die Seite in Microsoft Edge oder Google Chrome.');
window.__selfTest = async (b64, camTest) => {
  await boot; document.querySelectorAll('dialog[open]').forEach(d => d.close()); const t0 = performance.now(), dev = await poses(), blob = await (await fetch('data:video/mp4;base64,' + b64)).blob(), v = await openVideo(blob);
  const { hits, res } = await analyzeVideo(v, 1); progress(null);
  if (res.length) { select(res[0].id, true); jump('back'); await sleep(600); }
  let kamera = null; if (navigator.mediaDevices && camTest) { await startCams(); await sleep(4000); kamera = { laeuft: S.running, fps: side.fps, status: $('#status').textContent, geraete: devices.length }; stopCams(); setMode('replay'); await sleep(300); }
  return { kamera, stimmen: voices().map(v => v.name), modell: fine.model, rechnung: dev, fps: v.fileFps, dauer: v.duration, erkannt: hits, sekunden: (performance.now() - t0) / 1000, wuerfe: res.map(t => ({ q: t.q, warn: t.warn, fps: t.fps, phasen: S.clips.get(t.id)?.r.t, m: t.m })) };
};
