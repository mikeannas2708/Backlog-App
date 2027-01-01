import { Buffer } from 'node:buffer';
import { listedMissable } from './listed.js';
import crypto from 'node:crypto';
import express from 'express';
import { checkPassword, hashPassword, hashRecoveryCode, makeLimiter, makeSessions, makeVault, newRecoveryCode } from './auth.js';
import { guideLinks } from './guides.js';
import { mergeHits } from './search.js';
import { knownDlcs } from './sets.js';
import { norm, plainTitle, platformList, RETRO, SourceError } from './sources.js';

const HOUR = 3600e3;
const STATUSES = ['backlog', 'playing', 'done', 'dropped', 'wishlist'];
const SHARE_FLAG = { backlog: 'share_backlog', playing: 'share_backlog', done: 'share_done', dropped: 'share_done', wishlist: 'share_wishlist' };

/** Nur Steam-Anmeldungen, die für diese Seite ausgestellt wurden, zählen. */
const OWN_SITE = /^(https:\/\/mikeannas2708\.github\.io\/Backlog-App\/|http:\/\/localhost:\d+\/)/i;

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };

/** Alles, was keine gültige ID ist, wird zu 0 und damit nie gefunden. */
const intId = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0; };
const str = (v, max, label) => {
  if (v == null) return '';
  if (typeof v !== 'string') fail(400, `${label} ist ungültig.`);
  const s = v.replaceAll('\0', '').trim();
  if (s.length > max) fail(400, `${label} ist zu lang (höchstens ${max} Zeichen).`);
  return s;
};
const webUrl = (v, label) => {
  const s = str(v, 1000, label);
  if (!s) return null;
  let u; try { u = new URL(s); } catch { /* unten */ }
  if (!u || !['https:', 'http:'].includes(u.protocol)) fail(400, `${label} muss mit https:// beginnen.`);
  return u.href;
};
export const youtubeId = (s) => {
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1)
      : ['youtube.com', 'youtube-nocookie.com'].includes(host) ? u.searchParams.get('v') ?? u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] : null;
    return /^[\w-]{11}$/.test(id ?? '') ? id : null;
  } catch { return null; }
};
const tagList = (v) => {
  if (!Array.isArray(v)) fail(400, 'Tags sind ungültig.');
  const seen = new Map();
  for (const t of v) { const s = str(t, 40, 'Ein Tag'); if (s) seen.set(s.toLowerCase(), s); }
  if (seen.size > 30) fail(400, 'Höchstens 30 Tags pro Spiel.');
  return [...seen.values()];
};

/** Spiele ohne Anbindung, auf deren Plattform es Trophäen oder Achievements gibt. Dort hakt man von Hand ab. */
const byHand = (g) => ['igdb', 'manual'].includes(g.source) && (!g.platform || /PlayStation ?([345]|Vita)|\bPS ?([345]|Vita)|Xbox .|\bPC\b(?! Engine)/i.test(g.platform));

export function createApp({ db, sources, config }) {
  const app = express();
  const sessions = makeSessions(db);
  const loginLimit = makeLimiter(db, 'login', 10, 15 * 60e3);
  const accountLimit = makeLimiter(db, 'konto', 50, 15 * 60e3);
  const signupLimit = makeLimiter(db, 'neu', 20, HOUR);
  const memo = new Map();
  const cached = async (key, ttl, load) => {
    const hit = memo.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const value = await load();
    if (memo.size > 2000) memo.clear();
    memo.set(key, { value, until: Date.now() + ttl });
    return value;
  };
  const clientIp = (req) => (req.get('X-Forwarded-For') ?? '').split(',')[0].trim() || req.ip;

  /** Geheimnis und Einladungscode liegen in der Datenbank und werden beim ersten Zugriff gelesen. */
  let vault; let inviteCode = '';
  let loading;
  const ready = () => (loading ??= config().then((c) => { vault = makeVault(c.secret); inviteCode = c.invite ?? ''; }).catch((e) => { loading = undefined; throw e; }));

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    // Ohne Cookies gibt es nichts, was eine fremde Seite mitbenutzen könnte. Deshalb darf jede Herkunft anfragen.
    res.set({
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Sitzung',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE', 'Access-Control-Max-Age': '86400', 'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  const api = express.Router();
  app.use('/api', api);
  const small = express.json({ limit: '100kb' }); const large = express.json({ limit: '1mb' });
  api.use((req, res, next) => (req.method === 'PUT' && req.path === '/me/background' ? large : small)(req, res, next));
  api.use(async (req, res, next) => { res.set('Cache-Control', 'no-store'); await ready(); next(); });

  // ---------- Konto ----------
  const publicUser = (u) => ({
    id: u.id, email: u.email, username: u.username, steamId: u.steam_id, hasSteamKey: !!u.steam_key,
    design: u.design, background: u.background, bio: u.bio, raUser: u.ra_user, hasRaKey: !!u.ra_key, hasRecovery: !!u.recovery_hash,
    share: { backlog: !!u.share_backlog, done: !!u.share_done, wishlist: !!u.share_wishlist },
  });
  const newPassword = (v) => {
    if (typeof v !== 'string' || v.length < 8) fail(400, 'Das Passwort braucht mindestens 8 Zeichen.');
    if (v.length > 200) fail(400, 'Das Passwort ist zu lang.');
    return v;
  };

  api.get('/config', (req, res) => res.json({ needsInvite: !!inviteCode }));
  /** Ein täglicher Aufruf hält Preise aktuell und das Supabase-Projekt wach. Mehr als eine Abfrage pro sechs Stunden löst er nicht aus. */
  api.get('/wecken', async (req, res) => {
    const games = await db.all("SELECT DISTINCT g.* FROM app.entries e JOIN app.games g ON g.id = e.game_id WHERE e.status = 'wishlist'");
    await db.run('DELETE FROM app.activity WHERE created_at < ?', Date.now() - 180 * 24 * HOUR);
    res.json({ ok: !(await refreshPrices(games)).length });
  });
  const digest = (s) => crypto.createHash('sha256').update(s).digest();
  api.post('/register', async (req, res) => {
    if (await signupLimit.blocked(clientIp(req))) fail(429, 'Zu viele Versuche von diesem Anschluss. Versuche es später noch einmal.');
    if (inviteCode && !crypto.timingSafeEqual(digest(str(req.body?.invite, 200, 'Der Einladungscode')), digest(inviteCode))) {
      await signupLimit.fail(clientIp(req));
      fail(403, 'Der Einladungscode stimmt nicht. Frag die Person, die dich eingeladen hat.');
    }
    const email = str(req.body?.email, 200, 'Die E-Mail-Adresse').toLowerCase();
    const username = str(req.body?.username, 24, 'Der Nutzername');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Bitte gib eine gültige E-Mail-Adresse ein.');
    if (!/^[\p{L}\p{N}_-]{3,24}$/u.test(username)) fail(400, 'Der Nutzername braucht 3 bis 24 Zeichen: Buchstaben, Zahlen, - oder _.');
    const hash = await hashPassword(newPassword(req.body?.password));
    if (await db.get('SELECT 1 FROM app.users WHERE lower(email) = ?', email)) fail(409, 'Zu dieser E-Mail-Adresse gibt es schon ein Konto.');
    if (await db.get('SELECT 1 FROM app.users WHERE lower(username) = lower(?)', username)) fail(409, 'Dieser Nutzername ist schon vergeben.');
    await signupLimit.fail(clientIp(req));
    const user = await db.get('INSERT INTO app.users (email, username, pw_hash, created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING RETURNING id', email, username, hash, Date.now())
      ?? fail(409, 'E-Mail-Adresse oder Nutzername ist schon vergeben.');
    const recoveryCode = await renewRecovery(user.id);
    res.status(201).json({ token: await sessions.start(user.id), recoveryCode });
  });
  /** Der Code selbst wird nur einmal angezeigt und nie gespeichert, in der Datenbank liegt sein Prüfwert. */
  const renewRecovery = async (userId) => {
    const code = newRecoveryCode();
    await db.run('UPDATE app.users SET recovery_hash = ? WHERE id = ?', hashRecoveryCode(code), userId);
    return code;
  };

  /** E-Mail oder Nutzername. Verwechseln geht nicht, denn Nutzernamen dürfen kein @ enthalten. */
  const userByLogin = async (req) => {
    const login = str(req.body?.login ?? req.body?.email, 200, 'E-Mail oder Nutzername').toLowerCase();
    const user = await db.get(`SELECT * FROM app.users WHERE lower(${login.includes('@') ? 'email' : 'username'}) = lower(?)`, login);
    // Gezählt wird pro Konto, damit der Wechsel zwischen Name und E-Mail keine zusätzlichen Versuche bringt.
    return { user, account: user ? `id${user.id}` : login };
  };
  const dummyHash = hashPassword(crypto.randomUUID());
  api.post('/login', async (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    const { user, account } = await userByLogin(req);
    const key = `${clientIp(req)}|${account}`;
    if (await loginLimit.blocked(key) || await accountLimit.blocked(account)) fail(429, 'Zu viele Versuche. Warte 15 Minuten und probiere es dann noch einmal.');
    const ok = await checkPassword(password, user?.pw_hash ?? await dummyHash);
    if (!user || !ok) { await loginLimit.fail(key); await accountLimit.fail(account); fail(401, 'Die Anmeldedaten stimmen nicht.'); }
    await loginLimit.clear(key);
    res.json({ token: await sessions.start(user.id) });
  });

  api.post('/reset', async (req, res) => {
    const code = str(req.body?.code, 60, 'Der Notfallcode');
    const { user: found, account } = await userByLogin(req);
    const key = `${clientIp(req)}|${account}`;
    if (await loginLimit.blocked(key) || await accountLimit.blocked(account)) fail(429, 'Zu viele Versuche. Warte 15 Minuten und probiere es dann noch einmal.');
    const hash = await hashPassword(newPassword(req.body?.newPassword));
    // Prüfen und Entwerten in einem Schritt, damit ein Code nur einmal gilt.
    const user = await db.get('UPDATE app.users SET pw_hash = ?, recovery_hash = NULL WHERE id = ? AND recovery_hash = ? RETURNING id', hash, found?.id ?? 0, hashRecoveryCode(code));
    if (!user) { await loginLimit.fail(key); await accountLimit.fail(account); fail(401, 'Die Angaben oder der Notfallcode stimmen nicht.'); }
    await loginLimit.clear(key);
    await db.run('DELETE FROM app.sessions WHERE user_id = ?', user.id);
    const recoveryCode = await renewRecovery(user.id);
    res.json({ token: await sessions.start(user.id), recoveryCode });
  });

  /** Prüft eine Steam-Anmeldung (OpenID) und liefert die bestätigte Steam-ID. */
  const steamIdFrom = async (input) => {
    const params = {};
    for (const [k, v] of Object.entries(input ?? {})) if (/^openid\.[a-z_]+$/.test(k) && typeof v === 'string') params[k] = v.slice(0, 2000);
    const signed = (params['openid.signed'] ?? '').split(',');
    const id = params['openid.claimed_id']?.match(/^https:\/\/steamcommunity\.com\/openid\/id\/(7656\d{13})$/)?.[1];
    const plausible = id && params['openid.mode'] === 'id_res' && params['openid.op_endpoint'] === 'https://steamcommunity.com/openid/login'
      && ['claimed_id', 'return_to', 'op_endpoint'].every((k) => signed.includes(k)) && OWN_SITE.test(params['openid.return_to'] ?? '');
    if (!plausible || !await sources.steamVerify(params)) fail(400, 'Steam hat die Anmeldung nicht bestätigt. Versuche es noch einmal.');
    return id;
  };

  /**
   * Passwort vergessen ohne Notfallcode: Wer sich bei Steam ausweist, bekommt für jedes damit verbundene Konto einen Schein.
   * Er gilt 15 Minuten und nur, solange das alte Passwort noch besteht, also genau einmal.
   */
  const pwMark = (u) => digest(u.pw_hash).toString('hex').slice(0, 32);
  api.post('/reset/steam', async (req, res) => {
    const id = await steamIdFrom(req.body?.params);
    const users = await db.all('SELECT * FROM app.users WHERE steam_id = ? AND steam_verified ORDER BY id', id);
    if (!users.length) fail(404, 'Mit diesem Steam-Konto ist hier kein Konto verbunden.');
    res.json({ accounts: users.map((u) => ({ username: u.username, ticket: vault.seal(JSON.stringify({ for: 'reset', id: u.id, mark: pwMark(u), until: Date.now() + 15 * 60e3 })) })) });
  });
  api.post('/reset/ticket', async (req, res) => {
    let t; try { t = JSON.parse(vault.open(str(req.body?.ticket, 1000, 'Die Steam-Bestätigung'))); } catch { /* unten */ }
    const user = t?.for === 'reset' && t.until > Date.now() ? await db.get('SELECT * FROM app.users WHERE id = ?', t.id) : null;
    if (!user || pwMark(user) !== t.mark) fail(401, 'Die Steam-Bestätigung ist abgelaufen. Melde dich noch einmal bei Steam an.');
    const hash = await hashPassword(newPassword(req.body?.newPassword));
    if (!await db.run('UPDATE app.users SET pw_hash = ? WHERE id = ? AND pw_hash = ?', hash, user.id, user.pw_hash)) fail(401, 'Die Steam-Bestätigung ist abgelaufen. Melde dich noch einmal bei Steam an.');
    await db.run('DELETE FROM app.sessions WHERE user_id = ?', user.id);
    // Ein vorhandener Notfallcode bleibt gültig, sonst gibt es jetzt den ersten.
    res.json({ token: await sessions.start(user.id), ...(!user.recovery_hash && { recoveryCode: await renewRecovery(user.id) }) });
  });

  api.post('/logout', async (req, res) => { await sessions.end(req); res.json({ ok: true }); });

  api.use(async (req, res, next) => { req.user = await sessions.user(req); if (!req.user) fail(401, 'Bitte melde dich an.'); next(); });

  const badges = async (id) => ({
    recommendations: (await db.get("SELECT COUNT(*)::int n FROM app.recommendations WHERE to_id = ? AND state = 'new'", id)).n,
    requests: (await db.get('SELECT COUNT(*)::int n FROM app.friendships WHERE to_id = ? AND NOT accepted', id)).n,
  });
  api.get('/me', async (req, res) => {
    res.json({ ...publicUser(req.user), inviteCode: inviteCode || null, badges: await badges(req.user.id) });
  });

  /** Ein anderes Steam- oder RetroAchievements-Konto hat auch einen anderen Fortschritt. */
  const forgetProgress = async (userId, source) => {
    if (source === 'steam') await db.run('DELETE FROM app.steam_apps WHERE user_id = ?', userId);
    await db.run(`UPDATE app.entries SET ach_unlocked = NULL, ach_total = NULL, ach_at = 0
    WHERE user_id = ? AND game_id IN (SELECT id FROM app.games WHERE source = ?)`, userId, source);
  };
  api.patch('/me', async (req, res) => {
    const u = req.user; const b = req.body ?? {};
    const set = {};
    if (b.share) for (const k of ['backlog', 'done', 'wishlist']) if (typeof b.share[k] === 'boolean') set[`share_${k}`] = b.share[k];
    for (const [field, col] of [['steamKey', 'steam_key'], ['raKey', 'ra_key']]) {
      if (b[field] === null) set[col] = null;
      else if (b[field]) set[col] = vault.seal(str(b[field], 200, 'Der API-Schlüssel'));
    }
    if ('design' in b) set.design = b.design === null || /^[a-z]{1,20}$/.test(b.design) ? b.design : fail(400, 'Dieses Design gibt es nicht.');
    if ('bio' in b) set.bio = str(b.bio, 300, 'Der Text über dich');
    if ('raUser' in b) set.ra_user = str(b.raUser, 60, 'Der RetroAchievements-Name') || null;
    if ('steamId' in b) {
      const raw = str(b.steamId, 200, 'Die Steam-ID').replace(/\/+$/, '');
      const id = raw.match(/(?:^|\/profiles\/)(7656\d{13})$/)?.[1];
      if (!raw) set.steam_id = null;
      else if (id) set.steam_id = id;
      else {
        const key = vault.open(set.steam_key ?? u.steam_key);
        if (!key) fail(400, 'Bitte gib die 17-stellige Steam-ID ein. Profilnamen lassen sich nur mit Steam-API-Schlüssel auflösen.');
        set.steam_id = await sources.steamResolve(raw.split('/').pop(), key) ?? fail(400, 'Zu diesem Steam-Profil wurde keine ID gefunden.');
      }
    }
    // Gleich beim Speichern prüfen, sonst fällt ein Tippfehler erst später bei den Achievements auf.
    if (set.ra_key || set.ra_user) {
      const key = vault.open(set.ra_key ?? u.ra_key);
      if (key) await sources.raCheck(key, 'ra_user' in set ? set.ra_user : u.ra_user);
    }
    if ('steam_id' in set && set.steam_id !== u.steam_id) set.steam_verified = false;
    for (const [col, v] of Object.entries(set)) await db.run(`UPDATE app.users SET ${col} = ? WHERE id = ?`, v, u.id);
    if ('steam_id' in set && set.steam_id !== u.steam_id) await forgetProgress(u.id, 'steam');
    if ('ra_user' in set && set.ra_user !== u.ra_user) await forgetProgress(u.id, 'ra');
    res.json(publicUser(await db.get('SELECT * FROM app.users WHERE id = ?', u.id)));
  });

  /** Die App schickt ein fertig zugeschnittenes JPEG. Alles andere wird abgelehnt, auch wenn es sich nur so nennt. */
  const jpeg = (image, max) => {
    const data = typeof image === 'string' && image.length <= max ? image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/)?.[1] : null;
    if (!data || Buffer.from(data, 'base64').subarray(0, 3).toString('hex') !== 'ffd8ff') fail(400, 'Dieses Bild lässt sich nicht verwenden.');
    return image;
  };
  api.put('/me/avatar', async (req, res) => {
    const image = jpeg(req.body?.image, 90000);
    await db.run('INSERT INTO app.avatars VALUES (?,?) ON CONFLICT (user_id) DO UPDATE SET image = excluded.image', req.user.id, image);
    res.json({ ok: true });
  });
  api.delete('/me/avatar', async (req, res) => { await db.run('DELETE FROM app.avatars WHERE user_id = ?', req.user.id); res.json({ ok: true }); });
  // Das eigene Hintergrundbild. Freunde laden es über /friends/:id/background.
  api.get('/me/background', async (req, res) => { res.json({ image: (await db.get('SELECT image FROM app.backgrounds WHERE user_id = ?', req.user.id))?.image ?? null }); });
  api.put('/me/background', async (req, res) => {
    const image = jpeg(req.body?.image, 900000); const background = Date.now().toString(36);
    await db.run('INSERT INTO app.backgrounds VALUES (?,?) ON CONFLICT (user_id) DO UPDATE SET image = excluded.image', req.user.id, image);
    await db.run('UPDATE app.users SET background = ? WHERE id = ?', background, req.user.id); res.json({ background });
  });
  api.delete('/me/background', async (req, res) => {
    await db.run('UPDATE app.users SET background = NULL WHERE id = ?', req.user.id); await db.run('DELETE FROM app.backgrounds WHERE user_id = ?', req.user.id); res.json({ ok: true });
  });

  /** Rückkehr von der Steam-Anmeldung (OpenID). Steam bestätigt damit nur die Steam-ID, ein Passwort sieht die App nie. */
  api.post('/me/steam', async (req, res) => {
    const id = await steamIdFrom(req.body?.params);
    await db.run('UPDATE app.users SET steam_id = ?, steam_verified = true WHERE id = ?', id, req.user.id);
    if (id !== req.user.steam_id) await forgetProgress(req.user.id, 'steam');
    res.json({ ok: true });
  });

  const confirmPassword = async (req) => {
    const key = `pw|${req.user.id}`;
    if (await loginLimit.blocked(key)) fail(429, 'Zu viele Versuche. Warte 15 Minuten.');
    if (!await checkPassword(String(req.body?.password ?? '').slice(0, 200), req.user.pw_hash)) { await loginLimit.fail(key); fail(403, 'Das aktuelle Passwort stimmt nicht.'); }
  };
  api.post('/me/password', async (req, res) => {
    const hash = await hashPassword(newPassword(req.body?.newPassword));
    await confirmPassword(req);
    await db.run('UPDATE app.users SET pw_hash = ? WHERE id = ?', hash, req.user.id);
    await db.run('DELETE FROM app.sessions WHERE user_id = ?', req.user.id);
    res.json({ token: await sessions.start(req.user.id) });
  });
  api.post('/me/recovery', async (req, res) => {
    await confirmPassword(req);
    res.json({ recoveryCode: await renewRecovery(req.user.id) });
  });
  api.post('/me/delete', async (req, res) => {
    await confirmPassword(req);
    await db.run('DELETE FROM app.users WHERE id = ?', req.user.id);
    res.json({ ok: true });
  });

  // ---------- Spiele ----------
  const gameJson = (g) => ({
    id: g.id, source: g.source, extId: g.ext_id, title: g.title, cover: g.cover, header: g.header,
    description: g.description, descriptionSource: g.description_source, genres: JSON.parse(g.genres),
    trailer: g.trailer ? JSON.parse(g.trailer) : null, platform: g.platform, platforms: g.platforms ? platformList(JSON.parse(g.platforms)) : [], developer: g.developer, released: g.released,
    price: g.price ? JSON.parse(g.price) : null, offers: g.offers ? JSON.parse(g.offers) : [],
    byHand: byHand(g), storeUrl: g.source === 'steam' ? `https://store.steampowered.com/app/${g.ext_id}/` : null,
  });
  const entryJson = (e, own = true) => e && ({
    id: e.id, status: e.status, rating: e.rating, favorite: e.favorite, achievements: e.ach_total ? { unlocked: e.ach_unlocked, total: e.ach_total } : null, tags: JSON.parse(e.tags), finishedAt: e.finished_at, createdAt: e.created_at,
    ...(own && { notes: e.notes, guides: JSON.parse(e.guides), trailerUrl: e.trailer_url, trailerId: youtubeId(e.trailer_url), description: e.description }),
  });
  const friendsOf = (id) => db.all(
    `SELECT u.* FROM app.friendships f JOIN app.users u ON u.id = CASE WHEN f.from_id = ? THEN f.to_id ELSE f.from_id END
     WHERE f.accepted AND (f.from_id = ? OR f.to_id = ?) ORDER BY lower(u.username)`, id, id, id);
  const shares = (owner, status) => !!owner[SHARE_FLAG[status]];

  /** Spiele aus Datenbanken sieht jeder, selbst angelegte nur, wer sie besitzt, geteilt oder empfohlen bekommt. */
  const gameFor = async (user, id) => {
    const g = await db.get('SELECT * FROM app.games WHERE id = ?', intId(id)) ?? fail(404, 'Dieses Spiel gibt es nicht.');
    if (g.source !== 'manual' || g.owner_id === user.id) return g;
    if (await db.get(`SELECT 1 FROM app.entries WHERE user_id = ? AND game_id = ?
        UNION ALL SELECT 1 FROM app.recommendations WHERE to_id = ? AND game_id = ? LIMIT 1`, user.id, g.id, user.id, g.id)) return g;
    return (await friendsWith(user.id, g.id)).length ? g : fail(404, 'Dieses Spiel gibt es nicht.');
  };
  /** Freunde, die dieses Spiel in einer Liste führen, die sie teilen. */
  const friendsWith = async (userId, gameId) => {
    const friends = await friendsOf(userId);
    if (!friends.length) return [];
    const rows = await db.all(`SELECT user_id, status, rating FROM app.entries WHERE game_id = ? AND user_id IN (${friends.map(() => '?').join(',')})`, gameId, ...friends.map((f) => f.id));
    return friends.flatMap((f) => {
      const e = rows.find((x) => x.user_id === f.id);
      return e && shares(f, e.status) ? [{ id: f.id, username: f.username, status: e.status, rating: e.rating }] : [];
    });
  };

  const META = ['title', 'cover', 'header', 'description', 'description_source', 'genres', 'trailer', 'platform', 'developer', 'released', 'guide_url', 'price', 'platforms'];
  const metaValues = (m) => META.map((k) => (k === 'genres' ? JSON.stringify(m.genres ?? []) : ['trailer', 'price', 'platforms'].includes(k) ? (m[k] ? JSON.stringify(m[k]) : null) : m[k] ?? null));
  const insertGame = async (source, extId, m, ownerId = null) => {
    await db.run(`INSERT INTO app.games (source, ext_id, owner_id, meta_at, price_at, ${META.join(',')}) VALUES (?,?,?,?,?,${META.map(() => '?').join(',')})
            ON CONFLICT (source, ext_id) DO NOTHING`, source, extId, ownerId, Date.now(), Date.now(), ...metaValues(m));
    return await db.get('SELECT * FROM app.games WHERE source = ? AND ext_id = ?', source, extId);
  };
  /** Die Achievements eines Spiels, das sich nicht verbinden lässt: die eigene Liste, sonst die von Steam, sonst die eines Freundes. */
  const handList = async (g, user) => {
    const own = async (id) => JSON.parse((await db.get('SELECT items FROM app.own_lists WHERE user_id = ? AND game_id = ?', id, g.id))?.items ?? 'null');
    const mine = await own(user.id); if (mine) return { items: mine, origin: 'own' };
    const row = await db.get('SELECT * FROM app.achievement_cache WHERE game_id = ?', g.id); let items = JSON.parse(row?.items ?? '[]'); let problem = null;
    if (g.source === 'igdb' && sources.hasIgdb && !(row?.fetched_at > Date.now() - 7 * 24 * HOUR)) {
      try {
        // Ein Spiel kann mehrere Einträge haben, etwa für Demos. Es zählt der mit den meisten Achievements.
        const lists = await cached(`hand:${g.id}`, 5 * 60e3, async () => Promise.all((await sources.igdbSteamApps(g.ext_id)).map(async (app) => ({ app, items: await sources.steamAchievements(app, null) }))));
        const best = lists.sort((a, b) => b.items.length - a.items.length)[0]; items = best?.items ?? [];
        g.steam_app = items.length ? best.app : null;
        await db.run('UPDATE app.games SET steam_app = ? WHERE id = ?', g.steam_app, g.id); await storeAchievements(g.id, items);
      } catch (e) { problem = e.message; console.error('Trophäen:', e.message); }
    }
    if (items.length) return { items, origin: 'steam' };
    for (const f of await friendsWith(user.id, g.id)) { const theirs = await own(f.id); if (theirs) return { items: theirs, origin: 'friend', by: f.username }; }
    return { items: [], origin: null, problem };
  };
  const storeAchievements = (gameId, items) => db.run(
    'INSERT INTO app.achievement_cache VALUES (?,?,?) ON CONFLICT (game_id) DO UPDATE SET items = excluded.items, fetched_at = excluded.fetched_at',
    gameId, JSON.stringify(items), Date.now());
  const raKey = (u) => vault.open(u.ra_key);

  /** Sucht ein Hochkant-Cover, wo Steam keins hat oder RetroAchievements nur die Packung im Querformat zeigt. Einmal je Spiel. */
  const findPortrait = async (g) => {
    let cover = g.cover;
    if (sources.hasIgdb && !(g.source === 'steam' && cover && await sources.imageExists(cover))) cover = await sources.portrait(g.title, g.platform) ?? cover;
    await db.run('UPDATE app.games SET cover = ?, cover_at = ? WHERE id = ?', cover, sources.hasIgdb ? Date.now() : 0, g.id);
    return { ...g, cover };
  };
  const withPortrait = (g) => findPortrait(g).catch((e) => { console.error('Cover:', e.message); return g; });

  const ensureGame = async (user, body) => {
    const extId = String(body.extId ?? '');
    if (!['steam', 'ra', 'igdb'].includes(body.source) || !(body.source === 'igdb' ? /^\d{1,9}-\d{1,4}$/ : /^\d{1,10}$/).test(extId)) fail(400, 'Dieses Spiel ist ungültig.');
    const known = await db.get('SELECT * FROM app.games WHERE source = ? AND ext_id = ?', body.source, extId);
    if (known) return known;
    if (body.source === 'steam') return withPortrait(await insertGame('steam', extId, await sources.steamGame(extId)));
    if (body.source === 'igdb') {
      const m = await sources.igdbGame(extId);
      try { const text = await sources.wikipedia(m.title); if (text) Object.assign(m, { description: text, description_source: 'Wikipedia' }); } catch { /* dann bleibt die englische */ }
      return insertGame('igdb', extId, m);
    }
    const key = raKey(user) ?? fail(400, 'Hinterlege zuerst deinen RetroAchievements-Schlüssel in den Einstellungen.');
    const { game, achievements } = await sources.raGame(extId, key);
    try { game.description = await sources.wikipedia(game.title); if (game.description) game.description_source = 'Wikipedia'; }
    catch { /* Beschreibung kann von Hand ergänzt werden */ }
    const g = await insertGame('ra', extId, game);
    await storeAchievements(g.id, achievements);
    return withPortrait(g);
  };

  async function refreshSteam(games, maxAge) {
    const stale = games.filter((g) => g.source === 'steam' && g.price_at < Date.now() - maxAge);
    if (!stale.length) return;
    const prices = await sources.steamPrices(stale.map((g) => g.ext_id));
    for (const g of stale) {
      if (!prices.has(g.ext_id)) continue;
      const wasFree = g.price && JSON.parse(g.price).free;
      const p = prices.get(g.ext_id) ?? (wasFree ? { free: true } : null);
      await db.run('UPDATE app.games SET price = ?, price_at = ? WHERE id = ?', p && JSON.stringify(p), Date.now(), g.id);
    }
  }
  const GG = 'GG.deals, günstigster Shop';
  const saveOffers = (id, offers) => db.run('UPDATE app.games SET offers = ?, offers_at = ? WHERE id = ?', JSON.stringify(offers), Date.now(), id);
  /** Fällt GOG oder GG.deals aus, bleibt dessen letzter Preis stehen. */
  async function refreshPcShops(games, maxAge) {
    const stale = games.filter((g) => (g.source === 'steam' || (g.source === 'igdb' && g.platform === 'PC')) && g.offers_at < Date.now() - maxAge).slice(0, 40); let problem = null;
    const old = (g, shop) => JSON.parse(g.offers ?? '[]').filter((o) => o.shop === shop); const failed = (e) => { problem = e; };
    const appids = stale.filter((g) => g.source === 'steam').map((g) => g.ext_id);
    const gg = sources.hasGgDeals && appids.length ? await sources.ggDeals(appids).catch(failed) : new Map();
    const compared = (g) => {
      if (!gg) return old(g, GG);
      const o = gg.get(g.ext_id); if (g.source !== 'steam' || !o) return [];
      // GG.deals nennt keinen Normalpreis, deshalb gilt der von Steam.
      const initial = Math.max(o.final, (g.price && JSON.parse(g.price).initial) || 0);
      return [{ ...o, shop: GG, initial, discount: o.final < initial ? Math.round((1 - o.final / initial) * 100) : 0 }];
    };
    for (let i = 0; i < stale.length; i += 5) {
      await Promise.all(stale.slice(i, i + 5).map(async (g) => saveOffers(g.id, [...(await sources.gogOffers(g.title).catch(failed) ?? old(g, 'GOG')), ...compared(g)])));
    }
    if (problem) throw problem;
  }
  async function refreshNintendo(games, maxAge) {
    const stale = games.filter((g) => g.source === 'igdb' && g.platform?.startsWith('Nintendo Switch') && g.offers_at < Date.now() - maxAge).slice(0, 20);
    for (let i = 0; i < stale.length; i += 5) await Promise.all(stale.slice(i, i + 5).map(async (g) => saveOffers(g.id, await sources.nintendoOffers(g.title, g.platform))));
  }
  /** Fällt ein Shop aus, bleiben seine letzten Preise stehen. Liefert die Namen der Ausfälle. */
  async function refreshPrices(games, maxAge = 6 * HOUR) {
    const run = async (name, job, list) => { try { await job(list, maxAge); return null; } catch (e) { console.error('Preise:', name, e.message); return name; } };
    const failed = [await run('Steam', refreshSteam, games)];
    // Steam zuerst, weil der Vergleich dessen Normalpreis braucht.
    const now = await db.all('SELECT * FROM app.games WHERE id IN (SELECT jsonb_array_elements_text(?::text::jsonb)::int)', JSON.stringify(games.map((g) => g.id)));
    failed.push(...await Promise.all([run('Andere PC-Shops', refreshPcShops, now), run('Nintendo eShop', refreshNintendo, now)]));
    return failed.filter(Boolean);
  }

  const searchSteam = (term) => cached(`s:${term.toLowerCase()}`, HOUR, () => sources.steamSearch(term));
  /** RetroAchievements hat keine Suche über alle Konsolen. Die Spielelisten liegen deshalb in der eigenen Datenbank. */
  const searchRa = (term) => {
    const words = norm(term).split(' ').filter(Boolean).slice(0, 8);
    return words.length ? db.all(`SELECT g.id, g.title, g.icon, c.name AS console FROM app.ra_games g JOIN app.ra_consoles c ON c.id = g.console_id WHERE ${words.map(() => 'g.words LIKE ?').join(' AND ')} ORDER BY length(g.title), g.id LIMIT 40`, ...words.map((w) => `%${w}%`)) : [];
  };
  const searchAll = async (user, term) => {
    const ask = {
      steam: searchSteam(term), ra: user.ra_key ? searchRa(term) : [],
      igdb: sources.hasIgdb ? cached(`i:${term.toLowerCase()}`, HOUR, () => sources.igdbSearch(term)) : [],
    };
    const names = { steam: 'Steam', ra: 'RetroAchievements', igdb: 'Die Spieledatenbank' }; const found = {}; const missing = [];
    await Promise.all(Object.entries(ask).map(async ([k, p]) => {
      try { found[k] = await p; } catch (e) { missing.push(names[k]); console.error('Suche:', k, e.message); }
    }));
    const hits = mergeHits(term, found);
    // Was schon in der Sammlung steht, zeigt die Suche mit seiner Liste.
    const mine = new Map((await db.all(`SELECT g.source, g.ext_id, g.id, e.status FROM app.entries e JOIN app.games g ON g.id = e.game_id
      WHERE e.user_id = ? AND g.source || ':' || g.ext_id IN (SELECT jsonb_array_elements_text(?::text::jsonb))`, user.id, JSON.stringify(hits.flatMap((h) => h.options.map((o) => `${o.source}:${o.extId}`))))).map((x) => [`${x.source}:${x.ext_id}`, { gameId: x.id, status: x.status }]));
    for (const h of hits) for (const o of h.options) o.entry = mine.get(`${o.source}:${o.extId}`) ?? null;
    return { hits, missing };
  };
  api.get('/search', async (req, res) => {
    const term = str(req.query.q, 100, 'Der Suchbegriff');
    res.json(term.length < 2 ? { hits: [], missing: [] } : await searchAll(req.user, term));
  });
  /** Alle Fassungen eines Spiels, zu denen ein Eintrag wechseln kann. */
  api.get('/games/:id/versions', async (req, res) => {
    const g = await gameFor(req.user, req.params.id); if (g.source === 'manual') return res.json({ options: [], missing: [] });
    const title = plainTitle(g.title).replace(/[™®©]/g, '').trim().slice(0, 100);
    // „Skyrim Special Edition“ führt die Spieledatenbank oft nur unter dem Namen ohne Zusatz.
    const short = title.replace(/(\s*[-–—:]\s*|\s+)(the\s+)?((remastered|remaster|game of the year|goty|definitive|complete|special|ultimate|deluxe|enhanced|gold|standard|legendary|anniversary)\s*)+(edition)?$/i, '').trim();
    const same = (o) => o.source === g.source && (o.extId === g.ext_id || (g.source === 'igdb' && o.extId.split('-')[0] === g.ext_id.split('-')[0]));
    const missing = new Set(); let options = [];
    for (const term of new Set([title, short])) {
      if (term.length < 2) continue;
      const found = await searchAll(req.user, term); found.missing.forEach((m) => missing.add(m));
      const own = found.hits.find((h) => h.options.some(same));
      const pick = own?.options.length > 1 ? own : found.hits.find((h) => h.options.length > 1 && norm(plainTitle(h.title)) === norm(term));
      if (pick) { options = pick.options; break; }
    }
    res.json({ options: options.filter((o) => o.source !== g.source || o.extId !== g.ext_id), missing: [...missing] });
  });
  /** Lädt die Spielelisten der Konsolen, eine je Aufruf, die bekannten zuerst. Die App ruft das auf, solange more gesetzt ist, und danach erst wieder nach einer Woche. */
  api.post('/search/prepare', async (req, res) => {
    const key = raKey(req.user); const old = Date.now() - 7 * 24 * HOUR; if (!key) return res.json({ more: false });
    try {
      if (!await db.get('SELECT 1 FROM app.ra_consoles WHERE listed_at > ?', old)) {
        await db.run(`INSERT INTO app.ra_consoles (id, name, listed_at) SELECT x.id, x.name, ?::float8 FROM jsonb_to_recordset(?::text::jsonb) AS x(id int, name text)
          ON CONFLICT (id) DO UPDATE SET name = excluded.name, listed_at = excluded.listed_at`, Date.now(), JSON.stringify(await sources.raConsoles(key)));
      }
      const due = await db.all("SELECT id FROM app.ra_consoles WHERE fetched_at < ? ORDER BY array_position(string_to_array(?, '|'), name), id LIMIT 2", old, Object.keys(RETRO).join('|'));
      for (const { id } of due.slice(0, 1)) {
        const games = (await sources.raGames(id, key)).map((g) => ({ id: Number(g.extId), title: g.title, icon: g.cover, words: norm(g.title) }));
        await db.run(`INSERT INTO app.ra_games (id, console_id, title, icon, words) SELECT x.id, ?::int, x.title, x.icon, x.words FROM jsonb_to_recordset(?::text::jsonb) AS x(id int, title text, icon text, words text)
          ON CONFLICT (id) DO UPDATE SET console_id = excluded.console_id, title = excluded.title, icon = excluded.icon, words = excluded.words`, id, JSON.stringify(games));
        await db.run('UPDATE app.ra_consoles SET fetched_at = ? WHERE id = ?', Date.now(), id);
      }
      res.json({ more: due.length > 1 });
    } catch (e) { console.error('RetroAchievements, Spielelisten:', e.message); res.json(e.status === 429 ? { more: true, wait: 60 } : { more: false }); }
  });

  const entryOf = (userId, gameId) => db.get('SELECT * FROM app.entries WHERE user_id = ? AND game_id = ?', userId, gameId);
  /** Merkt Änderungen für den Feed der Freunde. Schnelle Korrekturen ersetzen den vorigen Eintrag, statt sich zu stapeln. */
  const note = async (userId, gameId, kind, status = null) => {
    const now = Date.now();
    if (kind === 'status' && await db.run("UPDATE app.activity SET status = ? WHERE user_id = ? AND game_id = ? AND kind = 'added' AND created_at > ?", status, userId, gameId, now - 10 * 60e3)) return;
    await db.run('DELETE FROM app.activity WHERE user_id = ? AND game_id = ? AND kind = ? AND created_at > ?', userId, gameId, kind, now - 24 * HOUR);
    await db.run('INSERT INTO app.activity (user_id, game_id, kind, status, created_at) VALUES (?,?,?,?,?)', userId, gameId, kind, status, now);
  };
  const addEntry = async (user, game, status) => {
    if (!STATUSES.includes(status)) fail(400, 'Bitte wähle eine Liste.');
    if (await entryOf(user.id, game.id)) fail(409, 'Dieses Spiel steht schon in deiner Sammlung.');
    await db.run('INSERT INTO app.entries (user_id, game_id, status, tags, created_at, finished_at) VALUES (?,?,?,?,?,?)',
      user.id, game.id, status, game.genres, Date.now(), status === 'done' ? Date.now() : null);
    await note(user.id, game.id, 'added', status);
  };

  const manualMeta = (b) => ({
    title: str(b.title, 200, 'Der Titel') || fail(400, 'Bitte gib einen Titel ein.'),
    cover: webUrl(b.cover, 'Die Cover-Adresse'), description: str(b.description, 3000, 'Die Beschreibung') || null,
    platform: str(b.platform, 60, 'Die Plattform') || null, genres: tagList(b.tags ?? []),
  });
  api.post('/entries', async (req, res) => {
    const b = req.body ?? {};
    let game;
    if (!STATUSES.includes(b.status)) fail(400, 'Bitte wähle eine Liste.');
    if (b.gameId) game = await gameFor(req.user, b.gameId);
    else if (b.source === 'manual') {
      const trailer = webUrl(b.trailerUrl, 'Der Trailer-Link');
      if (trailer && !youtubeId(trailer)) fail(400, 'Der Trailer-Link muss zu einem YouTube-Video führen.');
      game = await insertGame('manual', crypto.randomUUID(), manualMeta(b), req.user.id);
      await addEntry(req.user, game, b.status);
      if (trailer) await db.run('UPDATE app.entries SET trailer_url = ? WHERE user_id = ? AND game_id = ?', trailer, req.user.id, game.id);
      return res.status(201).json({ gameId: game.id });
    } else game = await ensureGame(req.user, b);
    await addEntry(req.user, game, b.status);
    res.status(201).json({ gameId: game.id });
  });

  // ---------- Steam-Bibliothek ----------
  const appidList = (v, max) => {
    if (!Array.isArray(v) || !v.length || v.length > max || !v.every((x) => /^[1-9]\d{0,9}$/.test(String(x)) && Number(x) < 2 ** 32)) fail(400, 'Diese Spieleliste ist ungültig.');
    return [...new Set(v.map(String))];
  };
  const ownedSteam = async (userId) => new Map((await db.all("SELECT g.ext_id, e.status FROM app.entries e JOIN app.games g ON g.id = e.game_id WHERE e.user_id = ? AND g.source = 'steam'", userId)).map((x) => [x.ext_id, x.status]));
  const ownedJson = (g, have) => ({ extId: g.id, title: g.title, thumb: g.thumb, gone: !!g.gone, have: have.get(g.id) ?? null });
  api.post('/steam/library', async (req, res) => {
    const games = await sources.steamApps(appidList(req.body?.appids, 1000));
    const have = await ownedSteam(req.user.id);
    res.json(games.map((g) => ownedJson(g, have)));
  });
  /** Für CSV-Dateien ohne Steam-Nummern. */
  api.post('/steam/titles', async (req, res) => {
    const titles = req.body?.titles;
    if (!Array.isArray(titles) || !titles.length || titles.length > 40) fail(400, 'Diese Titelliste ist ungültig.');
    const list = await sources.steamByTitles(titles.map((t) => str(t, 200, 'Ein Titel')), searchSteam);
    const have = await ownedSteam(req.user.id);
    res.json(list.map((x) => ({ title: x.title, exact: x.exact, game: x.game && ownedJson(x.game, have) })));
  });
  /** Titel und Bilder kommen immer frisch von Steam, nie vom Browser, weil sich alle Nutzer die Spieldaten teilen. */
  api.post('/steam/import', async (req, res) => {
    const status = req.body?.status;
    if (!STATUSES.includes(status) || status === 'wishlist') fail(400, 'Bitte wähle eine Liste.');
    const games = await sources.steamApps(appidList(req.body?.appids, 200));
    // meta_at 0: Beschreibung, Trailer und Preis lädt die App beim ersten Öffnen des Spiels nach.
    await db.run(`INSERT INTO app.games (source, ext_id, title, cover, header, genres, platform)
            SELECT 'steam', x.id, x.title, x.cover, x.header, x.genres::text, 'Steam' FROM jsonb_to_recordset(?::text::jsonb) AS x(id text, title text, cover text, header text, genres jsonb)
            ON CONFLICT (source, ext_id) DO NOTHING`, JSON.stringify(games));
    const added = await db.run(`INSERT INTO app.entries (user_id, game_id, status, tags, created_at)
            SELECT ?::int, g.id, ?, g.genres, ? FROM app.games g WHERE g.source = 'steam' AND g.ext_id IN (SELECT jsonb_array_elements_text(?::text::jsonb))
            ON CONFLICT (user_id, game_id) DO NOTHING`, req.user.id, status, Date.now(), JSON.stringify(games.map((g) => g.id)));
    // Große Bibliotheken kommen in mehreren Teilen an und sollen im Feed eine Meldung bleiben.
    if (added && !await db.run("UPDATE app.activity SET count = count + ? WHERE user_id = ? AND kind = 'import' AND status = ? AND created_at > ?", added, req.user.id, status, Date.now() - 10 * 60e3)) {
      await db.run("INSERT INTO app.activity (user_id, kind, status, count, created_at) VALUES (?, 'import', ?, ?, ?)", req.user.id, status, added, Date.now());
    }
    res.json({ added });
  });

  const listEntries = async (userId, own) => {
    const entries = await db.all('SELECT * FROM app.entries WHERE user_id = ? ORDER BY created_at DESC, id DESC', userId);
    const games = new Map((await db.all('SELECT g.* FROM app.games g JOIN app.entries e ON e.game_id = g.id WHERE e.user_id = ?', userId)).map((g) => [g.id, g]));
    return entries.filter((e) => games.has(e.game_id)).map((e) => ({ game: gameJson(games.get(e.game_id)), entry: entryJson(e, own) }));
  };
  const wishlistGames = (userId) => db.all("SELECT g.* FROM app.entries e JOIN app.games g ON g.id = e.game_id WHERE e.user_id = ? AND e.status = 'wishlist'", userId);

  api.get('/entries', async (req, res) => res.json(await listEntries(req.user.id, true)));
  api.get('/wishlist', async (req, res) => {
    const missing = await refreshPrices(await wishlistGames(req.user.id), req.query.neu ? 5 * 60e3 : undefined);
    const times = (await wishlistGames(req.user.id)).map((g) => Math.max(g.source === 'steam' ? g.price_at : 0, g.offers_at)).filter(Boolean);
    res.json({ missing, checkedAt: times.length ? Math.min(...times) : null, items: (await listEntries(req.user.id, true)).filter((x) => x.entry.status === 'wishlist') });
  });

  api.get('/games/:id', async (req, res) => {
    let g = await gameFor(req.user, req.params.id);
    if (g.source === 'steam' && g.meta_at < Date.now() - 7 * 24 * HOUR) {
      try {
        const m = await sources.steamGame(g.ext_id);
        m.cover = g.cover ?? m.cover;
        await db.run(`UPDATE app.games SET meta_at = ?, price_at = ?, ${META.map((k) => `${k} = ?`).join(',')} WHERE id = ?`, Date.now(), Date.now(), ...metaValues(m), g.id);
      } catch { /* die gespeicherten Daten reichen */ }
    } else if (g.source === 'igdb' && !g.platforms) {
      try { await db.run('UPDATE app.games SET platforms = ? WHERE id = ?', JSON.stringify((await sources.igdbGame(g.ext_id)).platforms), g.id); } catch { /* dann ohne Auswahl */ }
    }
    await refreshPrices([await db.get('SELECT * FROM app.games WHERE id = ?', g.id)]);
    g = await db.get('SELECT * FROM app.games WHERE id = ?', g.id);
    const friends = await friendsWith(req.user.id, g.id);
    res.json({ game: { ...gameJson(g), editable: g.source === 'manual' && g.owner_id === req.user.id }, entry: entryJson(await entryOf(req.user.id, g.id)) ?? null, guides: guideLinks(g), friends });
  });

  api.patch('/games/:id', async (req, res) => {
    const g = await gameFor(req.user, req.params.id);
    if (g.source !== 'manual' || g.owner_id !== req.user.id) fail(403, 'Nur selbst angelegte Spiele lassen sich ändern.');
    const m = manualMeta({ ...req.body, tags: [] });
    await db.run('UPDATE app.games SET title = ?, cover = ?, platform = ? WHERE id = ?', m.title, m.cover, m.platform, g.id);
    res.json({ ok: true });
  });

  api.patch('/entries/:gameId', async (req, res) => {
    const e = await entryOf(req.user.id, intId(req.params.gameId)) ?? fail(404, 'Dieses Spiel steht nicht in deiner Sammlung.');
    const b = req.body ?? {}; const set = {};
    if ('status' in b) {
      if (!STATUSES.includes(b.status)) fail(400, 'Diese Liste gibt es nicht.');
      set.status = b.status;
      if (b.status === 'done' && e.status !== 'done') set.finished_at = Date.now();
      if (b.status !== 'done') set.finished_at = null;
    }
    if ('rating' in b) {
      const r = b.rating;
      if (r !== null && !(typeof r === 'number' && r >= 0.5 && r <= 5 && Number.isInteger(r * 2))) fail(400, 'Bewertungen gehen von einem halben bis fünf Sterne.');
      set.rating = r;
    }
    if ('favorite' in b) { if (typeof b.favorite !== 'boolean') fail(400, 'Diese Angabe ist ungültig.'); set.favorite = b.favorite; }
    if ('notes' in b) set.notes = str(b.notes, 5000, 'Die Notiz');
    if ('tags' in b) set.tags = JSON.stringify(tagList(b.tags));
    if ('description' in b) set.description = str(b.description, 3000, 'Die Beschreibung') || null;
    if ('trailerUrl' in b) {
      set.trailer_url = webUrl(b.trailerUrl, 'Der Trailer-Link');
      if (set.trailer_url && !youtubeId(set.trailer_url)) fail(400, 'Der Trailer-Link muss zu einem YouTube-Video führen.');
    }
    if ('guides' in b) {
      if (!Array.isArray(b.guides) || b.guides.length > 20) fail(400, 'Höchstens 20 eigene Guides pro Spiel.');
      set.guides = JSON.stringify(b.guides.map((x) => {
        const url = webUrl(x?.url, 'Der Guide-Link') ?? fail(400, 'Bitte gib einen Link zum Guide ein.');
        return { url, title: str(x.title, 120, 'Der Guide-Titel') || new URL(url).hostname };
      }));
    }
    for (const [col, v] of Object.entries(set)) await db.run(`UPDATE app.entries SET ${col} = ? WHERE id = ?`, v, e.id);
    if (set.status && set.status !== e.status) await note(req.user.id, e.game_id, 'status', set.status);
    if (set.rating && set.rating !== e.rating) await note(req.user.id, e.game_id, 'rating');
    res.json(entryJson(await entryOf(req.user.id, e.game_id)));
  });
  /** Dasselbe Spiel auf einer anderen Plattform. Bewertung, Notizen und alles andere ziehen mit um. */
  api.put('/entries/:gameId/platform', async (req, res) => {
    const g = await gameFor(req.user, req.params.gameId); const b = req.body ?? {};
    const e = await entryOf(req.user.id, g.id) ?? fail(404, 'Dieses Spiel steht nicht in deiner Sammlung.');
    if (g.source === 'manual' || (!b.source && g.source !== 'igdb')) fail(400, 'Bei diesem Spiel lässt sich die Plattform so nicht wechseln.');
    const to = await ensureGame(req.user, b.source ? b : { source: 'igdb', extId: `${g.ext_id.split('-')[0]}-${intId(b.platform)}` });
    if (to.id !== g.id) {
      if (await entryOf(req.user.id, to.id)) fail(409, `Die Fassung für ${to.platform} steht schon in deiner Sammlung.`);
      await db.run(`UPDATE app.entries SET game_id = ?, ach_unlocked = NULL, ach_total = NULL, ach_at = 0, dlcs = '{}' WHERE id = ?`, to.id, e.id);
      await db.run('UPDATE app.activity SET game_id = ? WHERE user_id = ? AND game_id = ?', to.id, req.user.id, g.id);
      // Zwischen zwei Konsolen bleiben Haken und eigene Liste erhalten.
      if (byHand(g) && byHand(to)) {
        await db.run('INSERT INTO app.own_lists SELECT user_id, ?::int, items FROM app.own_lists WHERE user_id = ? AND game_id = ? ON CONFLICT DO NOTHING', to.id, req.user.id, g.id);
        await db.run('INSERT INTO app.ticks SELECT user_id, ?::int, ach_id FROM app.ticks WHERE user_id = ? AND game_id = ? ON CONFLICT DO NOTHING', to.id, req.user.id, g.id);
      }
    }
    res.json({ gameId: to.id });
  });
  api.delete('/entries/:gameId', async (req, res) => {
    const id = intId(req.params.gameId);
    await db.run('DELETE FROM app.entries WHERE user_id = ? AND game_id = ?', req.user.id, id);
    await db.run('DELETE FROM app.activity WHERE user_id = ? AND game_id = ?', req.user.id, id);
    // Selbst angelegte Spiele verschwinden, sobald sie niemand mehr führt oder empfohlen bekommen hat.
    await db.run(`DELETE FROM app.games WHERE id = ? AND source = 'manual' AND NOT EXISTS (SELECT 1 FROM app.entries WHERE game_id = app.games.id)
            AND NOT EXISTS (SELECT 1 FROM app.recommendations WHERE game_id = app.games.id AND state = 'new')`, id);
    res.json({ ok: true });
  });

  // ---------- Achievements ----------
  const saveProgress = (userId, gameId, unlocked, total) => db.run('UPDATE app.entries SET ach_unlocked = ?, ach_total = ?, ach_at = ? WHERE user_id = ? AND game_id = ?', unlocked, total, Date.now(), userId, gameId);
  /**
   * Holt den Fortschritt für ein paar Spiele nach, die lange nicht geprüft wurden. Die App ruft das wiederholt auf, solange more gesetzt ist.
   * RetroAchievements liefert alles auf einmal, Steam nur Spiel für Spiel.
   * Mit ?von=ID geht es um einen Freund, der seine App vielleicht länger nicht geöffnet hat, und nur um Listen, die er teilt.
   */
  api.post('/achievements/sync', async (req, res) => {
    const u = req.query.von ? await friendOr404(req.user, req.query.von) : req.user; const now = Date.now(); const done = [];
    const open = STATUSES.filter((s) => s !== 'wishlist' && (u.id === req.user.id || shares(u, s)));
    const due = (source, wait) => db.all(`SELECT e.game_id, g.ext_id, c.items FROM app.entries e JOIN app.games g ON g.id = e.game_id LEFT JOIN app.achievement_cache c ON c.game_id = g.id AND g.source = 'ra'
      WHERE e.user_id = ? AND g.source = ? AND e.status = ANY(string_to_array(?, ',')) AND e.ach_at < (CASE WHEN e.ach_total > 0 AND e.ach_unlocked >= e.ach_total THEN ? ELSE ? END)::float8
      ORDER BY e.ach_at, array_position(ARRAY['done','playing','dropped','backlog'], e.status), e.id DESC`, u.id, source, open.join(','), now - 30 * 24 * HOUR, now - wait);
    const save = async (gameId, p) => { await saveProgress(u.id, gameId, p.unlocked, p.total); done.push({ gameId, achievements: p.total ? p : null }); };
    const key = raKey(u);
    const retro = key && u.ra_user ? await due('ra', 6 * HOUR) : [];
    if (retro.length) {
      try {
        const all = await sources.raProgress(key, u.ra_user);
        for (const g of retro) await save(g.game_id, all.get(g.ext_id) ?? { unlocked: 0, total: g.items ? JSON.parse(g.items).length : 0 });
      } catch (e) { console.error('RetroAchievements, Übersicht:', e.status ?? '', e.message); }
    }
    const steam = u.steam_id ? await due('steam', 3 * 24 * HOUR) : []; const batch = steam.slice(0, 6); let broken = false;
    await Promise.all(batch.map(async (g) => {
      try {
        const m = await sources.steamUnlockedPublic(g.ext_id, u.steam_id);
        // Ohne Auskunft (privat oder keine Achievements) bleibt der letzte bekannte Stand stehen.
        if (m) await save(g.game_id, { unlocked: m.size, total: m.total });
        else await db.run('UPDATE app.entries SET ach_at = ? WHERE user_id = ? AND game_id = ?', now, u.id, g.game_id);
      } catch (e) { broken = true; console.error('Steam, Übersicht:', e.message); }
    }));
    // Fehlende Hochkant-Cover: Steam zu fragen geht schnell, die Spieledatenbank erlaubt nur wenige Anfragen pro Sekunde.
    const covers = []; let bareLeft = false;
    if (sources.hasIgdb && u.id === req.user.id) {
      const bare = await db.all("SELECT g.* FROM app.entries e JOIN app.games g ON g.id = e.game_id WHERE e.user_id = ? AND g.source IN ('steam', 'ra') AND g.cover_at = 0 ORDER BY g.source, e.id DESC LIMIT 41", u.id);
      try {
        const known = bare.slice(0, 40); const good = await Promise.all(known.map((g) => g.source === 'steam' && sources.imageExists(g.cover)));
        const fine = known.filter((_, i) => good[i]).map((g) => g.id); const search = known.filter((_, i) => !good[i]);
        if (fine.length) await db.run('UPDATE app.games SET cover_at = ? WHERE id IN (SELECT jsonb_array_elements_text(?::text::jsonb)::int)', now, JSON.stringify(fine));
        for (const g of search.slice(0, 5)) { const { cover } = await findPortrait(g); if (cover !== g.cover) covers.push({ gameId: g.id, cover }); }
        bareLeft = bare.length > 40 || search.length > 5;
      } catch (e) { console.error('Cover:', e.message); }
    }
    res.json({ updated: done, covers, more: (!broken && steam.length > batch.length) || bareLeft });
  });
  /** Mit ?von=ID kommt der Fortschritt eines Freundes, sofern er das Spiel in einer geteilten Liste führt. */
  api.get('/games/:id/achievements', async (req, res) => {
    const g = await gameFor(req.user, req.params.id); const u = req.user;
    const friend = req.query.von ? (await friendsWith(u.id, g.id)).find((f) => f.id === intId(req.query.von)) ?? fail(404, 'Diese Achievements werden nicht mit dir geteilt.') : null;
    const owner = friend ? await db.get('SELECT * FROM app.users WHERE id = ?', friend.id) : u;
    if (!byHand(g) && !['steam', 'ra'].includes(g.source)) return res.json({ state: 'none', items: [] });
    const hand = byHand(g) ? await handList(g, owner) : null;
    const row = hand ? null : await db.get('SELECT * FROM app.achievement_cache WHERE game_id = ?', g.id);
    let items = row && JSON.parse(row.items);
    // Listen aus der Zeit vor der DLC-Zuordnung kennen set noch nicht.
    const stale = !row || row.fetched_at < Date.now() - 24 * HOUR || (g.source === 'steam' && items.length > 0 && items[0].set === undefined);
    let unlocked = null; let progress = 'not_connected'; let problem = null;

    if (hand) {
      if (hand.problem) return res.json({ state: 'unavailable', message: hand.problem, items: [] });
      items = hand.items; progress = 'ok';
      unlocked = new Map((await db.all('SELECT ach_id FROM app.ticks WHERE user_id = ? AND game_id = ?', owner.id, g.id)).map((t) => [t.ach_id, null]));
    } else if (g.source === 'ra') {
      // Der Fortschritt ist bei RetroAchievements öffentlich, deshalb genügt irgendein gültiger Schlüssel. Der eigene hat Vorrang.
      const key = raKey(u) ?? raKey(owner);
      if (!key && !items) return res.json({ state: 'needs_ra_key', items: [] });
      if (key && (stale || owner.ra_user)) {
        try {
          const d = await cached(`ra:${owner.id}:${g.id}:${owner.ra_user}`, 5 * 60e3, () => sources.raGame(g.ext_id, key, owner.ra_user));
          items = d.achievements; await storeAchievements(g.id, items);
          if (owner.ra_user) { unlocked = d.unlocked; progress = 'ok'; }
        } catch (e) { problem = e.message; if (owner.ra_user) progress = 'failed'; console.error('RetroAchievements, Fortschritt:', e.status ?? '', e.message); }
      }
    } else {
      // Bei Freunden zählt nur, was ihr Steam-Profil öffentlich zeigt, nie ihr hinterlegter Schlüssel.
      const key = vault.open(u.steam_key); const ownKey = friend ? null : key;
      if (stale) {
        try { items = await sources.steamAchievements(g.ext_id, key); await storeAchievements(g.id, items); }
        catch (e) { problem = e.message; }
      }
      if (owner.steam_id && items?.length) {
        try {
          unlocked = await cached(`st:${owner.id}:${g.id}:${owner.steam_id}:${!!ownKey}`, 10 * 60e3,
            () => (ownKey ? sources.steamUnlocked(g.ext_id, ownKey, owner.steam_id) : sources.steamUnlockedPublic(g.ext_id, owner.steam_id)));
          progress = unlocked ? 'ok' : 'private';
        } catch (e) { problem = e.message; progress = 'failed'; console.error('Steam, Fortschritt:', e.status ?? '', e.message); }
      }
    }
    if (!items) return res.json({ state: 'unavailable', message: problem, items: [] });

    if (unlocked && items.length) await saveProgress(owner.id, g.id, items.filter((a) => unlocked.has(a.id)).length, items.length);

    const marks = await db.all('SELECT user_id, ach_id, no FROM app.missable WHERE game_id = ?', g.id);
    const mine = new Set(marks.filter((m) => m.user_id === u.id && !m.no).map((m) => m.ach_id)); const denied = new Set(marks.filter((m) => m.user_id === u.id && m.no).map((m) => m.ach_id));
    const hinted = new Map(); for (const h of hintsOf(g)) for (const a of h.ids) if (!hinted.has(a) && !denied.has(a)) hinted.set(a, { title: h.title, url: h.url });
    const names = new Map(marks.length ? (await friendsOf(u.id)).map((f) => [f.id, f.username]) : []);
    const byFriend = new Map();
    for (const m of marks) if (!m.no && names.has(m.user_id)) byFriend.set(m.ach_id, [...(byFriend.get(m.ach_id) ?? []), names.get(m.user_id)]);
    // Eigene Zuordnung zu einem DLC zuerst, dann die mitgelieferte, dann die von Freunden.
    const official = items.some((a) => a.set?.official); let dlcs = []; const own = new Map(); const theirs = new Map();
    if (g.source === 'steam' && items.length && !official) {
      try { dlcs = await dlcsOf(g); } catch { /* dann lässt sich gerade nichts zuordnen */ }
      const rows = await db.all('SELECT user_id, ach_id, dlc FROM app.ach_sets WHERE game_id = ?', g.id); const circle = new Set(rows.length ? (await friendsOf(u.id)).map((f) => f.id) : []);
      for (const x of rows) if (x.user_id === u.id) own.set(x.ach_id, x.dlc); else if (circle.has(x.user_id)) theirs.set(x.ach_id, x.dlc);
    }
    const named = new Map(dlcs.map((d) => [d.id, d.name]));
    const setOf = (a) => {
      const pick = own.get(a.id) ?? (a.set ? undefined : theirs.get(a.id));
      if (pick === '') return null;
      const s = pick && named.has(pick) ? { dlc: pick, name: named.get(pick) } : a.set; return s ? { dlc: s.dlc, name: s.name } : null;
    };
    res.json({
      origin: hand?.origin ?? undefined, by: hand?.by, scan: hasGuides(g) && items.length > 0 && scanDue(g), assign: dlcs.length > 0, state: items.length ? 'ok' : 'none', progress, message: progress === 'failed' && !friend ? problem : undefined,
      items: items.map(({ missable, ...a }) => ({
        ...a, set: setOf(a), unlocked: unlocked ? unlocked.has(a.id) : null, unlockedAt: unlocked?.get(a.id) ?? null,
        missable: { official: !!missable, mine: mine.has(a.id), friends: byFriend.get(a.id) ?? [], guide: hinted.get(a.id) ?? null },
      })),
    });
  });
  // Auch eine Trophäenliste, die von Steam stammt, trägt die Kennungen von Steam.
  const appOf = (g) => (g.source === 'steam' ? g.ext_id : g.steam_app); const hasGuides = (g) => !!appOf(g);
  const hintsOf = (g) => (!hasGuides(g) ? [] : listedMissable(appOf(g)) ?? JSON.parse(g.hints ?? '[]'));
  const scanDue = (g) => !listedMissable(appOf(g)) && g.hints_at < Date.now() - 60 * 24 * HOUR && g.hints_try < Date.now() - HOUR;
  /** Wertet Guides zu einem Spiel aus, für alle Nutzer zusammen nur alle 60 Tage und nie mehr als ein Spiel je Minute. */
  api.post('/games/:id/missable-scan', async (req, res) => {
    const g = await gameFor(req.user, req.params.id);
    if (!hasGuides(g) || !scanDue(g) || (await db.get('SELECT count(*)::int AS n FROM app.games WHERE hints_try > ?', Date.now() - 60e3)).n >= 1) return res.json({ changed: false });
    await db.run('UPDATE app.games SET hints_try = ? WHERE id = ?', Date.now(), g.id);
    try {
      const hints = await sources.steamMissable(appOf(g));
      await db.run('UPDATE app.games SET hints = ?, hints_at = ? WHERE id = ?', JSON.stringify(hints), Date.now(), g.id);
      res.json({ changed: hints.length > 0 });
    } catch (e) { console.error('Guides:', e.message); res.json({ changed: false }); }
  });

  // ---------- DLCs ----------
  const dlcsOf = async (g) => {
    if (!['steam', 'igdb'].includes(g.source)) return [];
    if (g.dlcs && g.dlcs_at > Date.now() - 7 * 24 * HOUR) return JSON.parse(g.dlcs);
    return cached(`dlc:${g.id}`, HOUR, async () => {
      try {
        const list = g.source === 'steam' ? await sources.steamDlcs(g.ext_id, g.title, knownDlcs(g.ext_id)) : await sources.igdbDlcs(g.ext_id);
        await db.run('UPDATE app.games SET dlcs = ?, dlcs_at = ? WHERE id = ?', JSON.stringify(list), Date.now(), g.id);
        return list;
      } catch (e) { if (g.dlcs) return JSON.parse(g.dlcs); throw e; }
    });
  };
  api.get('/games/:id/dlcs', async (req, res) => {
    const g = await gameFor(req.user, req.params.id); const e = await entryOf(req.user.id, g.id); const mine = JSON.parse(e?.dlcs ?? '{}');
    const bought = g.source === 'steam' ? await db.get('SELECT ids FROM app.steam_apps WHERE user_id = ?', req.user.id) : null; const has = new Set(JSON.parse(bought?.ids ?? '[]'));
    res.json({ imported: !!bought, items: (await dlcsOf(g)).map((d) => ({ ...d, mine: mine[d.id] ?? null, steam: has.has(Number(d.id)) })) });
  });
  api.put('/games/:id/dlcs/:dlc', async (req, res) => {
    const g = await gameFor(req.user, req.params.id); const e = await entryOf(req.user.id, g.id) ?? fail(404, 'Dieses Spiel steht nicht in deiner Sammlung.');
    if (!(await dlcsOf(g)).some((d) => d.id === req.params.dlc)) fail(404, 'Dieses DLC gibt es nicht.');
    await db.run('UPDATE app.entries SET dlcs = ? WHERE id = ?', JSON.stringify({ ...JSON.parse(e.dlcs), [req.params.dlc]: !!req.body?.on }), e.id);
    res.json({ ok: true });
  });
  /** Nummern aller Spiele und DLCs im Steam-Konto. Steam zeigt sie nur dem Besitzer selbst, deshalb kommen sie aus dessen Browser. */
  api.put('/me/steam-apps', async (req, res) => {
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 11000 || !ids.every((x) => Number.isInteger(x) && x > 0 && x < 2 ** 32)) fail(400, 'In diesem Text stehen keine Steam-Käufe.');
    await db.run('INSERT INTO app.steam_apps VALUES (?,?) ON CONFLICT (user_id) DO UPDATE SET ids = excluded.ids', req.user.id, JSON.stringify([...new Set(ids)]));
    res.json({ ok: true });
  });
  api.put('/games/:id/sets', async (req, res) => {
    const g = await gameFor(req.user, req.params.id); const { achievementIds: picked, dlc } = req.body ?? {};
    const known = new Set(JSON.parse((await db.get('SELECT items FROM app.achievement_cache WHERE game_id = ?', g.id))?.items ?? '[]').map((a) => a.id));
    if (g.source !== 'steam' || !Array.isArray(picked) || !picked.length || picked.length > 1000 || !picked.every((x) => known.has(x))) fail(400, 'Wähle zuerst Achievements aus.');
    if (dlc !== '' && !(await dlcsOf(g)).some((d) => d.id === dlc)) fail(404, 'Dieses DLC gibt es nicht.');
    await db.run(`INSERT INTO app.ach_sets (user_id, game_id, ach_id, dlc) SELECT ?::int, ?::int, x, ?::text FROM jsonb_array_elements_text(?::text::jsonb) AS x
      ON CONFLICT (user_id, game_id, ach_id) DO UPDATE SET dlc = excluded.dlc`, req.user.id, g.id, dlc, JSON.stringify([...new Set(picked)]));
    res.json({ ok: true });
  });

  // ---------- Von Hand abhaken ----------
  const byHandOr400 = async (req) => {
    const g = await gameFor(req.user, req.params.id); if (!byHand(g)) fail(400, 'Bei diesem Spiel lassen sich Achievements nicht von Hand pflegen.');
    if (!await entryOf(req.user.id, g.id)) fail(404, 'Dieses Spiel steht nicht in deiner Sammlung.');
    return g;
  };
  const storeOwn = (userId, gameId, items) => db.run('INSERT INTO app.own_lists VALUES (?,?,?) ON CONFLICT (user_id, game_id) DO UPDATE SET items = excluded.items', userId, gameId, JSON.stringify(items));
  const countTicks = async (userId, gameId, items) => {
    const ticked = new Set((await db.all('SELECT ach_id FROM app.ticks WHERE user_id = ? AND game_id = ?', userId, gameId)).map((t) => t.ach_id));
    await saveProgress(userId, gameId, items.filter((a) => ticked.has(a.id)).length, items.length);
  };
  api.put('/games/:id/ticks', async (req, res) => {
    const g = await byHandOr400(req); const { achievementIds: ids, on } = req.body ?? {}; const { items, origin } = await handList(g, req.user); const known = new Set(items.map((a) => a.id));
    if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every((x) => known.has(x))) fail(404, 'Dieses Achievement gibt es nicht.');
    // Die Liste eines Freundes kann verschwinden, die eigenen Haken sollen bleiben.
    if (origin === 'friend') await storeOwn(req.user.id, g.id, items);
    if (on) await db.run('INSERT INTO app.ticks (user_id, game_id, ach_id) SELECT ?::int, ?::int, x FROM jsonb_array_elements_text(?::text::jsonb) AS x ON CONFLICT DO NOTHING', req.user.id, g.id, JSON.stringify([...new Set(ids)]));
    else await db.run('DELETE FROM app.ticks WHERE user_id = ? AND game_id = ? AND ach_id IN (SELECT jsonb_array_elements_text(?::text::jsonb))', req.user.id, g.id, JSON.stringify(ids));
    await countTicks(req.user.id, g.id, items); res.json({ ok: true });
  });
  /** Eigene Liste. Gleiche Namen behalten Kennung, Bild und Haken. Eine leere Liste stellt die automatische wieder her. */
  api.put('/games/:id/own-list', async (req, res) => {
    const g = await byHandOr400(req); const rows = req.body?.items;
    if (!Array.isArray(rows) || rows.length > 300) fail(400, 'Eine Liste kann höchstens 300 Einträge haben.');
    if (!rows.length) await db.run('DELETE FROM app.own_lists WHERE user_id = ? AND game_id = ?', req.user.id, g.id);
    else {
      const key = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim(); const left = [...(await handList(g, req.user)).items]; const used = new Set();
      const items = rows.map((r) => {
        const title = str(r?.title, 150, 'Der Name').trim() || fail(400, 'Jeder Eintrag braucht einen Namen.'); const desc = String(r?.desc ?? '').trim().slice(0, 400);
        const at = left.findIndex((a) => key(a.title) === key(title)); const same = at < 0 ? null : left.splice(at, 1)[0];
        let id = same?.id ?? `eigen:${key(title)}`; for (let n = 2; used.has(id); n++) id = `eigen:${key(title)}:${n}`; used.add(id);
        return same ? { ...same, title, desc, hidden: same.hidden && desc === same.desc } : { id, title, desc, icon: null, hidden: false, percent: null, set: null };
      });
      await storeOwn(req.user.id, g.id, items);
    }
    const { items } = await handList(g, req.user); await countTicks(req.user.id, g.id, items); res.json({ ok: true });
  });

  api.put('/games/:id/missable', async (req, res) => {
    const g = await gameFor(req.user, req.params.id);
    const ach = str(req.body?.achievementId, 200, 'Das Achievement');
    const items = byHand(g) ? (await handList(g, req.user)).items : JSON.parse((await db.get('SELECT items FROM app.achievement_cache WHERE game_id = ?', g.id))?.items ?? '[]');
    if (!items.some((a) => a.id === ach)) fail(404, 'Dieses Achievement gibt es nicht.');
    const on = !!req.body.on;
    // Wer der Angabe eines Guides widerspricht, sieht sie nicht mehr.
    if (on || hintsOf(g).some((h) => h.ids.includes(ach))) await db.run('INSERT INTO app.missable (user_id, game_id, ach_id, no) VALUES (?,?,?,?) ON CONFLICT (user_id, game_id, ach_id) DO UPDATE SET no = excluded.no', req.user.id, g.id, ach, !on);
    else await db.run('DELETE FROM app.missable WHERE user_id = ? AND game_id = ? AND ach_id = ?', req.user.id, g.id, ach);
    res.json({ ok: true });
  });

  // ---------- Freunde ----------
  const areFriends = async (a, b) => !!await db.get('SELECT 1 FROM app.friendships WHERE accepted AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))', a, b, b, a);
  const friendOr404 = async (me, id) => {
    const f = await db.get('SELECT * FROM app.users WHERE id = ?', intId(id));
    return f && await areFriends(me.id, f.id) ? f : fail(404, 'Ihr seid nicht befreundet.');
  };
  const profileOf = async (f) => ({
    username: f.username, avatar: (await db.get('SELECT image FROM app.avatars WHERE user_id = ?', f.id))?.image ?? null, background: f.background, bio: f.bio, since: f.created_at, share: publicUser(f).share,
    items: (await listEntries(f.id, false)).filter((x) => shares(f, x.entry.status)),
  });
  api.get('/friends', async (req, res) => {
    const id = req.user.id;
    const friends = await friendsOf(id);
    const counts = friends.length ? await db.all(`SELECT user_id, COUNT(*) FILTER (WHERE status = 'done')::int done, COUNT(*) FILTER (WHERE status IN ('backlog','playing'))::int backlog
      FROM app.entries WHERE user_id IN (${friends.map(() => '?').join(',')}) GROUP BY user_id`, ...friends.map((f) => f.id)) : [];
    const pictures = new Map(friends.length ? (await db.all(`SELECT * FROM app.avatars WHERE user_id IN (${friends.map(() => '?').join(',')})`, ...friends.map((f) => f.id))).map((a) => [a.user_id, a.image]) : []);
    const count = (f, k) => counts.find((c) => c.user_id === f.id)?.[k] ?? 0;
    res.json({
      friends: friends.map((f) => ({ id: f.id, username: f.username, avatar: pictures.get(f.id) ?? null, done: f.share_done ? count(f, 'done') : null, backlog: f.share_backlog ? count(f, 'backlog') : null })),
      incoming: await db.all('SELECT u.id, u.username FROM app.friendships f JOIN app.users u ON u.id = f.from_id WHERE f.to_id = ? AND NOT f.accepted', id),
      outgoing: await db.all('SELECT u.id, u.username FROM app.friendships f JOIN app.users u ON u.id = f.to_id WHERE f.from_id = ? AND NOT f.accepted', id),
    });
  });
  api.post('/friends', async (req, res) => {
    const name = str(req.body?.username, 24, 'Der Nutzername').replace(/^@/, '');
    const other = await db.get('SELECT * FROM app.users WHERE lower(username) = lower(?)', name) ?? fail(404, 'Diesen Nutzernamen gibt es nicht.');
    if (other.id === req.user.id) fail(400, 'Das bist du selbst.');
    if (await areFriends(req.user.id, other.id)) fail(409, 'Ihr seid schon befreundet.');
    if (await db.get('SELECT 1 FROM app.friendships WHERE from_id = ? AND to_id = ?', other.id, req.user.id)) {
      await db.run('UPDATE app.friendships SET accepted = true WHERE from_id = ? AND to_id = ?', other.id, req.user.id);
      return res.json({ accepted: true });
    }
    await db.run('INSERT INTO app.friendships (from_id, to_id, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING', req.user.id, other.id, Date.now());
    res.status(201).json({ accepted: false });
  });
  api.post('/friends/:id/accept', async (req, res) => {
    const r = await db.run('UPDATE app.friendships SET accepted = true WHERE from_id = ? AND to_id = ?', intId(req.params.id), req.user.id);
    if (!r) fail(404, 'Diese Anfrage gibt es nicht mehr.');
    res.json({ ok: true });
  });
  api.delete('/friends/:id', async (req, res) => {
    const o = intId(req.params.id); const me = req.user.id;
    await db.run('DELETE FROM app.friendships WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', me, o, o, me);
    res.json({ ok: true });
  });
  api.get('/friends/:id/entries', async (req, res) => {
    res.json(await profileOf(await friendOr404(req.user, req.params.id)));
  });
  api.get('/friends/:id/background', async (req, res) => {
    const f = await friendOr404(req.user, req.params.id); res.json({ image: (await db.get('SELECT image FROM app.backgrounds WHERE user_id = ?', f.id))?.image ?? null });
  });
  /** Das eigene Profil, genau so, wie Freunde es sehen. */
  api.get('/profile', async (req, res) => res.json(await profileOf(req.user)));

  /** Was Freunde eingetragen haben. Es zählt, was sie jetzt teilen, nicht was sie beim Eintragen geteilt haben. */
  api.get('/feed', async (req, res) => {
    const friends = await friendsOf(req.user.id);
    const visible = friends.map((f) => [f.id, STATUSES.filter((s) => shares(f, s))]).filter(([, s]) => s.length);
    if (!visible.length) return res.json({ friends: friends.length, items: [] });
    const where = visible.map(([, s]) => { const list = s.map((x) => `'${x}'`).join(','); return `(a.user_id = ? AND COALESCE(a.status, e.status) IN (${list}) AND (a.game_id IS NULL OR e.status IN (${list})))`; }).join(' OR ');
    const rows = await db.all(`SELECT a.*, e.rating FROM app.activity a LEFT JOIN app.entries e ON e.user_id = a.user_id AND e.game_id = a.game_id
      WHERE ${where} ORDER BY a.created_at DESC, a.id DESC LIMIT 60`, ...visible.map(([id]) => id));
    // Wer ein Spiel durchspielt und gleich bewertet, soll nur einmal erscheinen. Die Sterne stehen dann dabei.
    const events = rows.filter((a) => a.kind !== 'rating' || a.rating != null && !rows.some((b) => b.status === 'done' && b.user_id === a.user_id && b.game_id === a.game_id && Math.abs(a.created_at - b.created_at) < 24 * HOUR)).slice(0, 30);
    const ids = [...new Set(events.map((a) => a.game_id).filter(Boolean))];
    const games = new Map((ids.length ? await db.all(`SELECT * FROM app.games WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids) : []).map((g) => [g.id, gameJson(g)]));
    const names = new Map(friends.map((f) => [f.id, f.username]));
    res.json({ friends: friends.length, items: events.map((a) => ({
      id: a.id, user: { id: a.user_id, username: names.get(a.user_id) }, kind: a.kind, status: a.status, count: a.count, createdAt: a.created_at,
      rating: a.kind === 'rating' || a.status === 'done' ? a.rating : null, game: games.get(a.game_id) ?? null,
    })) });
  });

  // ---------- Empfehlungen ----------
  api.get('/recommendations', async (req, res) => {
    const recs = await db.all(`SELECT r.*, u.username FROM app.recommendations r JOIN app.users u ON u.id = r.from_id WHERE r.to_id = ? AND r.state = 'new' ORDER BY r.created_at DESC`, req.user.id);
    const games = new Map((await db.all("SELECT g.* FROM app.games g JOIN app.recommendations r ON r.game_id = g.id WHERE r.to_id = ? AND r.state = 'new'", req.user.id)).map((g) => [g.id, g]));
    const owned = new Set((await db.all('SELECT game_id FROM app.entries WHERE user_id = ?', req.user.id)).map((e) => e.game_id));
    res.json(recs.filter((r) => games.has(r.game_id)).map((r) => ({
      id: r.id, from: r.username, message: r.message, createdAt: r.created_at, game: gameJson(games.get(r.game_id)), owned: owned.has(r.game_id),
    })));
  });
  api.post('/recommendations', async (req, res) => {
    const f = await friendOr404(req.user, req.body?.friendId);
    const g = await gameFor(req.user, req.body?.gameId);
    const message = str(req.body?.message, 500, 'Die Nachricht');
    await db.run(`INSERT INTO app.recommendations (from_id, to_id, game_id, message, created_at) VALUES (?,?,?,?,?)
            ON CONFLICT (from_id, to_id, game_id) DO UPDATE SET message = excluded.message, created_at = excluded.created_at, state = 'new'`,
    req.user.id, f.id, g.id, message, Date.now());
    res.status(201).json({ ok: true });
  });
  api.post('/recommendations/:id', async (req, res) => {
    const r = await db.get("SELECT * FROM app.recommendations WHERE id = ? AND to_id = ? AND state = 'new'", intId(req.params.id), req.user.id)
      ?? fail(404, 'Diese Empfehlung gibt es nicht mehr.');
    const to = req.body?.addTo;
    if (to && !await entryOf(req.user.id, r.game_id)) await addEntry(req.user, await db.get('SELECT * FROM app.games WHERE id = ?', r.game_id), to);
    await db.run('UPDATE app.recommendations SET state = ? WHERE id = ?', to ? 'accepted' : 'dismissed', r.id);
    res.json({ ok: true });
  });

  api.use((req, res) => res.status(404).json({ error: 'Nicht gefunden.' }));
  api.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err instanceof SourceError) return res.status(502).json({ error: err.message });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Ungültige Anfrage.' });
    console.error(err);
    res.status(500).json({ error: 'Da ist etwas schiefgelaufen. Versuche es noch einmal.' });
  });

  return app;
}
