/** Zugriffe auf Steam, RetroAchievements, IGDB und Wikipedia. Jede Funktion liefert bereits aufgeräumte Daten. */

export class SourceError extends Error {}

import { guideHits, readGuide } from './missable.js';
import { withSets } from './sets.js';

const STORE = 'https://store.steampowered.com';
const API = 'https://api.steampowered.com';
const COMMUNITY = 'https://steamcommunity.com';
const RA = 'https://retroachievements.org/API';
const RA_MEDIA = 'https://media.retroachievements.org';
const STEAM_ASSETS = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps';

const decode = (s = '') => s.replace(/<[^>]+>/g, ' ')
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const https = (u) => (typeof u === 'string' ? u.replace(/^http:/, 'https:') : null);
const noRaUser = (user) => `RetroAchievements kennt den Nutzernamen „${user}“ nicht. Prüfe die Schreibweise im Konto.`;
export const norm = (s) => s.replace(/[™®©]/g, '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** RetroAchievements schreibt „Legend of Zelda, The“ und hängt Zusätze und Zweittitel an. */
export const plainTitle = (s) => s.replace(/~[^~]*~/g, '').replace(/\[[^\]]*\]/g, '').split('|')[0].trim().replace(/^(.+?), (The|A|An)\b/, '$2 $1');

/** Steams Schlagwort-Nummern für die Genres, benannt wie im deutschen Shop. */
const GENRE_TAGS = new Map(Object.entries({
  19: 'Action', 21: 'Abenteuer', 122: 'Rollenspiel', 9: 'Strategie', 599: 'Simulationen', 492: 'Indie', 597: 'Gelegenheitsspiele', 699: 'Rennspiele', 701: 'Sport', 128: 'MMO',
}));

/** IGDB nennt Plattformen nur als Nummern. Die Reihenfolge ist die der Auswahl. */
export const PLATFORMS = new Map([
  [167, 'PlayStation 5'], [48, 'PlayStation 4'], [508, 'Nintendo Switch 2'], [130, 'Nintendo Switch'], [169, 'Xbox Series X|S'], [49, 'Xbox One'], [6, 'PC'],
  [9, 'PlayStation 3'], [46, 'PlayStation Vita'], [12, 'Xbox 360'], [41, 'Wii U'], [37, 'Nintendo 3DS'], [5, 'Wii'], [20, 'Nintendo DS'], [8, 'PlayStation 2'], [38, 'PlayStation Portable'], [11, 'Xbox'], [21, 'GameCube'],
  [7, 'PlayStation'], [4, 'Nintendo 64'], [19, 'Super Nintendo'], [58, 'Super Famicom'], [18, 'NES'], [99, 'Famicom'], [24, 'Game Boy Advance'], [22, 'Game Boy Color'], [33, 'Game Boy'], [87, 'Virtual Boy'],
  [29, 'Mega Drive'], [64, 'Master System'], [35, 'Game Gear'], [78, 'Mega-CD'], [30, 'Sega 32X'], [32, 'Sega Saturn'], [23, 'Dreamcast'], [86, 'PC Engine'], [59, 'Atari 2600'], [52, 'Arcade'],
  [14, 'Mac'], [13, 'MS-DOS'], [15, 'Commodore 64'], [16, 'Amiga'], [39, 'iOS'], [34, 'Android'],
]);
/** Konsolen von RetroAchievements und ihre Nummern bei IGDB. Fehlt eine, sucht die App über alle Plattformen. */
export const RETRO = {
  'Genesis/Mega Drive': [29], 'Nintendo 64': [4], 'SNES/Super Famicom': [19, 58], 'NES/Famicom': [18, 99], 'Game Boy': [33], 'Game Boy Color': [22], 'Game Boy Advance': [24], 'Nintendo DS': [20],
  GameCube: [21], Wii: [5], PlayStation: [7], 'PlayStation 2': [8], 'PlayStation Portable': [38], 'Master System': [64], 'Game Gear': [35], 'Sega CD': [78], '32X': [30], Saturn: [32], Dreamcast: [23], Arcade: [52], 'PC Engine/TurboGrafx-16': [86], 'Virtual Boy': [87],
};
/** Hauptspiele, Sammlungen, eigenständige Erweiterungen, Remakes, Remaster, erweiterte Ausgaben und Portierungen, aber keine DLCs, Mods und Updates. */
const GAME_TYPES = [0, 3, 4, 8, 9, 10, 11];
const IGDB_GENRES = {
  Adventure: 'Abenteuer', 'Role-playing (RPG)': 'Rollenspiel', Strategy: 'Strategie', 'Turn-based strategy (TBS)': 'Rundenstrategie', 'Real Time Strategy (RTS)': 'Echtzeitstrategie', Tactical: 'Taktik',
  Simulator: 'Simulationen', Racing: 'Rennspiele', Sport: 'Sport', Fighting: 'Kampfspiel', Platform: 'Jump \'n\' Run', Music: 'Musik', "Hack and slash/Beat 'em up": "Hack and Slay", 'Card & Board Game': 'Karten- und Brettspiel', 'Visual Novel': 'Visual Novel', 'Quiz/Trivia': 'Quiz',
};
const igdbImage = (x, size) => (/^\w+$/.test(x?.image_id ?? '') ? `https://images.igdb.com/igdb/image/upload/t_${size}/${x.image_id}.jpg` : null);

export const platformList = (ids) => [...PLATFORMS].filter(([id]) => ids.includes(id)).map(([id, name]) => ({ id, name }));

export function makeSources({ igdb, ggdeals, fetch = globalThis.fetch, cc = 'de', lang = 'german' } = {}) {
  async function getJson(url, label) {
    let res;
    try { res = await fetch(url, { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'Speicherstand/1.0' } }); }
    catch { throw new SourceError(`${label} ist gerade nicht erreichbar.`); }
    if (!res.ok) {
      const err = new SourceError(res.status === 429 ? `${label} bremst gerade Anfragen. Versuche es in ein paar Minuten noch einmal.`
        : [401, 403].includes(res.status) && url.includes('/API/') ? 'RetroAchievements hat deinen API-Schlüssel abgelehnt. Prüfe ihn im Konto.'
        : `${label} hat mit Fehler ${res.status} geantwortet.`);
      err.status = res.status;
      throw err;
    }
    try { return await res.json(); } catch { throw new SourceError(`${label} hat eine unlesbare Antwort geschickt.`); }
  }

  const price = (p) => p && {
    currency: p.currency, initial: p.initial, final: p.final, discount: p.discount_percent ?? 0,
  };

  /** IGDB gehört zu Twitch: Kennung und Geheimnis ergeben einen Zugang für einige Wochen. */
  let pass = null;
  async function twitchPass() {
    if (pass && pass.until > Date.now()) return pass.token;
    let res;
    try { res = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', signal: AbortSignal.timeout(12000), body: new URLSearchParams({ client_id: igdb.id, client_secret: igdb.secret, grant_type: 'client_credentials' }) }); }
    catch { throw new SourceError('Twitch ist gerade nicht erreichbar.'); }
    const d = await res.json().catch(() => null);
    if (!res.ok || !d?.access_token) { console.error('Twitch, Anmeldung:', res.status, d?.message ?? ''); throw new SourceError('Die Spieledatenbank nimmt den hinterlegten Zugang nicht an.'); }
    pass = { token: d.access_token, until: Date.now() + Math.max(60, (d.expires_in ?? 3600) - 600) * 1000 };
    return pass.token;
  }
  async function askIgdb(query, again = true) {
    if (!igdb) throw new SourceError('Die Suche nach PlayStation- und Switch-Spielen ist noch nicht eingerichtet.');
    const token = await twitchPass(); let res;
    try { res = await fetch('https://api.igdb.com/v4/games', { method: 'POST', signal: AbortSignal.timeout(12000), headers: { 'Client-ID': igdb.id, Authorization: `Bearer ${token}`, Accept: 'application/json' }, body: query }); }
    catch { throw new SourceError('Die Spieledatenbank ist gerade nicht erreichbar.'); }
    if (res.status === 401 && again) { pass = null; return askIgdb(query, false); }
    if (!res.ok) { console.error('IGDB:', res.status, (await res.text()).slice(0, 300)); throw new SourceError(res.status === 429 ? 'Die Spieledatenbank bremst gerade Anfragen. Versuche es gleich noch einmal.' : `Die Spieledatenbank hat mit Fehler ${res.status} geantwortet.`); }
    return res.json();
  }

  return {
    hasIgdb: !!igdb, hasGgDeals: !!ggdeals,

    /** Der Preis bei GOG, aus dem öffentlichen Katalog. Nur bei gleichem Titel. */
    async gogOffers(title) {
      const query = `like:${title.replace(/[™®©]/g, '').trim()}`;
      const d = await getJson(`https://catalog.gog.com/v1/catalog?${new URLSearchParams({ limit: '20', query, countryCode: cc.toUpperCase(), locale: 'de-DE', currencyCode: 'EUR', productType: 'in:game,pack' })}`, 'GOG');
      const hit = (d.products ?? []).find((x) => norm(x.title ?? '') === norm(title) && x.price?.finalMoney && /^https:/.test(x.storeLink ?? '')); if (!hit) return [];
      const cents = (m) => Math.round(Number(m.amount) * 100); const final = cents(hit.price.finalMoney); const initial = cents(hit.price.baseMoney ?? hit.price.finalMoney);
      return [{ shop: 'GOG', url: hit.storeLink, currency: hit.price.finalMoney.currency, initial, final, discount: final < initial ? Math.round((1 - final / initial) * 100) : 0 }];
    },

    /**
     * Der günstigste Preis aller offiziellen PC-Shops laut GG.deals, für höchstens 100 Steam-Nummern. Den Shop selbst nennt die Schnittstelle nicht.
     * Die Nutzungsregeln verlangen, auf GG.deals zu verlinken. Preise von Keyshops bleiben weg.
     */
    async ggDeals(appids) {
      let res;
      try { res = await fetch(`https://api.gg.deals/v1/prices/by-steam-app-id/?${new URLSearchParams({ ids: appids.join(','), key: ggdeals, region: cc })}`, { signal: AbortSignal.timeout(12000) }); }
      catch { throw new SourceError('GG.deals ist gerade nicht erreichbar.'); }
      const text = await res.text(); let d = null; try { d = JSON.parse(text); } catch { /* keine Antwort der Schnittstelle */ }
      if (!res.ok || !d?.success) {
        // Der Schlüssel darf nie im Protokoll landen, auch nicht, wenn die Antwort ihn wiederholt.
        console.error('GG.deals:', res.status, `Schlüssel mit ${ggdeals.length} Zeichen`, text.replaceAll(ggdeals, '***').slice(0, 300));
        throw new SourceError(`GG.deals hat mit Fehler ${res.status} geantwortet.`);
      }
      return new Map(Object.entries(d.data ?? {}).filter(([, g]) => g?.prices?.currentRetail != null && /^https:/.test(g.url ?? '')).map(([id, g]) => [id, { url: g.url, currency: g.prices.currency, final: Math.round(Number(g.prices.currentRetail) * 100) }]));
    },

    /** Der Preis im deutschen Nintendo eShop. Gefunden wird das Spiel über die Suche der Nintendo-Seite, nur bei gleichem Titel. */
    async nintendoOffers(title, platform) {
      const plain = (s) => norm(s).replace(/ nintendo switch 2 edition$/, ''); const want = plain(title);
      const d = await getJson(`https://searching.nintendo-europe.com/de/select?${new URLSearchParams({ q: title.replace(/[^\p{L}\p{N} ]/gu, ' '), fq: 'type:GAME AND system_type:nintendoswitch*', rows: '24', wt: 'json', fl: 'title,url,system_names_txt,nsuid_txt' })}`, 'Nintendo');
      const hit = (d.response?.docs ?? []).find((x) => plain(x.title ?? '') === want && x.system_names_txt?.includes(platform));
      // Die Suche nennt bei manchen Spielen den Preis samt Erweiterung oder nur den eines Upgrades. Nummern mit 7001 stehen für das Spiel selbst.
      const id = hit?.nsuid_txt?.find((x) => x.startsWith('7001')); if (!id) return [];
      const p = (await getJson(`https://api.ec.nintendo.com/v1/price?${new URLSearchParams({ country: cc.toUpperCase(), lang: 'de', ids: id })}`, 'Nintendo')).prices?.[0];
      if (!p?.regular_price) return [];
      const initial = Math.round(Number(p.regular_price.raw_value) * 100); const final = p.discount_price ? Math.round(Number(p.discount_price.raw_value) * 100) : initial;
      return [{ shop: 'Nintendo eShop', url: new URL(hit.url, 'https://www.nintendo.com').href, currency: p.regular_price.currency, initial, final, discount: final < initial ? Math.round((1 - final / initial) * 100) : 0 }];
    },

    /** Bekannte Spiele, deren Name den Suchbegriff enthält, und dazu die Treffer der unscharfen Suche. */
    async igdbSearch(term) {
      const clean = term.replace(/["\\;*]/g, ' ').replace(/\s+/g, ' ').trim().replace(/pokemon/gi, 'Pokémon'); if (!clean) return []; // IGDB unterscheidet e und é
      const ask = (head, where, tail) => askIgdb(`${head}fields name,alternative_names.name,cover.image_id,platforms,game_type,first_release_date,total_rating_count,external_games.uid,external_games.external_game_source; where platforms = (${[...PLATFORMS.keys()]}) & version_parent = null${where}; ${tail}limit 40;`);
      const lists = await Promise.all([ask('', ` & name ~ *"${clean}"* & total_rating_count > 0`, 'sort total_rating_count desc; '), ask(`search "${clean}"; `, '', '')]);
      const all = new Map(lists.flat().map((g) => [g.id, g]));
      return [...all.values()].filter((g) => GAME_TYPES.includes(g.game_type ?? 0) && !/\b(season|expansion) pass\b/i.test(g.name)).map((g) => ({
        id: g.id, title: g.name, names: [g.name, ...(g.alternative_names ?? []).map((a) => a.name ?? '')].map(norm), cover: igdbImage(g.cover, 'cover_small'), platforms: platformList(g.platforms),
        year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null, known: g.total_rating_count ?? 0,
        steam: (g.external_games ?? []).filter((x) => x.external_game_source === 1).map((x) => String(x.uid)),
      }));
    },

    /** Ein Hochkant-Cover zu einem Titel. Nur bei gleichem Namen, sonst lieber keins als ein falsches. */
    async portrait(title, platform) {
      const clean = plainTitle(title);
      const want = norm(clean); const ids = RETRO[platform];
      const find = async (where) => {
        const d = await askIgdb(`search "${clean.replace(/["\\;]/g, ' ')}"; fields name,alternative_names.name,first_release_date,cover.image_id,cover.width,cover.height; where cover != null${where}; limit 50;`);
        return d.filter((g) => g.cover?.height > g.cover?.width && [g.name, ...(g.alternative_names ?? []).map((a) => a.name)].some((n) => norm(n ?? '') === want))
          .sort((a, b) => (norm(b.name) === want) - (norm(a.name) === want) || (a.first_release_date ?? Infinity) - (b.first_release_date ?? Infinity))[0];
      };
      const hit = (ids && await find(` & platforms = (${ids})`)) || await find('');
      return hit ? igdbImage(hit.cover, 'cover_big_2x') : null;
    },

    /** Ob es ein Bild gibt. Ältere Spiele haben bei Steam oft kein Hochkant-Cover. */
    async imageExists(url) {
      try { const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) }); if (res.status < 500) return res.ok; } catch { /* siehe unten */ }
      throw new SourceError('Steam ist gerade nicht erreichbar.');
    },

    async igdbGame(extId) {
      const [id, platform] = extId.split('-').map(Number);
      const [g] = await askIgdb(`fields name,summary,platforms,cover.image_id,artworks.image_id,screenshots.image_id,genres.name,videos.name,videos.video_id,involved_companies.developer,involved_companies.company.name,first_release_date,release_dates.date,release_dates.platform; where id = ${id};`);
      if (!g?.platforms?.includes(platform) || !PLATFORMS.has(platform)) throw new SourceError('Die Spieledatenbank kennt dieses Spiel für diese Konsole nicht.');
      const dates = (g.release_dates ?? []).filter((r) => r.platform === platform && r.date).map((r) => r.date);
      const date = dates.length ? Math.min(...dates) : g.first_release_date;
      const videos = (g.videos ?? []).filter((v) => /^[\w-]{11}$/.test(v.video_id ?? '')); const video = videos.find((v) => /trailer/i.test(v.name ?? '')) ?? videos[0];
      return {
        platforms: [...PLATFORMS.keys()].filter((p) => g.platforms.includes(p)),
        title: g.name, cover: igdbImage(g.cover, 'cover_big_2x'), header: igdbImage(g.artworks?.[0] ?? g.screenshots?.[0], '720p'),
        description: g.summary?.trim() || null, description_source: g.summary ? 'IGDB' : null,
        genres: (g.genres ?? []).map((x) => IGDB_GENRES[x.name] ?? x.name),
        trailer: video ? { youtube: video.video_id, name: video.name } : null, platform: PLATFORMS.get(platform),
        developer: (g.involved_companies ?? []).filter((c) => c.developer && c.company?.name).map((c) => c.company.name).join(', ') || null,
        released: date ? new Date(date * 1000).toLocaleDateString('de-DE', { dateStyle: 'medium', timeZone: 'UTC' }) : null, price: null,
      };
    },

    async steamSearch(term) {
      const d = await getJson(`${STORE}/api/storesearch/?${new URLSearchParams({ term, l: lang, cc })}`, 'Steam');
      return (d.items ?? []).filter((i) => i.type === 'app').map((i) => ({
        source: 'steam', extId: String(i.id), title: i.name, cover: https(i.tiny_image), platform: 'Steam',
      }));
    },

    async steamGame(appid) {
      const d = (await getJson(`${STORE}/api/appdetails?${new URLSearchParams({ appids: appid, cc, l: lang })}`, 'Steam'))?.[appid];
      if (!d?.success) throw new SourceError('Dieses Spiel gibt es im deutschen Steam-Shop nicht.');
      const g = d.data;
      const movie = g.movies?.find((m) => m.highlight) ?? g.movies?.[0];
      const trailer = movie && {
        hls: https(movie.hls_h264), mp4: https(movie.mp4?.max ?? movie.mp4?.['480']), poster: https(movie.thumbnail), name: movie.name,
      };
      return {
        title: g.name,
        cover: `${STEAM_ASSETS}/${appid}/library_600x900.jpg`, header: https(g.header_image),
        description: decode(g.short_description), description_source: 'Steam',
        genres: (g.genres ?? []).map((x) => x.description),
        trailer: trailer?.hls || trailer?.mp4 ? trailer : null,
        platform: 'Steam', developer: (g.developers ?? []).join(', '), released: g.release_date?.date ?? null,
        price: g.is_free ? { free: true } : price(g.price_overview) ?? null,
      };
    },

    /** Titel, Cover und Genres für bis zu 1000 Nummern. Erweiterungen, Demos, Programme und Unbekanntes fallen heraus. */
    async steamApps(appids) {
      const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
      const ask = async (ids) => {
        const input = {
          ids: ids.map((id) => ({ appid: Number(id) })), context: { language: lang, country_code: cc.toUpperCase() },
          data_request: { include_assets: true, include_tag_count: 10 },
        };
        const d = await getJson(`${API}/IStoreBrowseService/GetItems/v1/?${new URLSearchParams({ input_json: JSON.stringify(input) })}`, 'Steam');
        return d.response?.store_items ?? [];
      };
      const items = (await Promise.all(chunk(appids, 200).map(ask))).flat();
      const games = items.filter((i) => i.success === 1 && i.type === 0 && i.name).map((i) => {
        const file = (name) => (i.assets?.[name] && i.assets.asset_url_format
          ? `https://shared.akamai.steamstatic.com/store_item_assets/${i.assets.asset_url_format.replace('${FILENAME}', i.assets[name])}` : null);
        return {
          id: String(i.appid), title: i.name, cover: file('library_capsule') ?? `${STEAM_ASSETS}/${i.appid}/library_600x900.jpg`, header: file('header'), thumb: file('small_capsule'),
          genres: (i.tags ?? []).map((t) => GENRE_TAGS.get(String(t.tagid))).filter(Boolean),
        };
      });
      // Nicht mehr verkaufte Spiele kennt nur noch die Community.
      const known = new Set(items.filter((i) => i.success === 1).map((i) => String(i.appid)));
      const gone = await Promise.all(chunk(appids.filter((id) => !known.has(id)), 100).map(async (ids) => {
        const q = new URLSearchParams({ language: '1' }); ids.forEach((id, i) => q.set(`appids[${i}]`, id));
        return (await getJson(`${API}/ICommunityService/GetApps/v1/?${q}`, 'Steam')).response?.apps ?? [];
      }));
      for (const a of gone.flat()) {
        if (a.app_type !== 1 || !a.name) continue;
        games.push({ id: String(a.appid), title: a.name, cover: `${STEAM_ASSETS}/${a.appid}/library_600x900.jpg`, header: `${STEAM_ASSETS}/${a.appid}/header.jpg`, thumb: `${STEAM_ASSETS}/${a.appid}/capsule_231x87.jpg`, genres: [], gone: true });
      }
      return games;
    },

    /** Ordnet Titeln Steam-Spiele zu. Passt keiner genau, kommt das erste Spiel, das so anfängt, mit exact: false. */
    async steamByTitles(titles, search) {
      const found = new Array(titles.length).fill(null); let next = 0;
      await Promise.all(Array.from({ length: 6 }, async () => {
        while (next < titles.length) {
          const i = next++; const want = norm(titles[i]);
          if (!want) continue;
          // Alleinstehende Striche und Markenzeichen bringen die Steam-Suche aus dem Tritt.
          const hits = await search(titles[i].replace(/[™®©]/g, '').replace(/\s[-–—]+\s/g, ' ').replace(/\s+/g, ' ').trim());
          const same = hits.filter((h) => norm(h.title) === want);
          found[i] = { exact: same.length > 0, ids: (same.length ? same : hits.filter((h) => norm(h.title).startsWith(`${want} `))).slice(0, 4).map((h) => h.extId) };
        }
      }));
      const ids = [...new Set(found.flatMap((f) => f?.ids ?? []))];
      const games = new Map((ids.length ? await this.steamApps(ids) : []).map((g) => [g.id, g]));
      return titles.map((title, i) => { const id = found[i]?.ids.find((x) => games.has(x)); return { title, exact: !!id && found[i].exact, game: id ? games.get(id) : null }; });
    },

    /** Preise für viele Spiele in einer Anfrage. Steam erlaubt das nur mit filters=price_overview. */
    async steamPrices(appids) {
      const out = new Map();
      for (let i = 0; i < appids.length; i += 50) {
        const chunk = appids.slice(i, i + 50);
        const d = await getJson(`${STORE}/api/appdetails?appids=${chunk.join(',')}&cc=${cc}&filters=price_overview`, 'Steam');
        for (const id of chunk) if (d?.[id]?.success) out.set(id, price(d[id].data?.price_overview) ?? null);
      }
      return out;
    },

    /** Zusatzinhalte eines Spiels ohne Soundtracks und Artbooks. extra ergänzt DLCs, die Steam beim Spiel nicht mehr aufführt. */
    async steamDlcs(appid, title, extra = []) {
      const d = (await getJson(`${STORE}/api/appdetails?${new URLSearchParams({ appids: appid, cc, l: lang, filters: 'basic' })}`, 'Steam'))?.[appid];
      const ids = [...new Set([...extra, ...(d?.data?.dlc ?? []).map(String)])].slice(0, 400); const out = [];
      await Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, async (_, i) => {
        const input = { ids: ids.slice(i * 100, i * 100 + 100).map((id) => ({ appid: Number(id) })), context: { language: lang, country_code: cc.toUpperCase() }, data_request: { include_release: true } };
        const page = await getJson(`${API}/IStoreBrowseService/GetItems/v1/?${new URLSearchParams({ input_json: JSON.stringify(input) })}`, 'Steam');
        out.push(...page.response?.store_items ?? []);
      }));
      // „The Witcher 3: Wild Hunt - Hearts of Stone“ wird zu „Hearts of Stone“.
      const plain = (s) => s.replace(/[™®©]/g, '').trim(); const base = plain(title).replace(/\s+[—–-]\s+\S.*$/, '').toLowerCase();
      const short = (name) => { const n = plain(name); return (n.toLowerCase().startsWith(base) && n.slice(base.length).replace(/^[\s:–—-]+/, '')) || n; };
      return out.filter((i) => i.success === 1 && i.type === 4 && i.name).map((i) => ({
        id: String(i.appid), name: short(i.name), at: i.release?.steam_release_date ? i.release.steam_release_date * 1000 : null, url: `${STORE}/app/${i.appid}`,
      })).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || a.name.localeCompare(b.name));
    },
    /** Nummern desselben Spiels bei Steam. Dort heißen die Achievements fast immer wie die Trophäen auf der Konsole. */
    async igdbSteamApps(extId) {
      const [g] = await askIgdb(`fields name,external_games.uid,external_games.external_game_source; where id = ${Number(extId.split('-')[0])};`);
      return [...new Set((g?.external_games ?? []).filter((x) => x.external_game_source === 1 && /^\d{1,10}$/.test(x.uid)).map((x) => String(x.uid)))].slice(0, 4);
    },
    async igdbDlcs(extId) {
      const [id, platform] = extId.split('-').map(Number); const part = (k) => `${k}.name,${k}.first_release_date,${k}.platforms`;
      const [g] = await askIgdb(`fields ${part('dlcs')},${part('expansions')}; where id = ${id};`);
      return [...g?.expansions ?? [], ...g?.dlcs ?? []].filter((x) => x.name && (!x.platforms || x.platforms.includes(platform)))
        .map((x) => ({ id: String(x.id), name: x.name, at: x.first_release_date ? x.first_release_date * 1000 : null, url: null })).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
    },
    /** Achievements, die Guides der Steam-Community als verpassbar nennen. Höchstens vier Seiten je Spiel und mit Pausen, sonst sperrt Steam kurz. */
    async steamMissable(appid, pause = 5000) {
      const page = async (path) => {
        let res; try { res = await fetch(`${COMMUNITY}/${path}`, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Backlog-Spielesammlung/1.0' } }); } catch { throw new SourceError('Steam ist gerade nicht erreichbar.'); }
        if (!res.ok) throw new SourceError(`Steam hat mit Fehler ${res.status} geantwortet.`);
        return res.text();
      };
      const d = await getJson(`${API}/IPlayerService/GetGameAchievements/v1/?${new URLSearchParams({ appid, language: 'english' })}`, 'Steam');
      const names = new Map((d.response?.achievements ?? []).map((a) => [a.internal_name, a.localized_name ?? ''])); const out = [];
      for (const g of guideHits(await page(`app/${appid}/guides/?searchText=missable+achievement&browsefilter=toprated&l=english`)).slice(0, 2)) {
        await new Promise((r) => { setTimeout(r, pause); });
        let html; try { html = await page(`sharedfiles/filedetails/?id=${g.id}&l=english`); } catch (e) { if (out.length) break; throw e; }
        const ids = readGuide(html, names);
        if (ids.length) out.push({ title: g.title, url: `${COMMUNITY}/sharedfiles/filedetails/?id=${g.id}`, ids });
      }
      return out;
    },
    /** Die Achievement-Gruppen, die das Studio bei Steam eingetragen hat. null, wenn es nur eine gibt. */
    steamSets(d) {
      const groups = new Map((d.response?.groups ?? []).filter((g) => g.localized_name).map((g) => [g.groupid, { dlc: g.dlcappid ? String(g.dlcappid) : null, name: g.localized_name, official: true }]));
      const sets = new Map((d.response?.achievements ?? []).filter((a) => groups.has(a.groupid)).map((a) => [a.internal_name, groups.get(a.groupid)]));
      return sets.size ? sets : null;
    },
    async steamAchievements(appid, key) {
      const list = getJson(`${API}/IPlayerService/GetGameAchievements/v1/?${new URLSearchParams({ appid, language: lang })}`, 'Steam');
      if (key) {
        const sets = list.then((d) => this.steamSets(d), () => null);
        const d = await getJson(`${API}/ISteamUserStats/GetSchemaForGame/v2/?${new URLSearchParams({ key, appid, l: lang })}`, 'Steam');
        const pct = new Map();
        try {
          const g = await getJson(`${API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appid}`, 'Steam');
          for (const a of g.achievementpercentages?.achievements ?? []) pct.set(a.name, Number(a.percent));
        } catch { /* Seltenheit ist nur Beiwerk */ }
        return withSets(appid, (d.game?.availableGameStats?.achievements ?? []).map((a) => ({
          id: a.name, title: a.displayName, desc: a.description ?? '', icon: https(a.icon),
          hidden: !!a.hidden, percent: pct.get(a.name) ?? null, missable: false,
        })), await sets);
      }
      const d = await list;
      return withSets(appid, (d.response?.achievements ?? []).map((a) => ({
        id: a.internal_name, title: a.localized_name, desc: a.localized_desc ?? '',
        icon: a.icon ? `https://shared.akamai.steamstatic.com/community_assets/images/apps/${appid}/${a.icon}` : null,
        hidden: !!a.hidden, percent: a.player_percent_unlocked == null ? null : Number(a.player_percent_unlocked), missable: false,
      })), this.steamSets(d));
    },

    async steamUnlocked(appid, key, steamid) {
      const d = await getJson(`${API}/ISteamUserStats/GetPlayerAchievements/v1/?${new URLSearchParams({ key, steamid, appid })}`, 'Steam');
      return new Map((d.playerstats?.achievements ?? []).filter((a) => a.achieved).map((a) => [a.apiname, a.unlocktime * 1000 || null]));
    },

    /**
     * Fortschritt ohne API-Schlüssel: Die öffentliche Achievement-Seite eines Profils enthält ihre Daten als JSON.
     * Liefert null, wenn Steam nichts zeigt, also bei privaten Spieldetails oder wenn das Spiel nicht in der Bibliothek ist.
     */
    async steamUnlockedPublic(appid, steamid) {
      let res; let html;
      try {
        res = await fetch(`${COMMUNITY}/profiles/${steamid}/stats/${appid}/achievements/?l=english`, { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'Speicherstand/1.0' } });
        html = await res.text();
      } catch { throw new SourceError('Steam ist gerade nicht erreichbar.'); }
      if (!res.ok) throw new SourceError(`Steam hat mit Fehler ${res.status} geantwortet.`);
      const json = html.match(/<script type="application\/json" id="valve-ssr-data"[^>]*>([\s\S]*?)<\/script>/)?.[1];
      if (!json) return null;
      const query = (kind) => queries.find((q) => q.queryKey?.[0] === 'achievements' && String(q.queryKey[1]) === String(appid) && kind.includes(q.queryKey[2]))?.state?.data;
      let queries;
      try { queries = JSON.parse(JSON.parse(json).renderContext.queryData).queries; } catch { throw new SourceError('Steam hat seine Profilseite geändert.'); }
      const user = query(['user_achievements']); const schema = query(['schema', 'schema_v2']);
      if (!user || !schema) return null;
      if (!Object.keys(user.achievements ?? {}).length && !Object.keys(user.groups ?? {}).length) return null;
      const names = new Map(schema.groups.flatMap((g) => g.achievements).map((a) => [String(a.internal_key), a.api_name]));
      // total sagt, wie viele Achievements das Spiel insgesamt hat.
      return Object.assign(new Map(Object.entries(user.achievements ?? {}).filter(([k, a]) => a.unlocked && names.has(k)).map(([k, a]) => [names.get(k), a.unlock_time * 1000 || null])), { total: names.size });
    },

    /** Fragt Steam, ob die Anmeldung echt ist. Jede Bestätigung gilt bei Steam nur einmal. */
    async steamVerify(params) {
      try {
        const res = await fetch(`${COMMUNITY}/openid/login`, {
          method: 'POST', signal: AbortSignal.timeout(12000), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Speicherstand/1.0' },
          body: new URLSearchParams({ ...params, 'openid.mode': 'check_authentication' }).toString(),
        });
        return res.ok && /^is_valid:true$/m.test(await res.text());
      } catch { throw new SourceError('Steam ist gerade nicht erreichbar.'); }
    },

    async steamResolve(name, key) {
      const d = await getJson(`${API}/ISteamUser/ResolveVanityURL/v1/?${new URLSearchParams({ key, vanityurl: name })}`, 'Steam');
      return d.response?.success === 1 ? d.response.steamid : null;
    },

    /** Prüft Schlüssel und Nutzername. Wirft nur, wenn RetroAchievements sie ausdrücklich ablehnt, nicht bei einer Störung. */
    async raCheck(key, user) {
      const url = user ? `API_GetUserProfile.php?${new URLSearchParams({ y: key, u: user })}` : `API_GetConsoleIDs.php?${new URLSearchParams({ y: key, a: 1, g: 1 })}`;
      try {
        const d = await getJson(`${RA}/${url}`, 'RetroAchievements');
        if (user && !d?.User) throw Object.assign(new SourceError(noRaUser(user)), { status: 404 });
      } catch (e) {
        if ([401, 403].includes(e.status)) throw e;
        if ([404, 422].includes(e.status) && user) throw new SourceError(noRaUser(user));
      }
    },

    /** Fortschritt in allen Spielen auf einmal: Spielnummer auf freigeschaltete und mögliche Achievements. */
    async raProgress(key, user) {
      const out = new Map();
      for (let o = 0; o < 5000; o += 500) {
        const d = await getJson(`${RA}/API_GetUserCompletionProgress.php?${new URLSearchParams({ y: key, u: user, c: 500, o })}`, 'RetroAchievements');
        for (const g of d.Results ?? []) out.set(String(g.GameID), { unlocked: Number(g.NumAwarded) || 0, total: Number(g.MaxPossible) || 0 });
        if (!d.Results?.length || o + 500 >= (d.Total ?? 0)) break;
      }
      return out;
    },

    async raConsoles(key) {
      const d = await getJson(`${RA}/API_GetConsoleIDs.php?${new URLSearchParams({ y: key, a: 1, g: 1 })}`, 'RetroAchievements');
      return d.map((c) => ({ id: c.ID, name: c.Name })).sort((a, b) => a.name.localeCompare(b.name));
    },

    async raGames(consoleId, key) {
      const d = await getJson(`${RA}/API_GetGameList.php?${new URLSearchParams({ y: key, i: consoleId, f: 1 })}`, 'RetroAchievements');
      return d.map((g) => ({
        source: 'ra', extId: String(g.ID), title: g.Title, cover: RA_MEDIA + g.ImageIcon, platform: g.ConsoleName,
      }));
    },

    /** Spieldaten, Achievements und – falls ein Nutzername dabei ist – der Fortschritt kommen in einer Antwort. */
    async raGame(id, key, user) {
      const q = user ? `API_GetGameInfoAndUserProgress.php?${new URLSearchParams({ y: key, g: id, u: user })}`
        : `API_GetGameExtended.php?${new URLSearchParams({ y: key, i: id })}`;
      const g = await getJson(`${RA}/${q}`, 'RetroAchievements').catch((e) => {
        if (user && [404, 422].includes(e.status)) throw new SourceError(noRaUser(user));
        throw e;
      });
      if (!g?.Title) throw new SourceError('RetroAchievements kennt dieses Spiel nicht.');
      const list = Object.values(g.Achievements ?? {}).sort((a, b) => a.DisplayOrder - b.DisplayOrder);
      const players = g.NumDistinctPlayers || 0;
      return {
        game: {
          title: g.Title, cover: g.ImageBoxArt ? RA_MEDIA + g.ImageBoxArt : null, header: g.ImageIngame ? RA_MEDIA + g.ImageIngame : null,
          description: null, description_source: null,
          genres: (g.Genre ?? '').split(/[,/]/).map((s) => s.trim()).filter(Boolean),
          trailer: null, platform: g.ConsoleName, developer: g.Developer ?? null,
          released: g.Released ? String(g.Released).slice(0, 10) : null,
          guide_url: /^https?:\/\//.test(g.GuideURL ?? '') ? g.GuideURL : null, price: null,
        },
        achievements: list.map((a) => ({
          id: String(a.ID), title: a.Title, desc: a.Description ?? '', icon: `${RA_MEDIA}/Badge/${a.BadgeName}.png`,
          hidden: false, points: a.Points, percent: players ? Math.round((a.NumAwarded / players) * 1000) / 10 : null,
          missable: a.type === 'missable',
        })),
        unlocked: new Map(list.filter((a) => a.DateEarned).map((a) => [String(a.ID), Date.parse(`${a.DateEarned.replace(' ', 'T')}Z`) || null])),
      };
    },

    /** Deutsche Beschreibung für Spiele, zu denen RetroAchievements keine und IGDB nur eine englische hat. Übernommen wird nur ein Artikel, dessen Titel wirklich passt. */
    async wikipedia(title) {
      const clean = title.replace(/~[^~]*~/g, '').replace(/\[[^\]]*\]/g, '').split('|')[0].trim();
      const q = new URLSearchParams({
        action: 'query', format: 'json', generator: 'search', gsrsearch: `${clean} Computerspiel`, gsrlimit: '5',
        prop: 'extracts', exintro: '1', explaintext: '1', exsentences: '3', exlimit: '5',
      });
      const d = await getJson(`https://de.wikipedia.org/w/api.php?${q}`, 'Wikipedia');
      const want = norm(clean);
      const hit = Object.values(d.query?.pages ?? {})
        .find((p) => norm(p.title.replace(/\s*\([^)]*\)$/, '')) === want && /spiel/i.test(p.extract ?? ''));
      return hit ? hit.extract.replace(/\s+/g, ' ').trim() : null;
    },
  };
}
