import { useEffect, useState, useSyncExternalStore } from 'react';
import { api } from './api';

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

// Bis 1.37.0 lag hier eine Kopie des ganzseitigen Hintergrundbilds.
try { localStorage.removeItem('hintergrund'); } catch { /* nichts zu tun */ }
/** Das Bannerbild eines Profils, des eigenen (/me) oder eines Freundes (/friends/…). Die Kennung wechselt mit jedem neuen Bild. */
export function useBanner(owner: string, version: string | null) {
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    if (!version) return setImage(null);
    let open = true; api<{ image: string | null }>('GET', `${owner}/background`).then((d) => { if (open) setImage(d.image); }).catch(() => { /* Das Profil funktioniert auch ohne Bild. */ });
    return () => { open = false; };
  }, [owner, version]);
  return image;
}
/** Der Hintergrund des Neon-Designs, hinter dem ganzen Inhalt. */
export const Scene = () => useDesign() === 'neon' ? <div className="scene" aria-hidden="true"><i className="neon-sky" /><i className="neon-sun" /><i className="neon-floor" /><i className="neon-horizon" /></div> : null;
