// Gemeinsamer Prüfstand für nacht-browser.js: Programm im Browser mit nachgestellten Kameras und einer Puppe statt der echten Erkennung.
// Die Puppe liest den Aufnahmezeitpunkt aus dem Bild und rechnet die passende Haltung aus. So ist jeder Wurf genau bekannt, auch in der HTML-Fassung.
const { chromium } = require('playwright'), path = require('path'), http = require('http'), fs = require('fs'), os = require('os'), { pathToFileURL } = require('url');
const puppe = o => `const O=${JSON.stringify(o)};let modell,zahl=0;
const lies=b=>{const c=self.c||=new OffscreenCanvas(384,216),x=self.x||=c.getContext('2d',{willReadFrequently:true});x.drawImage(b,0,0,384,216);const d=x.getImageData(0,204,384,1).data;let n=0;for(let i=0;i<24;i++)n=n*2+(d[(i*16+8)*4]>128?1:0);return n};
onmessage=e=>{const d=e.data;if(d.cmd==='init'){modell=d.model;return setTimeout(()=>postMessage({id:d.id,ok:{ort:'GPU',name:'Puppe'}}),200)}if(d.cmd==='steuer'){Object.assign(O,d.o);return}if(d.cmd!=='detect')return postMessage({id:d.id,ok:true});
if(O.haengt){d.bmp.close();return}if(O.fehler){d.bmp.close();return postMessage({id:d.id,err:'Puppe kaputt'})}
const w=d.bmp.width,h=d.bmp.height,B=lies(d.bmp),kam=B>>21,T=B&0x1fffff,t=T%O.takt;d.bmp.close();const ms=O.ms*(modell==='heavy'?1:.4),t0=performance.now();while(performance.now()-t0<ms);
const ruht=T>=O.pause;
const e2=u=>u<=0?0:u>=1?1:u*u*(3-2*u),o=ruht?-80:t<300?-80+90*e2(t/300):t<1950?10+12*e2((t-1500)/130):22-102*e2((t-1950)/300),th=(ruht?165:t<300?165-75*e2(t/300):t<1200?90:t<1500?90-32*e2((t-1200)/300):t<1630?58+107*e2((t-1500)/130):165)/57.2958,px=h/240,g=()=>(Math.random()+Math.random()-1)*1.2*px;
const s=O.arm==='left'?-1:1,mx=O.weg?w*.95:(s>0?w/3:w*2/3)+(O.ort||0)*w,P=(x,y,v=.95)=>[kam===1?w/2+x*px+g():mx+s*x*px+g(),y*px+30*px+g(),v],L=Array.from({length:33},()=>P(0,60)),ua=33,fa=26,r=o/57.2958,ex=ua*Math.cos(r),ey=60-ua*Math.sin(r),a=Math.PI-r+th;
const wx=ex+fa*Math.cos(a),wy=ey+fa*Math.sin(a),R=O.arm==='left'?{sh:11,el:13,wr:15,ix:19,o:[12,14,16]}:{sh:12,el:14,wr:16,ix:20,o:[11,13,15]};
if(kam===1){const q=s;L[R.sh]=P(18*q,60);L[R.o[0]]=P(-18*q,60);L[R.el]=P(20*q,ey);L[R.wr]=P(18*q,wy);L[R.ix]=P(17*q,wy-8);L[R.o[1]]=P(-20*q,90);L[R.o[2]]=P(-20*q,115);L[23]=P(-10,115);L[24]=P(10,115)}
else{L[R.sh]=P(0,60);L[R.o[0]]=P(4,60,.8);L[R.el]=P(ex,ey);L[R.wr]=P(wx,wy);L[R.ix]=P(ex+34*Math.cos(a),ey+34*Math.sin(a));L[R.o[1]]=P(6,85,.6);L[R.o[2]]=P(10,105,.6);L[24]=L[23]=P(-4,115)}
L[8]=L[7]=P(0,35);L[0]=P(8,35);L[26]=L[25]=P(-3,155);L[28]=L[27]=P(-3,190);
if(kam!==1&&!ruht&&t>1500&&t<1630&&Math.random()<O.wisch)L[R.wr]=P(wx+(Math.random()-.5)*20,wy+(Math.random()-.5)*20,.3);if(Math.random()<O.falsch)L[R.wr]=P(ex+9*Math.random(),ey+9*Math.random(),.5);
postMessage({id:d.id,ok:{w,h,ms,L:O.niemand||Math.random()<O.falsch/2?null:L}})}`;
const START = { ms: 12, takt: 3200, wisch: .3, falsch: .03, arm: 'right', pause: 1e9 };
const art = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
const SRC = path.join(__dirname, '../src');
/* o: { datei: HTML-Fassung, puppe: {...}, kam: {...}, vorher: Funktion vor dem Laden, daten: localStorage-Einträge, profil } */
async function auf(o = {}) {
  let srv = null, url; if (o.datei) url = pathToFileURL(path.resolve(o.datei)).href;
  else { srv = http.createServer((q, a) => fs.readFile(path.join(SRC, decodeURI(q.url.split('?')[0]).replace(/^\/$/, '/index.html')), (e, d) => { a.writeHead(e ? 404 : 200, { 'content-type': art[path.extname(q.url.split('?')[0])] || 'application/octet-stream' }); a.end(d); })); await new Promise(r => srv.listen(o.port || 0, r)); url = `http://127.0.0.1:${srv.address().port}/index.html`; }
  const profil = o.profil || fs.mkdtempSync(path.join(os.tmpdir(), 'nacht-'));
  const c = await chromium.launchPersistentContext(profil, { viewport: { width: 1360, height: 860 }, args: ['--autoplay-policy=no-user-gesture-required', ...(o.args || [])] }), fehler = [], p = c.pages()[0];
  const horch = q => { q.on('pageerror', e => fehler.push('Seite: ' + e.message + ' ' + (e.stack || '').split('\n')[1])); q.on('console', m => { if (['error', 'warning'].includes(m.type())) fehler.push(m.text().slice(0, 300)); }); q.on('dialog', d => d.accept()); }; horch(p); c.on('page', horch);
  await c.addInitScript(({ code, kam }) => {
    window.T0 = performance.now(); window.KAM = { geraete: ['seite', 'hinten', 'frei'], fps: 30, stoer: 0, spaet: 30, aus: {}, weg: {}, uhr: 'normal', auf: 0, offen: 0, ...kam };
    const M = navigator.mediaDevices, spuren = new WeakMap(); if (!M) return;
    M.enumerateDevices = async () => KAM.geraete.map((n, i) => ({ kind: 'videoinput', deviceId: 'id-' + n, label: 'Kamera ' + n, groupId: 'g' + i }));
    M.getUserMedia = async v => {
      const id = v.video?.deviceId?.exact, n = id ? id.slice(3) : KAM.geraete[0], nr = KAM.geraete.indexOf(n);
      await new Promise(r => setTimeout(r, 60)); if (KAM.gesperrt) throw new DOMException('nein', 'NotAllowedError'); if (!KAM.geraete.length) throw new DOMException('keine', 'NotFoundError'); if (nr < 0) throw new DOMException('fehlt', 'OverconstrainedError'); if (KAM.weg[n]) throw new DOMException('belegt', 'NotReadableError');
      const W = KAM.breite || 1280, H = KAM.hoehe || 720, k = document.createElement('canvas'); k.width = W; k.height = H; const g = k.getContext('2d'), s = k.captureStream(0), tr = s.getVideoTracks()[0]; let an = 0, stau = 0; KAM.auf++; KAM.offen++; spuren.set(tr, 'id-' + n);
      const male = z => { if (KAM.aus[n]) return; const t = Math.round(z - T0), B = (nr << 21) | (t & 0x1fffff); g.fillStyle = KAM.dunkel ? '#0a0c0e' : '#456'; g.fillRect(0, 0, W, H); g.fillStyle = '#fc8'; g.fillRect(100 + (t % 3200) / 4, 200, 60, 60); if (!KAM.male?.(g, n, z, W, H)) for (let i = 0; i < 24; i++) { g.fillStyle = B >> (23 - i) & 1 ? '#fff' : '#000'; g.fillRect(i * W / 24, H * .89, W / 24 + 1, H * .11 + 1); } tr.requestFrame(); };
      let uhr; const lauf = () => { uhr = setTimeout(lauf, 1000 / KAM.fps); const z = performance.now(), ST = KAM.stoer; if (tr.readyState === 'ended') { clearTimeout(uhr); KAM.offen--; return; } if (Math.random() < ST * .06) return; if (Math.random() < ST * .025) stau = z + 80 + 180 * Math.random(); an = Math.max(an + 4, z + KAM.spaet + Math.random() * 25 * ST, stau); setTimeout(male, an - z, z); if (Math.random() < ST * .1) setTimeout(() => tr.requestFrame(), an - z + 12); }; lauf(); KAM.spur ||= {}; KAM.spur[n] = tr; return s;
    };
    const alt = MediaStreamTrack.prototype.getSettings; MediaStreamTrack.prototype.getSettings = function () { const e = alt.call(this); return spuren.has(this) ? { ...e, deviceId: spuren.get(this) } : e; };
    // Zeitstempel der Kamera: 'normal', 'fehlt', 'aufnahme' (echter Aufnahmezeitpunkt, liegt um spaet zurück), 'fremd' (andere Uhr)
    const rv = HTMLVideoElement.prototype.requestVideoFrameCallback; HTMLVideoElement.prototype.requestVideoFrameCallback = function (f) { return rv.call(this, (n, m) => { const q = { mediaTime: m.mediaTime, presentedFrames: m.presentedFrames, width: m.width, height: m.height, captureTime: m.captureTime }; const c = m.captureTime ?? n; if (KAM.uhr === 'fehlt') delete q.captureTime; else if (KAM.uhr === 'aufnahme') q.captureTime = c - KAM.spaet; else if (KAM.uhr === 'fremd') q.captureTime = c + 5e6; else if (KAM.uhr === 'fremdalt') q.captureTime = c - 4e5; f(n, q); }); };
    // Erst nach dem Laden der Seite: worker.js wird durch die Puppe ersetzt, alles andere bleibt echt
    const tausche = () => { const Echt = window.Worker; window.Puppen = []; window.Worker = function (n, x) { if (n !== 'worker.js') return new Echt(n, x); const E = Object.getPrototypeOf(Echt.prototype) === EventTarget.prototype ? Echt : Object.getPrototypeOf(Echt); const w = new E(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))); if (window.PUPPE) w.postMessage({ cmd: 'steuer', o: window.PUPPE }); Puppen.push(w); return w; }; window.puppe = o => { window.PUPPE = { ...window.PUPPE, ...o }; Puppen.forEach(w => w.postMessage({ cmd: 'steuer', o })); }; };
    if (location.protocol === 'http:') tausche(); else document.addEventListener('DOMContentLoaded', tausche); // die Erkennung lädt schon beim Öffnen, die HTML-Fassung setzt vorher ihren eigenen Worker ein
  }, { code: puppe({ ...START, ...o.puppe }), kam: o.kam || {} });
  if (o.vorher) await c.addInitScript(o.vorher);
  // Vorgaben erst nach dem Laden setzen: Greift ein Startskript des Prüfstands über file:// auf localStorage zu, ist es manchmal ein anderer Speicher als nach dem Neuladen
  if (o.daten && !o.profil) {
    const leer = o.datei && path.join(path.dirname(path.resolve(o.datei)), 'stand-leer.html'); if (leer) fs.writeFileSync(leer, '<!DOCTYPE html>');
    const q = await c.newPage(); await q.goto(o.datei ? url.replace(/[^/]*$/, '') + 'stand-leer.html' : url.replace('index.html', 'style.css'));
    await q.evaluate(daten => { for (const k in daten) localStorage.setItem(k, typeof daten[k] === 'string' ? daten[k] : JSON.stringify(daten[k])); }, o.daten); await q.close();
  }
  await p.goto(url); await p.waitForFunction(() => typeof boot !== 'undefined' && boot.then(() => true), null, { timeout: 20000 }).catch(e => fehler.push('Start: ' + e.message.split('\n')[0]));
  return { c, p, fehler, profil, url, srv, takt: { ...START, ...o.puppe }.takt, zu: async weg => { await c.close(); srv?.close(); if (weg !== false) fs.rmSync(profil, { recursive: true, force: true }); } };
}
const PERSON = { id: 'p1', name: 'Anna', arm: 'right', height: 178, aim: { x: 0, y: 103, name: 'Triple 20' }, angelegt: 1 };
const daten = x => ({ personen: [PERSON], person: 'p1', wann: { wurf: true, ziehen: false, zurueck: false }, ...x });
const start = async s => { await s.p.click('#camBtn'); await s.p.waitForFunction(() => S.running, null, { timeout: 20000 }); await s.p.evaluate(() => { window.VON = performance.now(); }); };
/* Vergleicht die eingetragenen Würfe mit den gezeigten. Abwurf liegt bei 1565 ms je Takt. */
const bilanz = s => s.p.evaluate(TAKT => {
  const soll = []; for (let k = Math.ceil((VON - T0 + 300) / TAKT); k * TAKT + 1600 + 2600 < performance.now() - T0; k++) soll.push(T0 + k * TAKT + 1565);
  const ist = S.throws.filter(t => t.time > performance.timeOrigin).map(t => t.time - performance.timeOrigin), ab = soll.map(x => ist.reduce((a, y) => Math.abs(y - x) < Math.abs(a) ? y - x : a, 1e9));
  return { soll: soll.length, da: ab.filter(x => Math.abs(x) < 900).length, zuviel: ist.length - new Set(ist.map(y => Math.round((y - T0 - 1565) / TAKT))).size, n: S.throws.length, luecke: S.throws.filter(t => t.luecke).length, ende: [...new Set(S.throws.slice(-9).map(t => Math.round(t.m.ellbogen_winkel_ende || 0)))], umkehr: [...new Set(S.throws.slice(-9).map(t => Math.round(t.m.ellbogen_winkel_umkehr || 0)))], fps: Math.round(side.fps), status: $('#status').textContent };
}, s.takt);
module.exports = { auf, start, bilanz, daten, PERSON };
