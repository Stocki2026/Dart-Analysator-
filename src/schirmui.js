/* Trefferquelle "Scolia-Bildschirm": eine Kamera filmt den Bildschirm, wahlweise gibt die Person das Fenster frei.
   Ausgewertet wird nur das sichtbare Bild, auf diesem Gerät und erst nach dem Start durch die Person. Anfragen an Scolia gibt es nicht. */
'use strict';
const Schirm = {
  z: store.get('schirm', { art: 'kamera', dev: '', ok: false }), c: { id: 'schirm', dev: '' }, cam: null, uhr: null, stand: ['a', ''], letzter: null, rechnet: false, frisch: true, lauf: 0,
  kannFreigeben: IM_BROWSER && !!navigator.mediaDevices?.getDisplayMedia,
  merke() { store.set('schirm', this.z); this.c.dev = this.z.art === 'freigabe' ? 'freigabe' : this.z.dev; },
  melde(cls, x) { this.stand = [cls, x]; this.zeige(); },
  zeige() { const p = $('#schirmStand'); if (!p) return; p.className = 'tag ' + this.stand[0]; p.textContent = this.stand[1] + (this.letzter ? ` Letzter Treffer: ${this.letzter}.` : ''); },
  async start() {
    const lauf = ++this.lauf; this.merke(); let strom = null;
    try {
      if (!this.z.ok) throw new Error('Bestätige zuerst den Hinweis zu Scolia.');
      if (this.z.art === 'freigabe') strom = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 10 }, audio: false });
      else if (!this.z.dev) throw new Error('Wähl zuerst die Kamera, die auf den Bildschirm zeigt.');
      else if (S.cams.some(c => c.dev === this.z.dev)) throw new Error('Diese Kamera ist unter „Kameras“ schon einer anderen Position zugeordnet. Nimm eine andere.');
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; const cam = new Cam(v, 1280, 15, 1000); await cam.start(this.z.dev, strom);
      if (lauf !== this.lauf) return cam.stop();
      this.cam = cam; cam.onend = () => { if (this.cam === cam) { this.stopp(); this.melde('r', 'Das Bild ist weg. Starte das Mitlesen neu.'); renderTreffer(); } };
      this.letzter = null; this.stand = ['a', 'Bild wird geprüft.']; this.geprueft = false; this.neu(); this.uhr = setInterval(() => this.bild(), 200);
    } catch (e) { strom?.getTracks().forEach(t => t.stop()); this.stand = ['r', this.z.art === 'freigabe' && e.name === 'NotAllowedError' ? 'Es wurde kein Fenster freigegeben.' : camError(e)]; }
    renderTreffer(); if (this.cam && T.lagen.schirm?.dev !== this.c.dev) setupStart();
  },
  stopp() { this.lauf++; clearInterval(this.uhr); this.uhr = null; this.cam?.stop(); this.cam = null; this.stand = ['a', '']; },
  neu() { this.frisch = true; this.schief = false; this.t0 = performance.now(); },
  async bild() {
    const cam = this.cam, f = cam?.ring.at(-1); if (!f || this.rechnet || T.setup) return; // beim Einrichten Pause
    const lauf = this.lauf, l = lageVon(this.c, f.bmp); if (!l) return this.melde('a', 'Richte jetzt die Scheibe im Bild ein.');
    if (performance.now() - this.t0 < 1200) return; // Kamera regelt am Anfang noch die Helligkeit
    this.rechnet = true;
    try {
      if (!this.geprueft) { this.geprueft = true; if (l.guete > 0.72) { const b = await kopie(f.bmp), n = await rechner.ruf({ cmd: 'verfeinern', bild: b, lage: l, fenster: [9, 6, 4, 3] }, [b]); if (lauf !== this.lauf) return; if (n && n.guete > 0.72) merkeLage(this.c, n); else this.schief = true; } return; }
      const b = await kopie(f.bmp), neu = this.frisch, t = performance.now(); this.frisch = false;
      const e = await rechner.ruf({ cmd: 'ablesen', bild: b, lage: l, t, neu }, [b]);
      if (lauf !== this.lauf || this.frisch) return;
      if (e?.neu) { for (const h of e.neu) { if (S.running) zu.ein({ ...h, quelle: 'schirm' }, e.seit); this.letzter = field(h.x, h.y); } }
      if (e?.fremd) this.melde('r', 'Die Scheibe ist gerade nicht wie beim Einrichten zu sehen. Ist die Kamera verrückt, richte sie neu ein.');
      else this.melde(this.schief ? 'a' : 'g', this.schief ? 'Mitlesen läuft, aber das Bild passt nicht genau zur Einrichtung. Richte die Scheibe besser neu ein.' : 'Mitlesen läuft.');
    } catch (e) { this.melde('r', 'Mitlesen gestört: ' + e.message); }
    finally { this.rechnet = false; }
  },
  felder() {
    const an = !!this.cam, art = (id, n) => { const i = el('input', { type: 'radio', name: 'schirmArt', value: id, checked: this.z.art === id, disabled: an }); i.onchange = () => { this.z.art = id; this.merke(); renderTreffer(); }; return el('label', {}, i, ' ' + n + ' '); };
    const wahl = el('select', { id: 'schirmDev', disabled: an }, el('option', { value: '', textContent: 'Kamera wählen' }), ...devices.map((d, i) => el('option', { value: d.deviceId, textContent: d.label || `Kamera ${i + 1}` }))); wahl.value = this.z.dev; wahl.onchange = () => { this.z.dev = wahl.value; this.merke(); };
    const ok = el('input', { type: 'checkbox', id: 'schirmOk', checked: this.z.ok, disabled: an }); ok.onchange = () => { this.z.ok = ok.checked; this.merke(); };
    return [el('h2', { textContent: 'Scolia-Bildschirm mitlesen' }),
      el('p', { textContent: 'Stell die Kamera fest vor den Bildschirm, möglichst gerade und ohne Lampe im Spiegelbild. Die Scheibe auf dem Bildschirm soll das Kamerabild gut füllen. Dieses Programm muss dabei sichtbar bleiben, zum Beispiel neben dem Scolia-Fenster.' }),
      this.kannFreigeben ? el('p', {}, art('kamera', 'Kamera auf den Bildschirm'), art('freigabe', 'Fenster ohne Kamera freigeben')) : '',
      this.z.art === 'kamera' ? el('div', { className: 'row' }, wahl, devices.some(d => d.label) ? null : el('button', { textContent: 'Kameras anzeigen', on: async () => { try { const s = await navigator.mediaDevices.getUserMedia({ video: true }); s.getTracks().forEach(t => t.stop()); await listDevices(); } catch (e) { this.stand = ['r', camError(e)]; } renderTreffer(); } })) : '',
      el('p', {}, el('label', {}, ok, ' Ich weiß: Scolia verbietet in seinen Nutzungsbedingungen (Abschnitt 7.1) das automatische Auslesen und kann mein Konto einschränken.')),
      el('div', { className: 'row' }, el('button', { className: an ? '' : 'primary', textContent: an ? 'Mitlesen stoppen' : 'Mitlesen starten', on: () => { if (an) { this.stopp(); T.setup?.bmp?.close(); T.setup = null; renderTreffer(); } else this.start(); } })),
      el('p', { id: 'schirmStand' }),
      ...(an ? [el('h2', { textContent: 'Scheibe im Bild einrichten' }), el('p', { textContent: 'Nimm ein Bild auf, solange keine Treffer angezeigt werden. Das gezeichnete Gitter muss genau auf der Scheibe liegen, die 20 an der richtigen Stelle. Findet das Programm die Scheibe nicht, klickst du vier Punkte an.' }), ...einrichten(this.c)] : []),
      el('p', { className: 'small', textContent: 'Das Programm wertet nur das sichtbare Bild auf diesem Gerät aus. Es fragt nichts bei Scolia ab und sieht weder Anmeldung noch Passwort. Es erkennt Punkte und aufleuchtende Felder auf der Scheibe, aber keinen reinen Text wie „T20“.' })];
  }
};
Schirm.merke();
