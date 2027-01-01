import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { api, STATUS, useLoad, type SearchHit, type Status } from '../api';
import { useApp } from '../main';
import { Empty, ErrorNote, Loading, Tags } from '../ui';

type Option = SearchHit['options'][number];
const LAST = 'plattform'; const LAST_LIST = 'liste';

export function AddPage() {
  const { me, refresh, say } = useApp();
  const [params, setParams] = useSearchParams();
  const start = (params.get('liste') ?? localStorage.getItem(LAST_LIST)) as Status;
  const [manual, setManual] = useState(false);
  const [list, setList] = useState<Status>(start && STATUS[start] ? start : 'backlog');
  const [q, setQ] = useState(params.get('q') ?? ''); const [term, setTerm] = useState(q.trim());
  const [busy, setBusy] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const found = useLoad<{ hits: SearchHit[]; missing: string[] }>(!manual && term.length > 1 ? `/search?q=${encodeURIComponent(term)}` : null);

  // Der Suchbegriff steht in der Adresse, damit er nach einem Blick auf die Spielseite noch da ist.
  useEffect(() => { setParams((p) => { if (term) p.set('q', term); else p.delete('q'); return p; }, { replace: true }); }, [term, setParams]);

  const chooseList = (s: Status) => { setList(s); localStorage.setItem(LAST_LIST, s); };
  const run = async (key: string, job: () => Promise<void>) => { setBusy(key); setError(null); try { await job(); refresh(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); } };
  const put = (o: Option, entry: Option['entry']) => found.setData((d) => ({ ...d, hits: d.hits.map((h) => ({ ...h, options: h.options.map((x) => (x.source === o.source && x.extId === o.extId ? { ...x, entry } : x)) })) }));
  const add = (o: Option, title: string, key: string) => run(key, async () => {
    const { gameId } = await api<{ gameId: number }>('POST', '/entries', { source: o.source, extId: o.extId, status: list });
    put(o, { gameId, status: list }); say(`${title} hinzugefügt: ${STATUS[list]}`);
  });
  const move = (o: Option, title: string, key: string, status: Status) => run(key, async () => {
    await api('PATCH', `/entries/${o.entry!.gameId}`, { status }); chooseList(status); put(o, { gameId: o.entry!.gameId, status }); say(`${title}: ${STATUS[status]}`);
  });
  const addManual = (b: object) => run('manual', async () => { await api('POST', '/entries', { ...b, status: list }); say(`${(b as { title: string }).title} hinzugefügt: ${STATUS[list]}`); setManual(false); setQ(''); });
  const keyOf = (h: SearchHit) => `${h.options[0].source}-${h.options[0].extId}`;
  // Vorgeschlagen wird die Plattform, die zuletzt gewählt wurde.
  const optionOf = (h: SearchHit) => h.options.find((o) => o.name === (chosen[keyOf(h)] ?? localStorage.getItem(LAST))) ?? h.options[0];
  const choose = (h: SearchHit, name: string) => { setChosen({ ...chosen, [keyOf(h)]: name }); localStorage.setItem(LAST, name); };
  const lists = Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>);
  const picker = <label className="inline">Hinzufügen zu<select value={list} onChange={(e) => chooseList(e.target.value as Status)}>{lists}</select></label>;

  if (manual) return <div className="narrow"><h1>Selbst eintragen</h1><div className="actions"><button onClick={() => { setManual(false); setError(null); }}>Zurück zur Suche</button></div>{picker}<ErrorNote text={error} /><Manual title={q.trim()} busy={!!busy} add={addManual} /></div>;
  const hits = found.data?.hits;
  return <div className="narrow">
    <h1>Spiel hinzufügen</h1>
    <div className="filters"><input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Titel des Spiels" aria-label="Titel des Spiels" />{picker}</div>
    <ErrorNote text={error} /><ErrorNote text={found.error} retry={found.reload} />
    {term.length > 1 && !found.data && !found.error && <Loading what="Sucht" />}
    {!!found.data?.missing.length && <p className="muted">Gerade nicht erreichbar: {found.data.missing.join(', ')}. Die Liste ist deshalb nicht vollständig.</p>}
    {hits && term.length > 1 && !hits.length && <Empty title="Nichts gefunden"><p>Prüfe die Schreibweise oder trage das Spiel selbst ein.</p></Empty>}
    {term.length > 1 && <ul className="rows">{hits?.map((h) => { const key = keyOf(h); const o = optionOf(h); return <li key={key}>
      {h.cover ? <img src={h.cover} alt="" className="thumb hit" loading="lazy" /> : <span className="thumb hit" />}<div className="grow"><strong>{o.entry ? <Link to={`/spiel/${o.entry.gameId}`}>{h.title}</Link> : h.title}</strong>{h.year && <span className="muted"> {h.year}</span>}
        {h.options.length > 1 ? <select className="platform" aria-label={`Plattform für ${h.title}`} value={o.name} onChange={(e) => choose(h, e.target.value)}>{h.options.map((x) => <option key={x.extId}>{x.name}</option>)}</select>
          : <span className="muted one">{o.name}</span>}</div>
      {o.entry ? <label className="in-list"><Check size={18} aria-hidden="true" /><select aria-label={`Liste für ${h.title}`} disabled={!!busy} value={o.entry.status} onChange={(e) => move(o, h.title, key, e.target.value as Status)}>{lists}</select></label>
        : <button disabled={!!busy} onClick={() => add(o, h.title, key)} aria-label={`${h.title} zu ${STATUS[list]} hinzufügen`}>{busy === key ? 'Lädt …' : 'Hinzufügen'}</button>}
    </li>; })}</ul>}
    <div className="actions"><button onClick={() => setManual(true)}>Selbst eintragen</button><Link className="button" to="/steam-import">Steam-Bibliothek importieren</Link></div>
    {!me.hasRaKey && <p className="muted">Für Achievements bei Retro-Spielen <Link to="/einstellungen">verbinde RetroAchievements</Link>.</p>}
    <p className="muted">Gesucht wird bei Steam, RetroAchievements und <a href="https://www.igdb.com/" target="_blank" rel="noreferrer">IGDB</a>.</p>
  </div>;
}

function Manual({ title, busy, add }: { title: string; busy: boolean; add: (b: object) => void }) {
  const [tags, setTags] = useState<string[]>([]);
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); add({ source: 'manual', ...Object.fromEntries(new FormData(e.currentTarget)), tags }); };
  return <><form id="manual" className="stack" onSubmit={submit}>
    <label>Titel<input name="title" required maxLength={200} defaultValue={title} /></label>
    <label>Plattform<input name="platform" maxLength={60} placeholder="z. B. Nintendo Switch" /></label>
    <label>Link zum Cover-Bild<input name="cover" type="url" placeholder="https://" /></label>
    <label>Trailer auf YouTube<input name="trailerUrl" type="url" placeholder="https://www.youtube.com/watch?v=" /></label>
    <label>Kurzbeschreibung<textarea name="description" rows={4} maxLength={3000} /></label>
  </form>
  <div className="stack"><div><span className="label">Tags</span><Tags tags={tags} onChange={setTags} /></div><button form="manual" className="primary" disabled={busy}>Spiel hinzufügen</button></div></>;
}
