import { useSyncExternalStore } from 'react';
import girl from './art/girl.svg';

export const DESIGNS = [
  ['auto', 'Automatisch', 'Hell oder dunkel, wie dein Gerät'], ['hell', 'Hell', 'Das gewohnte Aussehen'], ['dunkel', 'Dunkel', 'Ruhig für den Abend'],
  ['ozean', 'Ozean', 'Helles Blaugrün'], ['wald', 'Wald', 'Dunkles Grün'], ['abendrot', 'Abendrot', 'Dunkel und warm'], ['handheld', 'Handheld', 'Grün wie ein alter Bildschirm'], ['neon', 'Neon', 'Pink und Cyan bei Nacht'],
  ['galaxy', 'Galaxy', 'Sterne, Nebel und ein Planet'], ['anime', 'Animegirl', 'Kirschblüten und Gamerin'], ['animenacht', 'Animegirl bei Nacht', 'Dieselbe Gamerin im Mondlicht'],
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
export const isAnime = (d: string) => d === 'anime' || d === 'animenacht';
export const Girl = ({ className }: { className: string }) => <img className={className} src={girl} alt="" />;

// Feste Streuung, damit die Blüten bei jedem Aufbau gleich verteilt sind.
const petals = Array.from({ length: 16 }, (_, i) => ({ left: `${(i * 37 + 5) % 100}%`, animationDelay: `-${(i * 5.3) % 18}s`, animationDuration: `${13 + (i * 7) % 9}s`, width: 11 + (i * 5) % 10 }));
/** Der Hintergrund der besonderen Designs, hinter dem ganzen Inhalt. */
export function Scene({ guest }: { guest: boolean }) {
  const design = useDesign();
  if (design === 'galaxy') return <div className="scene" aria-hidden="true"><i className="stars-far" /><i className="stars-near" /><i className="stars-near late" /><i className="comet" />
    <svg className="planet" viewBox="0 0 320 240"><defs><radialGradient id="pl" cx=".34" cy=".28" r=".85"><stop offset="0" stopColor="#ffd0f0" /><stop offset=".38" stopColor="#b06bf0" /><stop offset="1" stopColor="#1d1250" /></radialGradient><linearGradient id="ri"><stop stopColor="#8fd0ff" stopOpacity=".15" /><stop offset=".5" stopColor="#ffd9f4" /><stop offset="1" stopColor="#b58cff" stopOpacity=".2" /></linearGradient></defs>
      <g transform="rotate(-18 160 120)" fill="none" stroke="url(#ri)"><path strokeWidth="9" d="M18 120a142 32 0 0 1 284 0" /><path strokeWidth="3" d="M4 120a156 40 0 0 1 312 0" /></g><circle cx="160" cy="120" r="78" fill="url(#pl)" />
      <g transform="rotate(-18 160 120)" fill="none" stroke="url(#ri)"><path strokeWidth="9" d="M18 120a142 32 0 0 0 284 0" /><path strokeWidth="3" d="M4 120a156 40 0 0 0 312 0" /></g></svg></div>;
  if (design === 'neon') return <div className="scene" aria-hidden="true"><i className="neon-floor" /></div>;
  if (isAnime(design)) return <div className={`scene ${guest ? 'guest' : ''}`} aria-hidden="true">{design === 'animenacht' && <><i className="stars-far" /><i className="moon" /></>}
    {petals.map((p, i) => <svg key={i} className="petal" style={p} viewBox="0 0 20 20"><path d="M10 1C15 4 18 9 15 15C13 18 11 18 10 16C9 18 7 18 5 15C2 9 5 4 10 1Z" /></svg>)}<Girl className="girl" /></div>;
  return null;
}
