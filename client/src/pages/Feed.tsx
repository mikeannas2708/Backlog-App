import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import { ago, STATUS, type Game, type Person, type Status } from '../api';
import { Cover, ErrorNote, Section, Stars } from '../ui';

type Event = { id: number; user: Person; kind: 'added' | 'status' | 'rating' | 'import'; status: Status | null; count: number | null; rating: number | null; createdAt: number; game: Game | null };
export type FeedData = { friends: number; items: Event[] };

/** Satzteile vor und nach dem Spieltitel. */
const ADDED: Record<Status, [string, string]> = {
  backlog: ['hat', 'in den Backlog aufgenommen'], playing: ['spielt gerade', ''], done: ['hat', 'als durchgespielt eingetragen'], dropped: ['hat', 'als abgebrochen eingetragen'], wishlist: ['hat', 'auf die Wishlist gesetzt'],
};
const MOVED: Record<Status, [string, string]> = { ...ADDED, backlog: ['hat', 'in den Backlog verschoben'], playing: ['spielt jetzt', ''], done: ['hat', 'durchgespielt'], dropped: ['hat', 'abgebrochen'] };
const SHORT = 3;

export function Feed({ data, error, reload }: { data?: FeedData; error?: string; reload: () => void }) {
  const [all, setAll] = useState(false);
  if (!data) return error ? <ErrorNote text={error} retry={reload} /> : null;
  if (!data.friends) return null;
  return <Section className="feed" title="Neues von Freunden" icon={Users} aside={data.items.length > SHORT && <button className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Weniger anzeigen' : 'Mehr anzeigen'}</button>}>
    {data.items.length ? <ul>{data.items.slice(0, all ? undefined : SHORT).map((e) => {
      const [before, after] = e.kind === 'rating' ? ['hat', 'bewertet'] : (e.kind === 'added' ? ADDED : MOVED)[e.status ?? 'backlog'];
      return <li key={e.id}>
        {e.game && <Link to={`/spiel/${e.game.id}?von=${e.user.id}`} className="mini" tabIndex={-1} aria-hidden="true"><Cover game={e.game} /></Link>}
        <div className="grow"><p><Link to={`/freunde/${e.user.id}`}>{e.user.username}</Link> {e.game ? <>{before} <Link to={`/spiel/${e.game.id}?von=${e.user.id}`}>{e.game.title}</Link> {after}</>
          : <>hat {e.count === 1 ? 'ein Steam-Spiel' : `${e.count} Steam-Spiele`} importiert, Liste: <Link to={`/freunde/${e.user.id}?liste=${e.status}`}>{STATUS[e.status ?? 'backlog']}</Link></>}</p>
          {e.rating != null && <Stars value={e.rating} />}<small>{ago(e.createdAt)}</small></div>
      </li>;
    })}</ul> : <p className="muted">Hier erscheint, was deine Freunde eintragen und ändern.</p>}
  </Section>;
}
