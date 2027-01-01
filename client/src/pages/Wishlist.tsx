import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Plus, RefreshCw } from 'lucide-react';
import { api, useLoad, type Item } from '../api';
import { useApp } from '../main';
import { Cover, Empty, ErrorNote, Loading, PriceTag } from '../ui';

type Data = { fresh: boolean; checkedAt: number | null; items: Item[] };
export function WishlistPage() {
  const { data, error, reload, setData } = useLoad<Data>('/wishlist'); const { refresh, say } = useApp(); const [busy, setBusy] = useState(false);
  const check = async () => { setBusy(true); try { const d = await api<Data>('GET', '/wishlist?neu=1'); setData(() => d); refresh(); } catch (e) { say((e as Error).message); } finally { setBusy(false); } };
  const bought = async (i: Item) => { try { await api('PATCH', `/entries/${i.game.id}`, { status: 'backlog' }); say(`${i.game.title} steht jetzt im Backlog`); reload(); refresh(); } catch (e) { say((e as Error).message); } };
  if (!data) return <><h1>Wishlist</h1>{error ? <ErrorNote text={error} retry={reload} /> : <Loading what="Preise werden geprüft" />}</>;
  const deals = data.items.filter((i) => (i.game.price?.discount ?? 0) > 0).sort((a, b) => b.game.price!.discount - a.game.price!.discount);
  const rest = data.items.filter((i) => !deals.includes(i));
  const n = data.items.length;
  const row = (i: Item) => <li key={i.game.id}>
    <Link to={`/spiel/${i.game.id}`} className="row-link"><div className="mini"><Cover game={i.game} /></div><div className="grow"><strong>{i.game.title}</strong>{i.game.source === 'steam' ? <PriceTag price={i.game.price} /> : <span className="muted">{i.game.platform ?? 'Selbst eingetragen'}</span>}</div></Link>
    <div className="row-actions">{i.game.storeUrl && <a className="button" href={i.game.storeUrl} target="_blank" rel="noreferrer" aria-label={`${i.game.title} im Steam-Shop`}>Steam <ExternalLink size={14} /></a>}<button onClick={() => bought(i)}>Gekauft</button></div></li>;
  return <div className="narrow">
    <div className="title-row"><h1>Wishlist</h1>{n > 0 && <div className="actions">{data.checkedAt && <button onClick={check} disabled={busy}><RefreshCw size={16} className={busy ? 'spin' : ''} />Preise prüfen</button>}<Link className="button primary" to="/hinzufuegen?liste=wishlist"><Plus size={18} />Spiel hinzufügen</Link></div>}</div>
    {n > 0 && <p><strong>{n === 1 ? '1 Spiel' : `${n} Spiele`} gewünscht</strong>{deals.length > 0 && `, ${deals.length} davon im Angebot`}</p>}
    {!data.fresh && <ErrorNote text="Steam ist gerade nicht erreichbar. Du siehst die zuletzt bekannten Preise." />}
    {data.checkedAt ? <p className="muted">Steam-Preise vom {new Date(data.checkedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })} Uhr</p> : null}
    {n === 0 && <Empty title="Deine Wishlist ist leer"><p>Trag Spiele ein, die du noch kaufen möchtest. Steam-Angebote tauchen dann hier auf.</p><Link className="button primary" to="/hinzufuegen?liste=wishlist">Spiel hinzufügen</Link></Empty>}
    {deals.length > 0 && <section className="deals"><h2>Gerade im Angebot</h2><ul className="rows">{deals.map(row)}</ul></section>}
    {rest.length > 0 && <section>{deals.length > 0 && <h2>Ohne Rabatt</h2>}<ul className="rows">{rest.map(row)}</ul></section>}
  </div>;
}
