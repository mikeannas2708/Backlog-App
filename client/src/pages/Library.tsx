import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Heart, LayoutGrid, List, Menu, SlidersHorizontal } from 'lucide-react';
import { api, perfect, STATUS, useLoad, useProgressSync, type Entry, type Item, type Status } from '../api';
import { Feed, type FeedData } from './Feed';
import { useApp } from '../main';
import { Cover, Empty, ErrorNote, GameTile, Medal, Loading, Sparkles, Stars } from '../ui';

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

const STARS: [string, string][] = [['5', '5 Sterne'], ['4', '4 und 4,5 Sterne'], ['3', '3 und 3,5 Sterne'], ['2', '2 und 2,5 Sterne'], ['1', '1 und 1,5 Sterne'], ['0', '0,5 Sterne'], ['ohne', 'Ohne Bewertung']];
const ACHIEVEMENTS: Record<string, [string, (e: Entry) => boolean]> = {
  alle: ['Komplett', (e) => perfect(e)],
  teil: ['Teilweise', (e) => !!e.achievements?.unlocked && !perfect(e)],
  keine: ['Noch keins', (e) => e.achievements?.unlocked === 0],
  ohne: ['Keine Daten', (e) => !e.achievements],
};
const FILTERS = ['sterne', 'erfolge', 'plattform', 'tag', 'herz'];
const platformOf = (i: Item) => i.game.platform ?? 'Keine Angabe';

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
  const [stars, got, platform, tag, heart] = FILTERS.map((k) => params.get(k) ?? ''); const active = FILTERS.filter((k) => params.get(k)).length;
  const [open, setOpen] = useState(active > 0); const q = params.get('q') ?? ''; const sort = SORT[params.get('sort') ?? ''] ? params.get('sort')! : 'neu';
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const reset = () => setParams((p) => { const n = new URLSearchParams(p); ['q', ...FILTERS].forEach((k) => n.delete(k)); return n; }, { replace: true });
  const inTab = useMemo(() => items.filter((i) => i.entry.status === tab), [items, tab]);
  // Ein gewählter Filter gilt auch beim Wechsel der Liste weiter und bleibt deshalb immer auswählbar.
  const choices = (all: string[], now: string) => [...new Set(now ? [...all, now] : all)].sort((a, b) => a.localeCompare(b, 'de')).map((x) => <option key={x}>{x}</option>);
  const shown = inTab.filter((i) => (!tag || i.entry.tags.includes(tag)) && (!platform || platformOf(i) === platform) && (!heart || i.entry.favorite) && (!ACHIEVEMENTS[got] || ACHIEVEMENTS[got][1](i.entry))
    && (!stars || (stars === 'ohne' ? !i.entry.rating : !!i.entry.rating && Math.floor(i.entry.rating) === Number(stars))) && i.game.title.toLowerCase().includes(q.toLowerCase())).sort(SORT[sort][1]);
  return <>
    <div className="toolbar">
    <div className="tabs">{tabs.map((t) => <button key={t} aria-pressed={t === tab} onClick={() => set('liste', t)}>
      {STATUS[t]}<span className="count">{items.filter((i) => i.entry.status === t).length}</span></button>)}</div>
    {inTab.length > 0 && <div className="filters">
      <input type="search" placeholder="In dieser Liste suchen" aria-label="In dieser Liste suchen" value={q} onChange={(e) => set('q', e.target.value)} />
      <button aria-expanded={open} aria-controls="filter" onClick={() => setOpen(!open)}><SlidersHorizontal size={18} />Filter{active > 0 && <span className="badge">{active}</span>}</button>
      <div className="views" role="group" aria-label="Ansicht">{([['kacheln', 'Kachelansicht', LayoutGrid], ['liste', 'Listenansicht', List]] as const).map(([k, l, Icon]) => <button key={k} className="icon" aria-label={l} title={l} aria-pressed={view === k} onClick={() => choose(k)}><Icon size={20} /></button>)}</div>
      <select aria-label="Sortieren" value={sort} onChange={(e) => set('sort', e.target.value)}>{Object.entries(SORT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
    </div>}
    {inTab.length > 0 && open && <div className="filter-box" id="filter">
      <label>Bewertung<select value={stars} onChange={(e) => set('sterne', e.target.value)}><option value="">Alle</option>{STARS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Achievements<select value={got} onChange={(e) => set('erfolge', e.target.value)}><option value="">Alle</option>{Object.entries(ACHIEVEMENTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Plattform<select value={platform} onChange={(e) => set('plattform', e.target.value)}><option value="">Alle</option>{choices(inTab.map(platformOf), platform)}</select></label>
      <label>Tag<select value={tag} onChange={(e) => set('tag', e.target.value)}><option value="">Alle</option>{choices(inTab.flatMap((i) => i.entry.tags), tag)}</select></label>
      <button className="fav" aria-pressed={!!heart} onClick={() => set('herz', heart ? '' : '1')}><Heart size={18} />Lieblingsspiele</button>
    </div>}
    </div>
    {inTab.length > 0 && (active > 0 || q) && <p className="filter-sum" role="status">{shown.length} von {inTab.length} {inTab.length === 1 ? 'Spiel' : 'Spielen'} <button className="link" onClick={reset}>Filter zurücksetzen</button></p>}
    {shown.length ? view === 'liste' ? <ul className="rows games">{shown.map((item) => { const { game, entry } = item; return <li key={game.id} className={perfect(entry) ? 'perfect' : ''}>
      <Link className="row-link" to={`/spiel/${game.id}${from ? `?von=${from}` : ''}`}><div className="mini"><Cover game={game} />{perfect(entry) && <Sparkles seed={game.id} small />}</div>
        <div className="grow"><strong>{game.title}</strong><span className="muted">{[game.platform, ...entry.tags.slice(0, 3)].filter(Boolean).join(', ')}</span>{entry.achievements && <span className="muted">{entry.achievements.unlocked} von {entry.achievements.total} Achievements</span>}</div></Link>
      {perfect(entry) && <Medal size={38} />}
      {entry.rating ? <Stars value={entry.rating} /> : null}{onChange ? picker(item) : entry.favorite && <HeartMark />}</li>; })}</ul>
      : <ul className="grid">{shown.map((item) => { const { game, entry } = item; return <GameTile key={game.id} game={game} from={from} perfect={perfect(entry)} overlay={entry.favorite && <HeartMark />}>
      <div className="tile-meta">{entry.rating ? <Stars value={entry.rating} /> : <span className="muted">{game.platform ?? entry.tags[0] ?? ''}</span>}</div>{onChange && <MoveMenu item={item} busy={moving.has(game.id)} change={(c) => change(item, c)} />}
    </GameTile>; })}</ul>
      : inTab.length ? <Empty title="Kein Treffer"><p>Zu deinen Filtern passt kein Spiel in dieser Liste.</p></Empty>
        : <Empty title={base ? EMPTY[tab] : 'Diese Liste ist leer'}>{base && <Link className="button primary" to={`/hinzufuegen?liste=${tab}`}>Spiel hinzufügen</Link>}</Empty>}
  </>;
}

export function LibraryPage() {
  const { data, error, reload, setData } = useLoad<Item[]>('/entries'); const { refresh, say } = useApp();
  useProgressSync(!!data, (renew) => setData((d) => d.map(renew)));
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
