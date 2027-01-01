import crypto from 'node:crypto';
import express from 'express';
import { checkPassword, hashPassword, makeLimiter, makeSessions } from './auth.js';
import { guideLinks } from './guides.js';
import { SourceError } from './sources.js';

const HOUR = 3600e3;
const STATUSES = ['backlog', 'playing', 'done', 'dropped', 'wishlist'];
const SHARE_FLAG = { backlog: 'share_backlog', playing: 'share_backlog', done: 'share_done', dropped: 'share_done', wishlist: 'share_wishlist' };

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };

const str = (v, max, label) => {
  if (v == null) return '';
  if (typeof v !== 'string') fail(400, `${label} ist ungültig.`);
  const s = v.trim();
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

export function createApp({ db, sources, vault, secureCookies = false, trustProxy = false, inviteCode = '' }) {
  const app = express();
  const sessions = makeSessions(db, { secure: secureCookies });
  const loginLimit = makeLimiter(10, 15 * 60e3);
  const signupLimit = makeLimiter(20, HOUR);
  const memo = new Map();
  const cached = async (key, ttl, load) => {
    const hit = memo.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const value = await load();
    if (memo.size > 2000) memo.clear();
    memo.set(key, { value, until: Date.now() + ttl });
    return value;
  };

  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; media-src 'self' https: blob:; connect-src 'self' https://*.steamstatic.com; "
        + "frame-src https://www.youtube-nocookie.com; style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    });
    next();
  });

  const api = express.Router();
  app.use('/api', api);
  api.use(express.json({ limit: '100kb' }));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Fremde Seiten können diesen Header nicht setzen: Schutz vor untergeschobenen Anfragen.
    if (req.method !== 'GET' && req.get('X-Speicherstand') !== '1') fail(403, 'Anfrage abgelehnt.');
    next();
  });

  // ---------- Konto ----------
  const publicUser = (u) => ({
    id: u.id, email: u.email, username: u.username, steamId: u.steam_id, hasSteamKey: !!u.steam_key,
    raUser: u.ra_user, hasRaKey: !!u.ra_key,
    share: { backlog: !!u.share_backlog, done: !!u.share_done, wishlist: !!u.share_wishlist },
  });
  const newPassword = (v) => {
    if (typeof v !== 'string' || v.length < 8) fail(400, 'Das Passwort braucht mindestens 8 Zeichen.');
    if (v.length > 200) fail(400, 'Das Passwort ist zu lang.');
    return v;
  };

  api.get('/config', (req, res) => res.json({ needsInvite: !!inviteCode }));
  const digest = (s) => crypto.createHash('sha256').update(s).digest();
  api.post('/register', async (req, res) => {
    if (signupLimit.blocked(req.ip)) fail(429, 'Zu viele Versuche von diesem Anschluss. Versuche es später noch einmal.');
    if (inviteCode && !crypto.timingSafeEqual(digest(str(req.body?.invite, 200, 'Der Einladungscode')), digest(inviteCode))) {
      signupLimit.fail(req.ip);
      fail(403, 'Der Einladungscode stimmt nicht. Frag die Person, die dich eingeladen hat.');
    }
    const email = str(req.body?.email, 200, 'Die E-Mail-Adresse').toLowerCase();
    const username = str(req.body?.username, 24, 'Der Nutzername');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Bitte gib eine gültige E-Mail-Adresse ein.');
    if (!/^[\p{L}\p{N}_-]{3,24}$/u.test(username)) fail(400, 'Der Nutzername braucht 3 bis 24 Zeichen: Buchstaben, Zahlen, - oder _.');
    const hash = await hashPassword(newPassword(req.body?.password));
    if (db.get('SELECT 1 FROM users WHERE email = ?', email)) fail(409, 'Zu dieser E-Mail-Adresse gibt es schon ein Konto.');
    if (db.get('SELECT 1 FROM users WHERE username = ?', username)) fail(409, 'Dieser Nutzername ist schon vergeben.');
    signupLimit.fail(req.ip);
    const { lastInsertRowid } = db.run('INSERT INTO users (email, username, pw_hash, created_at) VALUES (?,?,?,?)', email, username, hash, Date.now());
    sessions.start(res, lastInsertRowid);
    res.status(201).json(publicUser(db.get('SELECT * FROM users WHERE id = ?', lastInsertRowid)));
  });

  const dummyHash = hashPassword(crypto.randomUUID());
  api.post('/login', async (req, res) => {
    const email = str(req.body?.email, 200, 'Die E-Mail-Adresse').toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    const key = `${req.ip}|${email}`;
    if (loginLimit.blocked(key)) fail(429, 'Zu viele Versuche. Warte 15 Minuten und probiere es dann noch einmal.');
    const user = db.get('SELECT * FROM users WHERE email = ?', email);
    const ok = await checkPassword(password, user?.pw_hash ?? await dummyHash);
    if (!user || !ok) { loginLimit.fail(key); fail(401, 'E-Mail-Adresse oder Passwort stimmt nicht.'); }
    loginLimit.clear(key);
    sessions.start(res, user.id);
    res.json(publicUser(user));
  });

  api.post('/logout', (req, res) => { sessions.end(req, res); res.json({ ok: true }); });

  api.use((req, res, next) => { req.user = sessions.user(req); if (!req.user) fail(401, 'Bitte melde dich an.'); next(); });

  const badges = (id) => ({
    recommendations: db.get("SELECT COUNT(*) n FROM recommendations WHERE to_id = ? AND state = 'new'", id).n,
    requests: db.get('SELECT COUNT(*) n FROM friendships WHERE to_id = ? AND accepted = 0', id).n,
    deals: db.get("SELECT COUNT(*) n FROM entries e JOIN games g ON g.id = e.game_id WHERE e.user_id = ? AND e.status = 'wishlist' AND json_extract(g.price, '$.discount') > 0", id).n,
  });
  api.get('/me', (req, res) => res.json({ ...publicUser(req.user), inviteCode: inviteCode || null, badges: badges(req.user.id) }));

  api.patch('/me', async (req, res) => {
    const u = req.user; const b = req.body ?? {};
    const set = {};
    if (b.share) for (const k of ['backlog', 'done', 'wishlist']) if (typeof b.share[k] === 'boolean') set[`share_${k}`] = b.share[k] ? 1 : 0;
    for (const [field, col] of [['steamKey', 'steam_key'], ['raKey', 'ra_key']]) {
      if (b[field] === null) set[col] = null;
      else if (b[field]) set[col] = vault.seal(str(b[field], 200, 'Der API-Schlüssel'));
    }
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
    for (const [col, v] of Object.entries(set)) db.run(`UPDATE users SET ${col} = ? WHERE id = ?`, v, u.id);
    res.json(publicUser(db.get('SELECT * FROM users WHERE id = ?', u.id)));
  });

  const confirmPassword = async (req) => {
    const key = `pw|${req.user.id}`;
    if (loginLimit.blocked(key)) fail(429, 'Zu viele Versuche. Warte 15 Minuten.');
    if (!await checkPassword(String(req.body?.password ?? '').slice(0, 200), req.user.pw_hash)) { loginLimit.fail(key); fail(403, 'Das aktuelle Passwort stimmt nicht.'); }
  };
  api.post('/me/password', async (req, res) => {
    const hash = await hashPassword(newPassword(req.body?.newPassword));
    await confirmPassword(req);
    db.run('UPDATE users SET pw_hash = ? WHERE id = ?', hash, req.user.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', req.user.id);
    sessions.start(res, req.user.id);
    res.json({ ok: true });
  });
  api.post('/me/delete', async (req, res) => {
    await confirmPassword(req);
    db.run('DELETE FROM users WHERE id = ?', req.user.id);
    sessions.end(req, res);
    res.json({ ok: true });
  });

  // ---------- Spiele ----------
  const gameJson = (g) => ({
    id: g.id, source: g.source, extId: g.ext_id, title: g.title, cover: g.cover, header: g.header,
    description: g.description, descriptionSource: g.description_source, genres: JSON.parse(g.genres),
    trailer: g.trailer ? JSON.parse(g.trailer) : null, platform: g.platform, developer: g.developer, released: g.released,
    price: g.price ? JSON.parse(g.price) : null,
    storeUrl: g.source === 'steam' ? `https://store.steampowered.com/app/${g.ext_id}/` : null,
  });
  const entryJson = (e, own = true) => e && ({
    id: e.id, status: e.status, rating: e.rating, tags: JSON.parse(e.tags), finishedAt: e.finished_at, createdAt: e.created_at,
    ...(own && { notes: e.notes, guides: JSON.parse(e.guides), trailerUrl: e.trailer_url, trailerId: youtubeId(e.trailer_url), description: e.description }),
  });
  const friendsOf = (id) => db.all(
    `SELECT u.* FROM friendships f JOIN users u ON u.id = CASE WHEN f.from_id = ? THEN f.to_id ELSE f.from_id END
     WHERE f.accepted = 1 AND (f.from_id = ? OR f.to_id = ?) ORDER BY u.username COLLATE NOCASE`, id, id, id);
  const shares = (owner, status) => !!owner[SHARE_FLAG[status]];

  /** Steam- und RA-Spiele sieht jeder, selbst angelegte nur, wer sie besitzt, geteilt oder empfohlen bekommt. */
  const gameFor = (user, id) => {
    const g = db.get('SELECT * FROM games WHERE id = ?', Number(id) || 0);
    if (!g) fail(404, 'Dieses Spiel gibt es nicht.');
    if (g.source !== 'manual' || g.owner_id === user.id) return g;
    if (db.get('SELECT 1 FROM entries WHERE user_id = ? AND game_id = ?', user.id, g.id)) return g;
    if (db.get('SELECT 1 FROM recommendations WHERE to_id = ? AND game_id = ?', user.id, g.id)) return g;
    for (const f of friendsOf(user.id)) {
      const e = db.get('SELECT status FROM entries WHERE user_id = ? AND game_id = ?', f.id, g.id);
      if (e && shares(f, e.status)) return g;
    }
    return fail(404, 'Dieses Spiel gibt es nicht.');
  };

  const META = ['title', 'cover', 'header', 'description', 'description_source', 'genres', 'trailer', 'platform', 'developer', 'released', 'guide_url', 'price'];
  const metaValues = (m) => META.map((k) => (k === 'genres' ? JSON.stringify(m.genres ?? []) : ['trailer', 'price'].includes(k) ? (m[k] ? JSON.stringify(m[k]) : null) : m[k] ?? null));
  const insertGame = (source, extId, m, ownerId = null) => {
    db.run(`INSERT INTO games (source, ext_id, owner_id, meta_at, price_at, ${META.join(',')}) VALUES (?,?,?,?,?,${META.map(() => '?').join(',')})
            ON CONFLICT (source, ext_id) DO NOTHING`, source, extId, ownerId, Date.now(), Date.now(), ...metaValues(m));
    return db.get('SELECT * FROM games WHERE source = ? AND ext_id = ?', source, extId);
  };
  const storeAchievements = (gameId, items) => db.run(
    'INSERT INTO achievement_cache VALUES (?,?,?) ON CONFLICT (game_id) DO UPDATE SET items = excluded.items, fetched_at = excluded.fetched_at',
    gameId, JSON.stringify(items), Date.now());
  const raKey = (u) => vault.open(u.ra_key);

  const ensureGame = async (user, body) => {
    const extId = String(body.extId ?? '');
    if (!['steam', 'ra'].includes(body.source) || !/^\d{1,10}$/.test(extId)) fail(400, 'Dieses Spiel ist ungültig.');
    const known = db.get('SELECT * FROM games WHERE source = ? AND ext_id = ?', body.source, extId);
    if (known) return known;
    if (body.source === 'steam') return insertGame('steam', extId, await sources.steamGame(extId));
    const key = raKey(user) ?? fail(400, 'Hinterlege zuerst deinen RetroAchievements-Schlüssel in den Einstellungen.');
    const { game, achievements } = await sources.raGame(extId, key);
    try { game.description = await sources.wikipedia(game.title); if (game.description) game.description_source = 'Wikipedia'; }
    catch { /* Beschreibung kann von Hand ergänzt werden */ }
    const g = insertGame('ra', extId, game);
    storeAchievements(g.id, achievements);
    return g;
  };

  async function refreshPrices(games, maxAge = 6 * HOUR) {
    const stale = games.filter((g) => g.source === 'steam' && g.price_at < Date.now() - maxAge);
    if (!stale.length) return true;
    try {
      const prices = await sources.steamPrices(stale.map((g) => g.ext_id));
      for (const g of stale) {
        if (!prices.has(g.ext_id)) continue;
        const wasFree = g.price && JSON.parse(g.price).free;
        const p = prices.get(g.ext_id) ?? (wasFree ? { free: true } : null);
        db.run('UPDATE games SET price = ?, price_at = ? WHERE id = ?', p && JSON.stringify(p), Date.now(), g.id);
      }
      return true;
    } catch { return false; }
  }

  api.get('/search/steam', async (req, res) => {
    const term = str(req.query.q, 100, 'Der Suchbegriff');
    res.json(term.length < 2 ? [] : await cached(`s:${term.toLowerCase()}`, HOUR, () => sources.steamSearch(term)));
  });
  const needRaKey = (u) => raKey(u) ?? fail(400, 'Hinterlege zuerst deinen RetroAchievements-Schlüssel in den Einstellungen.');
  api.get('/search/ra/consoles', async (req, res) => {
    const key = needRaKey(req.user);
    res.json(await cached('ra:consoles', 24 * HOUR, () => sources.raConsoles(key)));
  });
  api.get('/search/ra', async (req, res) => {
    const key = needRaKey(req.user);
    const consoleId = String(req.query.console ?? '');
    if (!/^\d{1,4}$/.test(consoleId)) fail(400, 'Bitte wähle eine Konsole.');
    const q = str(req.query.q, 100, 'Der Suchbegriff').toLowerCase();
    const all = await cached(`ra:${consoleId}`, 24 * HOUR, () => sources.raGames(consoleId, key));
    res.json(all.filter((g) => g.title.toLowerCase().includes(q)).slice(0, 40));
  });

  const entryOf = (userId, gameId) => db.get('SELECT * FROM entries WHERE user_id = ? AND game_id = ?', userId, gameId);
  const addEntry = (user, game, status) => {
    if (!STATUSES.includes(status)) fail(400, 'Bitte wähle eine Liste.');
    if (entryOf(user.id, game.id)) fail(409, 'Dieses Spiel steht schon in deiner Sammlung.');
    db.run('INSERT INTO entries (user_id, game_id, status, tags, created_at, finished_at) VALUES (?,?,?,?,?,?)',
      user.id, game.id, status, game.genres, Date.now(), status === 'done' ? Date.now() : null);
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
    if (b.gameId) game = gameFor(req.user, b.gameId);
    else if (b.source === 'manual') {
      const trailer = webUrl(b.trailerUrl, 'Der Trailer-Link');
      if (trailer && !youtubeId(trailer)) fail(400, 'Der Trailer-Link muss zu einem YouTube-Video führen.');
      game = insertGame('manual', crypto.randomUUID(), manualMeta(b), req.user.id);
      addEntry(req.user, game, b.status);
      if (trailer) db.run('UPDATE entries SET trailer_url = ? WHERE user_id = ? AND game_id = ?', trailer, req.user.id, game.id);
      return res.status(201).json({ gameId: game.id });
    } else game = await ensureGame(req.user, b);
    addEntry(req.user, game, b.status);
    res.status(201).json({ gameId: game.id });
  });

  const listEntries = (userId, own) => db.all('SELECT * FROM entries WHERE user_id = ? ORDER BY created_at DESC, id DESC', userId)
    .map((e) => ({ game: db.get('SELECT * FROM games WHERE id = ?', e.game_id), entry: e }))
    .map(({ game, entry }) => ({ game: gameJson(game), entry: entryJson(entry, own) }));

  api.get('/entries', (req, res) => res.json(listEntries(req.user.id, true)));
  api.get('/wishlist', async (req, res) => {
    const games = () => db.all("SELECT g.* FROM entries e JOIN games g ON g.id = e.game_id WHERE e.user_id = ? AND e.status = 'wishlist'", req.user.id);
    const fresh = await refreshPrices(games(), req.query.neu ? 5 * 60e3 : undefined);
    const times = games().filter((g) => g.source === 'steam').map((g) => g.price_at);
    res.json({ fresh, checkedAt: times.length ? Math.min(...times) : null, items: listEntries(req.user.id, true).filter((x) => x.entry.status === 'wishlist') });
  });

  api.get('/games/:id', async (req, res) => {
    let g = gameFor(req.user, req.params.id);
    if (g.source === 'steam' && g.meta_at < Date.now() - 7 * 24 * HOUR) {
      try {
        const m = await sources.steamGame(g.ext_id);
        db.run(`UPDATE games SET meta_at = ?, price_at = ?, ${META.map((k) => `${k} = ?`).join(',')} WHERE id = ?`, Date.now(), Date.now(), ...metaValues(m), g.id);
      } catch { /* die gespeicherten Daten reichen */ }
    } else await refreshPrices([g]);
    g = db.get('SELECT * FROM games WHERE id = ?', g.id);
    const friends = friendsOf(req.user.id).flatMap((f) => {
      const e = entryOf(f.id, g.id);
      return e && shares(f, e.status) ? [{ id: f.id, username: f.username, status: e.status, rating: e.rating }] : [];
    });
    res.json({ game: { ...gameJson(g), editable: g.source === 'manual' && g.owner_id === req.user.id }, entry: entryJson(entryOf(req.user.id, g.id)) ?? null, guides: guideLinks(g), friends });
  });

  api.patch('/games/:id', async (req, res) => {
    const g = gameFor(req.user, req.params.id);
    if (g.source !== 'manual' || g.owner_id !== req.user.id) fail(403, 'Nur selbst angelegte Spiele lassen sich ändern.');
    const m = manualMeta({ ...req.body, tags: [] });
    db.run('UPDATE games SET title = ?, cover = ?, platform = ? WHERE id = ?', m.title, m.cover, m.platform, g.id);
    res.json({ ok: true });
  });

  api.patch('/entries/:gameId', (req, res) => {
    const e = entryOf(req.user.id, Number(req.params.gameId) || 0) ?? fail(404, 'Dieses Spiel steht nicht in deiner Sammlung.');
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
    for (const [col, v] of Object.entries(set)) db.run(`UPDATE entries SET ${col} = ? WHERE id = ?`, v, e.id);
    res.json(entryJson(entryOf(req.user.id, e.game_id)));
  });
  api.delete('/entries/:gameId', (req, res) => {
    const id = Number(req.params.gameId) || 0;
    db.run('DELETE FROM entries WHERE user_id = ? AND game_id = ?', req.user.id, id);
    // Selbst angelegte Spiele verschwinden, sobald sie niemand mehr führt oder empfohlen bekommen hat.
    db.run(`DELETE FROM games WHERE id = ? AND source = 'manual' AND NOT EXISTS (SELECT 1 FROM entries WHERE game_id = games.id)
            AND NOT EXISTS (SELECT 1 FROM recommendations WHERE game_id = games.id AND state = 'new')`, id);
    res.json({ ok: true });
  });

  // ---------- Achievements ----------
  api.get('/games/:id/achievements', async (req, res) => {
    const g = gameFor(req.user, req.params.id); const u = req.user;
    if (g.source === 'manual') return res.json({ state: 'none', items: [] });
    const row = db.get('SELECT * FROM achievement_cache WHERE game_id = ?', g.id);
    let items = row && JSON.parse(row.items);
    const stale = !row || row.fetched_at < Date.now() - 24 * HOUR;
    let unlocked = null; let progress = 'not_connected'; let problem = null;

    if (g.source === 'ra') {
      const key = raKey(u);
      if (!key && !items) return res.json({ state: 'needs_ra_key', items: [] });
      if (key && (stale || u.ra_user)) {
        try {
          const d = await cached(`ra:${u.id}:${g.id}:${u.ra_user}`, 5 * 60e3, () => sources.raGame(g.ext_id, key, u.ra_user));
          items = d.achievements; storeAchievements(g.id, items);
          if (u.ra_user) { unlocked = d.unlocked; progress = 'ok'; }
        } catch (e) { problem = e.message; if (u.ra_user) progress = 'failed'; }
      }
    } else {
      const key = vault.open(u.steam_key);
      if (stale) {
        try { items = await sources.steamAchievements(g.ext_id, key); storeAchievements(g.id, items); }
        catch (e) { problem = e.message; }
      }
      if (key && u.steam_id && items?.length) {
        try { unlocked = await cached(`st:${u.id}:${g.id}:${u.steam_id}`, 5 * 60e3, () => sources.steamUnlocked(g.ext_id, key, u.steam_id)); progress = 'ok'; }
        catch { progress = 'failed'; }
      }
    }
    if (!items) return res.json({ state: 'unavailable', message: problem, items: [] });

    const mine = new Set(db.all('SELECT ach_id FROM missable WHERE user_id = ? AND game_id = ?', u.id, g.id).map((r) => r.ach_id));
    const byFriend = new Map();
    for (const f of friendsOf(u.id)) for (const r of db.all('SELECT ach_id FROM missable WHERE user_id = ? AND game_id = ?', f.id, g.id)) {
      byFriend.set(r.ach_id, [...(byFriend.get(r.ach_id) ?? []), f.username]);
    }
    res.json({
      state: items.length ? 'ok' : 'none', progress,
      items: items.map(({ missable, ...a }) => ({
        ...a, unlocked: unlocked ? unlocked.has(a.id) : null, unlockedAt: unlocked?.get(a.id) ?? null,
        missable: { official: !!missable, mine: mine.has(a.id), friends: byFriend.get(a.id) ?? [] },
      })),
    });
  });
  api.put('/games/:id/missable', (req, res) => {
    const g = gameFor(req.user, req.params.id);
    const ach = str(req.body?.achievementId, 200, 'Das Achievement');
    const items = JSON.parse(db.get('SELECT items FROM achievement_cache WHERE game_id = ?', g.id)?.items ?? '[]');
    if (!items.some((a) => a.id === ach)) fail(404, 'Dieses Achievement gibt es nicht.');
    if (req.body.on) db.run('INSERT OR IGNORE INTO missable VALUES (?,?,?)', req.user.id, g.id, ach);
    else db.run('DELETE FROM missable WHERE user_id = ? AND game_id = ? AND ach_id = ?', req.user.id, g.id, ach);
    res.json({ ok: true });
  });

  // ---------- Freunde ----------
  const areFriends = (a, b) => !!db.get('SELECT 1 FROM friendships WHERE accepted = 1 AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))', a, b, b, a);
  const friendOr404 = (me, id) => {
    const f = db.get('SELECT * FROM users WHERE id = ?', Number(id) || 0);
    return f && areFriends(me.id, f.id) ? f : fail(404, 'Ihr seid nicht befreundet.');
  };
  api.get('/friends', (req, res) => {
    const id = req.user.id;
    res.json({
      friends: friendsOf(id).map((f) => ({
        id: f.id, username: f.username,
        done: f.share_done ? db.get("SELECT COUNT(*) n FROM entries WHERE user_id = ? AND status = 'done'", f.id).n : null,
        backlog: f.share_backlog ? db.get("SELECT COUNT(*) n FROM entries WHERE user_id = ? AND status IN ('backlog','playing')", f.id).n : null,
      })),
      incoming: db.all('SELECT u.id, u.username FROM friendships f JOIN users u ON u.id = f.from_id WHERE f.to_id = ? AND f.accepted = 0', id),
      outgoing: db.all('SELECT u.id, u.username FROM friendships f JOIN users u ON u.id = f.to_id WHERE f.from_id = ? AND f.accepted = 0', id),
    });
  });
  api.post('/friends', (req, res) => {
    const name = str(req.body?.username, 24, 'Der Nutzername').replace(/^@/, '');
    const other = db.get('SELECT * FROM users WHERE username = ?', name) ?? fail(404, 'Diesen Nutzernamen gibt es nicht.');
    if (other.id === req.user.id) fail(400, 'Das bist du selbst.');
    if (areFriends(req.user.id, other.id)) fail(409, 'Ihr seid schon befreundet.');
    if (db.get('SELECT 1 FROM friendships WHERE from_id = ? AND to_id = ?', other.id, req.user.id)) {
      db.run('UPDATE friendships SET accepted = 1 WHERE from_id = ? AND to_id = ?', other.id, req.user.id);
      return res.json({ accepted: true });
    }
    db.run('INSERT OR IGNORE INTO friendships (from_id, to_id, created_at) VALUES (?,?,?)', req.user.id, other.id, Date.now());
    res.status(201).json({ accepted: false });
  });
  api.post('/friends/:id/accept', (req, res) => {
    const r = db.run('UPDATE friendships SET accepted = 1 WHERE from_id = ? AND to_id = ?', Number(req.params.id) || 0, req.user.id);
    if (!r.changes) fail(404, 'Diese Anfrage gibt es nicht mehr.');
    res.json({ ok: true });
  });
  api.delete('/friends/:id', (req, res) => {
    const o = Number(req.params.id) || 0; const me = req.user.id;
    db.run('DELETE FROM friendships WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', me, o, o, me);
    res.json({ ok: true });
  });
  api.get('/friends/:id/entries', (req, res) => {
    const f = friendOr404(req.user, req.params.id);
    res.json({
      username: f.username, share: publicUser(f).share,
      items: listEntries(f.id, false).filter((x) => shares(f, x.entry.status)),
    });
  });

  // ---------- Empfehlungen ----------
  api.get('/recommendations', (req, res) => res.json(
    db.all(`SELECT r.*, u.username FROM recommendations r JOIN users u ON u.id = r.from_id WHERE r.to_id = ? AND r.state = 'new' ORDER BY r.created_at DESC`, req.user.id)
      .map((r) => ({
        id: r.id, from: r.username, message: r.message, createdAt: r.created_at,
        game: gameJson(db.get('SELECT * FROM games WHERE id = ?', r.game_id)), owned: !!entryOf(req.user.id, r.game_id),
      }))));
  api.post('/recommendations', (req, res) => {
    const f = friendOr404(req.user, req.body?.friendId);
    const g = gameFor(req.user, req.body?.gameId);
    const message = str(req.body?.message, 500, 'Die Nachricht');
    db.run(`INSERT INTO recommendations (from_id, to_id, game_id, message, created_at) VALUES (?,?,?,?,?)
            ON CONFLICT (from_id, to_id, game_id) DO UPDATE SET message = excluded.message, created_at = excluded.created_at, state = 'new'`,
    req.user.id, f.id, g.id, message, Date.now());
    res.status(201).json({ ok: true });
  });
  api.post('/recommendations/:id', (req, res) => {
    const r = db.get("SELECT * FROM recommendations WHERE id = ? AND to_id = ? AND state = 'new'", Number(req.params.id) || 0, req.user.id)
      ?? fail(404, 'Diese Empfehlung gibt es nicht mehr.');
    const to = req.body?.addTo;
    if (to && !entryOf(req.user.id, r.game_id)) addEntry(req.user, db.get('SELECT * FROM games WHERE id = ?', r.game_id), to);
    db.run('UPDATE recommendations SET state = ? WHERE id = ?', to ? 'accepted' : 'dismissed', r.id);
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

  /** Hält die Preise aller Wishlists aktuell, auch wenn gerade niemand die Seite offen hat. */
  app.refreshWishlistPrices = () => refreshPrices(db.all("SELECT DISTINCT g.* FROM entries e JOIN games g ON g.id = e.game_id WHERE e.status = 'wishlist' AND g.source = 'steam'"));
  return app;
}
