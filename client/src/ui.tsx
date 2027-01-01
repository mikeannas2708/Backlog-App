import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, X, type LucideIcon } from 'lucide-react';
import { decimal, euro, offersOf, type Game, type Price } from './api';

/** Immer hochkant und randlos. Von breiten Bildern ist die Mitte zu sehen. */
export function Cover({ game, eager }: { game: Pick<Game, 'title' | 'cover' | 'header'>; eager?: boolean }) {
  const urls = [game.cover, game.header].filter((u): u is string => !!u); const [i, setI] = useState(0);
  useEffect(() => setI(0), [game.cover, game.header]);
  if (!urls[i]) return <div className="cover cover-blank"><span>{game.title}</span></div>;
  return <div className="cover"><img src={urls[i]} alt="" loading={eager ? 'eager' : 'lazy'} onError={() => setI(i + 1)} /></div>;
}

const STAR = 'M12 2.300l2.950 6.200 6.800.870-5 4.700 1.300 6.730L12 17.500 5.950 20.800l1.300-6.730-5-4.700 6.800-.870z';
function StarRow({ value }: { value: number }) {
  const id = useId();
  return <svg viewBox="0 0 120 24" className="stars" aria-hidden="true">
    <defs><clipPath id={id}><rect width={value * 24} height="24" /></clipPath></defs>
    {[0, 1, 2, 3, 4].map((i) => <path key={i} d={STAR} transform={`translate(${i * 24})`} className="star-off" />)}
    <g clipPath={`url(#${id})`}>{[0, 1, 2, 3, 4].map((i) => <path key={i} d={STAR} transform={`translate(${i * 24})`} className="star-on" />)}</g>
  </svg>;
}
export const Stars = ({ value }: { value: number }) => <span className="stars-small" role="img" aria-label={`${decimal(value)} von 5 Sternen`}><StarRow value={value} /></span>;

/** Linke Hälfte eines Sterns = halber Stern. Mit Pfeiltasten geht es in halben Schritten. */
export function StarInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const at = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(5, Math.max(0.5, Math.ceil(((e.clientX - r.left) / r.width) * 10) / 2));
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 }[e.key];
    const next = step ? (value ?? 0) + step : e.key === 'Home' ? 0.5 : e.key === 'End' ? 5 : e.key === 'Delete' || e.key === 'Backspace' ? 0 : undefined;
    if (next === undefined) return;
    e.preventDefault(); onChange(next <= 0 ? null : Math.min(5, next));
  };
  const shown = hover ?? value ?? 0;
  return <div className="rating">
    <div className="star-input" role="slider" tabIndex={0} aria-label="Bewertung" aria-valuemin={0} aria-valuemax={5} aria-valuenow={value ?? 0}
      aria-valuetext={value ? `${decimal(value)} von 5 Sternen` : 'Noch nicht bewertet'}
      onPointerMove={(e) => e.pointerType === 'mouse' && setHover(at(e))} onPointerLeave={() => setHover(null)}
      onClick={(e) => { const v = at(e as unknown as PointerEvent<HTMLElement>); setHover(null); onChange(v); }} onKeyDown={key}>
      <StarRow value={shown} />
    </div>
    {/* Beide Texte belegen immer denselben Platz, sonst bricht die Zeile um und die Sterne rutschen unter der Maus weg. */}
    <span className="rating-side"><span className={shown ? '' : 'hidden'}><span className="rating-text">{decimal(shown)} von 5</span><button className={`link ${value ? '' : 'hidden'}`} onClick={() => onChange(null)}>Entfernen</button></span>
      <span className={shown ? 'hidden' : ''}>Noch nicht bewertet</span></span>
  </div>;
}

export function PriceTag({ price }: { price: Price | null }) {
  if (!price) return <span className="price muted">Kein Preis bekannt</span>;
  if (price.free || price.final === 0) return <span className="price">Kostenlos</span>;
  return <span className="price">
    {price.discount > 0 && <><b className="off">-{price.discount} %</b><s aria-label={`statt ${euro(price.initial, price.currency)}`}>{euro(price.initial, price.currency)}</s></>}
    <strong>{euro(price.final, price.currency)}</strong>
  </span>;
}

/** Alle Shops mit Preis, der günstigste zuerst. */
export function OfferList({ game }: { game: Game }) {
  return <ul className="offers">{offersOf(game).map((o) => <li key={o.shop}><a href={o.url} target="_blank" rel="noreferrer">{o.shop} <ExternalLink size={14} /></a><PriceTag price={o} /></li>)}</ul>;
}

export function Tags({ tags, onChange }: { tags: string[]; onChange?: (t: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const add = (e: FormEvent) => {
    e.preventDefault(); const t = draft.trim();
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) onChange!([...tags, t]);
    setDraft('');
  };
  return <div className="tags">
    {tags.map((t) => <span className="tag" key={t}>{t}{onChange && <button type="button" aria-label={`Tag ${t} entfernen`} onClick={() => onChange(tags.filter((x) => x !== t))}><X size={13} /></button>}</span>)}
    {onChange && <form onSubmit={add}><input className="tag-new" value={draft} maxLength={40} onChange={(e) => setDraft(e.target.value)} placeholder="Tag ergänzen" aria-label="Neuer Tag" /></form>}
  </div>;
}

/** Abgesetzter Bereich einer Seite mit eigener Kopfzeile. */
export const Section = ({ title, icon: Icon, id, count, aside, className = '', children }: { title: string; icon?: LucideIcon; id?: string; count?: number; aside?: ReactNode; className?: string; children: ReactNode }) =>
  <section id={id} className={`box ${className}`}><header>{Icon && <span className="box-icon"><Icon size={19} aria-hidden="true" /></span>}<h2>{title}</h2>{count != null && <span className="count">{count}</span>}{aside && <div className="aside">{aside}</div>}</header><div className="box-body">{children}</div></section>;

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}>
    <div className="dialog-body"><header><h2>{title}</h2><button className="icon" aria-label="Schließen" onClick={onClose}><X size={20} /></button></header>{children}</div>
  </dialog>;
}

export const ErrorNote = ({ text, retry }: { text?: string | null; retry?: () => void }) =>
  text ? <div className="error" role="alert">{text}{retry && <button className="link" onClick={retry}>Noch einmal versuchen</button>}</div> : null;
export const Loading = ({ what = 'Lädt' }: { what?: string }) => <p className="loading" role="status">{what} …</p>;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><h2>{title}</h2>{children}</div>;

/** Profilbild oder, wenn keins da ist, der Anfangsbuchstabe. */
export const Avatar = ({ name, image, small }: { name: string; image: string | null; small?: boolean }) =>
  <span className={`avatar ${small ? 'small' : ''}`} aria-hidden="true">{image ? <img src={image} alt="" /> : name[0].toUpperCase()}</span>;

/** Goldmedaille für Spiele, in denen alle Achievements freigeschaltet sind. */
export const Medal = ({ size = 44 }: { size?: number }) => <svg className="medal" width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Alle Achievements freigeschaltet">
  <path d="M15 26 8 44l7-2 4 5 6-16z" fill="#b3234f" /><path d="m33 26 7 18-7-2-4 5-6-16z" fill="#8c1a3d" />
  <path d="M24 1.500l4.200 3 5.100-.600 2 4.700 4.700 2-.600 5.100 3 4.200-3 4.200.600 5.100-4.700 2-2 4.700-5.100-.600-4.200 3-4.200-3-5.100.600-2-4.700-4.700-2 .600-5.100-3-4.200 3-4.200-.600-5.100 4.700-2 2-4.700 5.100.600z" fill="#d9980f" />
  <circle cx="24" cy="19.900" r="13" fill="#ffd65c" /><circle cx="24" cy="19.900" r="10.600" fill="#f0b429" /><path d="M14.200 23.900A10.600 10.600 0 0 1 31.500 12.400z" fill="#ffe08a" opacity=".75" />
  <path d="m24 12.600 2.250 4.700 5.150.680-3.780 3.560.940 5.120L24 24.150l-4.560 2.510.940-5.120-3.780-3.560 5.150-.680z" fill="#7a4a00" />
</svg>;

/** Platz in Prozent, Größe in Prozent der Cover-Breite, Versatz in Sekunden. */
const STARS: [x: number, y: number, size: number, delay: number][] = [[20, 27, 17, 0], [78, 36, 22, 1.1], [46, 12, 12, 2.3], [32, 58, 24, 1.7], [66, 70, 13, .5], [13, 82, 15, 2.8], [55, 44, 11, 3.2]];
/** Für die Zeilen der Listenansicht, Größe in Pixeln. */
const ROW: typeof STARS = [[2, 24, 22, 0], [5, 74, 18, 2], [36, 22, 20, 1.2], [45, 76, 26, 3.1], [54, 34, 16, 2.4], [61, 72, 20, .6], [73, 20, 18, 1.7], [97, 78, 22, 2.8]];
/** Funkeln und ein wandernder Lichtschein für komplett gemeisterte Spiele. seed versetzt den Ablauf, damit nicht alle Cover gleichzeitig blitzen. */
export const Sparkles = ({ seed, row }: { seed: number; row?: boolean }) => <span className={`sparkles ${row ? 'in-row' : ''}`} aria-hidden="true" style={{ '--shift': `${-(seed * 7 % 40) / 10}s` } as CSSProperties}>
  {(row ? ROW : STARS).map(([x, y, size, delay]) => <svg key={x} viewBox="0 0 24 24" style={{ left: `${x}%`, top: `${y}%`, width: row ? size : `${size}%`, animationDelay: `calc(var(--shift) - ${delay}s)` }}><path d="M12 0c.9 7.200 3.800 11.100 12 12-8.200.9-11.100 4.800-12 12-.9-7.200-3.800-11.100-12-12C8.200 11.100 11.100 7.200 12 0z" /></svg>)}</span>;
/** Cover mit allem, was zu einem komplett gemeisterten Spiel gehört. */
export const TileCover = ({ game, perfect, eager, medal, children }: { game: Game; perfect?: boolean; eager?: boolean; medal?: number; children?: ReactNode }) =>
  <div className={`tile-cover ${perfect ? 'perfect' : ''}`}><Cover game={game} eager={eager} />{perfect && <Sparkles seed={game.id} />}{children}{perfect && <Medal size={medal} />}</div>;

export function GameTile({ game, children, overlay, from, perfect }: { perfect?: boolean; game: Game; from?: string; children?: ReactNode; overlay?: ReactNode }) {
  return <li className="tile"><Link to={`/spiel/${game.id}${from ? `?von=${from}` : ''}`}><TileCover game={game} perfect={perfect}>{overlay}</TileCover><h3>{game.title}</h3></Link>{children}</li>;
}
