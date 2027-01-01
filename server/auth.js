import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const SESSION_MS = 30 * 24 * 3600e3;
const COOKIE = 'speicherstand';
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
export async function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(await scrypt(pw, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
}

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

export function makeSessions(db, { secure }) {
  const cookieOpts = { httpOnly: true, sameSite: 'lax', secure, path: '/' };
  const readToken = (req) => {
    for (const part of (req.headers.cookie || '').split(';')) {
      const [k, v] = part.trim().split('=');
      if (k === COOKIE) return v;
    }
  };
  return {
    start(res, userId) {
      const token = crypto.randomBytes(32).toString('base64url');
      db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
      db.run('INSERT INTO sessions VALUES (?,?,?)', sha(token), userId, Date.now() + SESSION_MS);
      res.cookie(COOKIE, token, { ...cookieOpts, maxAge: SESSION_MS });
    },
    user(req) {
      const token = readToken(req);
      return token && db.get(
        'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?',
        sha(token), Date.now());
    },
    end(req, res) {
      const token = readToken(req);
      if (token) db.run('DELETE FROM sessions WHERE token_hash = ?', sha(token));
      res.clearCookie(COOKIE, cookieOpts);
    },
  };
}

/** Einfacher Zähler gegen das Durchprobieren von Passwörtern. */
export function makeLimiter(max, windowMs) {
  const hits = new Map();
  return {
    blocked(key) {
      const h = hits.get(key);
      if (h && h.until < Date.now()) hits.delete(key);
      return (hits.get(key)?.n ?? 0) >= max;
    },
    fail(key) {
      if (hits.size > 10000) for (const [k, h] of hits) if (h.until < Date.now()) hits.delete(k);
      const h = hits.get(key) ?? { n: 0, until: Date.now() + windowMs };
      h.n++; hits.set(key, h);
    },
    clear: (key) => hits.delete(key),
  };
}
