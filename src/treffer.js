/* Treffer aus beliebiger Quelle dem richtigen Wurf zuordnen, dazu die Anbindung an Scolia. Ohne Oberfläche, in Node testbar.
   Ein Treffer ist {x, y, quelle, sicher} in mm ab Scheibenmitte (y nach oben) oder {daneben: true, quelle}. */
(function (root) {
  'use strict';
  const NUM = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const mittel = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

  /* Wurf und Treffer melden sich unabhängig und in beliebiger Reihenfolge. Die Laufzeit der Quelle (Flug, Erkennung, Internet)
     wird aus den letzten Paaren gelernt, damit ein verpasster Wurf nicht alle folgenden Treffer verschiebt. */
  class Zuordnung {
    constructor(melde, { min = 0, max = 1800, typisch = 450 } = {}) { this.melde = melde; this.opt = { min, max, typisch }; this.reset(); }
    reset() { this.wuerfe = []; this.treffer = []; this.zeiten = []; this.ohneWurf = 0; }
    get typisch() { return this.zeiten.length >= 3 ? mittel(this.zeiten) : this.opt.typisch; }
    wurf(id, t) { this.wuerfe.push({ id, t }); this.wuerfe = this.wuerfe.slice(-20); this.paare(); }
    weg(id) { this.wuerfe = this.wuerfe.filter(w => w.id !== id); }
    ein(treffer, t) { this.treffer.push({ treffer, t }); this.paare(); }
    paare() {
      for (const h of [...this.treffer]) {
        const k = this.wuerfe.filter(w => h.t - w.t >= this.opt.min && h.t - w.t <= this.opt.max).sort((a, b) => Math.abs(h.t - a.t - this.typisch) - Math.abs(h.t - b.t - this.typisch))[0];
        if (!k) continue;
        this.treffer = this.treffer.filter(x => x !== h); this.wuerfe = this.wuerfe.filter(w => w !== k);
        this.zeiten = [...this.zeiten, h.t - k.t].slice(-9); this.melde(k.id, h.treffer);
      }
      // Ein Treffer darf kurz auf seinen Wurf warten: Die Wurferkennung kann auf langsamen Rechnern später fertig sein
      const neu = Math.max(0, ...this.wuerfe.map(w => w.t), ...this.treffer.map(h => h.t)), alt = this.treffer.filter(h => neu - h.t > 3000);
      if (alt.length) { this.ohneWurf += alt.length; this.treffer = this.treffer.filter(h => !alt.includes(h)); }
    }
  }

  /* ---------- Scolia (offizielle Schnittstelle "External API", Zugang vergibt Scolia) ---------- */
  const FELD = /^(?:([SsDT])(20|1\d|[1-9])|25|Bull|None)$/;
  function feldOk(sektor, x, y) {
    const m = FELD.exec(sektor || ''); if (!m) return null; const r = Math.hypot(x, y);
    if (sektor === 'Bull') return r < 9; if (sektor === '25') return r > 4 && r < 19; if (sektor === 'None') return null;
    const soll = NUM.indexOf(+m[2]) * 18, d = Math.abs(((Math.atan2(x, y) * 180 / Math.PI - soll) % 360 + 540) % 360 - 180);
    return d < 9 + 180 * 3 / (Math.PI * Math.max(r, 10)); // 3 mm Spielraum am Draht
  }
  const feldMitte = s => {
    const m = FELD.exec(s || ''); if (!m || s === 'None') return null; if (s === 'Bull') return [0, 0]; if (s === '25') return [0, 11];
    const r = { D: 166, T: 103, S: 134, s: 57 }[m[1]], a = NUM.indexOf(+m[2]) * 18 * Math.PI / 180; return [r * Math.sin(a), r * Math.cos(a)];
  };
  /* THROW_DETECTED in einen Treffer übersetzen. Passt die Lage nicht zum gemeldeten Feld, gilt das Feld und der Treffer ist nur ungefähr. */
  function ausScolia(p) {
    if (!p || p.bounceout) return { daneben: true, quelle: 'scolia', grund: 'Abpraller' };
    const c = Array.isArray(p.coordinates) && p.coordinates.length >= 2 ? p.coordinates.slice(0, 2).map(Number) : null, s = p.sector;
    const gut = c && c.every(v => Number.isFinite(v) && Math.abs(v) <= 260);
    if (gut && feldOk(s, c[0], c[1]) !== false) return s === 'None' && Math.hypot(...c) < 1 ? { daneben: true, quelle: 'scolia', grund: 'Nicht erkannt' } : { x: c[0], y: c[1], quelle: 'scolia', sicher: true };
    const m = feldMitte(s); return m ? { x: m[0], y: m[1], quelle: 'scolia', sicher: false } : { daneben: true, quelle: 'scolia', grund: 'Nicht erkannt' };
  }
  const ENDE = { 4100: 'Scolia kennt diese Seriennummer nicht.', 4101: 'Der Automat ist schon mit einem anderen Programm verbunden. Schließ es und verbinde neu.', 4102: 'Scolia lehnt den Zugangsschlüssel ab.', 4103: 'Scolia hat diesen Zugang gesperrt. Frag bitte bei Scolia nach.', 4104: 'Ein anderes Programm hat die Verbindung übernommen.' };
  const STAND = { Offline: ['a', 'Der Automat ist ausgeschaltet oder nicht im Internet.'], Updating: ['a', 'Der Automat aktualisiert sich gerade.'], Initializing: ['a', 'Der Automat startet.'], Calibrating: ['a', 'Der Automat richtet sich ein. Bitte keine Darts in der Scheibe lassen.'], Error: ['r', 'Der Automat meldet einen Fehler.'] };
  /* Empfängt nur. Es werden keine Würfe, Bilder oder Messwerte gesendet und keine Einstellungen am Automaten geändert,
     damit das laufende Spiel auf der Scolia-Seite unberührt bleibt. */
  class Scolia {
    constructor({ treffer, stand, WS = root.WebSocket, warte = (f, ms) => setTimeout(f, ms) }) { Object.assign(this, { treffer, stand, WS, warte }); this.an = false; this.lauf = 0; }
    verbinde(serie, schluessel) { this.trenne(); this.an = true; this.versuch = 0; this.auf(serie, schluessel, ++this.lauf); }
    auf(serie, schluessel, lauf) {
      if (!this.an || lauf !== this.lauf) return;
      this.stand('a', 'Verbindung zu Scolia wird aufgebaut …'); let ws;
      try { ws = this.ws = new this.WS('wss://game.scoliadarts.com/api/v1/external?serialNumber=' + encodeURIComponent(serie) + '&accessToken=' + encodeURIComponent(schluessel)); }
      catch { this.stand('r', 'Die Verbindung zu Scolia ist hier nicht möglich.'); return; }
      ws.onmessage = e => {
        if (lauf !== this.lauf) return; let m; try { m = JSON.parse(e.data); } catch { return; }
        const p = m.payload || {};
        if (m.type === 'HELLO_CLIENT' || m.type === 'SBC_STATUS' || m.type === 'SBC_STATUS_CHANGED') { this.versuch = 0; this.zeige(p.boardStatus, p.boardPhase); }
        else if (m.type === 'THROW_DETECTED') this.treffer(ausScolia(p));
        else if (m.type === 'TAKEOUT_STARTED') this.zeige('Ready', 'Takeout'); else if (m.type === 'TAKEOUT_FINISHED') this.zeige('Ready', 'Throw');
      };
      ws.onopen = () => { if (lauf === this.lauf) { this.stand('a', 'Verbunden, warte auf den Automaten …'); this.puls(ws, lauf); } };
      ws.onclose = e => {
        if (lauf !== this.lauf || !this.an) return;
        if (ENDE[e.code]) { this.an = false; this.stand('r', ENDE[e.code]); return; }
        this.versuch++; this.stand('a', this.versuch > 2 ? 'Scolia ist nicht erreichbar. Prüf Internet, Seriennummer und Zugangsschlüssel. Es wird weiter versucht.' : 'Verbindung unterbrochen, neuer Versuch …');
        this.warte(() => this.auf(serie, schluessel, lauf), Math.min(60000, 2000 * 2 ** (this.versuch - 1)));
      };
      ws.onerror = () => {}; // onclose folgt immer
    }
    puls(ws, lauf) { this.warte(() => { if (lauf !== this.lauf || ws !== this.ws || ws.readyState !== 1) return; ws.send(JSON.stringify({ type: 'GET_SBC_STATUS', id: crypto.randomUUID() })); this.puls(ws, lauf); }, 30000); }
    zeige(s, phase) { const z = STAND[s]; if (s === 'Ready') this.stand('g', phase === 'Takeout' ? 'Verbunden. Zieh deine Darts aus der Scheibe.' : 'Verbunden. Treffer kommen vom Automaten.'); else this.stand(...(z || ['a', 'Verbunden, Zustand unbekannt.'])); }
    trenne() { this.an = false; this.lauf++; try { this.ws && this.ws.close(); } catch { /* schon zu */ } this.ws = null; }
  }
  const api = { Zuordnung, Scolia, ausScolia, feldOk };
  if (typeof module !== 'undefined') module.exports = api; else root.Treffer = api;
})(typeof self !== 'undefined' ? self : this);
