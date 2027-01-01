import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, STATUS, useLoad, type SearchHit, type Status } from '../api';
import { useApp } from '../main';
import { Empty, ErrorNote, Loading, Tags } from '../ui';

type Source = 'steam' | 'ps' | 'switch' | 'ra' | 'manual';
const SOURCES: [Source, string][] = [['steam', 'Steam'], ['ps', 'PlayStation'], ['switch', 'Nintendo Switch'], ['ra', 'RetroAchievements'], ['manual', 'Selbst eintragen']];

export function AddPage() {
  const { me, refresh, say } = useApp();
  const [params] = useSearchParams(); const go = useNavigate();
  const start = params.get('liste') as Status;
  const [source, setSource] = useState<Source>('steam');
  const [status, setStatus] = useState<Status>(start && STATUS[start] ? start : 'backlog');
  const [q, setQ] = useState(''); const [term, setTerm] = useState(''); const [con, setCon] = useState('');
  const [busy, setBusy] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const consoles = useLoad<{ id: number; name: string }[]>(source === 'ra' && me.hasRaKey ? '/search/ra/consoles' : null);
  const path = source === 'steam' ? (term.length > 1 ? `/search/steam?q=${encodeURIComponent(term)}` : null)
    : source === 'ps' || source === 'switch' ? (term.length > 1 ? `/search/igdb?family=${source}&q=${encodeURIComponent(term)}` : null)
    : source === 'ra' && con ? `/search/ra?console=${con}&q=${encodeURIComponent(term)}` : null;
  const hits = useLoad<SearchHit[]>(path);

  const [chosen, setChosen] = useState<Record<string, number>>({});
  const add = async (body: object, key: string) => {
    setBusy(key); setError(null);
    try {
      const { gameId } = await api<{ gameId: number }>('POST', '/entries', { ...body, status });
      refresh(); say(`Hinzugefügt: ${STATUS[status]}`); go(`/spiel/${gameId}`);
    } catch (e) { setError((e as Error).message); setBusy(null); }
  };

  const platformOf = (h: SearchHit) => chosen[h.extId] ?? Number(h.extId.split('-')[1]);

  return <div className="narrow">
    <h1>Spiel hinzufügen</h1>
    <div className="tabs">{SOURCES.filter(([k]) => me.consoleSearch || (k !== 'ps' && k !== 'switch')).map(([k, l]) => <button key={k} aria-pressed={k === source} onClick={() => { setSource(k); setError(null); }}>{l}</button>)}</div>
    <label className="inline">Liste<select value={status} onChange={(e) => setStatus(e.target.value as Status)}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
    {source === 'steam' && <p className="news"><span>Du hast viele Spiele bei Steam?</span><Link to="/steam-import">Ganze Bibliothek importieren</Link></p>}
    <ErrorNote text={error} />
    {source === 'manual' ? <Manual busy={!!busy} add={(b) => add(b, 'manual')} />
      : source === 'ra' && !me.hasRaKey ? <Empty title="RetroAchievements verbinden"><p>Für Retro-Spiele braucht die App deinen kostenlosen API-Schlüssel von RetroAchievements.</p><Link className="button primary" to="/einstellungen">Schlüssel hinterlegen</Link></Empty>
        : <>
          <div className="filters">
            {source === 'ra' && <select aria-label="Konsole" value={con} onChange={(e) => setCon(e.target.value)}><option value="">Konsole wählen</option>{consoles.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
            <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Titel des Spiels" aria-label="Titel des Spiels" />
          </div>
          <ErrorNote text={consoles.error ?? hits.error} retry={consoles.error ? consoles.reload : hits.reload} />
          {path && !hits.data && !hits.error && <Loading what="Sucht" />}
          {hits.data?.length === 0 && path && <p className="muted">Nichts gefunden. Du kannst das Spiel auch <button className="link" onClick={() => setSource('manual')}>selbst eintragen</button>.</p>}
          <ul className="rows">{hits.data?.map((h) => <li key={h.extId}>
            {h.cover ? <img src={h.cover} alt="" className={`thumb ${h.source}`} loading="lazy" /> : <span className={`thumb ${h.source}`} />}<div className="grow"><strong>{h.title}</strong>{h.platforms && h.platforms.length > 1
              ? <select className="platform" aria-label={`Plattform für ${h.title}`} value={platformOf(h)} onChange={(e) => setChosen({ ...chosen, [h.extId]: Number(e.target.value) })}>{h.platforms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              : <span className="muted">{h.platform}</span>}</div>
            <button disabled={!!busy} onClick={() => add({ source: h.source, extId: h.platforms ? `${h.extId.split('-')[0]}-${platformOf(h)}` : h.extId }, h.extId)} aria-label={`${h.title} hinzufügen`}>{busy === h.extId ? 'Lädt …' : 'Hinzufügen'}</button>
          </li>)}</ul>
          {(source === 'ps' || source === 'switch') && <p className="hint"><span>Spieldaten und Cover stammen von <a href="https://www.igdb.com/" target="_blank" rel="noreferrer">IGDB</a>.</span></p>}
        </>}
  </div>;
}

function Manual({ busy, add }: { busy: boolean; add: (b: object) => void }) {
  const [tags, setTags] = useState<string[]>([]);
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); add({ source: 'manual', ...Object.fromEntries(new FormData(e.currentTarget)), tags }); };
  return <><form id="manual" className="stack" onSubmit={submit}>
    <label>Titel<input name="title" required maxLength={200} /></label>
    <label>Plattform<input name="platform" maxLength={60} placeholder="z. B. Nintendo Switch" /></label>
    <label>Link zum Cover-Bild<input name="cover" type="url" placeholder="https://" /></label>
    <label>Trailer auf YouTube<input name="trailerUrl" type="url" placeholder="https://www.youtube.com/watch?v=" /></label>
    <label>Kurzbeschreibung<textarea name="description" rows={4} maxLength={3000} /></label>
  </form>
  <div className="stack"><div><span className="label">Tags</span><Tags tags={tags} onChange={setTags} /></div><button form="manual" className="primary" disabled={busy}>Spiel hinzufügen</button></div></>;
}
