import { useEffect, useSyncExternalStore } from 'react';
import { api, session } from './api';

export const DESIGNS = [
  ['auto', 'Automatisch', 'Hell oder dunkel, wie dein Gerät'], ['hell', 'Hell', 'Das gewohnte Aussehen'], ['dunkel', 'Dunkel', 'Ruhig für den Abend'],
  ['handheld', 'Handheld', 'Grün wie ein alter Bildschirm'], ['neon', 'Neon', 'Leuchtröhren in Pink und Cyan'],
] as const;
const KEY = 'design'; const listeners = new Set<() => void>(); let now = document.documentElement.dataset.theme ?? 'auto';

/** Stellt das Design um. Der Browser merkt es sich, damit es beim nächsten Öffnen sofort stimmt (siehe index.html). */
export function applyDesign(id: string) {
  now = DESIGNS.some(([d]) => d === id) ? id : 'auto';
  if (now === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = now;
  try { localStorage.setItem(KEY, now); } catch { /* dann gilt es nur bis zum Neuladen */ }
  listeners.forEach((l) => l());
}
export const useDesign = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => now);

// Das eigene Hintergrundbild. Der Browser behält eine Kopie, damit es beim Öffnen sofort da ist.
const PICTURE = 'hintergrund'; type Picture = { version: string; image: string } | null;
const read = (): Picture => { try { return JSON.parse(localStorage.getItem(PICTURE) ?? 'null'); } catch { return null; } };
let picture = session.get() ? read() : null;
/** Das Bild eines Freundes, solange dessen Profil offen ist. Es geht dem eigenen vor. */
let visiting: string | null = null;
const mark = () => document.documentElement.toggleAttribute('data-bild', !!(visiting ?? picture));
export function applyPicture(next: Picture) {
  picture = next; mark();
  try { if (next) localStorage.setItem(PICTURE, JSON.stringify(next)); else localStorage.removeItem(PICTURE); } catch { /* dann lädt es beim nächsten Öffnen neu */ }
  listeners.forEach((l) => l());
}
mark();
/** Gleicht das Bild mit dem Konto ab und lädt es nur, wenn sich dort etwas geändert hat. */
export async function syncPicture(version: string | null) {
  if (version === (picture?.version ?? null)) return;
  if (!version) return applyPicture(null);
  const { image } = await api<{ image: string | null }>('GET', '/me/background'); applyPicture(image ? { version, image } : null);
}
export const usePicture = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => picture);
const seen = new Map<string, string>();
export function useFriendPicture(id: string, version: string | null) {
  useEffect(() => {
    if (!version) return;
    let open = true; const key = `${id} ${version}`; const show = (image: string | null) => { visiting = image; mark(); listeners.forEach((l) => l()); };
    const load = async () => { const image = seen.get(key) ?? (await api<{ image: string | null }>('GET', `/friends/${id}/background`)).image; if (!open || !image) return; seen.clear(); seen.set(key, image); show(image); };
    load().catch(() => { /* Das Profil funktioniert auch ohne Bild. */ });
    return () => { open = false; show(null); };
  }, [id, version]);
}
const LONG = 1920; const LIMIT = 900000;
/** Verkleinert das gewählte Bild im Browser. Aufnahmeort und andere Bilddaten fallen dabei weg. */
export async function shrink(file: File) {
  const source = await createImageBitmap(file); const f = Math.min(1, LONG / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(source.width * f)); canvas.height = Math.max(1, Math.round(source.height * f));
  const c = canvas.getContext('2d')!; c.imageSmoothingQuality = 'high'; c.fillStyle = '#1f1e27'; c.fillRect(0, 0, canvas.width, canvas.height); c.drawImage(source, 0, 0, canvas.width, canvas.height);
  let image = ''; for (const quality of [0.86, 0.75, 0.62, 0.48, 0.3]) { image = canvas.toDataURL('image/jpeg', quality); if (image.length <= LIMIT) break; }
  return image;
}

/** Der Hintergrund hinter dem ganzen Inhalt: das Bild des besuchten Profils, das eigene Bild oder die Szene des Neon-Designs. */
export function Scene() {
  const design = useDesign(); const own = usePicture(); const friend = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => visiting);
  const image = friend ?? own?.image;
  if (image) return <div className="scene" aria-hidden="true"><img className="own-picture" src={image} alt="" /></div>;
  return design === 'neon' ? <div className="scene" aria-hidden="true"><i className="neon-sky" /><i className="neon-sun" /><i className="neon-floor" /><i className="neon-horizon" /></div> : null;
}
