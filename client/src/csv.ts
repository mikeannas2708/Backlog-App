/** Zerlegt CSV-Text in Zeilen. Trennzeichen (Komma, Semikolon, Tabulator) und Anführungszeichen werden erkannt. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '').replace(/^sep=(.)\r?\n/i, '');
  const first = src.slice(0, src.search(/\r|\n|$/)).replace(/"[^"]*"/g, '');
  const sep = [';', '\t', ','].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  const endRow = () => { row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) { if (c !== '"') cell += c; else if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') endRow();
    else cell += c;
  }
  endRow();
  return rows;
}

const ID = /^(steam)?(app|game|spiel)?(id|nummer)$/; const TITLE = /^(name|titel|title|game|games|spiel|spiele|spielname|gamename|gametitle|appname)$/; const SHOP = /^(source|sources|quelle|library|bibliothek|store|shop|launcher)$/;
const isId = (s = '') => /^[1-9]\d{0,9}$/.test(s) && Number(s) < 2 ** 32;
const idIn = (s = '') => (isId(s) ? s : s.match(/(?:\/apps?\/|rungameid\/)(\d{1,10})(?!\d)/)?.[1] ?? null);

/** Sucht Steam-Nummern heraus und, wo eine Zeile keine hat, den Titel. Zeilen aus anderen Shops bleiben weg. */
export function gamesFromCsv(text: string): { ids: string[]; titles: string[] } {
  let rows = parseCsv(text);
  const head = (rows[0] ?? []).map((h) => h.toLowerCase().replace(/[^a-zäöü]/g, ''));
  let id = head.findIndex((h) => ID.test(h) && h.includes('app')); if (id < 0) id = head.findIndex((h) => ID.test(h));
  let title = head.findIndex((h) => TITLE.test(h)); const shop = head.findIndex((h) => SHOP.test(h));
  let link = -1;
  if (id >= 0 || title >= 0) rows = rows.slice(1);
  const width = Math.max(0, ...rows.map((r) => r.length)); const cols = Array.from({ length: width }, (_, i) => i);
  if (shop >= 0 && rows.some((r) => /^steam$/i.test(r[shop] ?? ''))) rows = rows.filter((r) => /^steam$/i.test(r[shop] ?? ''));
  // Eine schlichte Zeilennummer (1, 2, 3 …) ist keine Steam-Nummer.
  const counts = (c: number) => rows.length > 1 && rows.every((r, i) => Number(r[c]) === i + Number(rows[0][c]));
  if (id >= 0 && counts(id)) id = -1;
  if (id < 0) link = cols.find((c) => rows.some((r) => !isId(r[c]) && idIn(r[c]))) ?? -1;
  if (id < 0 && title < 0) {
    // Ohne Kopfzeile: eine reine Zahlenspalte sind die Nummern, die erste Textspalte die Titel.
    id = cols.find((c) => rows.length > 0 && rows.every((r) => isId(r[c])) && !counts(c)) ?? -1;
    title = cols.find((c) => c !== link && rows.some((r) => /\p{L}/u.test(r[c] ?? ''))) ?? -1;
  }
  const ids = new Set<string>(); const titles = new Map<string, string>();
  for (const r of rows) {
    const n = idIn(r[id]) ?? idIn(r[link]); const t = (r[title] ?? '').slice(0, 200);
    if (n) ids.add(n); else if (/[\p{L}\p{N}]/u.test(t) && !titles.has(t.toLowerCase())) titles.set(t.toLowerCase(), t);
  }
  return { ids: [...ids], titles: [...titles.values()] };
}

/** Excel speichert CSV unter Windows oft nicht in UTF-8. Dann wären Umlaute und ™ sonst kaputt. */
export function decodeCsv(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
