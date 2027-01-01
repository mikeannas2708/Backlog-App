import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgePercent, ExternalLink, Plus, RefreshCw, Tag } from 'lucide-react';
import { api, offersOf, useLoad, type Item } from '../api';
import { useApp } from '../main';
import { Cover, Empty, ErrorNote, Loading, OfferList, PriceTag, Section } from '../ui';

type Data = { missing: string[]; checkedAt: number | null; items: Item[] };
export function WishlistPage() {
  const { data, error, reload, setData } = useLoad<Data>('/wishlist'); const { refresh, say } = useApp(); const [busy, setBusy] = useState(false);
  const check = async () => { setBusy(true); try { const d = await api<Data>('GET', '/wishlist?neu=1'); setData(() => d); refresh(); } catch (e) { say((e as Error).message); } finally { setBusy(false); } };
  const bought = async (i: Item) => { try { await api('PATCH', `/entries/${i.game.id}`, { status: 'backlog' }); say(`${i.game.title} steht jetzt im Backlog`); reload(); refresh(); } catch (e) { say((e as Error).message); } };
  if (!data) return <><h1>Wishlist</h1>{error ? <ErrorNote text={error} retry={reload} /> : <Loading what="Preise werden geprüft" />}</>;
  const cut = (i: Item) => Math.max(0, ...offersOf(i.game).map((o) => o.discount ?? 0));
  const deals = data.items.filter((i) => cut(i) > 0).sort((a, b) => cut(b) - cut(a));
  const rest = data.items.filter((i) => !deals.includes(i));
  const n = data.items.length;
  const row = (i: Item) => {
    const offers = offersOf(i.game); const best = offers[0];
    return <li key={i.game.id}>
      <Link to={`/spiel/${i.game.id}`} className="row-link"><div className="mini"><Cover game={i.game} /></div><div className="grow"><strong>{i.game.title}</strong>
        {best ? <span className="best"><PriceTag price={best} /><span className="muted">bei {best.shop}</span></span> : <span className="muted">{i.game.platform ?? 'Selbst eingetragen'}, kein Preis bekannt</span>}</div></Link>
      <div className="row-actions">{best && <a className="button" href={best.url} target="_blank" rel="noreferrer" aria-label={`${i.game.title} bei ${best.shop}`}>Zum Shop <ExternalLink size={14} /></a>}<button onClick={() => bought(i)}>Gekauft</button></div>
      {offers.length > 1 && <details><summary>{offers.length} Shops vergleichen</summary><OfferList game={i.game} /></details>}</li>;
  };
  return <div className="narrow">
    <div className="title-row"><h1>Wishlist</h1>{n > 0 && <div className="actions">{data.checkedAt && <button onClick={check} disabled={busy}><RefreshCw size={16} className={busy ? 'spin' : ''} />Preise prüfen</button>}<Link className="button primary" to="/hinzufuegen?liste=wishlist"><Plus size={18} />Spiel hinzufügen</Link></div>}</div>
    {n > 0 && <p><strong>{n === 1 ? '1 Spiel' : `${n} Spiele`} gewünscht</strong>{deals.length > 0 && `, ${deals.length} davon im Angebot`}</p>}
    {data.missing.length > 0 && <ErrorNote text={`Gerade nicht erreichbar: ${data.missing.join(', ')}. Du siehst dort die zuletzt bekannten Preise.`} />}
    {data.checkedAt ? <p className="muted">Preise vom {new Date(data.checkedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })} Uhr</p> : null}
    {n === 0 && <Empty title="Deine Wishlist ist leer"><p>Trag Spiele ein, die du noch kaufen möchtest. Angebote tauchen dann hier auf.</p><Link className="button primary" to="/hinzufuegen?liste=wishlist">Spiel hinzufügen</Link></Empty>}
    {deals.length > 0 && <Section className="deals" title="Gerade im Angebot" icon={BadgePercent} count={deals.length}><ul className="rows">{deals.map(row)}</ul></Section>}
    {rest.length > 0 && <Section title={deals.length > 0 ? 'Ohne Rabatt' : 'Gewünschte Spiele'} icon={Tag} count={rest.length}><ul className="rows">{rest.map(row)}</ul></Section>}
  </div>;
}
