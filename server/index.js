import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApp } from './app.js';
import { makeVault } from './auth.js';
import { openDb } from './db.js';
import { makeSources } from './sources.js';

const root = path.resolve(import.meta.dirname, '..');
if (fs.existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));
const { PORT = '3000', HOST = '127.0.0.1', DATA_DIR = path.join(root, 'data'), HTTPS_ONLY, STEAM_COUNTRY = 'de', INVITE_CODE = '' } = process.env;

fs.mkdirSync(DATA_DIR, { recursive: true });
const secretFile = path.join(DATA_DIR, 'secret.key');
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });

const db = openDb(path.join(DATA_DIR, 'speicherstand.db'));
const app = createApp({
  db, sources: makeSources({ cc: STEAM_COUNTRY }), vault: makeVault(fs.readFileSync(secretFile, 'utf8')),
  secureCookies: HTTPS_ONLY === '1', trustProxy: HTTPS_ONLY === '1', inviteCode: INVITE_CODE.trim(),
});

const dist = path.join(root, 'dist');
app.use(express.static(dist, { index: false, maxAge: '1h' }));
app.get('/{*any}', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(dist, 'index.html')));

app.refreshWishlistPrices();
setInterval(app.refreshWishlistPrices, 3600e3).unref();
app.listen(Number(PORT), HOST, (err) => {
  if (err) { console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} ist belegt. Starte mit einem anderen, z. B. PORT=3001.` : err.message); process.exit(1); }
  console.log(`\n  Speicherstand läuft: http://localhost:${PORT}\n  Zum Beenden: Strg+C\n`);
});
