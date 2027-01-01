// Erzeugt alle Bilder der besonderen Designs neu: node scripts/bilder/bauen.mjs (braucht playwright, python3, numpy und Pillow)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)(process.env.PLAYWRIGHT ? 'playwright-core' : 'playwright');
const here = import.meta.dirname; const out = path.join(here, '../../client/src/art'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bilder-'));
const py = (...a) => execFileSync('python3', a, { stdio: 'inherit' }); const write = (f, url) => fs.writeFileSync(path.join(out, f), Buffer.from(url.split(',')[1], 'base64'));
py(path.join(here, 'galaxy.py'), out); py(path.join(here, 'figur.py'), `${tmp}/auf.svg`); py(path.join(here, 'figur.py'), `${tmp}/zu.svg`, 'zu');
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {}); const p = await b.newPage();
await p.setContent('<canvas></canvas>'); await p.addScriptTag({ path: path.join(here, 'landschaft.js') }); await p.addScriptTag({ path: path.join(here, 'pixel.js') });
for (const [f, nacht] of [['sakura-tag', false], ['sakura-nacht', true]]) write(`${f}.webp`, await p.evaluate((n) => { const c = document.querySelector('canvas'); malen(c, n); return c.toDataURL('image/webp', .78); }, nacht));
for (const [k, url] of Object.entries(await p.evaluate(() => Object.fromEntries(Object.entries({ wiese, lager, verlies, feuer, ritter, fuchs, falter }).map(([k, f]) => [k, f().toDataURL()]))))) write(`px-${k}.png`, url);
// Die Figur mit offenen Augen, und der Ausschnitt mit geschlossenen Augen zum Blinzeln.
const draw = (svg, x, y, w, h) => p.evaluate(async ([s, x, y, w, h]) => { const i = new Image(); i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.replace('<svg', '<svg width="800" height="1000"'))}`; await i.decode(); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(i, -x, -y); return c.toDataURL('image/webp', .9); }, [fs.readFileSync(svg, 'utf8'), x, y, w, h]);
write('girl.webp', await draw(`${tmp}/auf.svg`, 0, 0, 800, 1000)); write('girl-zu.webp', await draw(`${tmp}/zu.svg`, 240, 370, 300, 170));
py(path.join(here, 'mini.py'), out); await b.close(); fs.rmSync(tmp, { recursive: true });
