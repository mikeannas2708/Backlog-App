/** Passende Guide-Seiten zu einem Spiel. Es sind Such- und Übersichtsseiten, damit die Links nie ins Leere laufen. */
export function guideLinks(game) {
  const title = game.title.replace(/~[^~]*~/g, '').split('|')[0].trim();
  const q = (s) => encodeURIComponent(s);
  const links = [];
  if (game.source === 'steam') {
    const base = `https://steamcommunity.com/app/${game.ext_id}/guides/?browsefilter=toprated`;
    links.push(
      { title: 'Achievement-Guides', site: 'Steam Community', url: `${base}&searchText=achievement` },
      { title: 'Guides zu verpassbaren Achievements', site: 'Steam Community', url: `${base}&searchText=missable`, missable: true },
    );
  }
  if (game.source === 'ra') {
    if (game.guide_url) links.push({ title: 'Offizieller Guide zum Achievement-Set', site: 'RetroAchievements', url: game.guide_url, missable: true });
    links.push({ title: 'Spielseite mit Kommentaren', site: 'RetroAchievements', url: `https://retroachievements.org/game/${game.ext_id}` });
  }
  links.push(
    { title: 'Komplettlösungen und FAQs', site: 'GameFAQs', url: `https://gamefaqs.gamespot.com/search?game=${q(title)}` },
    { title: '100-%-Guides als Video', site: 'YouTube', url: `https://www.youtube.com/results?search_query=${q(`${title} 100% achievement guide`)}` },
  );
  return links;
}
