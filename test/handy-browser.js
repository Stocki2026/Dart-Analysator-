// Ganzer Ablauf im Browser mit nachgestellter Handykamera über WLAN: Bilder kommen verspätet, stoßweise, doppelt oder gar nicht.
// Statt der echten Erkennung antwortet eine Puppe, die den Aufnahmezeitpunkt aus dem Bild liest. Aufruf: node test/handy-browser.js [seite] [ms je Bild] [stoerung 0..2] [falsch 0..1]. WINK=1: jede zweite Bewegung ist Winken. LERN=1: jede zweite ist ein Reichen, das die feste Regel zählt, und wird mit „War kein Wurf“ markiert
const { chromium } = require(process.env.NT ? process.env.NT + '/node_modules/playwright' : 'playwright'), path = require('path'), http = require('http'), fs = require('fs');
const MS = +(process.argv[3] || 18), ST = +(process.argv[4] || 1), FPS = +(process.env.FPS || 30), FA = +(process.argv[5] || .05), DAUER = +(process.env.DAUER || 32) * 1000, TAKT = +(process.env.TAKT || 3200);
const puppe = `let modell;const lies=b=>{const c=self.c||=new OffscreenCanvas(320,180),x=self.x||=c.getContext('2d',{willReadFrequently:true});x.drawImage(b,0,0,320,180);const d=x.getImageData(0,170,320,1).data;let n=0;for(let i=0;i<20;i++)n=n*2+(d[(i*16+8)*4]>128?1:0);return n};
onmessage=e=>{const d=e.data;if(d.cmd==='init'){modell=d.model;return setTimeout(()=>postMessage({id:d.id,ok:{ort:'GPU',name:'Puppe'}}),200)}if(d.cmd!=='detect')return postMessage({id:d.id,ok:true});
const w=d.bmp.width,h=d.bmp.height,T=lies(d.bmp),t=T%${TAKT};d.bmp.close();const ms=${MS}*(modell==='heavy'?1:.4),t0=performance.now();while(performance.now()-t0<ms);
const e2=u=>u<=0?0:u>=1?1:u*u*(3-2*u),LE=${process.env.LERN ? 1 : 0}&&Math.floor(T/${TAKT})%2,o=LE?(t<300?-80+35*e2(t/300):t<1500?-45:t<1660?-45+45*e2((t-1500)/160):t<1950?0:-80*e2((t-1950)/300)):t<300?-80+90*e2(t/300):t<1950?10+12*e2((t-1500)/130):22-102*e2((t-1950)/300),th=(LE?(t<300?165-75*e2(t/300):t<1500?90:t<1660?90+60*e2((t-1500)/160):150+15*e2((t-1950)/300)):t<300?165-75*e2(t/300):t<1200?90:t<1500?90-32*e2((t-1200)/300):t<1630?58+107*e2((t-1500)/130):165)/57.2958,px=h/240,g=()=>(Math.random()+Math.random()-1)*1.2*px;
const P=(x,y,v=.95)=>[(x*px+w/3+g()),(y*px+30*px+g()),v],WI=${process.env.WINK ? 1 : 0}&&Math.floor(T/${TAKT})%2,L=Array.from({length:33},()=>P(0,60)),ua=33,fa=26,r=(WI?20:o)/57.2958,ex=ua*Math.cos(r),ey=60-ua*Math.sin(r),a=Math.PI-r+(WI?(t>1200&&t<3000?115-32*Math.cos((t-1200)/290*6.2832/2):83)/57.2958:th);
L[12]=P(0,60);L[11]=P(4,60,.8);L[14]=P(ex,ey);const wx=ex+fa*Math.cos(a),wy=ey+fa*Math.sin(a);L[16]=P(wx,wy);L[20]=P(ex+34*Math.cos(a),ey+34*Math.sin(a));L[13]=P(6,85,.6);L[15]=P(10,105,.6);L[8]=L[7]=P(0,35);L[0]=P(8,35);L[24]=L[23]=P(-4,115);L[26]=L[25]=P(-3,155);L[28]=L[27]=P(-3,190);
if(t>1500&&t<1630&&Math.random()<.4)L[16]=P(wx+(Math.random()-.5)*20,wy+(Math.random()-.5)*20,.3);if(Math.random()<${FA})L[16]=P(ex+9*Math.random(),ey+9*Math.random(),.5);
postMessage({id:d.id,ok:{w,h,ms,L:Math.random()<${FA}/2?null:L.map(q=>[q[0],q[1],q[2]])}})}`;
(async () => {
  const src = path.join(__dirname, '../src'), art = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
  const srv = http.createServer((q, a) => { const f = path.join(src, decodeURI(q.url.split('?')[0])); fs.readFile(f, (e, d) => { a.writeHead(e ? 404 : 200, { 'content-type': art[path.extname(f)] || 'application/octet-stream' }); a.end(d); }); }).listen(0);
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), c = await b.newContext({ viewport: { width: 1360, height: 860 } }), p = await c.newPage(), fehler = [];
  p.on('pageerror', e => fehler.push(e.message)); p.on('console', m => m.type() !== 'log' && fehler.push(m.text().slice(0, 200)));
  await c.route('**/worker.js', r => r.fulfill({ contentType: 'text/javascript', body: puppe }));
  await p.addInitScript(({ ST, TAKT, FPS }) => {
    const echt = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.WLAN = { aus: false, starts: 0 };
    navigator.mediaDevices.getUserMedia = async o => {
      if (WLAN.weg) throw new DOMException('weg', 'NotReadableError');
      await echt(o).then(s => s.getTracks().forEach(t => t.stop())); WLAN.starts++;
      const k = document.createElement('canvas'); k.width = 1280; k.height = 720; const g = k.getContext('2d'), s = k.captureStream(0), tr = s.getVideoTracks()[0]; let an = 0, stau = 0; window.T0 ??= performance.now();
      const male = z => { if (WLAN.aus) return; const t = Math.round(z - T0); g.fillStyle = '#456'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#fc8'; g.fillRect(200 + (t % TAKT) / 4, 200, 60, 60); for (let i = 0; i < 20; i++) { g.fillStyle = t >> (19 - i) & 1 ? '#fff' : '#000'; g.fillRect(i * 64, 640, 64, 80); } tr.requestFrame(); };
      setInterval(() => { const z = performance.now(); if (Math.random() < ST * .06) return; if (Math.random() < ST * .025) stau = z + 80 + 180 * Math.random(); an = Math.max(an + 4, z + 30 + Math.random() * 25 * ST, stau); setTimeout(male, an - z, z); if (Math.random() < ST * .1) setTimeout(() => tr.requestFrame(), an - z + 12); }, 1000 / FPS);
      return s;
    };
  }, { ST, TAKT, FPS });
  const seite = process.argv[2] && process.argv[2] !== '-' ? 'file://' + path.resolve(process.argv[2]) : `http://localhost:${srv.address().port}/index.html`;
  await p.goto(seite); await p.waitForTimeout(700); await p.fill('#pName', 'Anna'); await p.click('#editDlg button[value=ok]');
  await p.evaluate(() => { store.set('wann', { wurf: true, ziehen: false, zurueck: false }); }); await p.click('#camBtn'); await p.waitForFunction(() => S.running, null, { timeout: 20000 }); const t0 = Date.now();
  await p.evaluate(() => { window.Z = { haenger: 0, gem: 0, an: 0 }; let l = performance.now(); setInterval(() => { const t = performance.now(); Z.haenger = Math.max(Z.haenger, t - l - 50); l = t; if (verlauf.an) Z.an++; }, 50); const w = captureLive; captureLive = (...a) => { Z.gem++; return w(...a); }; window.VON = performance.now(); });
  const cdp = process.env.PROFIL && await c.newCDPSession(p); if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  if (process.env.STUMM) await p.evaluate(() => { side.bw.postMessage = () => {}; }); // Hintergrundprozess antwortet nicht mehr
  if (process.env.LERN) await p.evaluate(TAKT => { window.L = { kein: 0, aus: 0, durch: 0, echtWeg: 0 }; const alt = nichtGezaehlt, ung = t => Math.floor((t - T0) / TAKT) % 2 === 1;
    nichtGezaehlt = x => { if (x.nein !== 'hand') ung(x.t) ? L.aus++ : (L.echtWeg++, L.warum = x.nein); return alt(x); };
    const f = finish; finish = async (...a) => { const th = await f(...a); if (th && ung(th.time - performance.timeOrigin)) { if (Lernen.stand(S.person).includes('zählen nicht mehr')) L.durch++; L.kein++; setTimeout(() => { select(th.id); [...document.querySelectorAll('#result button')].find(b => b.textContent === 'War kein Wurf').click(); }, 700); } return th; }; }, TAKT);
  const halb = DAUER / 2; await p.waitForTimeout(halb); if (process.env.BILD) await p.screenshot({ path: process.env.BILD });
  if (process.env.AUSFALL) { await p.evaluate(() => { WLAN.aus = true; }); await p.waitForTimeout(6000); await p.evaluate(() => { WLAN.aus = false; }); await p.waitForTimeout(3000); console.log('Nach Ausfall: Kamera neu gestartet', await p.evaluate(() => [WLAN.starts, S.running, Math.round(side.fps)].join(' '))); }
  await p.waitForTimeout(halb);
  if (process.env.WINK) { await p.waitForFunction(() => !document.querySelector('#doch').hidden, null, { timeout: 15000 }); await p.screenshot({ path: '/tmp/doch.png' }); const d = await p.evaluate(async () => { const id = offen.id; document.querySelector('#dochBtn').click(); await queue; const i = S.throws.findIndex(t => t.id === id), ok = i >= 0 && S.throws.every((t, j) => !j || t.time >= S.throws[j - 1].time) && document.querySelector('#doch').hidden; if (i >= 0) loeschen([S.throws[i]]); return ok; }); console.log('Doch ein Wurf eingetragen:', d); if (!d) fehler.push('Doch ein Wurf geht nicht'); }
  if (process.env.LERN) {
    await p.click('#persBtn'); await p.waitForTimeout(1700); if (process.env.BILD) await p.screenshot({ path: process.env.BILD });
    const z = await p.evaluate(async () => { const g = JSON.parse(localStorage.lernen).length, st = Lernen.stand(S.person); [...document.querySelectorAll('#persList button')].find(b => b.textContent === 'Gelerntes zurücksetzen').click(); return { ...L, gespeichert: g, stand: st, danach: Lernen.stand(S.person), rest: localStorage.lernen, wuerfe: S.throws.length, haenger: Math.round(Z.haenger) }; });
    const ok = z.kein >= 3 && z.aus >= 2 && z.aus > z.durch && !z.echtWeg && !z.danach && z.rest === '[]' && !fehler.length; console.log(JSON.stringify(z), [...new Set(fehler)].slice(0, 5)); console.log(ok ? 'LERNEN IM PROGRAMM OK' : 'LERNEN IM PROGRAMM FEHLER'); await b.close(); srv.close(); process.exit(ok ? 0 : 1);
  }
  const r = await p.evaluate(([TAKT, WINK]) => { const soll = []; for (let k = Math.ceil((VON - T0 + 300) / TAKT); k * TAKT + 1600 + 2600 < performance.now() - T0; k++) if (!WINK || !(k % 2)) soll.push(T0 + k * TAKT + 1565);
    const ist = S.throws.map(t => t.time - performance.timeOrigin), ab = soll.map(x => ist.reduce((a, y) => Math.abs(y - x) < Math.abs(a) ? y - x : a, 1e9));
    return { soll: soll.length, da: ab.filter(x => Math.abs(x) < 700).length, zuviel: ist.filter(y => { const x = (y - T0 - 1565) / TAKT; return Math.abs(x - Math.round(x)) * TAKT > 700 || (WINK && Math.round(x) % 2); }).length, gemeldet: Z.gem, voll: S.throws.filter(t => !t.luecke).length, luecken: [...new Set(S.throws.map(t => t.luecke).filter(Boolean))], ende: S.throws.map(t => Math.round(t.m.ellbogen_winkel_ende || 0)), umkehr: S.throws.map(t => Math.round(t.m.ellbogen_winkel_umkehr || 0)), ziel: S.throws.map(t => Math.round(t.m.zielwinkel || 0)), dauer: Math.round(S.dauer), haenger: Math.round(Z.haenger), modell: live.model, fps: Math.round(side.fps), mitschnitt: Mitschnitt.teile.length, text: document.querySelector('#msg,#say')?.textContent }; }, [TAKT, !!process.env.WINK]);
  if (cdp) { // Zeit im Hauptprozess je Funktion, mit allem, was sie aufruft
    const { profile: f } = await cdp.send('Profiler.stop'), nach = new Map(f.nodes.map(n => [n.id, n])), zeit = new Map(), ganz = (f.endTime - f.startTime) / 1e6, summe = {};
    f.samples.forEach((n, i) => zeit.set(n, (zeit.get(n) || 0) + f.timeDeltas[i])); const eltern = new Map(); for (const n of f.nodes) for (const k of n.children || []) eltern.set(k, n.id);
    for (const [n, us] of zeit) { const da = new Set(); for (let k = n; k; k = eltern.get(k)) { const a = nach.get(k).callFrame.functionName || '(ohne Namen)'; if (!da.has(a)) { da.add(a); summe[a] = (summe[a] || 0) + us; } } }
    console.log('Anteil am Hauptprozess in Millisekunden je Sekunde:', Object.entries(summe).sort((a, b) => b[1] - a[1]).slice(0, 45).map(([a, us]) => `${a} ${(us / 1000 / ganz).toFixed(1)}`).join(', '));
  }
  const aus = process.env.AUSFALL ? 4 : 0, ok = r.da >= r.soll - aus && r.zuviel <= (process.env.WINK ? .3 * (r.gemeldet - r.soll) : 0) && !fehler.length;
  console.log(JSON.stringify(r)); if (fehler.length) console.log('Meldungen:', [...new Set(fehler)].slice(0, 6)); console.log(ok ? 'HANDY OK' : 'HANDY FEHLER'); await b.close(); srv.close(); process.exit(ok ? 0 : 1);
})().catch(e => { console.log('FEHLER', e.message.slice(0, 500)); process.exit(1); });
