// Setzt ein vergessenes Passwort zurück: npm run passwort -- name@beispiel.de neuesPasswort
import path from 'node:path';
import { hashPassword } from '../server/auth.js';
import { openDb } from '../server/db.js';

const [email, pw] = process.argv.slice(2);
if (!email || !pw || pw.length < 8) { console.error('Aufruf: npm run passwort -- E-MAIL NEUES_PASSWORT (mindestens 8 Zeichen)'); process.exit(1); }
const db = openDb(path.join(process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../data'), 'speicherstand.db'));
const user = db.get('SELECT id FROM users WHERE email = ?', email);
if (!user) { console.error('Kein Konto mit dieser E-Mail-Adresse.'); process.exit(1); }
db.run('UPDATE users SET pw_hash = ? WHERE id = ?', await hashPassword(pw), user.id);
db.run('DELETE FROM sessions WHERE user_id = ?', user.id);
console.log('Passwort geändert.');
