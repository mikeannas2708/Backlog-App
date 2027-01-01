import source from '../../CHANGELOG.md?raw';

export type Release = { version: string; date: string; changes: string[] };
export const releases: Release[] = source.split(/^## /m).slice(1).map((block) => {
  const [head, ...lines] = block.split(/\r?\n/);
  const [, version = head, date = ''] = head.match(/^(\S+) \((.+)\)/) ?? [];
  return { version, date, changes: lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) };
});
export const current = releases[0].version;

const KEY = 'zuletzt-gesehene-version';
/** Wer die App zum ersten Mal öffnet, bekommt keinen Hinweis auf alte Änderungen. */
export function hasNews() {
  try { const seen = localStorage.getItem(KEY); if (!seen) markSeen(); return !!seen && seen !== current; } catch { return false; }
}
export function markSeen() { try { localStorage.setItem(KEY, current); } catch { /* ohne Speicher kein Hinweis */ } }
