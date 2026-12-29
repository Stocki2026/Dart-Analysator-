/* Baut dist/Dartwurf-Analysator.html: das ganze Programm in einer Datei, startet per Doppelklick in Edge oder Chrome. Aufruf: npm run html */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const SRC = path.join(__dirname, '../src'), DIST = path.join(__dirname, '../dist'), lies = f => fs.readFileSync(path.join(SRC, f));
/* Ersetzen, das den Bau abbricht, wenn die Stelle in src/ anders aussieht als erwartet */
const tausche = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('Stelle nicht genau einmal gefunden: ' + a); return s.replace(a, () => b); };
const ART = { '.wasm': 'application/wasm', '.json': 'application/json', '.txt': 'text/plain' };

let html = lies('index.html').toString();
const hashes = [], js = s => { if (/<\/script|<!--/i.test(s)) throw new Error('Skript lässt sich nicht einbetten'); hashes.push(`'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`); return `<script>${s}</script>`; };
const icon = 'data:image/png;base64,' + lies('icon.png').toString('base64');
html = html.replace(/(src|href)="icon\.png"/g, (_, a) => `${a}="${icon}"`);
html = tausche(html, '<link rel="manifest" href="app.webmanifest">', '');
html = tausche(html, '<link rel="stylesheet" href="style.css">', `<style>${lies('style.css')}</style>`);

/* Hintergrundprozesse und ihre Skripte sofort lesbar, große Dateien gepackt. Lizenztexte gehören zur Weitergabe dazu. */
const worker = ['worker.js', 'bildworker.js', 'raumworker.js', 'scheibenworker.js'], skripte = new Set();
const code = Object.fromEntries(worker.map(n => { const s = lies(n).toString(); for (const m of s.matchAll(/importScripts\(([^)]*)\)/g)) for (const q of m[1].matchAll(/'([^']+)'/g)) skripte.add(q[1]); return [n, s]; }));
skripte.add('vendor/vision_wasm_internal.js');
code['worker.js'] = tausche(code['worker.js'], 'new URL(u, location.href).origin === location.origin', 'EIGEN(u)'); // blob:-Adressen taugen nicht als Basis
const block = (n, inhalt, mehr) => `<script type="text/plain" data-datei="${n}" ${mehr}>${inhalt.toString('base64')}</script>`;
const daten = [
  ...worker.map(n => block(n, Buffer.from(code[n]), '')),
  ...[...skripte].map(n => block(n, lies(n), 'data-skript')),
  ...['wurfregeln.json', 'kamerapositionen.json', 'vendor/vision_wasm_internal.wasm', ...fs.readdirSync(path.join(SRC, 'vendor')).filter(f => /\.(task|txt)$/.test(f)).map(f => 'vendor/' + f)]
    .map(n => block(n, zlib.gzipSync(lies(n), { level: 9 }), `data-art="${ART[path.extname(n)] || 'application/octet-stream'}"`))
].join('\n');
let erstes = true;
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => { const vor = erstes ? daten + '\n' + js(fs.readFileSync(path.join(__dirname, 'html-lader.js'), 'utf8')) : ''; erstes = false; return vor + js(lies(f).toString()); });
/* Nur die eigenen Skripte dürfen laufen, ins Netz geht es nur zu Scolia. Hintergrundprozesse aus blob: erben diese Regel. */
const csp = `default-src 'none'; img-src blob: data:; media-src blob: data:; style-src 'unsafe-inline'; script-src ${hashes.join(' ')} blob: 'wasm-unsafe-eval'; worker-src blob:; connect-src blob: data: wss://game.scoliadarts.com; base-uri 'none'; form-action 'none'`;
html = html.replace(/(<meta http-equiv="Content-Security-Policy" content=")[^"]*/, (_, a) => a + csp);
if (!html.includes(csp) || /<script src=|(src|href)="(?!data:|https:|#)[^"]*\.(js|css|png|json)"/.test(html)) throw new Error('Es ist noch eine Datei von außen eingebunden');
fs.mkdirSync(DIST, { recursive: true }); const ziel = path.join(DIST, 'Dartwurf-Analysator.html'); fs.writeFileSync(ziel, html);
console.log(ziel, (fs.statSync(ziel).size / 1e6).toFixed(1) + ' MB');
