/**
 * Steam verrät nicht, welche Achievements verpassbar sind. Achievement-Guides der Steam-Community schreiben es oft dazu.
 * Ausgewertet wird streng: lieber ein Achievement übersehen als eines falsch markieren.
 */
// „Missable“ zählt nur als eigenes Wort für sich oder in „is missable“, nicht als Warnung vor etwas anderem im Lösungsweg.
const YES = /(?:^|\n|[-–|•*.,;])[^\S\n]*[([]?missable[)\]]?[^\S\n]*(?:[.!\n|,;]|$)|[([](?:[^)\]\n]{0,20}\W)?missable[)\]]|\bthis (?:achievement |trophy |one )?(?:is|can be) (?:very |easily |highly |also )?(?:missable|missed)\b/i;
const NO = /\b(?:not?|non|never|nothing|none|neither|nor|zero|isn't|aren't|won't|can(?:'|’)?t|cannot)\b[^.\n]{0,25}\bmiss(?:able|ed)?\b|\bnon-?missable|\bunmissable/i;
const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** Gleicht Anführungszeichen und Leerzeichen an, denn Guides und Steam schreiben sie verschieden. */
const same = (s) => s.replace(/[‘’`´]/g, "'").replace(/[“”„]/g, '"').replace(/…/g, '...').replace(/[^\S\n]+/g, ' ');

/** Gefundene Guides einer Suchseite, nur solche über Achievements. */
export function guideHits(html) {
  const ids = [...new Set([...html.matchAll(/filedetails\/\?id=(\d+)/g)].map((m) => m[1]))];
  const titles = [...html.matchAll(/workshopItemTitle[^>]*>([^<]*)</g)].map((m) => decode(m[1]).trim());
  return ids.map((id, i) => ({ id, title: titles[i] ?? '' })).filter((g) => /achiev|100 ?%|platin|troph/i.test(g.title));
}

/** Liefert die Kennungen der Achievements, die dieser Guide als verpassbar nennt. names: Kennung auf englischen Namen. */
export function readGuide(html, names) {
  const start = html.indexOf('subSectionTitle'); if (start < 0) return [];
  const end = html.indexOf('commentthread', start);
  const text = same(decode(html.slice(html.lastIndexOf('<', start), end < 0 ? undefined : end).replace(/<(script|style)[\s\S]*?<\/\1>/g, '')
    .replace(/<div[^>]*subSectionTitle[^>]*>/g, '\n\u0001').replace(/<br ?\/?>|<\/?(?:div|p|li|tr|td|th|h\d|ul|ol|table)\b[^>]*>/g, '\n').replace(/<[^>]+>/g, '')));
  const spots = [];
  for (const [id, raw] of names) {
    const name = same(raw).trim(); if (name.length < 4) continue;
    for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + name.length)) {
      // Nur als Überschrift oder am Zeilenanfang, nicht mitten im Satz.
      const before = text.slice(text.lastIndexOf('\n', at - 1) + 1, at); const after = text[at + name.length] ?? '\n';
      if (/[\p{L}\d]/u.test(after) || before.length > 30 || /\p{L}/u.test(before.replace(/missable|achievement|dlc/gi, ''))) continue;
      spots.push({ id, at, end: at + name.length, before });
    }
  }
  spots.sort((a, b) => a.at - b.at || b.end - a.end);
  // Ein Guide, der kaum Achievements beim Namen nennt, handelt von etwas anderem.
  if (new Set(spots.map((s) => s.id)).size < Math.max(3, names.size * .3)) return [];
  const heads = [...text.matchAll(/\u0001\s*([^\n]*)/g)].map((m) => ({ at: m.index, title: m[1] }));
  const found = new Set();
  spots.forEach((s, i) => {
    const next = spots.slice(i + 1).find((x) => x.at >= s.end && x.id !== s.id)?.at ?? text.length;
    const part = text.slice(s.end, Math.min(next, s.end + 160)).split('\u0001')[0];
    const head = heads.findLast((h) => h.at < s.at)?.title ?? '';
    const title = /\bmissable\b/i.test(head) && !/\b(?:not?|non|un|nothing)\b|unmissable|&|\band\b|\//i.test(head);
    if (title || /\bmissable\b/i.test(s.before) || (YES.test(part) && !NO.test(part))) found.add(s.id);
  });
  return [...found];
}
