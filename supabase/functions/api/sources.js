/** Zugriffe auf Steam, RetroAchievements und Wikipedia. Jede Funktion liefert bereits aufgeräumte Daten. */

export class SourceError extends Error {}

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
const norm = (s) => s.replace(/[™®©]/g, '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

/** Steams Schlagwort-Nummern für die Genres, benannt wie im deutschen Shop. */
const GENRE_TAGS = new Map(Object.entries({
  19: 'Action', 21: 'Abenteuer', 122: 'Rollenspiel', 9: 'Strategie', 599: 'Simulationen', 492: 'Indie', 597: 'Gelegenheitsspiele', 699: 'Rennspiele', 701: 'Sport', 128: 'MMO',
}));

export function makeSources({ fetch = globalThis.fetch, cc = 'de', lang = 'german' } = {}) {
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

  return {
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

    async steamAchievements(appid, key) {
      if (key) {
        const d = await getJson(`${API}/ISteamUserStats/GetSchemaForGame/v2/?${new URLSearchParams({ key, appid, l: lang })}`, 'Steam');
        const pct = new Map();
        try {
          const g = await getJson(`${API}/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appid}`, 'Steam');
          for (const a of g.achievementpercentages?.achievements ?? []) pct.set(a.name, Number(a.percent));
        } catch { /* Seltenheit ist nur Beiwerk */ }
        return (d.game?.availableGameStats?.achievements ?? []).map((a) => ({
          id: a.name, title: a.displayName, desc: a.description ?? '', icon: https(a.icon),
          hidden: !!a.hidden, percent: pct.get(a.name) ?? null, missable: false,
        }));
      }
      const d = await getJson(`${API}/IPlayerService/GetGameAchievements/v1/?${new URLSearchParams({ appid, language: lang })}`, 'Steam');
      return (d.response?.achievements ?? []).map((a) => ({
        id: a.internal_name, title: a.localized_name, desc: a.localized_desc ?? '',
        icon: a.icon ? `https://shared.akamai.steamstatic.com/community_assets/images/apps/${appid}/${a.icon}` : null,
        hidden: !!a.hidden, percent: a.player_percent_unlocked == null ? null : Number(a.player_percent_unlocked), missable: false,
      }));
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

    /** RetroAchievements hat keine Beschreibungen. Übernommen wird nur ein Artikel, dessen Titel wirklich passt. */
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
