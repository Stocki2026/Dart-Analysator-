/* Mitschnitt: speichert das Bild der Seitenkamera während des Trainings im Hintergrund, nur auf diesem Gerät.
   Der Browser packt das Video selbst (H.264, wenn möglich auf der Grafikkarte), die Erkennung bekommt davon nichts mit.
   Gespeichert wird in IndexedDB statt in Dateien, weil das auch per Doppelklick (file://) geht. Abschnitte von etwa 5 Minuten,
   alle 5 Sekunden gesichert: Stürzt der Rechner ab, fehlen nur die letzten Sekunden. */
'use strict';
const Mitschnitt = {
  z: { an: true, grenze: 5, gesehen: false, ...store.get('mitschnitt', {}) }, // grenze in GB
  TAKT: 5000, ABSCHNITT: 5 * 60e3, VORLAUF: 4000,
  strom: null, teil: null, rec: null, uhr: null, lauf: 0, stufe: 'voll', fehler: '', kette: Promise.resolve(), teile: [], offen: null, spieler: null,
  merke() { store.set('mitschnitt', this.z); },

  /* ---------- Speicher ---------- */
  db() {
    return this.dbv ||= new Promise((a, b) => {
      const r = indexedDB.open('dartwurf-mitschnitt', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('teile', { keyPath: 'id' }); r.result.createObjectStore('stuecke', { keyPath: ['teil', 'nr'] }); };
      r.onsuccess = () => a(r.result); r.onerror = () => b(r.error);
    });
  },
  async tx(art, f) {
    const t = (await this.db()).transaction(['teile', 'stuecke'], art), r = f(t.objectStore('teile'), t.objectStore('stuecke'));
    return new Promise((a, b) => { t.oncomplete = () => a(r && r.result); t.onabort = t.onerror = () => b(t.error || new Error('Speichern abgebrochen')); });
  },
  bereich: id => IDBKeyRange.bound([id, 0], [id, Infinity]),
  /* Alle Zugriffe nacheinander, damit ein gelöschter Abschnitt nicht durch ein spätes Stück wieder auftaucht */
  reihe(f) { const p = this.kette.then(f); this.kette = p.catch(() => {}); return p; },
  weg(l) { return this.tx('readwrite', (t, s) => { for (const x of l) { t.delete(x.id); s.delete(this.bereich(x.id)); } }).then(() => { const w = new Set(l.map(x => x.id)); this.teile = this.teile.filter(x => !w.has(x.id)); }); },
  belegt() { return this.teile.reduce((s, x) => s + x.bytes, 0); },
  /* Älteste fertige Abschnitte löschen, bis der Platz reicht. Liefert, ob etwas gelöscht wurde. */
  async aufraeumen(ziel) {
    const l = []; let n = this.belegt();
    for (const x of [...this.teile].sort((a, b) => a.start - b.start)) { if (n <= ziel) break; if (x !== this.teil && x.id !== this.offen) { l.push(x); n -= x.bytes; } }
    if (l.length) await this.weg(l); return l.length > 0;
  },
  async sichern(teil, blob) {
    if (teil.weg || !blob.size) return;
    const neu = { ...teil, ende: Date.now(), bytes: teil.bytes + blob.size, stuecke: teil.stuecke + 1 };
    const schreibe = () => this.tx('readwrite', (t, s) => { s.put({ teil: teil.id, nr: teil.stuecke, blob }); t.put(neu); });
    try { await schreibe(); }
    catch (e) { if (e.name !== 'QuotaExceededError' || !await this.aufraeumen(this.belegt() * 0.8)) throw e; await schreibe(); } // Platte voll: Ältestes weg, einmal neu versuchen
    Object.assign(teil, neu); if (!this.teile.includes(teil)) this.teile.push(teil);
    await this.aufraeumen(this.z.grenze * 1e9);
  },
  async film(teil) { const l = await this.tx('readonly', (t, s) => s.getAll(this.bereich(teil.id))); return new Blob(l.map(x => x.blob), { type: teil.typ }); },

  /* ---------- Aufnahme ---------- */
  async start() {
    this.stopp(); if (!this.z.an || !S.running || !side.stream) return this.zeige();
    const lauf = ++this.lauf; this.stufe = 'voll'; this.fehler = ''; this.traege = 0; this.zeige();
    try {
      // Eigener Abzweig der Kamera. Ohne Grafikkarten-Encoder kleiner und mit weniger Bildern, damit der Prozessor frei bleibt.
      if (!await this.hardware()) this.stufe = 'klein';
      await sleep(this.VORLAUF); if (lauf !== this.lauf) return; // so lange zeigt sich, wie schnell die Erkennung allein läuft
      this.ruhe = live.dauer; await this.abzweig(lauf); if (lauf === this.lauf) this.neu();
    } catch (e) { if (lauf === this.lauf) this.stoerung(e); }
  },
  async hardware() { try { return (await VideoEncoder.isConfigSupported({ codec: 'avc1.4D0020', width: 1280, height: 720, framerate: 60, bitrate: 3e6, hardwareAcceleration: 'prefer-hardware' })).supported; } catch { return false; } },
  async abzweig(lauf) {
    const spur = side.track.clone();
    if (this.stufe === 'klein') await spur.applyConstraints({ width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { max: 30 } }).catch(() => {});
    if (lauf !== this.lauf) return spur.stop();
    this.strom?.getTracks().forEach(t => t.stop()); this.strom = new MediaStream([spur]);
  },
  neu() {
    const typ = ['video/mp4;codecs=avc1.4D0020', 'video/webm;codecs=h264', 'video/webm;codecs=vp8'].find(t => MediaRecorder.isTypeSupported(t)); if (!typ) throw new Error('Dieser Browser kann kein Video aufnehmen.');
    const teil = { id: crypto.randomUUID(), session: S.session, start: Date.now(), ende: Date.now(), bytes: 0, stuecke: 0, typ: typ.split(';')[0] };
    const rec = new MediaRecorder(this.strom, { mimeType: typ, videoBitsPerSecond: this.stufe === 'voll' ? 3e6 : 1e6, videoKeyFrameIntervalDuration: 2000 });
    rec.onstart = () => { teil.start = Date.now(); };
    rec.ondataavailable = e => { this.reihe(() => this.sichern(teil, e.data)).catch(x => { if (this.teil === teil) this.stoerung(x); }); if (this.rec === rec) this.takt(teil); };
    rec.onerror = e => { if (this.rec === rec) this.stoerung(e.error || new Error('Aufnahme gestört')); };
    this.teil = teil; this.rec = rec; rec.start(this.TAKT); clearInterval(this.uhr); this.uhr = setInterval(() => this.zeige(), 1000); this.zeige();
  },
  ende() { const r = this.rec; this.rec = null; this.teil = null; if (r && r.state !== 'inactive') r.stop(); },
  takt(teil) {
    // Wird die Erkennung mit Mitschnitt deutlich langsamer, geht die Aufnahme auf kleines Bild zurück
    if (this.stufe === 'voll' && this.ruhe && !S.jobs) { this.traege = live.dauer > this.ruhe * 1.4 && live.dauer > this.ruhe + 6 ? this.traege + 1 : 0; if (this.traege >= 3) { this.stufe = 'klein'; const l = this.lauf; this.abzweig(l).then(() => { if (l === this.lauf && this.strom) { this.ende(); this.neu(); } }).catch(e => this.stoerung(e)); return; } }
    // Neuer Abschnitt möglichst nicht mitten im Wurf
    const alt = Date.now() - teil.start; if (alt > this.ABSCHNITT && (!S.jobs || alt > this.ABSCHNITT * 1.4)) try { this.ende(); this.neu(); } catch (e) { this.stoerung(e); }
  },
  stopp() { this.lauf++; this.ende(); clearInterval(this.uhr); this.uhr = null; this.strom?.getTracks().forEach(t => t.stop()); this.strom = null; this.zeige(); },
  stoerung(e) { this.stopp(); this.fehler = e.name === 'QuotaExceededError' ? 'Der Speicherplatz auf dem Laptop reicht nicht.' : e.message || String(e); console.warn('Mitschnitt:', e); this.zeige(); this.seite(); },
  schalte(an) { this.z.an = an; this.merke(); an ? this.start() : this.stopp(); this.fertig(); },
  fertig() { this.reihe(() => {}).then(() => this.seite()); },

  /* ---------- Anzeige ---------- */
  zeige() {
    const b = $('#mitBtn'), t = this.rec && this.teil, s = t ? Math.floor((Date.now() - (this.teile.filter(x => x.session === t.session).reduce((a, x) => Math.min(a, x.start), t.start))) / 1000) : 0;
    b.classList.toggle('rec', !!t); b.classList.toggle('rot', !!this.fehler);
    b.textContent = this.fehler ? 'Mitschnitt gestört' : t ? `Mitschnitt läuft ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : this.z.an ? 'Mitschnitte' : 'Mitschnitt aus';
    $('#mitHinweis').hidden = this.z.gesehen || !t;
  },
  groesse: b => b >= 1e9 ? de(b / 1e9, 1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB',
  zeit: t => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
  wuerfe: t => S.throws.filter(w => w.src === 'live' && w.time >= t.start && w.time <= t.ende),
  zu() { const v = this.spieler; this.spieler = null; this.offen = null; if (v) { v.pause(); URL.revokeObjectURL(v.src); v.remove(); } },
  async spiele(teil, ab = 0) {
    this.zu(); this.offen = teil.id;
    const blob = await this.reihe(() => this.film(teil)).catch(e => { this.fehler = e.message; return null; });
    if (this.offen !== teil.id) return; if (!blob || !blob.size) { this.offen = null; return this.seite(); }
    const v = this.spieler = el('video', { controls: true, muted: true, playsInline: true }); v.src = URL.createObjectURL(blob);
    v.onloadedmetadata = () => { v.currentTime = Math.max(0, ab); v.play().catch(() => {}); };
    v.onended = () => { const l = this.teile.filter(x => x.session === teil.session).sort((a, b) => a.start - b.start), n = l[l.findIndex(x => x.id === teil.id) + 1]; if (n) this.spiele(n); };
    this.seite(); $('#mitSpieler')?.scrollIntoView({ block: 'nearest' });
  },
  async speichere(teil) {
    const blob = await this.reihe(() => this.film(teil)), url = URL.createObjectURL(blob), d = new Date(teil.start), z = n => String(n).padStart(2, '0');
    el('a', { href: url, download: `Dart-Mitschnitt ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}.${teil.typ.endsWith('mp4') ? 'mp4' : 'webm'}` }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  async loesche(l, text) {
    const d = $('#mitDlg'); $('#mitDlgText').textContent = text; d.returnValue = 'no'; d.showModal(); if (await schliesst(d) !== 'ok') return;
    const jetzt = this.rec && l.includes(this.teil); l.forEach(x => { x.weg = true; }); if (l.some(x => x.id === this.offen)) this.zu();
    if (jetzt) { this.ende(); this.neu(); }
    await this.reihe(() => this.weg(l)).catch(e => { this.fehler = e.message; }); this.zeige(); this.seite();
  },
  seite() {
    const box = $('#mitschnitt'); if ($('#v-mitschnitt').hidden) return;
    const an = el('input', { type: 'checkbox', checked: this.z.an }); an.onchange = () => this.schalte(an.checked);
    const gr = el('select', { id: 'mitGrenze' }, ...[2, 5, 10, 20, 50].map(n => el('option', { value: n, textContent: `${n} GB, etwa ${Math.round(n / 1.35)} Stunden` }))); gr.value = this.z.grenze;
    gr.onchange = () => { this.z.grenze = +gr.value; this.merke(); this.reihe(() => this.aufraeumen(this.z.grenze * 1e9)).then(() => this.seite(), e => this.stoerung(e)); };
    const s = new Map(); for (const t of [...this.teile].sort((a, b) => b.start - a.start)) { if (!s.has(t.session)) s.set(t.session, []); s.get(t.session).unshift(t); }
    const offen = this.teile.find(t => t.id === this.offen);
    box.replaceChildren(...[el('h2', { textContent: 'Mitschnitt' }),
      el('p', { textContent: 'Während die Kameras laufen, nimmt das Programm das Bild der Seitenkamera ohne Ton auf. Alles bleibt auf diesem Laptop.' }),
      this.fehler ? el('p', { className: 'note', textContent: `Der Mitschnitt ist gestört: ${this.fehler} Deine Würfe werden trotzdem erkannt. ` }, this.z.an && S.running ? el('button', { textContent: 'Neu starten', on: () => { this.start().then(() => this.seite()); } }) : null) : null,
      el('p', {}, el('label', { className: 'chk' }, an, 'Training mitschneiden')),
      el('p', {}, el('label', {}, 'Höchstens belegen ', gr), el('span', { className: 'small', textContent: ` Belegt sind ${this.teile.length ? this.groesse(this.belegt()) : '0 MB'}. Ist die Grenze erreicht, werden die ältesten Aufnahmen gelöscht.` })),
      offen ? el('div', { id: 'mitSpieler' }, this.spieler, el('div', { className: 'phases' }, ...this.wuerfe(offen).map(w => el('button', { textContent: `Wurf ${new Date(w.time).toLocaleTimeString('de-DE')}${w.p && S.personen.length > 1 ? ' ' + (person(w.p)?.name || '') : ''}`, on: () => { this.spieler.currentTime = Math.max(0, (w.time - offen.start) / 1000 - 2); this.spieler.play().catch(() => {}); } }))),
        el('div', { className: 'row' }, el('button', { textContent: 'Als Videodatei speichern', on: () => this.speichere(offen) }), el('button', { textContent: 'Schließen', on: () => { this.zu(); this.seite(); } }))) : null,
      ...[...s.values()].map(l => {
        const n = l.reduce((a, t) => a + this.wuerfe(t).length, 0), tag = new Date(l[0].start).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }), von = `${tag}, ${this.zeit(l[0].start)} bis ${this.zeit(l.at(-1).ende)} Uhr`;
        return el('section', { className: 'karte' }, el('div', { className: 'top' }, el('h3', { textContent: von }), el('button', { textContent: 'Löschen', on: () => this.loesche(l, `Mitschnitt vom ${von} löschen? Deine Messwerte bleiben erhalten.`) })),
          el('p', { className: 'small', textContent: `${n} ${n === 1 ? 'Wurf' : 'Würfe'}, ${this.groesse(l.reduce((a, t) => a + t.bytes, 0))}` }),
          el('div', { className: 'phases' }, ...l.map(t => el('button', { className: t.id === this.offen ? 'on' : '', textContent: `Ab ${this.zeit(t.start)}`, on: () => this.spiele(t) }))));
      }),
      this.teile.length ? el('p', {}, el('button', { textContent: 'Alle Mitschnitte löschen', on: () => this.loesche([...this.teile], 'Wirklich alle Mitschnitte löschen? Deine Messwerte bleiben erhalten.') })) : el('p', { className: 'small', textContent: 'Noch nichts aufgenommen.' }),
      el('p', { className: 'small', textContent: 'Auf dem Mitschnitt sind alle zu sehen, die durchs Bild laufen. Sag ihnen vorher Bescheid. Löschst du eine Person im Programm, bleiben Mitschnitte mit ihr erhalten, bis du sie hier löschst.' })].filter(Boolean));
  }
};
$('#mitBtn').onclick = () => ansicht('mitschnitt');
$('#mitOk').onclick = () => { Mitschnitt.z.gesehen = true; Mitschnitt.merke(); Mitschnitt.zeige(); };
$('#mitNein').onclick = () => { Mitschnitt.z.gesehen = true; Mitschnitt.schalte(false); };
document.addEventListener('kamera', () => { if (S.running) Mitschnitt.start(); else { Mitschnitt.stopp(); Mitschnitt.fertig(); } });
document.addEventListener('ansicht', e => { if (e.detail === 'mitschnitt') Mitschnitt.fertig(); else Mitschnitt.zu(); });
Mitschnitt.zeige();
Mitschnitt.reihe(async () => { Mitschnitt.teile = await Mitschnitt.tx('readonly', t => t.getAll()); await Mitschnitt.aufraeumen(Mitschnitt.z.grenze * 1e9); navigator.storage?.persist?.().catch(() => {}); }).catch(e => Mitschnitt.stoerung(e));
