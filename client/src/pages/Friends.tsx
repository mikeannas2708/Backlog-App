import { useState, type FormEvent } from 'react';
import { Heart } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, STATUS, useLoad, type Game, type Item, type Me, type Person, type Status } from '../api';
import { useApp } from '../main';
import { Cover, Dialog, Empty, ErrorNote, GameTile, Loading, Stars } from '../ui';
import { GameList } from './Library';

type Rec = { id: number; from: string; message: string; game: Game; owned: boolean };
type Data = { friends: (Person & { done: number | null; backlog: number | null })[]; incoming: Person[]; outgoing: Person[] };

export function FriendsPage() {
  const { me, refresh, say } = useApp();
  const people = useLoad<Data>('/friends'); const recs = useLoad<Rec[]>('/recommendations');
  const [error, setError] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>, done?: string) => { setError(null); try { await fn(); if (done) say(done); people.reload(); recs.reload(); refresh(); return true; } catch (e) { setError((e as Error).message); return false; } };
  const invite = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = e.currentTarget;
    if (await act(() => api('POST', '/friends', { username: new FormData(f).get('username') }), 'Anfrage verschickt')) f.reset();
  };
  const share = (k: keyof Me['share'], v: boolean) => act(() => api('PATCH', '/me', { share: { [k]: v } }));
  const d = people.data;
  return <div className="narrow">
    <h1>Freunde</h1><ErrorNote text={error ?? people.error ?? recs.error} />
    {!!recs.data?.length && <section><h2>Für dich empfohlen</h2><ul className="recs">{recs.data.map((r) => <li key={r.id}>
      <Link to={`/spiel/${r.game.id}`} className="mini tall"><Cover game={r.game} /></Link>
      <div className="grow"><strong><Link to={`/spiel/${r.game.id}`}>{r.game.title}</Link></strong><span className="muted">Empfohlen von {r.from}</span>{r.message && <blockquote>{r.message}</blockquote>}
        <div className="actions">{r.owned ? <span className="muted">Steht schon in deiner Sammlung.</span> : <><button className="primary" onClick={() => act(() => api('POST', `/recommendations/${r.id}`, { addTo: 'backlog' }), 'Steht jetzt im Backlog')}>In den Backlog</button><button onClick={() => act(() => api('POST', `/recommendations/${r.id}`, { addTo: 'wishlist' }), 'Steht jetzt auf der Wishlist')}>Auf die Wishlist</button></>}
          <button className="link" onClick={() => act(() => api('POST', `/recommendations/${r.id}`, {}))}>Ausblenden</button></div></div></li>)}</ul></section>}
    {!!d?.incoming.length && <section><h2>Anfragen an dich</h2><ul className="rows">{d.incoming.map((p) => <li key={p.id}><strong className="grow">{p.username}</strong><button className="primary" onClick={() => act(() => api('POST', `/friends/${p.id}/accept`, {}), `Du bist jetzt mit ${p.username} befreundet`)}>Annehmen</button><button onClick={() => act(() => api('DELETE', `/friends/${p.id}`))}>Ablehnen</button></li>)}</ul></section>}
    <section><h2>Deine Freunde</h2>
      {!d ? !people.error && <Loading /> : d.friends.length ? <ul className="rows">{d.friends.map((f) => <li key={f.id}><Link className="row-link" to={`/freunde/${f.id}`}><div className="grow"><strong>{f.username}</strong><span className="muted">{[f.done != null && `${f.done} durchgespielt`, f.backlog != null && `${f.backlog} im Backlog`].filter(Boolean).join(', ') || 'Teilt gerade keine Spieleliste'}</span></div></Link><Link className="button" to={`/freunde/${f.id}`}>Listen ansehen</Link></li>)}</ul> : <p className="muted">Noch niemand. Dein eigener Nutzername ist <strong>{me.username}</strong>.</p>}
      <form className="filters" onSubmit={invite}><input name="username" required maxLength={24} placeholder="Nutzername" aria-label="Nutzername" autoComplete="off" /><button>Anfrage senden</button></form>
      {me.inviteCode && <div className="stack"><label>Link für Freunde ohne Konto<input readOnly value={`${location.origin}${location.pathname}#/registrieren?code=${encodeURIComponent(me.inviteCode)}`} onFocus={(e) => e.target.select()} /></label><div><button onClick={(e) => { const i = e.currentTarget.closest('.stack')!.querySelector('input')!; i.select(); navigator.clipboard?.writeText(i.value).then(() => say('Link kopiert'), () => say('Kopiere den markierten Link von Hand')); }}>Einladungslink kopieren</button></div></div>}
      {!!d?.outgoing.length && <ul className="rows">{d.outgoing.map((p) => <li key={p.id}><span className="grow muted">Anfrage an {p.username} ist offen</span><button className="link" onClick={() => act(() => api('DELETE', `/friends/${p.id}`))}>Zurückziehen</button></li>)}</ul>}
    </section>
    <section><h2>Was deine Freunde sehen</h2><div className="checks">{([['backlog', 'Backlog und aktuelle Spiele'], ['done', 'Durchgespielte und abgebrochene Spiele mit Bewertung'], ['wishlist', 'Wishlist']] as const).map(([k, l]) =>
      <label key={k}><input type="checkbox" checked={me.share[k]} onChange={(e) => share(k, e.target.checked)} />{l}</label>)}</div><p className="muted">Bei Spielen aus diesen Listen sehen sie auch deinen Achievement-Fortschritt. Deine Lieblingsspiele daraus stehen auf deinem Profil ganz oben. Notizen bleiben immer privat.</p></section>
  </div>;
}

export function FriendPage() {
  const { id } = useParams(); const go = useNavigate(); const { refresh, say } = useApp(); const [ask, setAsk] = useState(false);
  const { data, error, reload } = useLoad<{ username: string; share: Me['share']; items: Item[] }>(`/friends/${id}/entries`);
  if (!data) return error ? <ErrorNote text={error} retry={reload} /> : <Loading />;
  const tabs: Status[] = [...(data.share.done ? ['done'] as const : []), ...(data.share.backlog ? ['playing', 'backlog'] as const : []), ...(data.share.wishlist ? ['wishlist'] as const : []), ...(data.share.done ? ['dropped'] as const : [])];
  const favorites = data.items.filter((i) => i.entry.favorite && i.entry.status !== 'wishlist').sort((a, b) => (b.entry.rating ?? 0) - (a.entry.rating ?? 0) || a.game.title.localeCompare(b.game.title, 'de'));
  const end = async () => { try { await api('DELETE', `/friends/${id}`); refresh(); go('/freunde'); } catch (e) { setAsk(false); say((e as Error).message); } };
  return <><div className="title-row"><h1>{data.username}</h1><button className="danger" onClick={() => setAsk(true)}>Freundschaft beenden</button></div>
    {favorites.length > 0 && <section className="favorites"><h2><Heart size={20} />Lieblingsspiele</h2><ul>{favorites.map(({ game, entry }) => <GameTile key={game.id} game={game} from={id}>
      <div className="tile-meta">{entry.rating ? <Stars value={entry.rating} /> : <span className="muted">{STATUS[entry.status]}</span>}</div></GameTile>)}</ul></section>}
    {tabs.length ? <GameList items={data.items} tabs={tabs} base={false} from={id} /> : <Empty title="Hier wird gerade nichts geteilt" />}
    {ask && <Dialog title="Freundschaft beenden?" onClose={() => setAsk(false)}><p>Ihr seht danach die Listen des anderen nicht mehr.</p><div className="actions"><button className="danger solid" onClick={end}>Beenden</button><button onClick={() => setAsk(false)}>Abbrechen</button></div></Dialog>}</>;
}
