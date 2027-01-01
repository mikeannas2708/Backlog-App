import { useSyncExternalStore } from 'react';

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
/** Der Hintergrund des Neon-Designs, hinter dem ganzen Inhalt. */
export const Scene = () => useDesign() === 'neon' ? <div className="scene" aria-hidden="true"><i className="neon-sky" /><i className="neon-sun" /><i className="neon-floor" /><i className="neon-horizon" /></div> : null;
