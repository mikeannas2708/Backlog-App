/** Nachgebaute Antworten von Steam, RetroAchievements und Wikipedia in deren echtem Format. */
const steam = {
  620: ['Portal 2', ['Action', 'Abenteuer'], 969, 193, 80, 'Die „Perpetual Testing Initiative“ erlaubt es Ihnen nun, Rätsel für sich und Ihre Freunde zu entwerfen!'],
  1145360: ['Hades', ['Action', 'Indie', 'RPG'], 2450, 612, 75, 'Trotzen Sie dem Gott der Toten, während Sie sich aus der Unterwelt herauskämpfen.'],
  367520: ['Hollow Knight', ['Action', 'Abenteuer', 'Indie'], 1479, 1479, 0, 'Erkunde ein riesiges, verfallenes Königreich voller Insekten und Helden.'],
};
const priceOf = (id) => ({ currency: 'EUR', initial: steam[id][2], final: steam[id][3], discount_percent: steam[id][4] });
export const guide = `<div class="subSectionTitle">Story</div><div class="subSectionDesc"><b>Weckruf</b><br>You can&#39;t miss this one. Not missable.<br><br>Mondschein <i>(Missable)</i><br>Look up at the end.<br>
  In the finale you get Party für einen as well.</div><div class="subSectionTitle">Missable</div><div class="subSectionDesc">- Party für einen<br>Find the room.</div><div class="commentthread_area">Weckruf is missable</div>`;
export const calls = [];
export const state = { down: false, passes: 0 };

export async function fakeFetch(url, init) {
  const u = new URL(url); calls.push(u.href);
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status });
  const q = u.searchParams;
  if (state.down) throw new TypeError('fetch failed');
  if (u.pathname === '/api/storesearch/') {
    return json({ items: Object.entries(steam).filter(([, g]) => g[0].toLowerCase().includes(q.get('term').toLowerCase()))
      .map(([id, g]) => ({ type: 'app', name: g[0], id: Number(id), tiny_image: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/capsule_231x87.jpg` })) });
  }
  if (u.pathname === '/api/appdetails') {
    const ids = q.get('appids').split(',');
    if (q.get('filters') === 'basic') return json({ [ids[0]]: { success: true, data: { dlc: ['620', '1145360'].includes(ids[0]) ? [999] : undefined } } });
    if (q.get('filters')) return json(Object.fromEntries(ids.map((id) => [id, steam[id] ? { success: true, data: { price_overview: priceOf(id) } } : { success: false }])));
    const [id] = ids; const g = steam[id];
    if (!g) return json({ [id]: { success: false } });
    return json({ [id]: { success: true, data: {
      name: g[0], steam_appid: Number(id), is_free: false, short_description: g[5].replace('&', '&amp;'),
      header_image: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg?t=1`,
      genres: g[1].map((description, i) => ({ id: String(i), description })), developers: ['Studio'], price_overview: priceOf(id),
      movies: [{ id: 5787, name: 'Trailer', thumbnail: 'https://shared.akamai.steamstatic.com/movie.jpg', hls_h264: 'https://video.akamai.steamstatic.com/store_trailers/x/hls_264_master.m3u8', highlight: true }],
      release_date: { coming_soon: false, date: '18. Apr. 2011' },
    } } });
  }
  if (u.pathname.includes('IStoreBrowseService/GetItems')) {
    return json({ response: { store_items: JSON.parse(q.get('input_json')).ids.map(({ appid }) => (steam[appid] || appid === 999 ? {
      id: appid, appid, success: 1, type: appid === 999 ? 4 : 0, name: steam[appid]?.[0] ?? 'Erweiterung', tags: [{ tagid: 4182 }, { tagid: 19 }, { tagid: 122 }],
      assets: { asset_url_format: `steam/apps/${appid}/${'${FILENAME}'}?t=1`, library_capsule: 'abc/library_capsule.jpg', header: 'abc/header.jpg', small_capsule: 'abc/capsule_231x87.jpg' },
    } : { id: appid, success: 15, name: '', appid: 0 })) } });
  }
  if (u.pathname.includes('ICommunityService/GetApps')) {
    return json({ response: { apps: [...q].filter(([k]) => k.startsWith('appids')).map(([, id]) => ({ 224060: { appid: 224060, name: 'Deadpool', app_type: 1 }, 228980: { appid: 228980, name: 'Redistributables', app_type: 4 } })[id] ?? { appid: Number(id) }) } });
  }
  if (u.hostname === 'catalog.gog.com') {
    const p = (title, now, before) => ({ title, storeLink: 'https://www.gog.com/de/game/x', price: { finalMoney: { amount: now, currency: 'EUR' }, baseMoney: { amount: before, currency: 'EUR' } } });
    if (state.gogDown) return json({}, 503);
    return json({ products: [p('Hades Soundtrack', '1.00', '1.00'), p('Hades™', '5.00', '24.50')].filter((x) => x.title.startsWith(q.get('query').slice(5))) });
  }
  if (u.hostname === 'api.gg.deals') return json({ success: true, data: Object.fromEntries(q.get('ids').split(',').map((id) => [id, id === '1145360' ? { title: 'Hades', url: 'https://gg.deals/game/hades/', prices: { currentRetail: '4.90', currentKeyshops: '2.10', currency: 'EUR' } } : null])) });
  if (u.hostname === 'searching.nintendo-europe.com') return json({ response: { docs: [
    { title: 'Zelda DLC-Paket', url: '/de-de/x.html', system_names_txt: ['Nintendo Switch'], nsuid_txt: ['70050000000001'] },
    { title: 'Zelda™ – Nintendo Switch 2 Edition', url: '/de-de/z2.html', system_names_txt: ['Nintendo Switch 2'], nsuid_txt: ['70050000000002', '70010000000002'] },
    { title: 'Zelda™', url: '/de-de/z.html', system_names_txt: ['Nintendo Switch'], nsuid_txt: ['70010000000003', '70070000000003'] }] } });
  if (u.hostname === 'api.ec.nintendo.com') return json({ prices: [q.get('ids') === '70010000000002' ? { regular_price: { currency: 'EUR', raw_value: '79.99' } } : { regular_price: { currency: 'EUR', raw_value: '69.99' }, discount_price: { currency: 'EUR', raw_value: '46.89' } }] });
  if (init?.method === 'HEAD') return new Response(null, { status: u.pathname.includes('/367520/') ? 404 : 200 });
  if (u.hostname === 'id.twitch.tv') return init.body.get('client_secret') === 'geheim' ? json({ access_token: `t${++state.passes}`, expires_in: 5000000 }) : json({ message: 'invalid client secret' }, 403);
  if (u.hostname === 'api.igdb.com') {
    if (init.headers.Authorization === 'Bearer t1') return json({ message: 'Authorization Failure' }, 401);
    state.igdb = init.body; const games = [
      { id: 77, name: 'Portal 2', platforms: [6, 9], game_type: 0, total_rating_count: 50, external_games: [{ uid: '620', external_game_source: 1 }, { uid: 'x', external_game_source: 5 }] },
      { id: 7346, name: 'Zelda', total_rating_count: 900, cover: { id: 1, image_id: 'co3p2d' }, platforms: [41, 130, 508], game_type: 0, summary: 'An open-air adventure.', genres: [{ id: 31, name: 'Adventure' }, { id: 12, name: 'Role-playing (RPG)' }],
        artworks: [{ id: 5, image_id: 'ar1' }], videos: [{ id: 1, name: 'Gameplay', video_id: 'aaaaaaaaaaa' }, { id: 2, name: 'Trailer', video_id: 'bbbbbbbbbbb' }], first_release_date: 1488499200,
        release_dates: [{ id: 1, date: 1488499200, platform: 130 }, { id: 2, date: 1749081600, platform: 508 }], involved_companies: [{ id: 1, developer: true, company: { id: 1, name: 'Nintendo EPD' } }, { id: 2, developer: false, company: { id: 2, name: 'Nintendo' } }] },
      { id: 9, name: 'Zelda DLC', platforms: [130], game_type: 1 }, { id: 10, name: 'Chrono Trigger', platforms: [48, 19, 58], summary: 'x' }];
    if (init.body.includes('cover.width')) {
      const pic = (image_id, width, height) => ({ image_id, width, height });
      return json([{ name: 'Chrono Trigger', first_release_date: 900, cover: pic('neu', 600, 800) }, { name: 'Chrono Trigger', first_release_date: 100, cover: pic('alt', 600, 800) }, { name: 'Chrono Trigger', first_release_date: 50, cover: pic('quer', 800, 600) },
        { name: 'Chrono Cross', first_release_date: 10, cover: pic('falsch', 600, 800) }, { name: 'HK', alternative_names: [{ name: 'Hollow Knight' }], cover: pic('hk', 600, 800) }]);
    }
    const id = init.body.match(/where id = (\d+)/)?.[1];
    const q2 = init.body.match(/(?:search |~ \*)"([^"]+)"/)?.[1].toLowerCase();
    return json(games.filter((g) => (id ? g.id === Number(id) : g.name.toLowerCase().includes(q2))));
  }
  if (u.pathname.includes('GetGameAchievements')) {
    const own = q.get('appid') === '1145360';
    return json({ response: { groups: [{ groupid: 0, localized_name: '', dlcappid: 0 }, ...(own ? [{ groupid: 1, localized_name: 'Erweiterung', dlcappid: 999 }] : [])], achievements: [
      { internal_name: 'ACH.WAKE_UP', localized_name: 'Weckruf', localized_desc: 'Überleben Sie die manuelle Überbrückung', icon: 'a.jpg', hidden: false, player_percent_unlocked: '92.6' },
      { internal_name: 'ACH.PARTY', groupid: own ? 1 : 0, localized_name: 'Party für einen', localized_desc: 'Finden Sie den versteckten Raum, bevor der Fahrstuhl abfährt', icon: 'b.jpg', hidden: false, player_percent_unlocked: '8.1' },
      { internal_name: 'ACH.SECRET', localized_name: 'Mondschein', localized_desc: '', icon: 'c.jpg', hidden: true, player_percent_unlocked: '55.0' },
    ] } });
  }
  if (u.pathname.includes('GetSchemaForGame')) return json({ game: { availableGameStats: { achievements: [{ name: 'ACH.WAKE_UP', displayName: 'Weckruf', description: 'x', icon: 'http://a/b.jpg', hidden: 0 }] } } });
  if (u.pathname.includes('GetGlobalAchievementPercentages')) return json({ achievementpercentages: { achievements: [{ name: 'ACH.WAKE_UP', percent: 92.6 }] } });
  if (u.pathname.includes('GetPlayerAchievements')) return json({ playerstats: { success: true, achievements: [{ apiname: 'ACH.WAKE_UP', achieved: 1, unlocktime: 1700000000 }, { apiname: 'ACH.PARTY', achieved: 0, unlocktime: 0 }] } });
  if (u.hostname === 'steamcommunity.com') {
    if (u.pathname === '/openid/login') return new Response(`ns:http://specs.openid.net/auth/2.0\nis_valid:${new URLSearchParams(init.body).get('openid.sig') === 'echt'}\n`);
    if (u.pathname.includes('/guides/')) return new Response(state.limit ? 'x' : '<a href="/sharedfiles/filedetails/?id=11"><div class="workshopItemTitle">100% Achievement Guide</div></a><a href="/sharedfiles/filedetails/?id=12"><div class="workshopItemTitle">Funny pictures</div></a>', { status: state.limit ? 429 : 200 });
    if (u.pathname.includes('filedetails')) return new Response(guide);
    const [, steamid, appid] = u.pathname.match(/^\/profiles\/(\d+)\/stats\/(\d+)\//);
    if (steamid.endsWith('9')) return new Response('<html>Profil</html>');
    const open = !steamid.endsWith('0');
    const query = (kind, data) => ({ queryKey: ['achievements', Number(appid), ...kind], state: { data, status: 'success' } });
    const queries = [
      query(['user_achievements', steamid], { achievements: open ? { 1: { internal_key: 1, unlocked: true, unlock_time: 1700000000 }, 2: { internal_key: 2, unlocked: false, progress: 3 } } : {}, groups: open ? { 0: { groupid: 0 } } : {} }),
      query(['schema_v2'], { groups: [{ id: 0, achievements: [{ internal_key: 1, api_name: 'ACH.WAKE_UP' }, { internal_key: 2, api_name: 'ACH.PARTY' }] }] }),
    ];
    return new Response(`<script type="application/json" id="valve-ssr-data" nonce="x">${JSON.stringify({ renderContext: { queryData: JSON.stringify({ queries }) } })}</script>`);
  }
  if (u.pathname.startsWith('/API/') && q.get('y') === 'falsch') return json({ message: 'Unauthenticated.' }, 401);
  if (u.pathname.startsWith('/API/') && q.get('u') === 'unbekannt') return json([], 404);
  if (u.pathname.endsWith('API_GetUserProfile.php')) return json({ User: q.get('u') });
  if (u.pathname.endsWith('API_GetUserCompletionProgress.php')) return json({ Count: 1, Total: 1, Results: [{ GameID: 319, MaxPossible: 3, NumAwarded: 3, NumAwardedHardcore: 1 }] });
  if (u.pathname.endsWith('API_GetConsoleIDs.php')) return json([{ ID: 1, Name: 'Genesis/Mega Drive' }, { ID: 3, Name: 'SNES/Super Famicom' }]);
  if (u.pathname.endsWith('API_GetGameList.php')) return json([{ Title: 'Chrono Trigger', ID: 319, ConsoleID: 3, ConsoleName: 'SNES/Super Famicom', ImageIcon: '/Images/1.png', NumAchievements: 3 }]);
  if (/API_GetGame(Extended|InfoAndUserProgress)\.php$/.test(u.pathname)) {
    const earned = q.get('u') ? { DateEarned: '2026-05-01 12:00:00' } : {};
    const a = (ID, Title, Description, type, n, extra) => ({ ID, Title, Description, Points: 10, BadgeName: '0001', DisplayOrder: ID, NumAwarded: n, type, ...extra });
    return json({ ID: 319, Title: 'Chrono Trigger', ConsoleName: 'SNES/Super Famicom', ImageBoxArt: '/Images/2.png', ImageIngame: '/Images/3.png', Genre: 'JRPG, Role-Playing Game', Developer: 'Square', Released: '1995-03-11', GuideURL: 'https://github.com/RetroAchievements/guides/wiki/Chrono-Trigger', NumDistinctPlayers: 200,
      Achievements: { 2: a(2, 'Freispruch', 'Werde im Prozess für unschuldig erklärt', 'missable', 90), 1: a(1, 'Guten Morgen, Crono', 'Besuche das Millennium-Fest', 'progression', 180, earned), 3: a(3, 'Lavos', 'Besiege Lavos', 'win_condition', 60) } });
  }
  if (u.hostname === 'de.wikipedia.org') return json({ query: { pages: {
    1: { title: 'Chrono Cross', extract: 'Chrono Cross ist ein Computer-Rollenspiel.' },
    2: { title: 'Chrono Trigger', extract: 'Chrono Trigger ist ein Computer-Rollenspiel von Square aus dem Jahr 1995.' } } } });
  return json({}, 404);
}
