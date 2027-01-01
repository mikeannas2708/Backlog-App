import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const SESSION_MS = 30 * 24 * 3600e3;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
export async function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(await scrypt(pw, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Zufälliger Code mit 80 Bit, ohne leicht verwechselbare Zeichen wie 0 und O. */
export function newRecoveryCode() {
  const chars = [...crypto.randomBytes(16)].map((b) => ALPHABET[b % 32]).join('');
  return chars.match(/.{4}/g).join('-');
}
export const hashRecoveryCode = (code) => sha(code.toUpperCase().replace(/[^A-Z0-9]/g, ''));

/** Verschlüsselt die API-Schlüssel der Nutzer, damit sie nicht im Klartext in der Datenbank stehen. */
export function makeVault(secret) {
  const key = crypto.createHash('sha256').update(secret).digest();
  return {
    seal(text) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
    },
    open(sealed) {
      if (!sealed) return null;
      try {
        const b = Buffer.from(sealed, 'base64');
        const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
        d.setAuthTag(b.subarray(12, 28));
        return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
      } catch { return null; }
    },
  };
}

/** Die Seite und die Daten liegen auf verschiedenen Adressen, deshalb Sitzungstoken im Header statt Cookies. */
export function makeSessions(db) {
  const readToken = (req) => req.get('X-Sitzung') || null;
  return {
    async start(userId) {
      const token = crypto.randomBytes(32).toString('base64url');
      await db.run('DELETE FROM app.sessions WHERE expires_at < ?', Date.now());
      await db.run('INSERT INTO app.sessions VALUES (?,?,?)', sha(token), userId, Date.now() + SESSION_MS);
      return token;
    },
    async user(req) {
      const token = readToken(req);
      return token && db.get(
        'SELECT u.* FROM app.sessions s JOIN app.users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
        sha(token), Date.now());
    },
    async end(req) {
      const token = readToken(req);
      if (token) await db.run('DELETE FROM app.sessions WHERE token_hash = ?', sha(token));
    },
  };
}

/** Zähler gegen das Durchprobieren von Passwörtern. In der Datenbank, weil die Funktion jederzeit neu starten kann. */
export function makeLimiter(db, name, max, windowMs) {
  return {
    blocked: async (key) => ((await db.get('SELECT n FROM app.attempts WHERE key = ? AND until > ?', `${name}|${key}`, Date.now()))?.n ?? 0) >= max,
    async fail(key) {
      const now = Date.now();
      await db.run('DELETE FROM app.attempts WHERE until < ?', now);
      await db.run('INSERT INTO app.attempts VALUES (?,1,?) ON CONFLICT (key) DO UPDATE SET n = app.attempts.n + 1', `${name}|${key}`, now + windowMs);
    },
    clear: (key) => db.run('DELETE FROM app.attempts WHERE key = ?', `${name}|${key}`),
  };
}
