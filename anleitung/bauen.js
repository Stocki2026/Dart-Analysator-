// Baut dist/Anleitung.pdf aus anleitung.html, Versionsnummer aus package.json. Braucht Playwright: node anleitung/bauen.js
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
(async () => {
  const wurzel = path.join(__dirname, '..'), ziel = path.join(wurzel, 'dist/Anleitung.pdf'), v = require('../package.json').version.replace(/\.0$/, '');
  fs.mkdirSync(path.dirname(ziel), { recursive: true });
  const b = await chromium.launch(), p = await b.newPage(); await p.goto('file://' + path.join(__dirname, 'anleitung.html'));
  await p.evaluate(v => { document.body.innerHTML = document.body.innerHTML.replace('{{VERSION}}', v); }, v); await p.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
  await p.pdf({ path: ziel, preferCSSPageSize: true, printBackground: true }); await b.close(); console.log(ziel);
})();
