import { useSyncExternalStore } from 'react';
import girl from './art/girl.webp';
import eyes from './art/girl-zu.webp';
import miniGirl from './art/mini-girl.webp';
import planet from './art/planet.webp';

export const DESIGNS = [
  ['auto', 'Automatisch', 'Hell oder dunkel, wie dein Gerät'], ['hell', 'Hell', 'Das gewohnte Aussehen'], ['dunkel', 'Dunkel', 'Ruhig für den Abend'],
  ['ozean', 'Ozean', 'Helles Blaugrün'], ['wald', 'Wald', 'Dunkles Grün'], ['abendrot', 'Abendrot', 'Dunkel und warm'], ['handheld', 'Handheld', 'Grün wie ein alter Bildschirm'], ['neon', 'Neon', 'Leuchtröhren in Pink und Cyan'],
  ['galaxy', 'Galaxy', 'Leuchtender Nebel und Ringplanet'], ['anime', 'Animegirl', 'Gamerin am Kirschblütensee'], ['animenacht', 'Animegirl bei Nacht', 'Der See im Mondlicht'],
  ['pixelwiese', 'Pixel-Abenteuer', 'Burg, Wiese und ein Ritter'], ['pixelnacht', 'Pixel-Lagerfeuer', 'Zelten unter Sternen'], ['pixelverlies', 'Pixel-Verlies', 'Fackeln, Truhe und ein Tor'],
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
/** Begrüßung in der Bibliothek, nur bei Designs mit eigener Szene. */
export const GREETING: Record<string, string> = { galaxy: 'Welche Welt erkunden wir heute?', anime: 'Was spielen wir heute?', animenacht: 'Noch eine Runde vor dem Schlafen?', pixelwiese: 'Bereit für das nächste Abenteuer?', pixelnacht: 'Setz dich ans Feuer. Was spielen wir?', pixelverlies: 'Hinter dem Tor wartet dein Backlog.' };
/** Die Figur blinzelt: Über den offenen Augen erscheint kurz der Ausschnitt mit geschlossenen. */
export const Girl = ({ className }: { className: string }) => <span className={`figure ${className}`}><img src={girl} alt="" /><img className="blink" src={eyes} alt="" /></span>;
export const MiniGirl = () => <img className="mini-girl" src={miniGirl} alt="" />;
export const Planet = ({ className }: { className: string }) => <img className={className} src={planet} alt="" />;

// Feste Streuung, damit die Blüten bei jedem Aufbau gleich verteilt sind.
const petals = Array.from({ length: 20 }, (_, i) => ({ left: `${(i * 37 + 5) % 112}%`, animationDelay: `-${(i * 5.3) % 18}s`, animationDuration: `${12 + (i * 7) % 10}s`, width: 10 + (i * 5) % 13 }));
/** Der Hintergrund der besonderen Designs, hinter dem ganzen Inhalt. */
export function Scene({ guest }: { guest: boolean }) {
  const design = useDesign();
  if (design === 'galaxy') return <div className="scene" aria-hidden="true"><i className="stars" /><i className="stars late" /><i className="comet" /><Planet className="planet" /></div>;
  if (design === 'neon') return <div className="scene" aria-hidden="true"><i className="neon-sky" /><i className="neon-sun" /><i className="neon-floor" /><i className="neon-horizon" /></div>;
  if (isAnime(design)) return <div className={`scene ${guest ? 'guest' : ''}`} aria-hidden="true">
    {petals.map((p, i) => <svg key={i} className="petal" style={p} viewBox="0 0 20 20"><path d="M10 1C15 4 18 9 15 15C13 18 11 18 10 16C9 18 7 18 5 15C2 9 5 4 10 1Z" /></svg>)}<Girl className="girl" /></div>;
  if (design.startsWith('pixel')) return <div className="scene" aria-hidden="true"><Pixels design={design} /></div>;
  return null;
}
/** Die Figuren stehen in Prozent der Szene, damit sie bei jeder Größe an ihrer Stelle bleiben. */
export const Pixels = ({ design }: { design: string }) => <div className="pixels">
  {design === 'pixelwiese' && <><i className="knight" /><i className="moth" /><i className="moth two" /></>}
  {design === 'pixelnacht' && <><i className="fire camp" /><i className="fox" /></>}
  {design === 'pixelverlies' && <><i className="fire torch" /><i className="fire torch right" /></>}</div>;
