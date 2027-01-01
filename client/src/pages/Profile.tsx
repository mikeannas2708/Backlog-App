import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Heart, Pencil, Settings } from 'lucide-react';
import { api, decimal, perfect, STATUS, useLoad, useProgressSync, type Item, type Me, type Status } from '../api';
import { useBanner } from '../design';
import { useApp } from '../main';
import { Avatar, Dialog, Empty, ErrorNote, GameTile, Loading, Medal, Stars } from '../ui';
import { GameList } from './Library';

export type ProfileData = { username: string; avatar: string | null; background: string | null; bio: string; since: number; share: Me['share']; items: Item[] };
const byRating = (a: Item, b: Item) => (b.entry.rating ?? 0) - (a.entry.rating ?? 0) || a.game.title.localeCompare(b.game.title, 'de');

/** Eine Reihe ganzer Cover. Die Pfeile am Rand schieben sie um je ein Spiel weiter, wischen geht auch. */
function Shelf({ title, icon, items, from, className = '' }: { title: string; icon: ReactNode; items: Item[]; from?: string; className?: string }) {
  const row = useRef<HTMLUListElement>(null); const goal = useRef<number | null>(null); const [edge, setEdge] = useState({ left: true, right: true });
  useEffect(() => {
    const el = row.current; if (!el) return;
    const look = () => setEdge({ left: el.scrollLeft < 4, right: el.scrollLeft > el.scrollWidth - el.clientWidth - 4 });
    const rest = () => { goal.current = null; look(); };
    look(); const size = new ResizeObserver(look); size.observe(el);
    el.addEventListener('scroll', look, { passive: true }); el.addEventListener('scrollend', rest);
    return () => { size.disconnect(); el.removeEventListener('scroll', look); el.removeEventListener('scrollend', rest); };
  }, [items.length]);
  const slide = (by: 1 | -1) => {
    const el = row.current!; const tiles = [...el.children] as HTMLElement[]; const step = tiles[1].offsetLeft - tiles[0].offsetLeft;
    // Bei schnellen Klicks zählt das letzte Ziel, nicht die Position mitten in der Bewegung.
    goal.current = Math.max(0, Math.min(Math.round((el.scrollWidth - el.clientWidth) / step), (goal.current ?? Math.round(el.scrollLeft / step)) + by));
    el.scrollTo({ left: goal.current * step, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  if (!items.length) return null;
  return <section className={`shelf ${className}`}><h2>{icon}{title}<span className="count">{items.length}</span></h2><div className="shelf-row"><ul ref={row}>{items.map(({ game, entry }) => <GameTile key={game.id} game={game} from={from} perfect={perfect(entry)}>
    <div className="tile-meta">{entry.rating ? <Stars value={entry.rating} /> : <span className="muted">{STATUS[entry.status]}</span>}</div></GameTile>)}</ul>
    <button className="arrow left" aria-label={`${title}: ein Spiel zurück`} disabled={edge.left} onClick={() => slide(-1)}><ChevronLeft size={24} /></button>
    <button className="arrow right" aria-label={`${title}: ein Spiel weiter`} disabled={edge.right} onClick={() => slide(1)}><ChevronRight size={24} /></button></div></section>;
}

/** Das eigene Profil und das von Freunden sehen gleich aus, nur die Knöpfe oben unterscheiden sich. */
export function Profile({ data, picture, from, actions }: { data: ProfileData; picture?: string | null; from?: string; actions: ReactNode }) {
  const { share } = data;
  const games = data.items.filter((i) => i.entry.status !== 'wishlist');
  const medals = games.filter((i) => perfect(i.entry)).sort(byRating); const rated = games.filter((i) => i.entry.rating);
  const unlocked = games.reduce((n, i) => n + (i.entry.achievements?.unlocked ?? 0), 0);
  const stats: [string, string | number][] = [
    ['Spiele', games.length], ...(share.done ? [['Durchgespielt', games.filter((i) => i.entry.status === 'done').length] as [string, number]] : []),
    ['Medaillen', medals.length], ['Achievements', unlocked.toLocaleString('de-DE')],
    ['Ø Bewertung', rated.length ? decimal(rated.reduce((n, i) => n + i.entry.rating!, 0) / rated.length) : 'Keine'],
  ];
  const tabs: Status[] = [...(share.done ? ['done'] as const : []), ...(share.backlog ? ['playing', 'backlog'] as const : []), ...(share.wishlist ? ['wishlist'] as const : []), ...(share.done ? ['dropped'] as const : [])];
  return <>
    <header className={`profile ${picture ? 'pictured' : ''}`}>{picture && <img className="profile-picture" src={picture} alt="" />}<Avatar name={data.username} image={data.avatar} />
      <div className="grow"><h1>{data.username}</h1><p className="muted">Dabei seit {new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(data.since)}</p>{data.bio && <p className="bio">{data.bio}</p>}</div>
      <div className="actions">{actions}</div></header>
    {tabs.length > 0 && <dl className="stats">{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    <Shelf title="Lieblingsspiele" icon={<Heart size={20} className="heart" />} items={games.filter((i) => i.entry.favorite).sort(byRating)} from={from} />
    <Shelf title="Alle Achievements geschafft" icon={<Medal size={28} />} items={medals} from={from} className="gold" />
    {tabs.length ? <GameList items={data.items} tabs={tabs} base={false} from={from} /> : <Empty title="Hier wird gerade nichts geteilt" />}
  </>;
}

type Shape = { width: number; height: number; name: string };
const FACE: Shape = { width: 256, height: 256, name: 'face' }; const BANNER: Shape = { width: 1600, height: 480, name: 'wide' };
/** Ausschnitt wählen: Das Bild lässt sich verschieben und vergrößern. Gespeichert wird nur, was zu sehen ist, ohne Aufnahmeort und andere Bilddaten. */
function Crop({ picture, canvas, shape }: { picture: ImageBitmap; canvas: RefObject<HTMLCanvasElement | null>; shape: Shape }) {
  const [zoom, setZoom] = useState(1); const [at, setAt] = useState({ x: 0.5, y: 0.5 }); const from = useRef<{ x: number; y: number } | null>(null);
  const wide = Math.min(picture.width, picture.height * shape.width / shape.height) / zoom; const high = wide * shape.height / shape.width;
  const limit = (v: number, part: number, full: number) => Math.min(1 - part / full / 2, Math.max(part / full / 2, v));
  const x = limit(at.x, wide, picture.width); const y = limit(at.y, high, picture.height);
  useEffect(() => {
    const c = canvas.current!.getContext('2d')!;
    c.imageSmoothingQuality = 'high'; c.fillStyle = '#fff'; c.fillRect(0, 0, shape.width, shape.height);
    c.drawImage(picture, x * picture.width - wide / 2, y * picture.height - high / 2, wide, high, 0, 0, shape.width, shape.height);
  }, [picture, canvas, shape, x, y, wide, high]);
  const shift = (dx: number, dy: number) => setAt({ x: limit(x - dx * wide / picture.width, wide, picture.width), y: limit(y - dy * high / picture.height, high, picture.height) });
  const drag = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!from.current) return;
    const { clientWidth: w, clientHeight: h } = e.currentTarget; shift((e.clientX - from.current.x) / w, (e.clientY - from.current.y) / h); from.current = { x: e.clientX, y: e.clientY };
  };
  const step: Record<string, [number, number]> = { ArrowLeft: [0.05, 0], ArrowRight: [-0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] };
  return <div className="crop"><canvas ref={canvas} className={shape.name} width={shape.width} height={shape.height} tabIndex={0} role="img" aria-label="Bildausschnitt, mit den Pfeiltasten verschieben"
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY }; }} onPointerMove={drag} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}
    onKeyDown={(e) => { const s = step[e.key]; if (s) { e.preventDefault(); shift(...s); } }} />
    <label>Vergrößern<input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label><small>Ziehe das Bild, um den Ausschnitt zu verschieben.</small></div>;
}

/** Ein Bild auswählen, zuschneiden oder entfernen. Gespeichert wird erst mit dem ganzen Formular. */
function usePicture(path: string, shape: Shape, saved: boolean) {
  const [problem, setProblem] = useState<string | null>(null); const [picture, setPicture] = useState<ImageBitmap | null>(null); const [removed, setRemoved] = useState(false); const canvas = useRef<HTMLCanvasElement>(null);
  const choose = async (file?: File) => {
    if (!file) return;
    setProblem(null);
    if (file.size > 25e6) return setProblem('Das Bild ist zu groß. Erlaubt sind höchstens 25 MB.');
    try { setPicture(await createImageBitmap(file)); setRemoved(false); } catch { setProblem('Dieses Bild lässt sich nicht öffnen. Nimm eine JPG-, PNG- oder WebP-Datei.'); }
  };
  const save = async () => { if (picture) await api('PUT', path, { image: canvas.current!.toDataURL('image/jpeg', 0.85) }); else if (removed) await api('DELETE', path); };
  const field = (title: string, now: ReactNode) => <div className="stack"><span className="label">{title}</span>
    {picture ? <Crop key={`${picture.width}x${picture.height}`} picture={picture} canvas={canvas} shape={shape} /> : now}
    <div className="actions"><label className="button file"><input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; choose(f); }} />{picture || (saved && !removed) ? 'Anderes Bild wählen' : 'Bild auswählen'}</label>
      {picture ? <button type="button" onClick={() => setPicture(null)}>Verwerfen</button> : saved && !removed && <button type="button" className="danger" onClick={() => setRemoved(true)}>Bild entfernen</button>}</div><ErrorNote text={problem} /></div>;
  return { removed, save, field };
}

function EditProfile({ data, banner, close, saved }: { data: ProfileData; banner: string | null; close: () => void; saved: () => Promise<void> }) {
  const [problem, setProblem] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const face = usePicture('/me/avatar', FACE, !!data.avatar); const wide = usePicture('/me/background', BANNER, !!data.background);
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const bio = String(new FormData(e.currentTarget).get('bio')); setBusy(true); setProblem(null);
    try { await face.save(); await wide.save(); await api('PATCH', '/me', { bio }); await saved(); } catch (x) { setProblem((x as Error).message); setBusy(false); }
  };
  return <Dialog title="Profil bearbeiten" onClose={close}><form className="stack" onSubmit={save}>
    {face.field('Profilbild', <Avatar name={data.username} image={face.removed ? null : data.avatar} />)}
    {wide.field('Banner', banner && !wide.removed ? <img className="banner-now" src={banner} alt="Dein Banner" /> : <small>Ein breites Bild hinter deinem Namen.</small>)}
    <label>Über dich<textarea name="bio" rows={3} maxLength={300} defaultValue={data.bio} placeholder="Zum Beispiel, was du am liebsten spielst" /><small>Höchstens 300 Zeichen. Bilder und Text sehen nur deine Freunde.</small></label>
    <ErrorNote text={problem} /><button className="primary" disabled={busy}>Speichern</button></form></Dialog>;
}

export function ProfilePage() {
  const { refresh, say } = useApp(); const [edit, setEdit] = useState(false);
  const { data, error, reload, setData } = useLoad<ProfileData>('/profile'); const banner = useBanner('/me', data?.background ?? null);
  useProgressSync(!!data, (renew) => setData((d) => ({ ...d, items: d.items.map(renew) })));
  if (!data) return error ? <ErrorNote text={error} retry={reload} /> : <Loading />;
  return <><Profile data={data} picture={banner} actions={<><button onClick={() => setEdit(true)}><Pencil size={16} />Profil bearbeiten</button><Link className="button account-button" to="/einstellungen"><Settings size={16} />Konto</Link></>} />
    <p className="muted">So sehen Freunde dein Profil. Welche Listen du teilst, stellst du unter <Link to="/freunde">Freunde</Link> ein.</p>
    {edit && <EditProfile data={data} banner={banner} close={() => setEdit(false)} saved={async () => { await reload(); refresh(); setEdit(false); say('Gespeichert'); }} />}</>;
}
