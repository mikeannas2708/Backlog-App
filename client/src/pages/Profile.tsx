import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Pencil, Settings } from 'lucide-react';
import { api, decimal, perfect, STATUS, useLoad, useProgressSync, type Item, type Me, type Status } from '../api';
import { useApp } from '../main';
import { Dialog, Empty, ErrorNote, GameTile, Loading, Medal, Stars } from '../ui';
import { GameList } from './Library';

export type ProfileData = { username: string; bio: string; since: number; share: Me['share']; items: Item[] };
const byRating = (a: Item, b: Item) => (b.entry.rating ?? 0) - (a.entry.rating ?? 0) || a.game.title.localeCompare(b.game.title, 'de');

function Shelf({ title, icon, items, from, className = '' }: { title: string; icon: ReactNode; items: Item[]; from?: string; className?: string }) {
  if (!items.length) return null;
  return <section className={`shelf ${className}`}><h2>{icon}{title}<span className="count">{items.length}</span></h2><ul>{items.map(({ game, entry }) => <GameTile key={game.id} game={game} from={from} perfect={perfect(entry)}>
    <div className="tile-meta">{entry.rating ? <Stars value={entry.rating} /> : <span className="muted">{STATUS[entry.status]}</span>}</div></GameTile>)}</ul></section>;
}

/** Das eigene Profil und das von Freunden sehen gleich aus, nur die Knöpfe oben unterscheiden sich. */
export function Profile({ data, from, actions }: { data: ProfileData; from?: string; actions: ReactNode }) {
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
    <header className="profile"><span className="avatar" aria-hidden="true">{data.username[0].toUpperCase()}</span>
      <div className="grow"><h1>{data.username}</h1><p className="muted">Dabei seit {new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(data.since)}</p>{data.bio && <p className="bio">{data.bio}</p>}</div>
      <div className="actions">{actions}</div></header>
    {tabs.length > 0 && <dl className="stats">{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    <Shelf title="Lieblingsspiele" icon={<Heart size={20} className="heart" />} items={games.filter((i) => i.entry.favorite).sort(byRating)} from={from} />
    <Shelf title="Alle Achievements geschafft" icon={<Medal size={28} />} items={medals} from={from} className="gold" />
    {tabs.length ? <GameList items={data.items} tabs={tabs} base={false} from={from} /> : <Empty title="Hier wird gerade nichts geteilt" />}
  </>;
}

export function ProfilePage() {
  const { refresh, say } = useApp(); const [edit, setEdit] = useState(false); const [problem, setProblem] = useState<string | null>(null);
  const { data, error, reload, setData } = useLoad<ProfileData>('/profile');
  useProgressSync(!!data, (byGame) => setData((d) => ({ ...d, items: d.items.map((i) => (byGame.has(i.game.id) ? { ...i, entry: { ...i.entry, achievements: byGame.get(i.game.id)! } } : i)) })));
  if (!data) return error ? <ErrorNote text={error} retry={reload} /> : <Loading />;
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const bio = String(new FormData(e.currentTarget).get('bio'));
    try { await api('PATCH', '/me', { bio }); await reload(); refresh(); setEdit(false); say('Gespeichert'); } catch (x) { setProblem((x as Error).message); }
  };
  return <><Profile data={data} actions={<><button onClick={() => { setProblem(null); setEdit(true); }}><Pencil size={16} />Profil bearbeiten</button><Link className="button account-button" to="/einstellungen"><Settings size={16} />Konto</Link></>} />
    <p className="muted">So sehen Freunde dein Profil. Welche Listen du teilst, stellst du unter <Link to="/freunde">Freunde</Link> ein.</p>
    {edit && <Dialog title="Profil bearbeiten" onClose={() => setEdit(false)}><form className="stack" onSubmit={save}><label>Über dich<textarea name="bio" rows={4} maxLength={300} defaultValue={data.bio} placeholder="Zum Beispiel, was du am liebsten spielst" /><small>Höchstens 300 Zeichen. Deine Freunde können das lesen.</small></label><ErrorNote text={problem} /><button className="primary">Speichern</button></form></Dialog>}</>;
}
