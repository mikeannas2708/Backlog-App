// Supabase-Funktion "api": nimmt alle Anfragen der Seite unter /functions/v1/api/… entgegen.
import process from 'node:process';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { makeSources } from './sources.js';

const db = openDb(process.env.SUPABASE_DB_URL);
const config = async () => Object.fromEntries((await db.all('SELECT key, value FROM app.config')).map((r) => [r.key, r.value]));
// Die Zugänge zur Spieledatenbank IGDB und zum Preisvergleich IsThereAnyDeal liegen in den Secrets der Funktion.
// Kleine Abweichungen im Namen, etwa ein Bindestrich oder „SECRETS“, schaden nicht.
const secretNamed = (name) => Object.entries(process.env).find(([k]) => name.test(k))?.[1];
const id = secretNamed(/^igdb[-_]client[-_]id$/i); const secret = secretNamed(/^igdb[-_]client[-_]secrets?$/i);
const igdb = id && secret ? { id: id.trim(), secret: secret.trim() } : undefined;
const itad = secretNamed(/^(itad|isthereanydeal)([-_]api)?[-_]key$/i)?.trim();
createApp({ db, config, sources: makeSources({ igdb, itad }) }).listen(Number(process.env.PORT ?? 3000));
