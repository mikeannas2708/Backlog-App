// Supabase-Funktion "api": nimmt alle Anfragen der Seite unter /functions/v1/api/… entgegen.
import process from 'node:process';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { makeSources } from './sources.js';

const db = openDb(process.env.SUPABASE_DB_URL);
const config = async () => Object.fromEntries((await db.all('SELECT key, value FROM app.config')).map((r) => [r.key, r.value]));
// Der Zugang zur Spieledatenbank IGDB liegt in den Secrets der Funktion.
const { IGDB_CLIENT_ID: id, IGDB_CLIENT_SECRET: secret } = process.env;
const igdb = id && secret ? { id: id.trim(), secret: secret.trim() } : undefined;
createApp({ db, config, sources: makeSources({ igdb }) }).listen(Number(process.env.PORT ?? 3000));
