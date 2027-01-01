import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, STATUS, useLoad, type SearchHit, type Status } from '../api';
import { useApp } from '../main';
import { Empty, ErrorNote, Loading, Tags } from '../ui';

let prepared = false;
/** Lädt im Hintergrund die Spielelisten von RetroAchievements, damit die Suche alle Konsolen kennt. */
async function prepare() {
  if (prepared) return; prepared = true;
  try {
    for (let i = 0; i < 30; i++) {
      if (!(await api<{ more: boolean }>('POST', '/search/prepare', {})).more) return;
      await new Promise((r) => { setTimeout(r, 500); });
    }
  } catch { prepared = false; }
}
const LAST = 'plattform';

export function AddPage() {
  const { me, refresh, say } = useApp();
  const [params] = useSearchParams(); const go = useNavigate();
  const start = params.get('liste') as Status;
  const [manual, setManual] = useState(false);
  const [status, setStatus] = useState<Status>(start && STATUS[start] ? start : 'backlog');
  const [q, setQ] = useState(''); const [term, setTerm] = useState('');
  const [busy, setBusy] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  useEffect(() => { if (me.hasRaKey) prepare(); }, [me.hasRaKey]);
  const found = useLoad<{ hits: SearchHit[]; missing: string[] }>(!manual && term.length > 1 ? `/search?q=${encodeURIComponent(term)}` : null);

  const add = async (body: object, key: string) => {
    setBusy(key); setError(null);
    try {
      const { gameId } = await api<{ gameId: number }>('POST', '/entries', { ...body, status });
      refresh(); say(`Hinzugefügt: ${STATUS[status]}`); go(`/spiel/${gameId}`);
    } catch (e) { setError((e as Error).message); setBusy(null); }
  };
  const keyOf = (h: SearchHit) => `${h.options[0].source}-${h.options[0].extId}`;
  // Vorgeschlagen wird die Plattform, die zuletzt gewählt wurde.
  const optionOf = (h: SearchHit) => h.options.find((o) => o.name === (chosen[keyOf(h)] ?? localStorage.getItem(LAST))) ?? h.options[0];
  const choose = (h: SearchHit, name: string) => { setChosen({ ...chosen, [keyOf(h)]: name }); localStorage.setItem(LAST, name); };
  const list = <label className="inline">Liste<select value={status} onChange={(e) => setStatus(e.target.value as Status)}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>;

  if (manual) return <div className="narrow"><h1>Selbst eintragen</h1><div className="actions"><button onClick={() => { setManual(false); setError(null); }}>Zurück zur Suche</button></div>{list}<ErrorNote text={error} /><Manual title={q.trim()} busy={!!busy} add={(b) => add(b, 'manual')} /></div>;
  const hits = found.data?.hits;
  return <div className="narrow">
    <h1>Spiel hinzufügen</h1>
    <div className="filters"><input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Titel des Spiels" aria-label="Titel des Spiels" />{list}</div>
    <ErrorNote text={error} /><ErrorNote text={found.error} retry={found.reload} />
    {term.length > 1 && !found.data && !found.error && <Loading what="Sucht" />}
    {!!found.data?.missing.length && <p className="muted">Gerade nicht erreichbar: {found.data.missing.join(', ')}. Die Liste ist deshalb nicht vollständig.</p>}
    {hits && term.length > 1 && !hits.length && <Empty title="Nichts gefunden"><p>Prüfe die Schreibweise oder trage das Spiel selbst ein.</p></Empty>}
    {term.length > 1 && <ul className="rows">{hits?.map((h) => { const key = keyOf(h); const o = optionOf(h); return <li key={key}>
      {h.cover ? <img src={h.cover} alt="" className="thumb hit" loading="lazy" /> : <span className="thumb hit" />}<div className="grow"><strong>{h.title}</strong>{h.year && <span className="muted"> {h.year}</span>}
        {h.options.length > 1 ? <select className="platform" aria-label={`Plattform für ${h.title}`} value={o.name} onChange={(e) => choose(h, e.target.value)}>{h.options.map((x) => <option key={x.extId}>{x.name}</option>)}</select>
          : <span className="muted one">{o.name}</span>}</div>
      <button disabled={!!busy} onClick={() => add({ source: o.source, extId: o.extId }, key)} aria-label={`${h.title} hinzufügen`}>{busy === key ? 'Lädt …' : 'Hinzufügen'}</button>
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
