// Startet Datenbank und Funktion auf dem eigenen Rechner: npm run api
import path from 'node:path';
import { startDatabase } from './datenbank.js';

const { url } = await startDatabase({ port: 54329, dir: path.resolve(import.meta.dirname, '../data') });
process.env.SUPABASE_DB_URL = url;
process.env.PORT ??= '3000';
await import('../supabase/functions/api/index.js');
console.log(`API läuft auf http://localhost:${process.env.PORT}/api`);
