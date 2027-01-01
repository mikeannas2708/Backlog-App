import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Heart, LayoutGrid, List, Menu } from 'lucide-react';
import { api, perfect, STATUS, useLoad, useProgressSync, type Entry, type Item, type Status } from '../api';
import { Feed, type FeedData } from './Feed';
import { useApp } from '../main';
import { Cover, Empty, ErrorNote, GameTile, Medal, Loading, Stars } from '../ui';

const TABS: Status[] = ['backlog', 'playing', 'done', 'dropped'];
const EMPTY: Record<string, string> = {
  backlog: 'Dein Backlog ist leer', playing: 'Du spielst gerade nichts', done: 'Noch nichts durchgespielt', dropped: 'Nichts abgebrochen',
};
const SORT: Record<string, [string, (a: Item, b: Item) => number]> = {
  neu: ['Zuletzt hinzugefügt', (a, b) => b.entry.createdAt - a.entry.createdAt],
  titel: ['Titel', (a, b) => a.game.title.localeCompare(b.game.title, 'de')],
  liebling: ['Lieblingsspiele zuerst', (a, b) => Number(b.entry.favorite) - Number(a.entry.favorite) || a.game.title.localeCompare(b.game.title, 'de')],
  bewertung: ['Beste Bewertung', (a, b) => (b.entry.rating ?? 0) - (a.entry.rating ?? 0)],
};

type View = 'kacheln' | 'liste';
const VIEW_KEY = 'ansicht';
const savedView = (): View => { try { return localStorage.getItem(VIEW_KEY) === 'liste' ? 'liste' : 'kacheln'; } catch { return 'kacheln'; } };

type Change = { status: Status } | { favorite: boolean };
const HeartMark = () => <span className="fav-mark" role="img" aria-label="Lieblingsspiel"><Heart size={16} /></span>;

/** Menü oben am Cover: andere Liste wählen oder als Lieblingsspiel markieren. */
function MoveMenu({ item, busy, change }: { item: Item; busy: boolean; change: (c: Change) => void }) {
  const [open, setOpen] = useState(false); const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const menu = box.current!.querySelector<HTMLElement>('.menu')!;
    menu.scrollIntoView({ block: 'nearest' }); menu.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
    const outside = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('focusin', outside); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); document.removeEventListener('keydown', key); };
  }, [open]);
  return <div className="cover-menu" ref={box}>
    <button className="icon" aria-label={`${item.game.title}: Liste und Lieblingsspiel ändern`} title="Liste und Lieblingsspiel" aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}><Menu size={20} /></button>
    {open && <div className="menu" role="group" aria-label="Liste wählen">{(Object.entries(STATUS) as [Status, string][]).map(([k, l]) =>
      <button key={k} aria-pressed={k === item.entry.status} onClick={() => { setOpen(false); if (k !== item.entry.status) change({ status: k }); }}>{l}{k === item.entry.status && <Check size={16} />}</button>)}
      <button className="fav" aria-pressed={item.entry.favorite} onClick={() => { setOpen(false); change({ favorite: !item.entry.favorite }); }}>Lieblingsspiel<Heart size={16} /></button></div>}
  </div>;
}

/** Mit onChange lassen sich Liste und Lieblingsspiele gleich hier ändern, ohne seine Seite zu öffnen. */
export function GameList({ items, tabs = TABS, base = true, from, onChange }: { items: Item[]; tabs?: Status[]; base?: boolean; from?: string; onChange?: (item: Item, c: Change) => Promise<void> }) {
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState(savedView); const [moving, setMoving] = useState<Set<number>>(new Set());
  const choose = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* dann gilt es nur bis zum Neuladen */ } };
  const change = async (item: Item, c: Change) => {
    const mark = (on: boolean) => setMoving((m) => { const n = new Set(m); if (on) n.add(item.game.id); else n.delete(item.game.id); return n; });
    mark(true); await onChange!(item, c); mark(false);
  };
  const picker = (item: Item) => onChange && <><button className="icon fav" aria-pressed={item.entry.favorite} disabled={moving.has(item.game.id)} aria-label={`${item.game.title} ist Lieblingsspiel`} title="Lieblingsspiel" onClick={() => change(item, { favorite: !item.entry.favorite })}><Heart size={19} /></button><select className="move" aria-label={`Liste für ${item.game.title}`} value={item.entry.status} disabled={moving.has(item.game.id)} onChange={(e) => change(item, { status: e.target.value as Status })}>
    {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></>;
  const tab = tabs.find((t) => t === params.get('liste')) ?? tabs[0];
  const tag = params.get('tag') ?? ''; const q = params.get('q') ?? ''; const sort = SORT[params.get('sort') ?? ''] ? params.get('sort')! : 'neu';
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); if (k === 'liste') n.delete('tag'); return n; }, { replace: true });
  const inTab = useMemo(() => items.filter((i) => i.entry.status === tab), [items, tab]);
  const tags = useMemo(() => [...new Set(inTab.flatMap((i) => i.entry.tags))].sort((a, b) => a.localeCompare(b, 'de')), [inTab]);
  const shown = inTab.filter((i) => (!tag || i.entry.tags.includes(tag)) && i.game.title.toLowerCase().includes(q.toLowerCase())).sort(SORT[sort][1]);
  return <>
    <div className="tabs">{tabs.map((t) => <button key={t} aria-pressed={t === tab} onClick={() => set('liste', t)}>
      {STATUS[t]}<span className="count">{items.filter((i) => i.entry.status === t).length}</span></button>)}</div>
    {inTab.length > 0 && <div className="filters">
      <input type="search" placeholder="In dieser Liste suchen" aria-label="In dieser Liste suchen" value={q} onChange={(e) => set('q', e.target.value)} />
      <select aria-label="Nach Tag filtern" value={tag} onChange={(e) => set('tag', e.target.value)}><option value="">Alle Tags</option>{tags.map((t) => <option key={t}>{t}</option>)}</select>
      <div className="views" role="group" aria-label="Ansicht">{([['kacheln', 'Kachelansicht', LayoutGrid], ['liste', 'Listenansicht', List]] as const).map(([k, l, Icon]) => <button key={k} className="icon" aria-label={l} title={l} aria-pressed={view === k} onClick={() => choose(k)}><Icon size={20} /></button>)}</div>
      <select aria-label="Sortieren" value={sort} onChange={(e) => set('sort', e.target.value)}>{Object.entries(SORT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
    </div>}
    {shown.length ? view === 'liste' ? <ul className="rows games">{shown.map((item) => { const { game, entry } = item; return <li key={game.id} className={perfect(entry) ? 'perfect' : ''}>
      <Link className="row-link" to={`/spiel/${game.id}${from ? `?von=${from}` : ''}`}><div className="mini"><Cover game={game} /></div>
        <div className="grow"><strong>{game.title}</strong><span className="muted">{[game.platform, ...entry.tags.slice(0, 3)].filter(Boolean).join(', ')}</span>{entry.achievements && <span className="muted">{entry.achievements.unlocked} von {entry.achievements.total} Achievements</span>}</div></Link>
      {perfect(entry) && <Medal size={38} />}
      {entry.rating ? <Stars value={entry.rating} /> : null}{onChange ? picker(item) : entry.favorite && <HeartMark />}</li>; })}</ul>
      : <ul className="grid">{shown.map((item) => { const { game, entry } = item; return <GameTile key={game.id} game={game} from={from} perfect={perfect(entry)} overlay={entry.favorite && <HeartMark />}>
      <div className="tile-meta">{entry.rating ? <Stars value={entry.rating} /> : <span className="muted">{game.platform ?? entry.tags[0] ?? ''}</span>}</div>{onChange && <MoveMenu item={item} busy={moving.has(game.id)} change={(c) => change(item, c)} />}
    </GameTile>; })}</ul>
      : inTab.length ? <Empty title="Kein Treffer"><button onClick={() => setParams({ liste: tab }, { replace: true })}>Filter zurücksetzen</button></Empty>
        : <Empty title={base ? EMPTY[tab] : 'Diese Liste ist leer'}>{base && <Link className="button primary" to={`/hinzufuegen?liste=${tab}`}>Spiel hinzufügen</Link>}</Empty>}
  </>;
}

export function LibraryPage() {
  const { data, error, reload, setData } = useLoad<Item[]>('/entries'); const { refresh, say } = useApp();
  useProgressSync(!!data, (byGame) => setData((d) => d.map((i) => (byGame.has(i.game.id) ? { ...i, entry: { ...i.entry, achievements: byGame.get(i.game.id)! } } : i))));
  const change = async ({ game }: Item, c: Change) => {
    try {
      const entry = await api<Entry>('PATCH', `/entries/${game.id}`, c);
      setData((d) => d.map((i) => (i.game.id === game.id ? { ...i, entry } : i)));
      if ('status' in c) { say(`${game.title}: ${STATUS[c.status]}`); refresh(); } else say(c.favorite ? `${game.title} ist jetzt ein Lieblingsspiel` : `${game.title} ist kein Lieblingsspiel mehr`);
    } catch (e) { say((e as Error).message); }
  };
  const feed = useLoad<FeedData>('/feed');
  // Erst zeigen, wenn auch der Feed da ist, sonst rutscht die Bibliothek nach unten weg.
  if (!feed.data && !feed.error) return <Loading />;
  return <><Feed {...feed} /><h1>Bibliothek</h1><ErrorNote text={error} retry={reload} />{data ? <GameList items={data} onChange={change} /> : !error && <Loading />}</>;
}
