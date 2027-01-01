// Erzeugt alle Icon-Dateien in client/public: node scripts/logo/png.mjs (braucht python3 und playwright)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)(process.env.PLAYWRIGHT ? 'playwright-core' : 'playwright');
const out = path.join(import.meta.dirname, '../../client/public'); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-'));
execFileSync('python3', [path.join(import.meta.dirname, 'logo.py'), tmp]); fs.copyFileSync(`${tmp}/icon.svg`, `${out}/icon.svg`);
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
for (const [src, size, name] of [['icon', 32, 'favicon-32'], ['icon', 192, 'icon-192'], ['icon', 512, 'icon-512'], ['mask', 512, 'icon-rand'], ['full', 180, 'apple-touch-icon']]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<body style="margin:0">${fs.readFileSync(`${tmp}/${src}.svg`, 'utf8').replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}`);
  await p.screenshot({ path: `${out}/${name}.png`, omitBackground: true }); await p.close();
}
await b.close(); fs.rmSync(tmp, { recursive: true });
