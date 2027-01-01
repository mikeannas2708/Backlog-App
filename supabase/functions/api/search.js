/** Führt die Treffer aller Datenbanken zusammen: jedes Spiel einmal, mit allen Plattformen zur Auswahl. */
import { norm, plainTitle, RETRO } from './sources.js';

export function mergeHits(term, { igdb = [], steam = [], ra = [] }) {
  const want = norm(term); const usedSteam = new Set(); const usedRa = new Set();
  const raOption = (r) => ({ source: 'ra', extId: String(r.id), name: `${r.console} (RetroAchievements)` });
  const rows = igdb.map((g) => {
    const options = []; const has = (ids) => g.platforms.some((p) => ids.includes(p.id)); let covered = [];
    if (has([6])) {
      const hit = steam.find((s) => g.steam.includes(s.extId)) ?? steam.find((s) => !usedSteam.has(s.extId) && g.names[0] === norm(s.title));
      const appid = hit?.extId ?? (g.steam.length === 1 && /^\d{1,10}$/.test(g.steam[0]) ? g.steam[0] : null);
      if (appid) { usedSteam.add(appid); covered.push(6); options.push({ source: 'steam', extId: appid, name: 'PC (Steam)' }); }
    }
    for (const r of ra) {
      const ids = RETRO[r.console];
      // Hacks und Zusatz-Sets tragen den Namen des Originals, sind aber eigene Spiele.
      if (!ids || usedRa.has(r.id) || /[~[]/.test(r.title) || !has(ids) || !g.names.includes(norm(plainTitle(r.title)))) continue;
      usedRa.add(r.id); covered = covered.concat(ids); options.push(raOption(r));
    }
    options.push(...g.platforms.filter((p) => !covered.includes(p.id)).map((p) => ({ source: 'igdb', extId: `${g.id}-${p.id}`, name: p.name })));
    return { title: g.title, cover: g.cover, year: g.year, options, known: g.known };
  });
  for (const s of steam) if (!usedSteam.has(s.extId)) rows.push({ title: s.title, cover: s.cover, year: null, options: [{ source: 'steam', extId: s.extId, name: 'PC (Steam)' }], known: 0 });
  for (const r of ra) if (!usedRa.has(r.id)) rows.push({ title: r.title, cover: r.icon, year: null, options: [raOption(r)], known: 0 });
  const fit = (x) => { const t = norm(x.title); return t === want ? 3 : t.startsWith(`${want} `) ? 2 : ` ${t}`.includes(` ${want}`) ? 1 : 0; };
  // Gleicher Name zuerst, danach die bekannten Spiele, deren Name den Suchbegriff enthält.
  const rank = (x) => (fit(x) === 3 ? 2 : fit(x) ? 1 : 0);
  return rows.map((x, i) => ({ x, i })).sort((a, b) => rank(b.x) - rank(a.x) || b.x.known - a.x.known || a.i - b.i).slice(0, 40).map(({ x: { known, ...x } }) => x);
}
