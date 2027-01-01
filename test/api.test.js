import { withSets } from '../supabase/functions/api/sets.js';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp, youtubeId } from '../supabase/functions/api/app.js';
import { openDb } from '../supabase/functions/api/db.js';
import { makeSources } from '../supabase/functions/api/sources.js';
import { startDatabase } from '../scripts/datenbank.js';
import { listedMissable } from '../supabase/functions/api/listed.js';
import { readGuide } from '../supabase/functions/api/missable.js';
import { calls, fakeFetch, guide, state } from './fixtures.js';

let server; let base; let db; let pg;
const listen = (config, igdb = { id: 'kennung', secret: 'geheim' }) => new Promise((r) => { const s = createApp({ db, sources: makeSources({ fetch: fakeFetch, igdb, ggdeals: 'schluessel' }), config: async () => config }).listen(0, '127.0.0.1', () => r(s)); });
before(async () => {
  pg = await startDatabase({ port: 54330 });
  db = openDb(pg.url);
  server = await listen({ secret: 'test' });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server.close(); await db.close(); await pg.stop(); });

function client() {
  let token = '';
  return async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { 'X-Sitzung': token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    const data = await res.json(); if (data.token) token = data.token;
    return { status: res.status, body: data };
  };
}
let n = 0;
async function user() {
  const c = client(); const username = `spieler${++n}`;
  const r = await c('POST', '/register', { email: `${username}@example.com`, username, password: 'geheim123' });
  assert.equal(r.status, 201);
  return Object.assign(c, { id: (await c('GET', '/me')).body.id, username });
}
const befriend = async (a, b) => { await a('POST', '/friends', { username: b.username }); assert.equal((await b('POST', `/friends/${a.id}/accept`)).status, 200); };
const add = async (c, body) => (await c('POST', '/entries', body)).body.gameId;

test('Anmeldung: falsches Passwort, Abmelden, Sperre', async () => {
  const c = await user(); const email = `${c.username}@example.com`;
  assert.equal((await c('GET', '/me')).status, 200);
  await c('POST', '/logout'); assert.equal((await c('GET', '/me')).status, 401);
  assert.equal((await fetch(`${base}/me`, { method: 'OPTIONS' })).status, 204);
  assert.equal((await c('POST', '/login', { email: email.toUpperCase(), password: 'geheim123' })).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await c('POST', '/login', { email, password: 'nein' })).status, 401);
  assert.equal((await c('POST', '/login', { email, password: 'geheim123' })).status, 429);
  assert.equal((await client()('POST', '/register', { email, username: 'anders', password: 'geheim123' })).status, 409);
});

test('Anmelden mit E-Mail oder Nutzername, Fehlversuche zählen gemeinsam', async () => {
  const c = await user(); const email = `${c.username}@example.com`;
  for (const login of [c.username, c.username.toUpperCase(), email]) assert.equal((await client()('POST', '/login', { login, password: 'geheim123' })).status, 200);
  const { recoveryCode } = (await c('POST', '/me/recovery', { password: 'geheim123' })).body;
  assert.equal((await client()('POST', '/reset', { login: c.username, code: recoveryCode, newPassword: 'neuesPasswort' })).status, 200);
  assert.equal((await client()('POST', '/login', { login: 'gibtsnicht', password: 'x' })).status, 401);
  for (let i = 0; i < 10; i++) await client()('POST', '/login', { login: i % 2 ? email : c.username, password: 'nein' });
  assert.equal((await client()('POST', '/login', { login: email, password: 'neuesPasswort' })).status, 429);
});

test('Passwort vergessen: Notfallcode gilt einmal und beendet alte Sitzungen', async () => {
  const c = await user(); const email = `${c.username}@example.com`;
  assert.equal((await c('POST', '/me/recovery', { password: 'falsch' })).status, 403);
  const { recoveryCode } = (await c('POST', '/me/recovery', { password: 'geheim123' })).body;
  assert.match(recoveryCode, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
  const d = client();
  assert.equal((await d('POST', '/reset', { email, code: 'AAAA-AAAA-AAAA-AAAA', newPassword: 'neuesPasswort' })).status, 401);
  assert.equal((await d('POST', '/reset', { email, code: recoveryCode, newPassword: 'kurz' })).status, 400);
  const ok = await d('POST', '/reset', { email, code: recoveryCode.toLowerCase().replaceAll('-', ' '), newPassword: 'neuesPasswort' });
  assert.equal(ok.status, 200); assert.notEqual(ok.body.recoveryCode, recoveryCode);
  assert.equal((await d('GET', '/me')).body.hasRecovery, true);
  assert.equal((await c('GET', '/me')).status, 401);
  assert.equal((await client()('POST', '/reset', { email, code: recoveryCode, newPassword: 'nochEinmal' })).status, 401);
  assert.equal((await client()('POST', '/login', { email, password: 'neuesPasswort' })).status, 200);
});

test('Steam-Spiel hinzufügen, Genres als Tags, Trailer, halbe Sterne', async () => {
  const c = await user();
  assert.equal((await c('GET', '/search?q=portal')).body.hits[0].options[0].extId, '620');
  const id = await add(c, { source: 'steam', extId: '620', status: 'backlog' });
  const d = (await c('GET', `/games/${id}`)).body;
  assert.deepEqual(d.entry.tags, ['Action', 'Abenteuer']);
  assert.match(d.game.trailer.hls, /m3u8$/); assert.equal(d.game.price.discount, 80);
  assert.ok(d.guides.some((g) => g.missable));
  assert.equal((await c('POST', '/entries', { source: 'steam', extId: '620', status: 'done' })).status, 409);
  const e = await c('PATCH', `/entries/${id}`, { status: 'done', rating: 4.5 });
  assert.equal(e.body.rating, 4.5); assert.ok(e.body.finishedAt);
  for (const rating of [0, 4.3, 5.5, '3']) assert.equal((await c('PATCH', `/entries/${id}`, { rating })).status, 400);
  assert.equal((await c('PATCH', `/entries/${id}`, { guides: [{ url: 'javascript:alert(1)' }] })).status, 400);
});

test('Steam-Achievements: verpassbar markieren, Freunde sehen die Markierung', async () => {
  const [a, b] = [await user(), await user()]; await befriend(a, b);
  const id = await add(a, { source: 'steam', extId: '620', status: 'backlog' });
  const first = (await a('GET', `/games/${id}/achievements`)).body;
  assert.equal(first.items.length, 3); assert.equal(first.progress, 'not_connected');
  await a('PUT', `/games/${id}/missable`, { achievementId: 'ACH.PARTY', on: true });
  const seen = (await b('GET', `/games/${id}/achievements`)).body.items.find((x) => x.id === 'ACH.PARTY');
  assert.deepEqual(seen.missable, { official: false, mine: false, friends: [a.username], guide: null });
  await a('PATCH', '/me', { steamKey: 'KEY', steamId: 'https://steamcommunity.com/profiles/76561197960287930/' });
  const p = (await a('GET', `/games/${id}/achievements`)).body;
  assert.equal(p.progress, 'ok'); assert.equal(p.items[0].unlocked, true); assert.equal(p.items[1].unlocked, false);
});

test('Verpassbar laut Guide: nur klare Angaben, Widerspruch, Sperre durch Steam', async () => {
  const names = new Map([['a', 'Weckruf'], ['b', 'Party für einen'], ['c', 'Mondschein']]);
  assert.deepEqual(readGuide(guide, names).sort(), ['b', 'c']);
  assert.deepEqual(readGuide(guide, new Map([...names].concat([...Array(20)].map((_, i) => [`x${i}`, `Anderes ${i}`])))), []);
  await db.run('DELETE FROM app.attempts'); const [a, b] = [await user(), await user()];
  const id = await add(a, { source: 'steam', extId: '367520', status: 'playing' }); const look = async (c) => (await c('GET', `/games/${id}/achievements`)).body;
  const marked = async (c) => (await look(c)).items.filter((x) => x.missable.guide).map((x) => x.id);
  assert.equal((await look(a)).scan, true);
  state.limit = true; assert.equal((await a('POST', `/games/${id}/missable-scan`, {})).body.changed, false); state.limit = false; assert.equal((await look(a)).scan, false);
  await db.run('UPDATE app.games SET hints_try = 0'); assert.equal((await a('POST', `/games/${id}/missable-scan`, {})).body.changed, true);
  assert.deepEqual(await marked(a), ['ACH.PARTY', 'ACH.SECRET']); assert.equal((await look(a)).scan, false);
  assert.match((await look(a)).items[1].missable.guide.url, /filedetails\/\?id=11$/);
  await a('PUT', `/games/${id}/missable`, { achievementId: 'ACH.PARTY', on: false });
  assert.deepEqual(await marked(a), ['ACH.SECRET']); assert.deepEqual(await marked(b), ['ACH.PARTY', 'ACH.SECRET']);
  await a('PUT', `/games/${id}/missable`, { achievementId: 'ACH.PARTY', on: true }); assert.equal((await look(a)).items[1].missable.mine, true);
});

test('Verpassbar laut Liste: bekannte Spiele ohne Abfrage bei Steam', () => {
  assert.equal(listedMissable('367520'), null);
  const all = listedMissable('292030'); assert.ok(all[0].ids.includes('FULL_CREW')); assert.ok(all.every((g) => /^https:/.test(g.url) && new Set(g.ids).size === g.ids.length));
});

test('Trophäen von Hand: Liste von Steam, abhaken, eigene Liste, Freunde', async () => {
  await db.run('DELETE FROM app.attempts'); const [a, b] = [await user(), await user()]; await befriend(a, b); const look = async (c, id, q = '') => (await c('GET', `/games/${id}/achievements${q}`)).body;
  const id = await add(a, { source: 'igdb', extId: '77-9', status: 'playing' }); const list = await look(a, id);
  assert.deepEqual([list.origin, list.progress, list.items.length, list.items.filter((x) => x.unlocked).length], ['steam', 'ok', 3, 0]);
  const tick = (c, game, achievementIds, on = true) => c('PUT', `/games/${game}/ticks`, { achievementIds, on });
  assert.equal((await tick(a, id, ['ACH.PARTY', 'ACH.SECRET'])).status, 200); assert.equal((await tick(a, id, ['x'])).status, 404); assert.equal((await tick(b, id, ['ACH.PARTY'])).status, 404);
  await tick(a, id, ['ACH.SECRET'], false); assert.deepEqual((await a('GET', `/games/${id}`)).body.entry.achievements, { unlocked: 1, total: 3 });
  // Eine eigene Liste ergänzt Platin, der Haken bleibt.
  const save = (c, game, items) => c('PUT', `/games/${game}/own-list`, { items });
  await save(a, id, [{ title: 'Platin', desc: 'Alles' }, { title: 'party für einen', desc: 'Neu' }]);
  const own = await look(a, id); assert.deepEqual(own.items.map((x) => [x.id, x.unlocked]), [['eigen:platin', false], ['ACH.PARTY', true]]); assert.equal(own.origin, 'own');
  const me = (await a('GET', '/me')).body; assert.equal((await look(b, id, `?von=${me.id}`)).items.length, 2); assert.equal((await look(b, id)).items.length, 3);
  await save(a, id, []); assert.deepEqual([(await look(a, id)).items.length, (await look(a, id)).items[1].unlocked], [3, true]);
  // Ohne Fassung bei Steam hilft die Liste eines Freundes, und sie bleibt nach dem ersten Haken erhalten.
  const solo = await add(a, { source: 'igdb', extId: '10-48', status: 'done' }); assert.equal((await look(a, solo)).state, 'none'); await save(a, solo, [{ title: 'Eins' }, { title: 'Eins' }]);
  await add(b, { source: 'igdb', extId: '10-48', status: 'done' }); const lent = await look(b, solo); assert.deepEqual([lent.origin, lent.by], ['friend', a.username]);
  await tick(b, solo, lent.items.map((x) => x.id)); await save(a, solo, []); assert.equal((await look(b, solo)).items.filter((x) => x.unlocked).length, 2);
  assert.equal((await save(a, solo, [{ title: '' }])).status, 400);
  const sw = await add(a, { source: 'igdb', extId: '7346-130', status: 'done' }); assert.equal((await look(a, sw)).state, 'none'); assert.equal((await save(a, sw, [{ title: 'x' }])).status, 400);
});

test('DLCs: Zuordnung von Steam, eigene Zuordnung, Besitz', async () => {
  await db.run('DELETE FROM app.attempts');
  const [a, b] = [await user(), await user()]; await befriend(a, b); const sets = async (c, id) => (await c('GET', `/games/${id}/achievements`)).body;
  const hades = await add(a, { source: 'steam', extId: '1145360', status: 'playing' }); const portal = await add(a, { source: 'steam', extId: '620', status: 'playing' });
  const given = await sets(a, hades); assert.equal(given.assign, false); assert.deepEqual(given.items.map((x) => x.set), [null, { dlc: '999', name: 'Erweiterung' }, null]);
  await a('PATCH', '/me', { steamKey: 'KEY' }); await db.run('DELETE FROM app.achievement_cache WHERE game_id = ?', hades); assert.equal((await sets(a, hades)).items.length, 1); await a('PATCH', '/me', { steamKey: '' });
  const free = await sets(a, portal); assert.equal(free.assign, true); assert.ok(free.items.every((x) => x.set === null));
  for (const body of [{}, { achievementIds: ['gibtsnicht'], dlc: '999' }, { achievementIds: ['ACH.PARTY'], dlc: '5' }]) assert.ok((await a('PUT', `/games/${portal}/sets`, body)).status >= 400);
  assert.equal((await a('PUT', `/games/${portal}/sets`, { achievementIds: ['ACH.PARTY', 'ACH.SECRET'], dlc: '999' })).status, 200);
  await add(b, { source: 'steam', extId: '620', status: 'backlog' });
  for (const c of [a, b]) assert.deepEqual((await sets(c, portal)).items.map((x) => x.set?.dlc ?? null), [null, '999', '999']);
  await b('PUT', `/games/${portal}/sets`, { achievementIds: ['ACH.PARTY'], dlc: '' }); assert.deepEqual((await sets(b, portal)).items.map((x) => x.set?.dlc ?? null), [null, null, '999']);
  assert.ok((await sets(await user(), portal)).items.every((x) => x.set === null));
  const dlc = async (c) => { const d = (await c('GET', `/games/${portal}/dlcs`)).body; return [d.imported, ...d.items.map((x) => [x.id, x.name, x.mine, x.steam])]; };
  assert.deepEqual(await dlc(a), [false, ['999', 'Erweiterung', null, false]]);
  for (const ids of [[], ['999'], [1.5], null]) assert.equal((await a('PUT', '/me/steam-apps', { ids })).status, 400);
  await a('PUT', '/me/steam-apps', { ids: [620, 999] }); await b('PUT', `/games/${portal}/dlcs/999`, { on: true });
  assert.deepEqual(await dlc(a), [true, ['999', 'Erweiterung', null, true]]); assert.deepEqual(await dlc(b), [false, ['999', 'Erweiterung', true, false]]);
  assert.equal((await b('PUT', `/games/${portal}/dlcs/5`, { on: true })).status, 404); assert.equal((await b('PUT', `/games/${hades}/dlcs/999`, { on: true })).status, 404);
  await a('PATCH', '/me', { steamId: '76561197960287931' }); assert.equal((await dlc(a))[0], false);
});

test('DLCs: hinterlegte Zuordnung bekannter Spiele', () => {
  const names = (appid, ids) => withSets(appid, ids.map((id) => ({ id }))).map((a) => a.set?.name ?? null);
  assert.deepEqual(names('292030', ['LILAC', 'EP1_3', 'EP2_13']), [null, 'Hearts of Stone', 'Blood and Wine']);
  assert.deepEqual(names('377160', ['NEW_ACHIEVEMENT_50_0', 'NEW_ACHIEVEMENT_51_0', 'NEW_ACHIEVEMENT_84_0']), [null, 'Automatron', 'Nuka-World']);
  assert.deepEqual(withSets('292030', [{ id: 'EP1_3' }], new Map([['EP1_3', { dlc: '1', name: 'Steam' }]]))[0].set.name, 'Steam');
});

test('Steam verbinden ohne Schlüssel: nur bestätigte Anmeldungen, privates Profil wird erkannt', async () => {
  const c = await user();
  const id = await add(c, { source: 'steam', extId: '620', status: 'playing' });
  const params = (steamid, more) => ({ params: {
    'openid.mode': 'id_res', 'openid.op_endpoint': 'https://steamcommunity.com/openid/login', 'openid.claimed_id': `https://steamcommunity.com/openid/id/${steamid}`,
    'openid.return_to': 'https://mikeannas2708.github.io/Backlog-App/?steam=1', 'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle', 'openid.sig': 'echt', ...more } });
  const good = '76561197960287931';
  for (const more of [{ 'openid.sig': 'falsch' }, { 'openid.return_to': 'https://boese.example/' }, { 'openid.op_endpoint': 'https://boese.example/' }, { 'openid.signed': 'mode' }, { 'openid.claimed_id': `https://boese.example/${good}` }]) {
    assert.equal((await c('POST', '/me/steam', params(good, more))).status, 400);
  }
  assert.equal((await c('POST', '/me/steam', params(good))).status, 200);
  const ok = (await c('GET', `/games/${id}/achievements`)).body;
  assert.equal(ok.progress, 'ok'); assert.deepEqual(ok.items.map((i) => i.unlocked), [true, false, false]); assert.equal(ok.items[0].unlockedAt, 1700000000000);
  for (const hidden of ['76561197960287930', '76561197960287939']) {
    await c('POST', '/me/steam', params(hidden));
    assert.equal((await c('GET', `/games/${id}/achievements`)).body.progress, 'private');
  }
});

test('Passwort über Steam zurücksetzen: nur bestätigte Verbindung, Schein gilt einmal', async () => {
  await db.run('DELETE FROM app.attempts');
  const [c, x] = [await user(), await user()]; const steamid = '76561197960281111';
  const params = (more) => ({ params: { 'openid.mode': 'id_res', 'openid.op_endpoint': 'https://steamcommunity.com/openid/login', 'openid.claimed_id': `https://steamcommunity.com/openid/id/${steamid}`,
    'openid.return_to': 'https://mikeannas2708.github.io/Backlog-App/?steam=1&zweck=passwort', 'openid.signed': 'op_endpoint,claimed_id,return_to', 'openid.sig': 'echt', ...more } });
  // Von Hand eingetragen zählt nicht, sonst käme der echte Besitzer der Steam-ID in ein fremdes Konto.
  await x('PATCH', '/me', { steamId: steamid });
  assert.equal((await client()('POST', '/reset/steam', params())).status, 404);
  await c('POST', '/me/steam', params());
  assert.equal((await client()('POST', '/reset/steam', params({ 'openid.sig': 'falsch' }))).status, 400);
  const { accounts } = (await client()('POST', '/reset/steam', params())).body;
  assert.deepEqual(accounts.map((a) => a.username), [c.username]);
  const { ticket } = accounts[0]; const d = client();
  assert.equal((await d('POST', '/reset/ticket', { ticket, newPassword: 'kurz' })).status, 400);
  for (const bad of ['quatsch', '', ticket.slice(0, -6) + 'AAAA==']) assert.equal((await d('POST', '/reset/ticket', { ticket: bad, newPassword: 'neuesPasswort' })).status, 401);
  const ok = await d('POST', '/reset/ticket', { ticket, newPassword: 'neuesPasswort' });
  assert.equal(ok.status, 200); assert.equal(ok.body.recoveryCode, undefined);
  assert.equal((await c('GET', '/me')).status, 401);
  assert.equal((await d('GET', '/me')).body.username, c.username);
  assert.equal((await client()('POST', '/reset/ticket', { ticket, newPassword: 'nochEinmal' })).status, 401);
  await d('PATCH', '/me', { steamId: '' });
  assert.equal((await client()('POST', '/reset/steam', params())).status, 404);
});

test('RetroAchievements: Schlüssel nötig, verpassbare offiziell markiert, Schlüssel bleibt geheim', async () => {
  const c = await user();
  assert.equal((await c('POST', '/search/prepare')).body.more, false);
  assert.match((await c('PATCH', '/me', { raKey: 'falsch' })).body.error, /abgelehnt/);
  assert.match((await c('PATCH', '/me', { raKey: 'k', raUser: 'unbekannt' })).body.error, /„unbekannt“/);
  assert.equal((await c('GET', '/me')).body.hasRaKey, false);
  await c('PATCH', '/me', { raKey: 'SUPERGEHEIM', raUser: 'mike' });
  assert.ok(!JSON.stringify((await c('GET', '/me')).body).includes('SUPERGEHEIM'));
  assert.ok(!(await db.get('SELECT ra_key FROM app.users WHERE id = ?', c.id)).ra_key.includes('SUPERGEHEIM'));
  assert.equal((await c('POST', '/search/prepare')).body.more, true);
  assert.equal((await c('POST', '/search/prepare')).body.more, false);
  const [hit] = (await c('GET', '/search?q=chrono%20trigger')).body.hits;
  assert.deepEqual(hit.options.map((o) => [o.source, o.extId, o.name]), [['ra', '319', 'SNES/Super Famicom (RetroAchievements)'], ['igdb', '10-48', 'PlayStation 4']]);
  const id = await add(c, { source: 'ra', extId: '319', status: 'playing' });
  const d = (await c('GET', `/games/${id}`)).body;
  assert.match(d.game.description, /^Chrono Trigger/); assert.equal(d.game.descriptionSource, 'Wikipedia');
  const { items } = (await c('GET', `/games/${id}/achievements`)).body;
  assert.deepEqual(items.map((i) => [i.title, i.missable.official, i.unlocked]), [['Guten Morgen, Crono', false, true], ['Freispruch', true, false], ['Lavos', false, false]]);
  // Früher gespeicherte falsche Angaben führen zu einer klaren Meldung.
  await db.run("UPDATE app.users SET ra_user = 'unbekannt' WHERE id = ?", c.id);
  const bad = (await c('GET', `/games/${id}/achievements`)).body;
  assert.equal(bad.progress, 'failed'); assert.match(bad.message, /„unbekannt“/); assert.equal(bad.items.length, 3);
});

test('Wishlist: Angebote, gebündelte Preisabfrage, Ausfall von Steam', async () => {
  const c = await user();
  const id = await add(c, { source: 'steam', extId: '1145360', status: 'wishlist' });
  await add(c, { source: 'steam', extId: '367520', status: 'wishlist' });
  await db.run('UPDATE app.games SET price = NULL, price_at = 0, offers = NULL, offers_at = 0');
  calls.length = 0;
  const w = (await c('GET', '/wishlist')).body;
  assert.equal(calls.filter((x) => x.includes('store.steampowered')).length, 1); assert.equal(calls.length, 1 + 3); assert.deepEqual(w.missing, []);
  assert.deepEqual(w.items.find((x) => x.game.id === id).game.offers.map((o) => [o.shop, o.final, o.initial, o.discount]), [['GOG', 500, 2450, 80], ['GG.deals, günstigster Shop', 490, 2450, 80]]);
  assert.equal(w.items.find((x) => x.game.id === id).game.price.final, 612);
  // Fällt nur GOG aus, bleibt dessen alter Preis neben dem neuen von GG.deals stehen.
  await db.run('UPDATE app.games SET offers_at = 1'); state.gogDown = true; const half = (await c('GET', '/wishlist')).body; state.gogDown = false;
  assert.deepEqual(half.missing, ['Andere PC-Shops']); assert.equal(half.items.find((x) => x.game.id === id).game.offers.length, 2);
  await db.run('UPDATE app.games SET price_at = 1, offers_at = 1'); state.down = true;
  const off = (await c('GET', '/wishlist')).body; state.down = false;
  assert.deepEqual(off.missing, ['Steam', 'Andere PC-Shops']); assert.equal(off.items.find((x) => x.game.id === id).game.offers.length, 2); assert.equal(off.items.length, 2); assert.equal(off.items.find((x) => x.game.id === id).game.price.final, 612);
});

test('Steam-Bibliothek importieren: nur Spiele, nichts doppelt, Details beim Öffnen', async () => {
  const c = await user();
  await db.run("DELETE FROM app.games WHERE source = 'steam'");
  await add(c, { source: 'steam', extId: '620', status: 'done' });
  const appids = [620, 367520, 999, 224060, 228980, 77];
  const lib = (await c('POST', '/steam/library', { appids })).body;
  assert.deepEqual(lib.map((g) => [g.title, g.have, g.gone]), [['Portal 2', 'done', false], ['Hollow Knight', null, false], ['Deadpool', null, true]]);
  assert.deepEqual((await c('POST', '/steam/import', { appids, status: 'backlog' })).body, { added: 2 });
  assert.deepEqual((await c('POST', '/steam/import', { appids, status: 'playing' })).body, { added: 0 });
  const items = (await c('GET', '/entries')).body;
  const hk = items.find((x) => x.game.title === 'Hollow Knight');
  assert.deepEqual([items.length, hk.entry.status, hk.entry.tags], [3, 'backlog', ['Action', 'Rollenspiel']]);
  assert.equal(items.find((x) => x.game.title === 'Portal 2').entry.status, 'done');
  const { game } = (await c('GET', `/games/${hk.game.id}`)).body;
  assert.match(game.description, /Königreich/); assert.match(game.cover, /abc\/library_capsule/); assert.equal(game.price.final, 1479);
  for (const bad of [[], ['x'], 'abc', Array(1001).fill(1)]) assert.equal((await c('POST', '/steam/library', { appids: bad })).status, 400);
  assert.equal((await c('POST', '/steam/import', { appids, status: 'wishlist' })).status, 400);
});

test('Freunde: nur geteilte Listen, keine Notizen, Empfehlungen', async () => {
  const [a, b, x] = [await user(), await user(), await user()];
  const manual = await add(a, { source: 'manual', title: 'Mein Modul', tags: ['Retro', 'retro'], status: 'done', trailerUrl: 'https://youtu.be/dQw4w9WgXcQ' });
  await a('PATCH', `/entries/${manual}`, { notes: 'privat!' });
  const wish = await add(a, { source: 'steam', extId: '1145360', status: 'wishlist' });
  assert.equal((await b('GET', `/friends/${a.id}/entries`)).status, 404);
  assert.equal((await b('GET', `/games/${manual}`)).status, 404);
  assert.equal((await b('POST', '/recommendations', { friendId: a.id, gameId: wish })).status, 404);
  await befriend(a, b);
  await a('PATCH', '/me', { share: { wishlist: false } });
  const list = (await b('GET', `/friends/${a.id}/entries`)).body;
  assert.deepEqual(list.items.map((i) => i.game.title), ['Mein Modul']);
  assert.ok(!JSON.stringify(list).includes('privat!'));
  assert.deepEqual((await b('GET', `/games/${wish}`)).body.friends, []);
  assert.equal((await b('GET', `/games/${manual}`)).status, 200);
  assert.equal((await x('GET', `/games/${manual}`)).status, 404);
  assert.equal((await b('PATCH', `/games/${manual}`, { title: 'Meins' })).status, 403);

  await a('POST', '/recommendations', { friendId: b.id, gameId: wish, message: 'Spiel das!' });
  assert.equal((await b('GET', '/me')).body.badges.recommendations, 1);
  const [rec] = (await b('GET', '/recommendations')).body; assert.equal(rec.message, 'Spiel das!');
  assert.equal((await x('POST', `/recommendations/${rec.id}`, { addTo: 'backlog' })).status, 404);
  await b('POST', `/recommendations/${rec.id}`, { addTo: 'backlog' });
  assert.equal((await b('GET', '/entries')).body[0].entry.status, 'backlog');
  await b('DELETE', `/friends/${a.id}`);
  assert.equal((await b('GET', `/friends/${a.id}/entries`)).status, 404);
});

test('Gegenseitige Anfrage verbindet sofort; Konto löschen', async () => {
  const [a, b] = [await user(), await user()];
  await a('POST', '/friends', { username: b.username });
  assert.equal((await a('POST', `/friends/${b.id}/accept`)).status, 404);
  assert.equal((await b('POST', '/friends', { username: a.username })).body.accepted, true);
  assert.equal((await a('POST', '/me/delete', { password: 'falsch' })).status, 403);
  assert.equal((await a('POST', '/me/delete', { password: 'geheim123' })).status, 200);
  assert.equal((await b('GET', '/friends')).body.friends.length, 0);
});

test('YouTube-Links erkennen', () => {
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://youtu.be/dQw4w9WgXcQ', 'https://m.youtube.com/shorts/dQw4w9WgXcQ']) assert.equal(youtubeId(u), 'dQw4w9WgXcQ');
  for (const u of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=x', null]) assert.equal(youtubeId(u), null);
});

test('Einladungscode schützt die Registrierung', async () => {
  const srv = await listen({ secret: 'x', invite: 'pixel' });
  const url = `http://127.0.0.1:${srv.address().port}/api`;
  const reg = (invite) => fetch(`${url}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@example.com', username: 'anna', password: 'geheim123', invite }) });
  assert.equal((await (await fetch(`${url}/config`)).json()).needsInvite, true);
  assert.equal((await reg()).status, 403); assert.equal((await reg('falsch')).status, 403); assert.equal((await reg('pixel')).status, 201);
  srv.close();
});

test('Patch Notes passen zur Version', async () => {
  const fs = await import('node:fs/promises');
  const { version } = JSON.parse(await fs.readFile('package.json', 'utf8'));
  assert.equal((await fs.readFile('CHANGELOG.md', 'utf8')).match(/^## (\S+) \(\d{4}-\d\d-\d\d\)$/m)?.[1], version);
});

test('Achievements von Freunden: nur aus geteilten Listen, ohne fremde Schlüssel bei Steam', async () => {
  await db.run('DELETE FROM app.attempts');
  const [a, b, x] = [await user(), await user(), await user()]; await befriend(a, b);
  const steam = await add(b, { source: 'steam', extId: '620', status: 'done' });
  const of = async (c, id, who) => (await c('GET', `/games/${id}/achievements?von=${who.id}`));
  assert.equal((await of(a, steam, b)).body.progress, 'not_connected');
  await b('PATCH', '/me', { steamKey: 'KEY', steamId: '76561197960287931' }); calls.length = 0;
  const seen = (await of(a, steam, b)).body;
  assert.equal(seen.progress, 'ok'); assert.deepEqual(seen.items.map((i) => i.unlocked), [true, false, false]);
  assert.ok(!calls.some((u) => u.includes('KEY')));
  assert.equal((await a('GET', `/games/${steam}/achievements`)).body.progress, 'not_connected');
  assert.equal((await of(x, steam, b)).status, 404);
  await b('PATCH', '/me', { raKey: 'k', raUser: 'ben' });
  const ra = await add(b, { source: 'ra', extId: '319', status: 'playing' });
  assert.deepEqual((await of(a, ra, b)).body.items.map((i) => i.unlocked), [true, false, false]);
  await b('PATCH', '/me', { share: { backlog: false } });
  assert.equal((await of(a, ra, b)).status, 404); assert.equal((await of(a, steam, b)).status, 200);
});

test('Lieblingsspiele: Freunde sehen sie nur aus geteilten Listen', async () => {
  await db.run('DELETE FROM app.attempts');
  const [a, b] = [await user(), await user()]; await befriend(a, b);
  const id = await add(a, { source: 'steam', extId: '620', status: 'done' });
  assert.equal((await a('PATCH', `/entries/${id}`, { favorite: 'ja' })).status, 400);
  assert.equal((await a('PATCH', `/entries/${id}`, { favorite: true })).body.favorite, true);
  const seen = async () => (await b('GET', `/friends/${a.id}/entries`)).body.items.map((i) => i.entry.favorite);
  assert.deepEqual(await seen(), [true]);
  await a('PATCH', '/me', { share: { done: false } });
  assert.deepEqual(await seen(), []);
});

test('Medaillen und Profil: Fortschritt kommt gesammelt, Freunde sehen dasselbe Profil', async () => {
  await db.run('DELETE FROM app.attempts');
  const [a, b] = [await user(), await user()]; await befriend(a, b);
  await a('PATCH', '/me', { raKey: 'k', raUser: 'anna', steamId: '76561197960287931', bio: 'Hallo!' });
  const ra = await add(a, { source: 'ra', extId: '319', status: 'done' });
  await a('POST', '/steam/import', { appids: [620, 1145360, 367520], status: 'backlog' });
  const first = (await a('POST', '/achievements/sync', {})).body;
  assert.equal(first.more, false); assert.equal(first.updated.length, 4);
  assert.deepEqual(first.updated.find((x) => x.gameId === ra).achievements, { unlocked: 3, total: 3 });
  assert.deepEqual((await a('POST', '/achievements/sync', {})).body, { updated: [], covers: [], more: false });
  const own = (await a('GET', '/profile')).body; const seen = (await b('GET', `/friends/${a.id}/entries`)).body;
  assert.deepEqual(seen, own); assert.equal(own.bio, 'Hallo!');
  assert.deepEqual(own.items.map((i) => i.entry.achievements).sort((x, y) => y.total - x.total)[1], { unlocked: 1, total: 2 });
  // Ein anderes Steam-Konto beginnt von vorn.
  await a('PATCH', '/me', { steamId: '76561197960287939' });
  assert.equal((await a('GET', '/profile')).body.items.filter((i) => i.entry.achievements).length, 1);
  assert.equal((await a('PATCH', '/me', { bio: 'x'.repeat(301) })).status, 400);
  // Besuch eines Freundes lädt den Stand nach, aber nur aus geteilten Listen.
  await a('PATCH', '/me', { steamId: '76561197960287931' }); await a('PATCH', '/me', { share: { backlog: false } });
  assert.equal((await b('POST', `/achievements/sync?von=${a.id}`, {})).body.updated.length, 0);
  await a('PATCH', '/me', { share: { backlog: true } });
  assert.equal((await (await user())('POST', `/achievements/sync?von=${a.id}`, {})).status, 404);
  assert.equal((await b('POST', `/achievements/sync?von=${a.id}`, {})).body.updated.length, 3);
  assert.equal((await b('GET', `/friends/${a.id}/entries`)).body.items.filter((i) => i.entry.achievements).length, 4);
});

test('Design: wird im Konto gespeichert, nur gültige Namen', async () => {
  await db.run('DELETE FROM app.attempts'); const c = await user(); assert.equal((await c('GET', '/me')).body.design, null);
  await c('PATCH', '/me', { design: 'neon' }); assert.equal((await c('GET', '/me')).body.design, 'neon');
  assert.equal((await c('PATCH', '/me', { design: '"><b>' })).status, 400); await c('PATCH', '/me', { design: null }); assert.equal((await c('GET', '/me')).body.design, null);
});

test('Profilbild: nur echte JPEGs, für Freunde sichtbar, entfernbar', async () => {
  await db.run('DELETE FROM app.attempts');
  const [a, b] = [await user(), await user()]; await befriend(a, b);
  const url = (hex, type = 'jpeg') => `data:image/${type};base64,${Buffer.from(hex, 'hex').toString('base64')}`;
  for (const image of [null, 'x', url('89504e47'), url('ffd8ffe0', 'svg+xml'), 'https://example.com/a.jpg', `data:image/jpeg;base64,/9j/${'A'.repeat(90000)}`]) assert.equal((await a('PUT', '/me/avatar', { image })).status, 400);
  const image = url('ffd8ffe000104a46');
  assert.equal((await a('PUT', '/me/avatar', { image })).status, 200);
  assert.equal((await a('GET', '/profile')).body.avatar, image);
  assert.equal((await b('GET', `/friends/${a.id}/entries`)).body.avatar, image);
  assert.equal((await b('GET', '/friends')).body.friends[0].avatar, image);
  await a('DELETE', '/me/avatar');
  assert.equal((await b('GET', '/friends')).body.friends[0].avatar, null);
});

test('Hintergrundbild: auch auf dem Profil für Freunde, große Bilder erlaubt, entfernbar', async () => {
  await db.run('DELETE FROM app.attempts'); const [a, b] = [await user(), await user()];
  const url = (size) => `data:image/jpeg;base64,/9j/${'A'.repeat(size)}`;
  assert.equal((await a('GET', '/me')).body.background, null); assert.equal((await a('GET', '/me/background')).body.image, null);
  for (const image of [null, 'x', 'https://example.com/a.jpg', url(900000)]) assert.equal((await a('PUT', '/me/background', { image })).status, 400);
  const { background } = (await a('PUT', '/me/background', { image: url(800000) })).body;
  assert.equal((await a('GET', '/me')).body.background, background); assert.equal((await a('GET', '/me/background')).body.image, url(800000));
  assert.equal((await b('GET', '/me/background')).body.image, null);
  assert.equal((await b('GET', `/friends/${a.id}/background`)).status, 404); await befriend(a, b);
  assert.equal((await b('GET', `/friends/${a.id}/entries`)).body.background, background); assert.equal((await b('GET', `/friends/${a.id}/background`)).body.image, url(800000));
  await a('DELETE', '/me/background'); assert.equal((await a('GET', '/me')).body.background, null); assert.equal((await a('GET', '/me/background')).body.image, null);
});

test('PlayStation und Switch: Suche je Konsole, Zugang erneuern, Spieldaten', async () => {
  await db.run('DELETE FROM app.attempts');
  const c = await user();
  const find = async (q) => (await c('GET', `/search?q=${encodeURIComponent(q)}`)).body;
  const { hits } = await find('zelda'); assert.ok(state.passes >= 2);
  assert.deepEqual(hits.map((h) => h.title), ['Zelda']); assert.equal(hits[0].year, 2017); assert.match(hits[0].cover, /t_cover_small\/co3p2d\.jpg$/);
  assert.deepEqual(hits[0].options.map((o) => [o.source, o.extId, o.name]), [['igdb', '7346-508', 'Nintendo Switch 2'], ['igdb', '7346-130', 'Nintendo Switch'], ['igdb', '7346-41', 'Wii U']]);
  // Steam und Spieledatenbank ergeben einen Treffer, bei dem Steam den PC vertritt.
  const portal = (await find('portal 2')).hits; assert.equal(portal.length, 1); assert.equal(portal[0].options[0].entry, null);
  const mine = await add(c, { source: 'steam', extId: '620', status: 'playing' });
  assert.deepEqual((await find('portal 2')).hits[0].options.map((o) => o.entry), [{ gameId: mine, status: 'playing' }, null]);
  assert.deepEqual(portal[0].options.map((o) => o.name), ['PC (Steam)', 'PlayStation 3']);
  // Die Plattform lässt sich auch bei Steam-Spielen wechseln, in beide Richtungen.
  await c('PATCH', `/entries/${mine}`, { rating: 5 }); await db.run('UPDATE app.entries SET ach_unlocked = 1, ach_total = 2 WHERE game_id = ?', mine);
  const [ps3] = (await c('GET', `/games/${mine}/versions`)).body.options; assert.equal(ps3.name, 'PlayStation 3');
  const there = (await c('PUT', `/entries/${mine}/platform`, { source: ps3.source, extId: ps3.extId })).body.gameId;
  const now = (await c('GET', `/games/${there}`)).body; assert.deepEqual([now.game.platform, now.entry.rating, now.entry.status, now.entry.achievements], ['PlayStation 3', 5, 'playing', null]);
  assert.deepEqual((await c('GET', `/games/${there}/versions`)).body.options.map((o) => o.name), ['PC (Steam)']);
  assert.equal((await c('PUT', `/entries/${there}/platform`, { source: 'steam', extId: '620' })).body.gameId, mine);
  const own = await add(c, { source: 'manual', title: 'Portal 2', status: 'backlog' });
  assert.equal((await c('PUT', `/entries/${own}/platform`, { source: 'steam', extId: '620' })).status, 400); await c('DELETE', `/entries/${own}`);
  // Ohne eigenen Schlüssel erscheinen Retro-Spiele ohne RetroAchievements.
  assert.ok((await find('chrono trigger')).hits[0].options.every((o) => o.source === 'igdb'));
  await find('x"; fields *;'); assert.ok(!state.igdb.includes('fields *'));
  state.down = true; const none = await find('hades'); state.down = false;
  assert.equal(none.hits.length, 0); assert.deepEqual(none.missing.sort(), ['Die Spieledatenbank', 'Steam']);
  const one = await add(c, { source: 'igdb', extId: '7346-508', status: 'backlog' }); const two = await add(c, { source: 'igdb', extId: '7346-130', status: 'done' });
  assert.notEqual(one, two);
  const { game, entry } = (await c('GET', `/games/${one}`)).body;
  assert.deepEqual([game.title, game.platform, game.released, game.developer, game.trailer.youtube, game.description, game.descriptionSource], ['Zelda', 'Nintendo Switch 2', '05.06.2025', 'Nintendo EPD', 'bbbbbbbbbbb', 'An open-air adventure.', 'IGDB']);
  assert.deepEqual(entry.tags, ['Abenteuer', 'Rollenspiel']);
  assert.deepEqual(game.offers.map((o) => [o.shop, o.final, o.url]), [['Nintendo eShop', 7999, 'https://www.nintendo.com/de-de/z2.html']]);
  assert.deepEqual((await c('GET', `/games/${two}`)).body.game.offers.map((o) => [o.final, o.discount]), [[4689, 33]]);
  assert.equal((await c('GET', `/games/${one}/achievements`)).body.state, 'none');
  const ps = await add(c, { source: 'igdb', extId: '10-48', status: 'backlog' }); assert.equal((await c('GET', `/games/${ps}`)).body.game.descriptionSource, 'Wikipedia');
  assert.equal((await c('PUT', `/entries/${one}/platform`, { platform: 130 })).status, 409);
  await c('DELETE', `/entries/${two}`); await c('PATCH', `/entries/${one}`, { rating: 4.5, notes: 'Ostwind' });
  assert.ok((await c('PUT', `/entries/${one}/platform`, { platform: 48 })).status >= 400);
  assert.equal((await c('PUT', `/entries/${one}/platform`, { platform: 130 })).body.gameId, two);
  const moved = (await c('GET', `/games/${two}`)).body;
  assert.deepEqual([moved.game.platform, moved.game.platforms.length, moved.entry.rating, moved.entry.notes], ['Nintendo Switch', 3, 4.5, 'Ostwind']);
  assert.equal((await c('GET', `/games/${one}`)).body.entry, null);
  for (const extId of ['7346-48', '7346', '7346-130;']) assert.ok((await c('POST', '/entries', { source: 'igdb', extId, status: 'backlog' })).status >= 400);
  for (const [access, text] of [[null, /noch nicht eingerichtet/], [{ id: 'x', secret: 'falsch' }, /nimmt den hinterlegten Zugang nicht an/]]) await assert.rejects(makeSources({ fetch: fakeFetch, igdb: access }).igdbSearch('zelda'), text);
});

test('Hochkant-Cover: gleicher Name, ältestes Spiel, fehlende Steam-Cover', async () => {
  await db.run('DELETE FROM app.attempts'); await db.run('UPDATE app.games SET cover_at = 0');
  const c = await user(); const src = makeSources({ fetch: fakeFetch, igdb: { id: 'k', secret: 'geheim' } });
  assert.match(await src.portrait('~Hack~ Chrono Trigger | クロノ', 'SNES/Super Famicom'), /t_cover_big_2x\/alt\.jpg$/);
  assert.equal(await src.portrait('Chrono', 'Unbekannt'), null);
  await c('POST', '/steam/import', { appids: [620, 367520], status: 'backlog' });
  await db.run("UPDATE app.games SET cover = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/367520/library_600x900.jpg' WHERE ext_id = '367520'");
  await db.run('UPDATE app.games SET cover_at = 0');
  const r = (await c('POST', '/achievements/sync')).body;
  assert.equal(r.covers.length, 1); assert.match(r.covers[0].cover, /\/hk\.jpg$/); assert.equal(r.more, false);
  assert.deepEqual((await c('POST', '/achievements/sync')).body.covers, []);
});

test('CSV-Titel zuordnen: genau, ähnlich, unbekannt', async () => {
  const c = await user();
  await add(c, { source: 'steam', extId: '620', status: 'done' });
  const r = await c('POST', '/steam/titles', { titles: ['PORTAL™ 2', 'Hollow', 'Gibt es nicht', '™'] });
  assert.deepEqual(r.body.map((x) => [x.game?.title ?? null, x.exact, x.game?.have ?? null]), [['Portal 2', true, 'done'], ['Hollow Knight', false, null], [null, false, null], [null, false, null]]);
  for (const titles of [[], 'x', Array(41).fill('a'), [5]]) assert.equal((await c('POST', '/steam/titles', { titles })).status, 400);
});

test('Feed: Änderungen von Freunden, nur Geteiltes, ohne Wiederholungen', async () => {
  await db.run('DELETE FROM app.attempts'); // Die Tests legen mehr Konten an, als ein Anschluss pro Stunde darf.
  const [a, b, x] = [await user(), await user(), await user()];
  const feed = async (c) => (await c('GET', '/feed')).body;
  assert.deepEqual(await feed(b), { friends: 0, items: [] });
  await befriend(a, b);
  const portal = await add(a, { source: 'steam', extId: '620', status: 'backlog' });
  await a('PATCH', `/entries/${portal}`, { status: 'playing' });
  const short = async () => (await feed(b)).items.map((i) => [i.kind, i.status, i.game?.title ?? i.count, i.rating]);
  assert.deepEqual(await short(), [['added', 'playing', 'Portal 2', null]]);
  await db.run('UPDATE app.activity SET created_at = created_at - 3600000 WHERE user_id = ?', a.id);
  await a('PATCH', `/entries/${portal}`, { rating: 3 });
  assert.deepEqual((await short())[0], ['rating', null, 'Portal 2', 3]);
  await a('PATCH', `/entries/${portal}`, { status: 'done', notes: 'geheim' }); await a('PATCH', `/entries/${portal}`, { rating: 4.5 });
  assert.deepEqual(await short(), [['status', 'done', 'Portal 2', 4.5], ['added', 'playing', 'Portal 2', null]]);
  for (const id of [1145360, 367520]) await a('POST', '/steam/import', { appids: [id], status: 'backlog' });
  assert.deepEqual((await short())[0], ['import', 'backlog', 2, null]);
  assert.doesNotMatch(JSON.stringify(await feed(b)), /geheim/);
  assert.deepEqual([(await feed(a)).items.length, (await feed(x)).items.length], [0, 0]);
  await a('PATCH', '/me', { share: { backlog: false } });
  assert.deepEqual(await short(), [['status', 'done', 'Portal 2', 4.5]]);
  await a('DELETE', `/entries/${portal}`);
  assert.deepEqual(await feed(b), { friends: 1, items: [] });
});
