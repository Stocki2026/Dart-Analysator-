'use strict';
const $ = s => document.querySelector(s), el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) n === 'on' ? e.addEventListener('click', v) : n in e ? e[n] = v : e.setAttribute(n, v); e.append(...k.filter(x => x != null)); return e; };
const de = Checks.de, sleep = ms => new Promise(r => setTimeout(r, ms));
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => sichern(() => localStorage.setItem(k, JSON.stringify(v))) };
/* Beschädigte oder sehr alte Einträge dürfen den Start nicht verhindern. Was nicht lesbar ist, bleibt unter „kaputt-…“ liegen. */
const objekt = x => !!x && typeof x === 'object' && !Array.isArray(x);
function liste(k, ok) {
  const roh = localStorage.getItem(k); if (roh == null) return []; let l = null; try { l = JSON.parse(roh); } catch { /* unlesbar */ }
  const gut = Array.isArray(l) ? l.filter(x => objekt(x) && ok(x)) : []; if (!Array.isArray(l) || gut.length < l.length) try { localStorage.setItem('kaputt-' + k, roh); } catch { /* kein Platz */ }
  return gut;
}
const ZIEL = () => ({ x: 0, y: 103, name: 'Triple 20' });
const S = {
  voice: { mode: 'an', name: '', rate: 1, ...store.get('voice', {}) },
  personen: liste('personen', p => p.id != null).map(p => ({ ...p, name: String(p.name || 'Person'), arm: p.arm === 'left' ? 'left' : 'right', height: p.height > 0 ? p.height : 178, aim: objekt(p.aim) ? p.aim : ZIEL() })), person: store.get('person', null), // Arm, Größe und Ziel siehe Personen
  throws: liste('throws', t => t.id != null && objekt(t.m) && t.time > 0).map(t => ({ session: 0, src: 'live', arm: 'right', h: 178, q: 'niedrig', nr: 1, fps: 0, ...t, warn: Array.isArray(t.warn) ? t.warn : [] })), session: Date.now(), clips: new Map(), sel: null, mode: 'live', running: false, jobs: 0, t: 0, playing: false, setAim: false
};
if (S.voice.mode === 'serie' || S.voice.mode === 'wurf') S.voice.mode = 'an'; // frühere Einstellungen mit Tipps
let R = null, POS = null;
/* Höchstens 2000 Würfe je Person und 5000 insgesamt, die ältesten fallen weg */
function save() {
  const n = {}; let k = 5000;
  const keep = [...S.throws].reverse().filter(t => (n[t.p] = (n[t.p] || 0) + 1) <= 2000 && k-- > 0).reverse();
  if (keep.length < S.throws.length) S.throws = keep;
  // Geschrieben wird in der nächsten ruhigen Pause, spätestens nach einer Sekunde. Bei vielen Würfen dauert das länger als ein Kamerabild.
  save.offen ||= requestIdleCallback(schreibe, { timeout: 1000 });
  document.dispatchEvent(new Event('wuerfe'));
}
function schreibe() {
  if (!save.offen) return; cancelIdleCallback(save.offen); save.offen = 0;
  sichern(() => localStorage.setItem('throws', JSON.stringify(S.throws, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(3) : v)), true);
}
addEventListener('pagehide', schreibe); document.addEventListener('visibilitychange', () => { if (document.hidden) schreibe(); });
function sichern(f, wuerfe) { // Der Hinweis verschwindet erst, wenn die Würfe selbst wieder gespeichert sind
  if (sichern.fremd) return; // ein zweites Fenster darf die Würfe des ersten nicht überschreiben
  try { f(); if (wuerfe && sichern.voll) $('#speicherVoll').hidden = !(sichern.voll = false); } catch { sichern.voll = true; $('#speicherVoll').hidden = false; }
}
/* Nur ein Fenster darf offen sein, sonst überschreiben sich beide gegenseitig die Würfe. Geht das andere zu, startet dieses von selbst. */
{
  let mein = !navigator.locks; navigator.locks?.request('dartwurf-analysator', () => { mein = true; if (sichern.fremd) location.reload(); return new Promise(() => {}); }).catch(() => { mein = true; });
  setTimeout(() => { if (mein) return; sichern.fremd = true; document.querySelectorAll('dialog[open]').forEach(d => d.close()); const d = $('#zweitDlg'); d.oncancel = e => e.preventDefault(); d.showModal(); }, 1500); // beim Neuladen gibt die alte Seite die Sperre kurz danach frei
}

/* ---------- Personen: jede hat ein eigenes Profil, S.arm, S.height und S.aim gehören zur aktiven Person ---------- */
const person = id => S.personen.find(p => p.id === id), ich = () => person(S.person);
const savePersonen = () => sichern(() => { store.set('personen', S.personen); store.set('person', S.person); });
const neuePerson = d => ({ id: crypto.randomUUID(), name: 'Person ' + (S.personen.length + 1), arm: 'right', height: 178, aim: ZIEL(), angelegt: Date.now(), ...d });
for (const [k, f] of [['arm', 'arm'], ['height', 'height'], ['aim', 'aim']]) Object.defineProperty(S, k, { get: () => ich()[f], set: v => { ich()[f] = v; savePersonen(); } });
S.erststart = !S.personen.length;
if (S.erststart) { // Einstellungen und Würfe aus der Zeit vor den Profilen gehören der ersten Person
  const p = neuePerson({ arm: store.get('arm', 'right'), height: store.get('height', 178), aim: store.get('aim', ZIEL()) });
  S.personen.push(p); S.person = p.id; S.throws.forEach(t => { t.p = p.id; }); save(); savePersonen(); ['arm', 'height', 'aim'].forEach(k => localStorage.removeItem(k));
}
if (!ich()) S.person = S.personen[0].id;
/* Bis Version 1.4 erkannte das Programm selbst, wer wirft. Die biometrischen Merkmale und Einwilligungen dazu werden gelöscht.
   Damals offen gebliebene Würfe bekommt die Person, die am ehesten passte, sonst die aktive. */
['erkennung', 'personAuto', 'gaeste'].forEach(k => localStorage.removeItem(k));
if (S.personen.some(p => 'erkennen' in p || 'zustimmung' in p)) { S.personen.forEach(p => { delete p.erkennen; delete p.zustimmung; }); savePersonen(); }
if (S.throws.some(t => !person(t.p))) { S.throws.forEach(t => { if (!person(t.p)) t.p = (t.rang || []).find(person) || S.person; delete t.rang; delete t.vage; }); save(); }
const personThrows = () => S.throws.filter(t => t.p === S.person);

/* ---------- Erkennung in zwei Hintergrundprozessen: schnell für live, genau für die Auswertung ---------- */
class Pose {
  constructor(model, mode) { this.model = model; this.w = new Worker('worker.js'); this.n = 0; this.p = new Map(); this.w.onmessage = e => { const q = this.p.get(e.data.id); if (!q) return; this.p.delete(e.data.id); e.data.err ? q[1](new Error(e.data.err)) : q[0](e.data.ok); }; this.w.onerror = e => { for (const q of this.p.values()) q[1](new Error(e.message)); this.p.clear(); }; this.ready = this.call({ cmd: 'init', model, mode }).then(o => { this.ort = o.name; return o.ort; }); }
  call(m, tr) { return new Promise((a, b) => { m.id = ++this.n; this.p.set(m.id, [a, b]); this.w.postMessage(m, tr || []); }); }
  async reset() { await this.ready; return this.call({ cmd: 'reset' }); }
  /* Antwortet die Grafikkarte gar nicht mehr, wartet das Programm nicht ewig. tot: Dieser Prozess wird ersetzt. Beim ersten Bild mit Person übersetzt der Treiber das Modell noch, das darf dauern. */
  async detect(bmp, ts) {
    await this.ready; let uhr; const r = this.call({ cmd: 'detect', bmp, ts }, [bmp]), id = this.n;
    try { return await Promise.race([r, new Promise((_, b) => { uhr = setTimeout(() => { this.tot = true; this.p.delete(id); b(new Error('keine Antwort')); }, this.warm ? 8000 : 25000); })]).then(o => { if (o.L) this.warm = true; return o; }); } finally { clearTimeout(uhr); }
  }
}
let live;
/* Die laufende Erkennung nutzt das genaue Modell, solange der Rechner damit jedes Kamerabild schafft. Sonst wechselt sie von selbst zum schnelleren. */
const LIVE = 'live15'; // neuer Name, wenn sich am Tempo etwas ändert: dann wird neu ausprobiert
async function ladeLive(modell) {
  let p = new Pose(modell, 'FEIN'), ort = await p.ready;
  if (ort === 'CPU' && modell === 'heavy') { store.set(LIVE, 'full'); p.w.terminate(); p = new Pose('full', 'FEIN'); await p.ready; }
  p.zeiten = []; return p;
}
function liveTempo(r) {
  if (live.model !== 'heavy' || live.tausch || !r.L) return;
  live.zeiten.push(r.ms); if (live.zeiten.length < 45) return;
  const m = Analysis.median(live.zeiten); live.zeiten = [];
  if (m <= Math.min(28, 850 / (side.fps || 30))) return;
  live.tausch = true; store.set(LIVE, 'full'); ladeLive('full').then(p => { const alt = live; live = p; setTimeout(() => alt.w.terminate(), 2000); fein.start().catch(() => {}); }, () => {});
}
/* Zweite, genaue Auswertung. Nötig, wenn die laufende Erkennung nicht jedes Bild mit dem genauen Modell geschafft hat, und für weitere Kameras.
   Eine Bildfolge bleibt immer in einem Prozess, sonst verliert die Verfolgung mitten im Wurf den Arm. */
const fein = {
  modell: store.get('fein2', 'heavy'), alle: [], frei: [], warten: [], langsam: 0,
  neu() { const p = new Pose(this.modell, 'FEIN'); this.alle.push(p); p.ready.then(() => this.gib(p), () => { this.alle = this.alle.filter(x => x !== p); }); return p.ready; },
  start() { return this.erst ||= this.neu().then(ort => { if (ort !== 'CPU' && extra.size) this.neu().catch(() => {}); return ort; }).catch(e => { this.erst = null; throw e; }); },
  gib(p) { if (p.tot || p.model !== this.modell) { p.w.terminate(); this.alle = this.alle.filter(x => x !== p); this.neu().catch(() => {}); return; } const w = this.warten.shift(); w ? w(p) : this.frei.push(p); },
  async nimm() { await this.start(); const p = this.frei.shift(); return p || new Promise(r => this.warten.push(r)); },
  /* Auf langsamen Rechnern dauerhaft auf das kleinere Modell wechseln. Erst nach zwei langsamen Würfen, damit ein kurzer Aussetzer nicht zählt. */
  tempo(ms) { this.langsam = ms > 110 ? this.langsam + 1 : 0; if (this.modell === 'heavy' && this.langsam >= 2) { this.modell = 'full'; store.set('fein2', 'full'); this.frei.splice(0).forEach(p => this.gib(p)); } }
};
let ladeErst; // Mehrfaches Starten soll nicht mehrfach laden
const poses = () => ladeErst ||= ladeLive(store.get(LIVE, 'heavy')).then(p => { live = p; if (p.model !== 'heavy') fein.start().catch(() => {}); }).catch(e => { ladeErst = null; throw e; });

/* Meldet Würfe mit dem Wurfarm. Von der Seite verwechselt die Erkennung manchmal links und rechts. Wirft scheinbar der andere Arm
   und ist er deutlich besser zu sehen, gilt das als dieselbe Person mit vertauschten Seiten (tausch). */
class Wurfmelder {
  constructor(arm) { this.setArm(arm); }
  setArm(arm) { this.arm = arm; this.k = Analysis.ARM[arm]; this.a = arm === 'left' ? 'right' : 'left'; this.eins = new Analysis.ThrowDetector(arm); this.zwei = new Analysis.ThrowDetector(this.a); this.sicht = []; this.tausch = false; }
  push(t, L) {
    const v = a => { const k = Analysis.ARM[a]; return Math.min(L[k.el][2], L[k.wr][2]); }; this.sicht.push(v(this.a) - v(this.arm)); if (this.sicht.length > 15) this.sicht.shift();
    if (this.tausch && this.sicht.length > 10 && Analysis.median(this.sicht) < 0) this.tausch = false; // Seiten stimmen wieder
    const x = this.eins.push(t, L), y = this.zwei.push(t, L);
    if (x != null) { this.zwei.last = x; this.tausch = false; return x; }
    if (y != null && Analysis.median(this.sicht) > 0.15) { this.eins.last = y; this.tausch = true; return y; }
    return null;
  }
}
const seitenTausch = L => { if (!L) return L; const o = [...L]; for (const [a, b] of [[1, 4], [2, 5], [3, 6], ...Array.from({ length: 13 }, (_, i) => [7 + 2 * i, 8 + 2 * i])]) { o[a] = L[b]; o[b] = L[a]; } return o; };

/* ---------- Kamera mit Ringpuffer ---------- */
const KEEP = 2900;
class Cam {
  constructor(video, width, fps, keep = KEEP) { this.keep = keep; this.v = video; this.width = width; this.want = fps; this.ring = []; this.on = false; this.onframe = null; this.warten = new Map(); this.selbst = false; }
  async start(id, strom = null) { // strom: schon freigegebener Bildschirm statt Kamera
    this.stop();
    const base = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: this.want } };
    this.stream = strom || await navigator.mediaDevices.getUserMedia({ audio: false, video: id ? { ...base, deviceId: { exact: id } } : base });
    this.track = this.stream.getVideoTracks()[0];
    this.track.addEventListener('ended', () => { if (this.on) { this.stop(); this.onend && this.onend(); } });
    this.v.srcObject = this.stream; await this.v.play();
    this.on = true; this.uhr = 0; this.letzte = performance.now(); const run = this.run = {}; this.ring = []; this.fest = -1e9;
    const step = async (now, meta) => {
      if (!this.on || this.run !== run) return;
      this.letzte = performance.now();
      this.v.requestVideoFrameCallback(step);
      /* Manche Handykameras stempeln ihre Bilder mit einer eigenen Uhr. Passt sie nicht zur Uhr des Rechners, wird sie umgerechnet. */
      let t = (meta.captureTime ?? now) + this.uhr; const alter = this.letzte - t; if (alter < -100 || alter > 5000) { this.uhr += alter; t += alter; }
      const w = Math.min(this.width, this.v.videoWidth), h = Math.round(w * this.v.videoHeight / this.v.videoWidth);
      try {
        const x = await this.verkleinern(t, w, h); if (!x) return;
        const { bmp } = x, last = this.ring[this.ring.length - 1];
        if (!this.on || this.run !== run || (last && (t <= last.t || (x.doppelt && t - last.t < 250)))) return bmp.close();
        this.ring.push({ t, bmp });
        while (this.ring.length && t - this.ring[0].t > this.keep) this.ring.shift().bmp?.close();
        this.ausduennen(t);
        this.onframe && this.onframe(t, bmp);
      } catch { /* einzelnes Bild verloren */ }
    };
    this.v.requestVideoFrameCallback(step);
  }
  /* Verkleinert das aktuelle Bild im Hintergrund. Handykameras über WLAN liefern oft dasselbe Bild mehrmals (doppelt).
     Das sähe aus, als stünde die Hand mitten im Wurf still. Geht der Hintergrundprozess nicht, macht es der Hauptprozess selbst. */
  async verkleinern(t, w, h) {
    if (!this.selbst) {
      if (this.warten.size > 10) { // weit im Rückstand: lieber ein Bild auslassen, als der Kamera den Speicher zu nehmen
        if (performance.now() - this.antwort > 2000) { this.selbst = true; this.helferAus(); } // antwortet gar nicht mehr
        return null;
      }
      let bild = null; try { this.bw ||= this.helfer(); bild = new VideoFrame(this.v); } catch { this.selbst = true; }
      if (bild) try { const id = ++this.nr; return await new Promise((a, b) => { this.warten.set(id, [a, b]); this.bw.postMessage({ id, t, bild, w, h, pruefen: true }, [bild]); }); } catch (e) { if (this.on) console.warn('Bilder im Hintergrund:', e.message); return null; }
    }
    return { bmp: await createImageBitmap(this.v, { resizeWidth: w, resizeHeight: h }), doppelt: false };
  }
  helfer() {
    const w = new Worker('bildworker.js'); this.nr = 0; this.fehl = 0; this.antwort = performance.now();
    const aus = () => { this.selbst = true; this.helferAus(); };
    w.onmessage = ({ data: d }) => { this.antwort = performance.now(); const q = this.warten.get(d.id); this.warten.delete(d.id); if (!q) return d.bmp?.close(); if (d.err) { q[1](new Error(d.err)); if (++this.fehl > 5) aus(); } else { this.fehl = 0; q[0](d); } };
    w.onerror = aus; return w;
  }
  helferAus() { this.bw?.terminate(); this.bw = null; const l = [...this.warten.values()]; this.warten.clear(); for (const q of l) q[1](new Error('beendet')); }
  /* Vom älteren Teil des Vorrats braucht grab() nur etwa 15 Bilder/s. Der Rest gibt seinen Speicher frei, die Zeitpunkte bleiben für die Uhr. */
  ausduennen(t) {
    if (this.keep < KEEP) return; const alt = t - this.keep + 1100;
    for (const f of this.ring) { if (f.t > alt) break; if (f.fest || !f.bmp) continue; if (f.t - this.fest < 60) { f.bmp.close(); f.bmp = null; } else { f.fest = true; this.fest = f.t; } }
  }
  get fps() { const r = this.ring.slice(-40); return r.length > 5 ? 1000 * (r.length - 1) / (r[r.length - 1].t - r[0].t) : 0; }
  /* Bilder eines Zeitraums als JPEG sichern. So belegt auch eine lange Warteschlange kaum Speicher.
     Vor dem schnellen Teil reichen etwa 15 Bilder/s. */
  async grab(a, b, dense = a, ende = Infinity, merk = { last: -1e9 }) { // merk: zuletzt gesichertes Bild, wenn in Teilen gesichert wird
    // nach dem Wurf (ende) genügen etwa 30 Bilder/s
    const pickd = this.ring.filter(f => { if (!f.bmp || f.t < a || f.t > b || (f.t < dense && f.t - merk.last < 60) || (f.t > ende && f.t - merk.last < 30)) return false; merk.last = f.t; return true; });
    const copies = await Promise.all(pickd.map(async f => ({ t: f.t, bmp: await createImageBitmap(f.bmp) })));
    return (await Promise.all(copies.map(async (f, i) => ({ t: f.t, blob: await jpeg(f.bmp) || (pickd[i].bmp && await jpegSelbst(pickd[i].bmp).catch(() => null)) })))).filter(f => f.blob);
  }
  stop() { this.on = false; this.stream && this.stream.getTracks().forEach(t => t.stop()); this.stream = null; this.v.srcObject = null; this.helferAus(); this.ring.forEach(f => f.bmp?.close()); this.ring = []; }
  get id() { return this.track && this.track.getSettings().deviceId; }
}
/* Kameras als freie Liste: jede hat ein Gerät und eine Position. Nur die Seitenansicht erkennt Würfe. */
const side = new Cam($('#vSide'), 800, 60), extra = new Map(); // extra: Kennung -> Cam
let det = new Wurfmelder(S.arm), lastPose = null, lastCheck = 0, flash = 0, devices = [];
S.cams = liste('cams', c => c.id != null && c.pos).map(c => ({ ...c, dev: c.dev || '' })); if (!S.cams.length) S.cams = [{ id: 'k1', dev: '', pos: 'seite_wurfarm' }];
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
    const bereit = poses(); bereit.catch(() => {}); await side.start(m.dev); await listDevices();
    if (!m.dev) { m.dev = side.id; saveCams(); }
    await bereit; store.set('geladen', true);
    S.running = true; navigator.wakeLock?.request('screen').then(l => { S.wake = l; }, () => {}); $('#camBtn').textContent = 'Kameras stoppen'; $('#empty').hidden = true; setMode('live'); if (S.voice.mode === 'an') speak('Kamera bereit. Du kannst werfen.');
    const bad = [];
    for (const c of S.cams) if (c !== m) { try { await startExtra(c); } catch (e) { c.err = camError(e); bad.push(camName(c) + ': ' + c.err); } }
    S.camNote = bad.join(' '); if ([...extra.keys()].some(k => viewOf(S.cams.find(c => c.id === k))?.rolle !== 'treffer')) fein.start().catch(() => {}); document.dispatchEvent(new Event('kamera'));
  } catch (e) { stopCams(); say(camError(e)); }
  $('#camBtn').disabled = false; renderCams();
}
async function startExtra(c) {
  c.err = null;
  if (!c.dev) throw new Error('Es ist kein Gerät gewählt.');
  if (S.cams.some(x => x !== c && x.dev === c.dev)) throw new Error('Dieses Gerät ist schon einer anderen Position zugeordnet.');
  const v = document.createElement('video'); v.muted = true; v.playsInline = true;
  const box = el('figure', {}, v, el('figcaption', { textContent: camName(c) }));
  const scheibe = posOf(c.pos)?.rolle === 'treffer', cam = scheibe ? new Cam(v, 1280, 15, 1000) : new Cam(v, 640, 60, KEEP + 700); // Vorrat für Kameras, deren Bild später ankommt
  if (scheibe) cam.onframe = (t, bmp) => scheibenBild(c, t, bmp);
  await cam.start(c.dev); cam.onend = () => dropExtra(c.id); cam.box = box; extra.set(c.id, cam); $('#thumbs').append(box);
}
function dropExtra(id) { const x = extra.get(id); if (x) { x.stop(); x.box.remove(); extra.delete(id); scheibeAus(id); } }
function stopCams() { S.running = false; standort.leere(); S.wake?.release().catch(() => {}); S.wake = null; side.stop(); [...extra.keys()].forEach(dropExtra); $('#camBtn').textContent = 'Kameras starten'; $('#checks').replaceChildren(); lastPose = null; verlauf.leere(); runde.leere(); boegen.leere(); document.dispatchEvent(new Event('kamera')); if (S.mode === 'live') { const c = $('#cv'); c.getContext('2d').clearRect(0, 0, c.width, c.height); $('#empty').hidden = false; } }
/* Bleibt das Bild der Seitenkamera weg (WLAN-Aussetzer, Handy gesperrt), verbindet sich das Programm eine Minute lang selbst neu. */
side.onend = () => { side.letzte = -1e9; };
let versuche = 0, verbindet = false;
setInterval(async () => {
  if (!S.running || verbindet || document.hidden) { if (document.hidden) side.letzte = performance.now(); return; }
  if (performance.now() - side.letzte < 4000) { if (side.ring.length > 5) versuche = 0; return; }
  if (++versuche > 12) { versuche = 0; stopCams(); say('Die Seitenkamera liefert kein Bild mehr. Prüfe die Verbindung und starte die Kameras neu.'); return; }
  verbindet = true; say('Kein Bild von der Seitenkamera, Verbindung wird neu aufgebaut …');
  try { await side.start(mainCam()?.dev); side.letzte = performance.now(); if (S.running) document.dispatchEvent(new Event('kamera')); else side.stop(); } catch { await sleep(3000); side.letzte = -1e9; }
  verbindet = false;
}, 1000);

const zeigeLive = (bmp, ohne) => { if (S.mode === 'live' && !verlauf.an && bmp.width) { zeigeLive.t = performance.now(); drawLive(bmp, false, ohne); } };
/* Laufende Erkennung: Kommen mehrere Bilder auf einmal (WLAN), warten sie kurz, statt verloren zu gehen. */
const schlange = [], laufspur = []; let pumpt = false; // laufspur: Körperpunkte der letzten Sekunden, {t, L, w, h}
side.onframe = (t, bmp) => {
  // Gezeichnet wird das Bild, zu dem die erkannte Haltung gehört. Nur wenn die Erkennung hängt, kommt das Bild ohne Körper.
  if (!lastPose || performance.now() - (zeigeLive.t || 0) > 250) zeigeLive(bmp, true);
  if (!S.running) return;
  const max = live.dauer > 900 / (side.fps || 30) ? 1 : 8;
  schlange.push({ t, bmp, bild: createImageBitmap(bmp) }); while (schlange.length > max) schlange.shift().bild.then(b => b.close(), () => {});
  pumpe();
};
async function pumpe() {
  if (pumpt) return; pumpt = true;
  while (schlange.length) {
    const { t, bmp, bild } = schlange.shift();
    try { const b = await bild; if (S.running) erkannt(t, await live.detect(b, t), bmp); else b.close(); } catch (e) { say('Erkennung gestört: ' + e.message); await neustart(); }
  }
  pumpt = false;
}
/* Fällt die Erkennung aus, zum Beispiel weil Windows die Grafikkarte zurücksetzt, startet sie nach drei Fehlern von selbst neu. */
let pannen = 0;
const melde = x => { S.miss = performance.now(); S.missText = x; say(x); }; // bleibt 5 Sekunden stehen, auch über dem Livebild
async function neustart() { if (++pannen < 3 && !live.tot) return; pannen = 0; try { const alt = live; live = await ladeLive(alt.model); alt.w.terminate(); schlange.splice(0).forEach(x => x.bild.then(b => b.close(), () => {})); melde('Die Erkennung wurde neu gestartet.'); } catch (e) { say('Die Erkennung startet nicht: ' + e.message); await sleep(2000); } }
function erkannt(t, r, bmp) {
  pannen = 0; live.dauer = live.dauer ? live.dauer * 0.9 + r.ms * 0.1 : r.ms; liveTempo(r);
  laufspur.push({ t, L: r.L, w: r.w, h: r.h }); while (t - laufspur[0].t > 5000) laufspur.shift();
  const w = r.L ? det.push(t, r.L) : null, L = det.tausch ? seitenTausch(r.L) : r.L; lastPose = { ...r, L };
  verlauf.merke(t, L); zeigeLive(bmp); checkSetup(t, lastPose);
  if (w != null) { flash = performance.now(); beep(); verlauf.stop(); captureLive(w, S.arm, L); }
  else { const m = runde.push(t, L); if (m) wiederhole(m); }
}
/* Der Wurf wird mit den Punkten der laufenden Erkennung sofort eingetragen und geht nicht verloren. Danach rechnet die genaue Auswertung
   nur am aktuellen Wurf: Kommt der nächste, bricht sie für den vorigen ab, dessen Werte bleiben. */
let auftrag = null;
/* Farbiger Bogen eines Wurfs. Bilder gibt es nur ab 2 s vor dem Wurf, Körperpunkte schon früher: So fehlt auch bei langem Zielen der Anfang nicht. */
function bogen(id, f, T, arm) { const s = spuren.get(id); if (!f.length) return; const b = Koerper.bahn([...(s?.vor || []).filter(p => p.t < f[0].t), ...f.filter(x => x.L)], arm); boegen.setze(id, b, T || Koerper.grob(b, s.t), f[0].w); }
const standort = new Analysis.Standort(); // wo die Würfe dieser Serie im Bild stattfinden
async function captureLive(t, arm, L) {
  const id = crypto.randomUUID(), wer = S.person, tausch = det.tausch, t0 = performance.now(), job = { ab: false }; if (auftrag) auftrag.ab = true; auftrag = job;
  wurfGemeldet(id, t); runde.neueste = id; runde.wurf(id, t, L); if (runde.ids.includes(id)) boegen.platz(id, runde.ids.length === 1); S.jobs++;
  const a = t - 2000, b = t + 850;
  const bilder = async (cam, d) => { // in Teilen: So reicht der Vorrat der Kamera sicher, und am Ende ist fast alles schon gepackt
    const teile = [], merk = { last: -1e9 }; let bis = a + d;
    const hole = ende => { const n = cam.ring.length ? Math.min(ende, cam.ring[cam.ring.length - 1].t) : bis; if (n < bis) return; teile.push(cam.grab(bis, n, t + d - 750, t + d + 350, merk)); bis = n + 0.01; };
    hole(b + d); while (performance.now() < b + d - 250) { await sleep(200); hole(b + d); }
    await sleep(Math.max(0, b + d - performance.now()) + 60);
    for (let i = 0; i < 50 && cam.on && cam.ring.length && cam.ring[cam.ring.length - 1].t < b + d; i++) await sleep(30); // Bild kommt mit Verspätung
    hole(b + d);
    const uhr = Analysis.zeitkarte(cam.ring.filter(f => f.t > a + d - 100 && f.t < b + d + 100).map(f => f.t));
    return Object.assign((await Promise.all(teile)).flat(), { uhr });
  };
  const haupt = {}, ex = [], shots = [];
  haupt.grund = bilder(side, 0).then(async l => {
    const ende = l.length ? l[l.length - 1].t : 0; for (let i = 0; i < 40 && S.running && (schlange.length && schlange[0].t < b || pumpt && laufspur[laufspur.length - 1]?.t < ende); i++) await sleep(10); // Rückstand der laufenden Erkennung abwarten
    const sp = laufspur.slice(); return Object.assign(mitSpur(l, sp, tausch), { vor: sp.filter(p => p.L && l.length && p.t < l[0].t).map(p => ({ t: l.uhr(p.t), L: tausch ? seitenTausch(p.L) : p.L })) });
  });
  // Winken, Darts reichen und Ähnliches zählt nicht. Hat die Scheibe schon einen Treffer gemeldet, war es ein Wurf.
  haupt.nein = haupt.grund.then(g => {
    const T0 = g.uhr(t), sicher = T.vorab.has(id); let w = Lernen.pruefe(id, wer, g, { arm, trigger: T0 }, sicher);
    if (!w && !sicher && (w = standort.pruefe(g, T0))) Lernen.weg(new Set([id])); // jemand bewegt sich abseits der Abwurflinie
    if (!w) standort.wurf(g, T0);
    if (w) { job.ab = true; wurfVerworfen(id); runde.verwerfe(id); boegen.verwerfe(id); }
    return w;
  }).catch(() => null);
  haupt.fertig = Promise.all([haupt.grund, haupt.nein]).then(([g, nein]) => g.ganz || nein ? g : detectAll(g, job, tausch).catch(() => g)); haupt.fertig.catch(() => {});
  for (const c of S.cams) {
    const cam = extra.get(c.id); if (!cam || !cam.on) continue;
    const v = viewOf(c);
    if (v && v.rolle === 'treffer') shots.push(sleep(Math.max(0, b - performance.now()) + 60).then(() => cam.grab(t + 300, Infinity)).then(l => l.pop()).catch(() => null));
    else ex.push(bilder(cam, Raumabgleich.versatz(c.id)).then(l => detectAll(l.map(f => ({ ...f, t: l.uhr(f.t), L: null })), job)).then(frames => ({ cam: c.id, name: camName(c), view: v && v.id, frames })).catch(() => null));
  }
  haupt.grund.then(async g => { if (await haupt.nein) return; spuren.set(id, { f: g, t: g.uhr(t), arm, vor: g.vor }); bogen(id, g, null, arm); if (spuren.size > 12) spuren.delete(spuren.keys().next().value); if (boegen.voll) await sleep(3000); // erst alle drei Bögen im Livebild, dann die Wiederholung
    if (S.running && runde.neueste === id && !verlauf.lauf) verlauf.start(id, g, g.uhr(t), arm, g); }).catch(() => {});
  let th = null;
  await (queue = queue.then(async () => {
    const g = await haupt.grund, shot = (await Promise.all(shots)).filter(Boolean).pop();
    const nein = await haupt.nein; if (nein) return nichtGezaehlt({ nein, id, t, wer, arm, g, trigger: g.uhr(t), shot });
    th = await finish(g, [], g.uhr(t), 'live', shot ? shot.blob : null, id, wer); S.dauer = performance.now() - t0;
  }).catch(e => { say('Auswertung fehlgeschlagen: ' + e.message); }).finally(() => { S.jobs--; if (!th) wurfVerworfen(id); }));
  if (th) try { const [sf, v] = await Promise.all([haupt.fertig, Promise.all(ex)]); await nachtragen(th, sf, v.filter(x => x && x.frames.ganz)); } catch (e) { console.warn('Genaue Auswertung:', e.message); }
}
/* Aussortierte Bewegung: 20 Sekunden lang lässt sie sich mit einem Klick doch noch als Wurf eintragen, mit denselben Bildern. */
let offen = null;
const DOCH = { gelernt: 'Diese Bewegung ähnelt denen, die du als Fehlwurf markiert hast, und zählt nicht. ', hand: 'Als Fehlwurf gemerkt. ' };
function nichtGezaehlt(x) { offen = x; $('#doch').firstChild.textContent = DOCH[x.nein] || 'Diese Bewegung sah nicht nach einem Wurf aus und zählt nicht. '; $('#doch').hidden = false; clearTimeout(nichtGezaehlt.uhr); nichtGezaehlt.uhr = setTimeout(dochWeg, 20000); }
function dochWeg() { offen = null; $('#doch').hidden = true; }
$('#dochBtn').onclick = () => {
  const x = offen; dochWeg(); if (!x) return; Lernen.doch(x.id); standort.wurf(x.g, x.trigger, true);
  queue = queue.then(async () => {
    const th = await finish(x.g, [], x.trigger, 'live', x.shot ? x.shot.blob : null, x.id, x.wer); if (!th) return;
    let i = S.throws.indexOf(th); // an die Stelle, an der er geworfen wurde
    while (i > 0 && S.throws[i - 1].session === th.session && S.throws[i - 1].src === 'live' && S.throws[i - 1].time > th.time) { S.throws[i] = S.throws[i - 1]; S.throws[--i] = th; }
    zaehlen(i); save(); renderAll();
    if (S.running && !boegen.voll) { boegen.platz(x.id, !runde.ids.length); runde.ids = [...runde.ids, x.id].slice(-6); const c = S.clips.get(x.id); spuren.set(x.id, { f: x.g, t: x.trigger, arm: x.arm, vor: x.g.vor }); if (c) bogen(x.id, c.roh.sf, c.r.t, th.arm); }
  }).catch(e => say('Auswertung fehlgeschlagen: ' + e.message));
};
/* Körperpunkte der laufenden Erkennung zu den gesicherten Bildern, zwischen zwei Erkennungen gemittelt. Zeiten sind danach um Stau in der Übertragung bereinigt. */
function mitSpur(l, sp, tausch) {
  if (tausch) sp = sp.map(p => ({ ...p, L: seitenTausch(p.L) }));
  const da = new Map(sp.map(p => [p.t, p])), gut = sp.filter(p => p.L), n = sp[sp.length - 1] || {};
  const out = l.map(f => { const p = da.get(f.t); return { t: l.uhr(f.t), blob: f.blob, L: p ? p.L : Koerper.haltung(gut, f.t), w: n.w, h: n.h }; });
  return Object.assign(out, { uhr: l.uhr, ganz: live.model === 'heavy' && l.filter(f => da.has(f.t)).length > 0.95 * l.length });
}
/* Genauere Punkte und weitere Kameras zu einem schon eingetragenen Wurf */
async function nachtragen(th, sf, views) {
  const c = S.clips.get(th.id); if (!c || !S.throws.includes(th) || !(views.length || (sf.ganz && sf !== c.roh.sf))) return;
  if (sf.ganz && sf !== c.roh.sf) { const r = Analysis.analyzeWurf(sf, { arm: th.arm, height: th.h, trigger: c.trigger }); if (!r.error && (!r.luecke || c.r.luecke)) { c.r = r; c.roh.sf = sf; } }
  const clip = await Raumabgleich.abgleichen(c.roh.sf, views); if (views.length) c.roh.views = views;
  messen(th); zaehlen(S.throws.indexOf(th)); save(); verlauf.genau(th.id, c.frames, c.r.t, th.arm); bogen(th.id, c.roh.sf, c.r.t, th.arm);
  if (S.sel === th.id) { renderResult(); if (S.mode === 'replay') drawReplay(); }
  if (clip) Raumabgleich.neu(th, clip).catch(e => console.warn('3D:', e.message));
}
let queue = Promise.resolve(), cancelled = false;

/* Im Hauptprozess verpackt der Browser Bilder nur in Pausen. Ist der Rechner ausgelastet, wartet jedes Bild dann bis zu Sekunden und die Würfe stauen sich.
   Deshalb macht es ein eigener Prozess. Fällt der aus, geht es wie früher weiter. */
const jpegSelbst = async bmp => { const c = new OffscreenCanvas(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0); return c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }); };
const packer = {
  w: null, n: 0, p: new Map(), aus: false,
  ende() { this.aus = true; this.w?.terminate(); this.w = null; for (const q of this.p.values()) q(null); this.p.clear(); },
  gib(bmp) {
    if (!this.w) { this.w = new Worker('bildworker.js'); this.w.onerror = () => this.ende(); this.w.onmessage = ({ data: d }) => { const q = this.p.get(d.id); this.p.delete(d.id); q?.(d.blob || null); }; }
    return new Promise(a => { const id = ++this.n, uhr = setTimeout(() => this.ende(), 8000); this.p.set(id, b => { clearTimeout(uhr); a(b); }); this.w.postMessage({ id, packen: bmp }, [bmp]); });
  }
};
/* Verbraucht bmp. Liefert null, wenn der Prozess mitten darin ausfällt */
const jpeg = async bmp => { if (packer.aus) { const b = await jpegSelbst(bmp); bmp.close(); return b; } try { return await packer.gib(bmp); } catch { packer.ende(); return null; } };
/* Genaue Erkennung einer Bildfolge {t, blob, L}. Findet sie in einem Bild nichts oder wird sie abgebrochen, bleibt der vorhandene Punkt. Ergebnis.ganz: vollständig durchgelaufen. */
async function detectAll(l, job, tausch) {
  const P = await fein.nimm(), out = l.map(f => ({ ...f })), ms = [];
  try {
    if (!job.ab) await P.reset(); let vor = Promise.resolve(), n = 0; // das nächste Bild wird schon gelesen, während das vorige erkannt wird
    for (const f of out) {
      if (job.ab) break;
      const jetzt = createImageBitmap(f.blob).then(bmp => P.detect(bmp, f.t)); jetzt.catch(() => {});
      await vor; vor = jetzt.then(r => { n++; ms.push(r.ms); f.w = r.w; f.h = r.h; if (r.L) f.L = tausch ? seitenTausch(r.L) : r.L; }); vor.catch(() => {});
    }
    await vor; if (ms.length > 30) fein.tempo(Analysis.median(ms));
    return Object.assign(out, { uhr: l.uhr, ganz: n === out.length });
  } finally { fein.gib(P); }
}
const LATERAL = ['hinten', 'vorne', 'oben']; // Reihenfolge = Vorrang für seitliche Messwerte
/* wer: gewählte Person im Moment des Wurfs. Wird danach schon die nächste gewählt, bleibt der Wurf trotzdem richtig zugeordnet. */
/* Aufgehoben wird die ganze Bewegung, vom Heben des Arms an */
function ausschnitt(sf, r, arm) { const a = Math.min(r.t.aim - 350, Koerper.ganze(Koerper.bahn(sf.filter(f => f.L), arm), r.t).von - 40); return sf.filter(x => x.t >= a); }
async function finish(sf, views, trigger, src, board, id = crypto.randomUUID(), wer = S.person) {
  const P = person(wer) || ich(), arm = P.arm, r = Analysis.analyzeWurf(sf, { arm, height: P.height, trigger });
  if (r.error) { melde('Wurf nicht auswertbar: ' + r.error); return null; }
  const now = src === 'live' ? performance.timeOrigin + r.t.release : Date.now();
  const th = { id, time: now, rel: r.t.release, session: S.session, src, arm, h: P.height, q: r.quality, warn: r.warn, nr: 1, m: {}, p: P.id }, bild = ausschnitt(sf, r, arm);
  S.clips.set(th.id, { frames: bild, r, board, trigger, roh: { sf, views }, views: [] });
  verlauf.genau(id, bild, r.t, arm);
  if (S.clips.size > 40) S.clips.delete(S.clips.keys().next().value);
  messen(th); wurfFertig(th); S.throws.push(th); zaehlen(S.throws.length - 1); save();
  if (P === ich()) { select(th.id, src !== 'live'); announce(th); }
  return th;
}
/* Messwerte mit Arm und Größe der Person. Solange die Bilder da sind, geht das auch nach dem Umordnen. */
function messen(th) {
  const c = S.clips.get(th.id), P = person(th.p); if (!c) { if (P) th.h = P.height; return; }
  if (P && P.arm !== th.arm) { const r = Analysis.analyzeWurf(c.roh.sf, { arm: P.arm, height: P.height, trigger: c.trigger }); if (!r.error) { c.r = r; th.arm = P.arm; } }
  if (P) th.h = P.height;
  const opt = { arm: th.arm, height: th.h, trigger: c.trigger }, { views } = c.roh, r = c.r; let fr = null, frName = '';
  for (const id of LATERAL) for (const v of views) if (!fr && v.view === id) { fr = Analysis.analyzeFront(v.frames, r, { ...opt, view: id }); if (fr) frName = v.name; }
  Object.assign(th, { rel: r.t.release, q: r.quality, warn: r.warn, luecke: r.luecke || undefined, grund_luecke: r.grund, fps: r.fps, ffps: fr ? fr.fps : 0, fview: frName, m: { ...r.m, ...(fr ? fr.m : {}) } });
  c.frames = ausschnitt(c.roh.sf, r, th.arm); const cut = f => f.filter(x => x.t >= c.frames[0].t);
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

/* Wurf von Hand einer anderen Person geben. Ziel, Arm und Größe gelten dann von ihr. */
function zuordnen(th, id) {
  const P = person(id); th.p = id; Lernen.gehoert(th.id, id); if (th.hit) { th.hit.dx = th.hit.x - P.aim.x; th.hit.dy = th.hit.y - P.aim.y; }
  messen(th); zaehlen(S.throws.indexOf(th)); save();
  if (id !== S.person) wechseln(id, true);
  select(th.id, th.src !== 'live'); announce(th);
}
function loeschen(l) { const w = new Set(l); Lernen.weg(new Set(l.map(t => t.id))); l.forEach(t => { S.clips.delete(t.id); spuren.delete(t.id); runde.verwerfe(t.id); boegen.verwerfe(t.id); }); S.throws = S.throws.filter(t => !w.has(t)); save(); }

const meldePerson = detail => document.dispatchEvent(new CustomEvent('person', { detail }));
function armNeu() { if (det.k !== Analysis.ARM[S.arm]) det.setArm(S.arm); }
function wechseln(id, still) {
  if (S.person !== id) boegen.leere();
  S.person = id; savePersonen(); standort.leere(); armNeu(); S.setAim = false; S.sel = null; renderPerson(); if (R) renderCams();
  if (!still) { const l = sess(); if (l.length) select(l[l.length - 1].id); else { clipModes(false); if (S.mode === 'replay') setMode('live'); } renderAll(); }
  meldePerson();
}
function renderPerson() { const s = $('#wer'); s.replaceChildren(...S.personen.map(p => el('option', { value: p.id, textContent: p.name }))); s.value = S.person; }
$('#wer').onchange = e => { wechseln(e.target.value); if (S.running && S.voice.mode === 'an') speak(`${ich().name} wirft.`); };

function zeigePersonen() {
  const d = $('#persDlg');
  $('#persList').replaceChildren(...S.personen.map(p => {
    const n = S.throws.filter(t => t.p === p.id).length;
    return el('li', {}, el('b', { textContent: p.name }), el('div', { className: 'small', textContent: `Wirft ${p.arm === 'left' ? 'links' : 'rechts'}, ${p.height} cm, ${n} ${n === 1 ? 'Wurf' : 'Würfe'}.` }), Lernen.stand(p.id) ? el('div', { className: 'small', textContent: Lernen.stand(p.id) }) : null,
      el('div', { className: 'row' },
        el('button', { type: 'button', textContent: 'Bearbeiten', on: async () => { await bearbeiten(p); zeigePersonen(); } }),
        Lernen.stand(p.id) ? el('button', { type: 'button', textContent: 'Gelerntes zurücksetzen', title: 'Würfe und Treffer bleiben erhalten', on: () => { Lernen.vergiss(p.id); zeigePersonen(); } }) : null,
        el('button', { type: 'button', textContent: 'Löschen', disabled: S.personen.length < 2, title: S.personen.length < 2 ? 'Die letzte Person lässt sich nicht löschen' : '', on: () => entfernen(p) })));
  }));
  if (!d.open) d.showModal();
}
$('#persBtn').onclick = zeigePersonen;
$('#persNeu').onclick = async () => { if (await bearbeiten(null)) zeigePersonen(); };
const schliesst = d => new Promise(r => d.addEventListener('close', () => r(d.returnValue), { once: true }));
async function bearbeiten(p, erst) {
  const d = $('#editDlg'); $('#editTitel').textContent = erst ? 'Wer wirft?' : p ? 'Person bearbeiten' : 'Neue Person';
  $('#pName').value = p && !erst ? p.name : ''; $('#arm').value = p ? p.arm : 'right'; $('#height').value = p ? p.height : 178;
  d.returnValue = 'no'; d.showModal(); if (await schliesst(d) !== 'ok') return null;
  const neu = { name: $('#pName').value.trim(), arm: $('#arm').value, height: +$('#height').value };
  if (!p) { p = neuePerson({}); S.personen.push(p); }
  Object.assign(p, neu);
  savePersonen(); armNeu(); renderPerson(); if (R) { renderAll(); renderCams(); } meldePerson(); return p;
}
async function entfernen(p) {
  const d = $('#delDlg'); $('#delText').textContent = `${p.name} mit allen Würfen und Treffern löschen? Das lässt sich nicht rückgängig machen.`;
  d.returnValue = 'no'; d.showModal(); if (await schliesst(d) !== 'ok' || S.personen.length < 2 || !S.personen.includes(p)) return;
  loeschen(S.throws.filter(t => t.p === p.id)); const aktiv = S.person === p.id; S.personen = S.personen.filter(x => x !== p); if (aktiv) S.person = S.personen[0].id; meldePerson({ geloescht: p.id });
  if (aktiv) wechseln(S.person); else { savePersonen(); armNeu(); renderPerson(); } zeigePersonen();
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
  await poses(); await fein.start(); cancelled = false; const fine = await fein.nimm();
  try {
  const w = Math.min(960, v.videoWidth), size = { resizeWidth: w, resizeHeight: Math.round(w * v.videoHeight / v.videoWidth) };
  const dt = 1 / v.fileFps, real = t => t * 1000 / slow, n = Math.floor(v.duration * v.fileFps);
  const at = async i => { await seek(v, (i + 0.5) * dt); return createImageBitmap(v, size); };
  const stride = Math.max(1, Math.round(v.fileFps * slow / 30)), det2 = new Wurfmelder(S.arm), hits = [];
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
      const bmp = await at(fr[j][0]), blob = await jpegSelbst(bmp), r = await fine.detect(bmp);
      out.push({ t: fr[j][1], L: r.L, blob, w: r.w, h: r.h });
      progress(`Wurf ${k + 1} von ${hits.length} wird genau ausgewertet`, j / fr.length);
    }
    const th = await finish(out, [], t, 'video'); if (th) res.push(th);
  }
  return { hits, res };
  } finally { fein.gib(fine); }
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
/* Armbewegung mit Verlauf, Dauer je Wurf aus den Einstellungen. Ein Klick ins Bild beendet sie. */
const boegen = new Koerper.Boegen(); // bleiben während der Aufnahme im Livebild stehen
const verlauf = new Koerper.Verlauf(g, { boegen, dauer: () => wiederholungAn() && wann().wurf ? jeWurf() : 0, sichtbar: () => S.mode === 'live' && S.running, groesse: (w, h, text) => { fit(w, h); say(text); } });
/* Wann die Armbewegung gezeigt wird: nach jedem Wurf einzeln, alle Würfe der Aufnahme beim Pfeileziehen oder nach dem Zurückkommen */
const wiederholungAn = () => store.get('wiederholung', true);
const wann = () => ({ wurf: store.get('verlauf', 5) !== 0, ziehen: true, zurueck: false, ...store.get('wann', {}) }), jeWurf = () => store.get('verlauf', 5) || 5;
const runde = new Koerper.Runde(), spuren = new Map(); // spuren: Haltungen der letzten Würfe, auch wenn die Auswertung sie ablehnt
function wiederhole({ wann: w, ids }) {
  if (!wiederholungAn() || !wann()[w] || verlauf.lauf) return; // läuft sie vom Ziehen noch, nicht von vorn beginnen
  verlauf.reihe(async gilt => { // letzten Wurf fertig auswerten und seine eigene Anzeige auslaufen lassen, höchstens 10 s
    for (let i = 0; i < 100 && gilt() && (S.jobs || verlauf.an); i++) await sleep(100);
    const alle = ids.map(id => { const c = S.clips.get(id), s = spuren.get(id), th = S.throws.find(x => x.id === id); if (c && th) return { id, ok: 1, bilder: c.frames, arm: th.arm, T: c.r.t }; return s && !(c && !th) && { id, ok: 0, bilder: s.f, arm: s.arm, T: Koerper.grob(Koerper.bahn(s.f, s.arm), s.t) }; }).filter(Boolean);
    const gut = alle.filter(x => x.ok).slice(-3), rest = alle.filter(x => !x.ok).slice(-3 + gut.length || alle.length), l = alle.filter(x => gut.includes(x) || rest.includes(x));
    return l.map((x, i) => ({ ...x, posen: x.bilder.filter(f => f.L), dauer: jeWurf(), text: `Wurf ${i + 1} von ${l.length}` }));
  });
}
cv.addEventListener('click', () => verlauf.stop());
/* Kamerabild im Vollbild. Verweigert der Browser es, füllt das Bild wenigstens das ganze Fenster. */
const buehne = $('#stage'), istVoll = () => document.fullscreenElement === buehne || buehne.classList.contains('voll');
async function vollbild() {
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  else if (buehne.classList.contains('voll')) buehne.classList.remove('voll');
  else try { await buehne.requestFullscreen({ navigationUI: 'hide' }); } catch { buehne.classList.add('voll'); }
  vollZeigen();
}
function vollZeigen() { $('#voll').textContent = istVoll() ? 'Vollbild beenden' : 'Vollbild'; ruhe(); }
function ruhe() { buehne.classList.remove('ruhe'); clearTimeout(ruhe.uhr); if (istVoll()) ruhe.uhr = setTimeout(() => buehne.classList.add('ruhe'), 3000); } // Maus und Knopf verschwinden, solange du wirfst
$('#voll').onclick = e => { e.currentTarget.blur(); vollbild(); };
cv.addEventListener('dblclick', vollbild); buehne.addEventListener('pointermove', ruhe); document.addEventListener('fullscreenchange', vollZeigen);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && buehne.classList.contains('voll')) vollbild();
  if (e.key.toLowerCase() !== 'f' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]') || e.target.closest('input,select,textarea') || !buehne.getClientRects().length) return;
  e.preventDefault(); vollbild();
});
const pick = L => { const k = Analysis.ARM[S.arm]; return { sh: L[k.sh], el: L[k.el], wr: L[k.wr] }; };
function drawLive(bmp, plain, ohne) {
  fit(bmp.width, bmp.height); g.drawImage(bmp, 0, 0); if (!plain) boegen.zeichne(g, cv.width, cv.height);
  if (!plain && !ohne && lastPose && lastPose.L) { const k = cv.width / 900; verlauf.spur(S.arm, k); Koerper.zeichne(g, lastPose.L, S.arm, k); }
  if (!plain) { const n = performance.now(); say(n - flash < 1300 ? 'Wurf erkannt' : n - (S.miss || -1e9) < 5000 ? S.missText : S.jobs ? 'Wird ausgewertet …' : n - (S.bigT || -1e9) < 3000 ? S.big : ''); }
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
  const neu = li.map(x => x.className + x.textContent).join('|'); if (neu !== checkSetup.alt || !$('#checks').firstChild) { checkSetup.alt = neu; $('#checks').replaceChildren(...li); }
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
  const wa = wurfarm(); if (V.bahnArm !== wa) { V.bahn = Koerper.bahn(F.filter(q => q.L), wa); V.ganz = Koerper.ganze(V.bahn, T); V.bahnArm = wa; } const p = V.bahn.pos(f.t);
  if (V.main) arm(c.r.pose.aim, '#ffffffcc', k * 0.5, [7 * k, 9 * k]);
  if (f.L) Koerper.zeichne(g, Koerper.mitArm(f.L, p, wa, p && p.tausch), wa, k * 0.9);
  if (f.t > V.ganz.von) Koerper.verlaufslinien(g, V.bahn, V.ganz.von, Math.min(f.t, V.ganz.bis), k, boegen.farbe(S.sel));
  const cur = p;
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
const quelle = r => ({ hinweis: 'Durch Messungen an wenigen Personen gestützt', physik: 'Aus der Flugbahn berechnet', trainer: 'Trainermeinung, nicht durch Messung belegt' })[r.beleg];
const cur = () => S.throws.find(t => t.id === S.sel);
const wurfarm = () => cur()?.arm || S.arm;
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
/* Nach dem Wurf nur Nummer und Messwerte. Tipps gibt es ausschließlich in der Tagesanalyse. */
function renderResult() {
  const t = cur(), box = $('#result');
  if (!t) { box.replaceChildren(el('h2', { textContent: 'Noch kein Wurf' }), el('p', { textContent: 'Wirf einfach. Tipps bekommst du nur, wenn du die Tagesanalyse öffnest.' })); return; }
  const ok = Regeln.erlaubt(R, ['seite'], t.fps), rows = [['Winkel beim Zielen', t.m.zielwinkel, ' Grad'], ['Winkel am Umkehrpunkt', t.m.ellbogen_winkel_umkehr, ' Grad'], ['Winkel am Ende', t.m.ellbogen_winkel_ende, ' Grad'], ['Zielzeit', t.m.zielzeit, ' ms'], ['Ausholzeit', t.m.ausholzeit, ' ms']];
  if (ok.has('hand_tempo') && t.m.hand_tempo != null) rows.push(['Tempo des Handgelenks', t.m.hand_tempo * Analysis.FOREARM * t.h / 100, ' m/s', 1], ['Vorschwungzeit', t.m.vorschwungzeit, ' ms']);
  if (self.Raumabgleich) rows.push(...Raumabgleich.zeilen(t));
  const auf = !!box.querySelector('details[open]'), wer = el('select', {}, ...S.personen.map(p => el('option', { value: p.id, textContent: p.name })));
  wer.value = t.p; wer.onchange = () => { zuordnen(t, wer.value); renderAll(); meldePerson(); };
  box.replaceChildren(...[el('h2', { textContent: `Wurf ${sess().indexOf(t) + 1}` }), t.luecke ? el('p', { className: 'small', textContent: t.luecke }) : null,
    el('details', { open: auf }, el('summary', { textContent: 'Messwerte' }),
      el('table', {}, el('tbody', {}, ...rows.filter(r => r[1] != null && isFinite(r[1])).map(r => el('tr', {}, el('td', { textContent: r[0] }), el('td', { className: 'n', textContent: de(r[1], r[3] || 0) + r[2] }))))),
      el('p', { className: 'small', textContent: `Messqualität ${t.q}, ${Math.round(t.fps)} Bilder pro Sekunde. ${t.warn.join(' ')}` })),
    el('div', { className: 'row' }, S.personen.length > 1 ? el('label', {}, 'Geworfen von ', wer) : null,
      Lernen.kennt(t.id) ? el('button', { textContent: 'War kein Wurf', title: 'Entfernt den Eintrag. Das Programm lernt daraus und sortiert ähnliche Bewegungen später aus.', on: () => keinWurfVonHand(t) }) : null,
      el('button', { textContent: 'Wurf löschen', title: 'Entfernt den Eintrag, ohne daraus zu lernen.', on: () => entferne(t) }))].filter(Boolean));
}
function entferne(t) { loeschen([t]); const l = sess(); l.length ? select(l[l.length - 1].id) : (S.sel = null, setMode('live'), clipModes(false), renderResult(), renderThrows(), renderHit()); }
/* Fehlwurf: entfernen und merken. Solange die Bilder da sind, lässt sich das 20 Sekunden lang zurücknehmen. */
function keinWurfVonHand(t) {
  const c = S.clips.get(t.id); entferne(t); Lernen.kein(t.id); if (!c) return;
  nichtGezaehlt({ nein: 'hand', id: t.id, wer: t.p, arm: t.arm, g: Object.assign([...c.roh.sf], { vor: [] }), trigger: c.trigger, shot: c.board ? { blob: c.board } : null });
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
    const n = pending(); if (n) select(n.id); else { renderHit(); renderThrows(); }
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

function neueSerie() { dochWeg(); standort.leere(); S.session = Date.now(); S.sel = null; S.clips.clear(); spuren.clear(); runde.leere(); boegen.leere(); clipModes(false); setMode('live'); renderAll(); }
$('#vollBtn').onclick = () => exportCsv();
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
      el('p', { className: 'small', textContent: camEffect(c) }), cam && cam.on ? el('p', { className: 'small', textContent: `Läuft mit ${Math.round(cam.fps)} Bildern pro Sekunde.` }) : c.err ? el('p', { className: 'tag a', textContent: c.err }) : null, self.Raumabgleich?.status(c) ? el('p', { className: 'small', textContent: Raumabgleich.status(c) }) : null);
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
const MODES = [['an', 'Kurze Ansagen'], ['ton', 'Nur ein Ton je Wurf'], ['aus', 'Stumm']];
function beep() { if (S.voice.mode === 'aus') return; const a = beep.a ||= new AudioContext(), o = a.createOscillator(), v = a.createGain(); o.frequency.value = 880; v.gain.setValueAtTime(0.12, a.currentTime); v.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.15); o.connect(v).connect(a.destination); o.start(); o.stop(a.currentTime + 0.16); }
const voices = () => speechSynthesis.getVoices().filter(v => /^de/i.test(v.lang));
function speak(text) {
  const u = new SpeechSynthesisUtterance(text), l = voices(), v = l.find(x => x.name === S.voice.name) || l.find(x => x.localService) || l[0];
  u.lang = 'de-DE'; if (v) u.voice = v; u.rate = S.voice.rate; speechSynthesis.cancel(); speechSynthesis.speak(u);
}
/* Nach dem Wurf keine Tipps: nur Nummer und Treffer im Bild, gesprochen nur die Auswahl einer Person */
function announce(th) {
  S.big = `Wurf ${sess().indexOf(th) + 1}` + (th.hit ? `: ${field(th.hit.x, th.hit.y)}` : ''); S.bigT = performance.now();
}
function openSettings() {
  const d = $('#setDlg'), l = voices();
  $('#vMode').replaceChildren(...MODES.map(([v, t]) => el('option', { value: v, textContent: t }))); $('#vMode').value = S.voice.mode;
  $('#vName').replaceChildren(el('option', { value: '', textContent: 'Automatisch' }), ...l.map(v => el('option', { value: v.name, textContent: v.name }))); $('#vName').value = S.voice.name;
  $('#vRate').value = S.voice.rate; $('#verlaufDauer').value = jeWurf(); $('#wdhAn').checked = wiederholungAn(); wdhZeigen(); for (const x of document.querySelectorAll('[data-wann]')) x.checked = wann()[x.dataset.wann]; $('#vNone').hidden = !!l.length; $('#rechnet').textContent = live ? `Erkennung rechnet auf: ${live.ort || 'wird geladen'}, ${live.model === 'heavy' ? 'genaues' : 'schnelles'} Modell. ` + (live.dauer ? `Laufend ${Math.round(live.dauer)} ms je Bild. ` : '') + (S.dauer ? `Der letzte Wurf war nach ${de(S.dauer / 1000, 1)} Sekunden ausgewertet.` : '') : 'Starte die Kameras, dann steht hier, womit die Erkennung rechnet.'; d.showModal();
}
speechSynthesis.getVoices(); // stößt das Laden der Windows-Stimmen an
$('#setBtn').onclick = openSettings;
for (const [id, k, f] of [['#vMode', 'mode', String], ['#vName', 'name', String], ['#vRate', 'rate', Number]]) $(id).onchange = e => { S.voice[k] = f(e.target.value); store.set('voice', S.voice); };
const wdhZeigen = () => { $('#wdhWann').disabled = $('#verlaufDauer').disabled = !wiederholungAn(); };
$('#wdhAn').onchange = e => { store.set('wiederholung', e.target.checked); wdhZeigen(); if (!e.target.checked) verlauf.stop(); };
$('#verlaufDauer').onchange = e => { store.set('wann', wann()); store.set('verlauf', +e.target.value); };
for (const x of document.querySelectorAll('[data-wann]')) x.onchange = () => store.set('wann', { ...wann(), [x.dataset.wann]: x.checked });
$('#vTest').onclick = () => speak('Kamera bereit. Du kannst werfen.');

/* ---------- Rahmen ---------- */
function say(x) { const s = $('#status'); if (s.textContent !== x) s.textContent = x; }
function progress(txt, p) { $('#prog').hidden = !txt || (S.running && verlauf.an); if (txt) { $('#prog .pt').textContent = txt; $('#prog i').style.width = 100 * p + '%'; $('#cancel').hidden = S.running; } }
function renderAll() { renderResult(); renderThrows(); renderHit(); if (typeof Entwicklung !== "undefined") Entwicklung.zeichne(); if (typeof Tagesanalyse !== "undefined") Tagesanalyse.zeichne(); }
async function ansicht(v) {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.view === (v === 'training' ? 'tag' : v))); document.querySelectorAll('.view').forEach(x => { x.hidden = x.id !== 'v-' + v; });
  document.dispatchEvent(new CustomEvent('ansicht', { detail: v }));
  if (v === 'treffer') { await listDevices().catch(() => {}); renderTreffer(); } if (v === 'kameras') { await listDevices(); renderCams(); }
}
document.querySelector('nav').onclick = e => { const v = e.target.dataset.view; if (v) ansicht(v); };
$('#camBtn').onclick = () => S.running ? stopCams() : (cancelled = false, startCams());
const boot = (async () => {
  R = await (await fetch('wurfregeln.json')).json();
  POS = await (await fetch('kamerapositionen.json')).json();
  S.cams = S.cams.filter(c => c.pos === 'eigene' ? objekt(c.own) : posOf(c.pos)); if (!S.cams.length) S.cams = [{ id: 'k1', dev: '', pos: 'seite_wurfarm' }]; buildBoard(); await listDevices(); renderCams();
  navigator.mediaDevices.ondevicechange = async () => { await listDevices(); renderCams(); };
  $('#nicht').append(...R.nicht_messbar.map(x => el('li', {}, el('b', { textContent: x.thema + ': ' }), x.grund.replace(/ ?\(Q[^)]*\)/g, ''))));
  $('#quellen').append(...Object.values(R.quellen).filter(q => q.url).map(q => el('li', {}, el('a', { href: q.url, target: '_blank', textContent: q.text }), ' ' + q.aussage)));
  renderPerson(); renderAll();
  if (store.get('geladen', false)) requestIdleCallback(() => poses().catch(() => {}), { timeout: 1500 }); // Erkennung schon vorbereiten, dann startet die Kamera sofort
  if (S.erststart) bearbeiten(ich(), true);
})();
if (IM_BROWSER && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) say('Bitte öffne die Seite in Microsoft Edge oder Google Chrome.');
window.__selfTest = async (b64, camTest) => {
  await boot; document.querySelectorAll('dialog[open]').forEach(d => d.close()); const t0 = performance.now(), dev = await poses(), blob = await (await fetch('data:video/mp4;base64,' + b64)).blob(), v = await openVideo(blob);
  const { hits, res } = await analyzeVideo(v, 1); progress(null);
  if (res.length) { select(res[0].id, true); jump('back'); await sleep(600); }
  let kamera = null; if (navigator.mediaDevices && camTest) { await startCams(); await sleep(4000); kamera = { laeuft: S.running, fps: side.fps, status: $('#status').textContent, geraete: devices.length }; stopCams(); setMode('replay'); await sleep(300); }
  return { kamera, stimmen: voices().map(v => v.name), modell: fein.modell, rechnung: dev, fps: v.fileFps, dauer: v.duration, erkannt: hits, sekunden: (performance.now() - t0) / 1000, wuerfe: res.map(t => ({ q: t.q, warn: t.warn, fps: t.fps, phasen: S.clips.get(t.id)?.r.t, m: t.m })) };
};
