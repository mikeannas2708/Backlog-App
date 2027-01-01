import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { STATUS, useLoad, type Item, type Status } from '../api';
import { Feed, type FeedData } from './Feed';
import { Empty, ErrorNote, GameTile, Loading, Stars } from '../ui';

const TABS: Status[] = ['backlog', 'playing', 'done', 'dropped'];
const EMPTY: Record<string, string> = {
  backlog: 'Dein Backlog ist leer', playing: 'Du spielst gerade nichts', done: 'Noch nichts durchgespielt', dropped: 'Nichts abgebrochen',
};
const SORT: Record<string, [string, (a: Item, b: Item) => number]> = {
  neu: ['Zuletzt hinzugefügt', (a, b) => b.entry.createdAt - a.entry.createdAt],
  titel: ['Titel', (a, b) => a.game.title.localeCompare(b.game.title, 'de')],
  bewertung: ['Beste Bewertung', (a, b) => (b.entry.rating ?? 0) - (a.entry.rating ?? 0)],
};

export function GameList({ items, tabs = TABS, base = true, from }: { items: Item[]; tabs?: Status[]; base?: boolean; from?: string }) {
  const [params, setParams] = useSearchParams();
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
      <select aria-label="Sortieren" value={sort} onChange={(e) => set('sort', e.target.value)}>{Object.entries(SORT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
    </div>}
    {shown.length ? <ul className="grid">{shown.map(({ game, entry }) => <GameTile key={game.id} game={game} from={from}>
      <div className="tile-meta">{entry.rating ? <Stars value={entry.rating} /> : <span className="muted">{game.platform ?? entry.tags[0] ?? ''}</span>}</div>
    </GameTile>)}</ul>
      : inTab.length ? <Empty title="Kein Treffer"><button onClick={() => setParams({ liste: tab }, { replace: true })}>Filter zurücksetzen</button></Empty>
        : <Empty title={base ? EMPTY[tab] : 'Diese Liste ist leer'}>{base && <Link className="button primary" to={`/hinzufuegen?liste=${tab}`}>Spiel hinzufügen</Link>}</Empty>}
  </>;
}

export function LibraryPage() {
  const { data, error, reload } = useLoad<Item[]>('/entries');
  const feed = useLoad<FeedData>('/feed');
  // Erst zeigen, wenn auch der Feed da ist, sonst rutscht die Bibliothek nach unten weg.
  if (!feed.data && !feed.error) return <Loading />;
  return <><Feed {...feed} /><h1>Bibliothek</h1><ErrorNote text={error} retry={reload} />{data ? <GameList items={data} /> : !error && <Loading />}</>;
}
