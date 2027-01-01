import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, STATUS, type Status } from '../api';
import { useApp } from '../main';
import { ErrorNote } from '../ui';

type Owned = { extId: string; title: string; thumb: string | null; gone: boolean; have: Status | null };
const LIST = 'https://store.steampowered.com/dynamicstore/userdata/';
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Liest nur die Nummern der eigenen Spiele heraus. Alles andere auf der Steam-Seite verlässt den Browser nicht. */
function ownedIds(text: string) {
  const list = text.match(/"?rgOwnedApps"?\s*:\s*\[([\d,\s]*)\]/)?.[1];
  return list == null ? null : [...new Set(list.match(/\d+/g) ?? [])];
}

export function ImportPage() {
  const { refresh, say } = useApp();
  const [games, setGames] = useState<Owned[] | null>(null); const [picked, setPicked] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('backlog'); const [q, setQ] = useState('');
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const read = async (text: string) => {
    if (!text.trim()) return;
    setError(null);
    const ids = ownedIds(text);
    if (!ids) return setError('Darin steckt keine Steam-Spieleliste. Kopiere auf der Steam-Seite wirklich den ganzen Text. In Firefox musst du vorher oben auf „Rohdaten“ klicken.');
    if (!ids.length) return setError('Steam hat eine leere Liste geschickt. Melde dich im selben Browser im Steam-Shop an und lade die Seite mit der Liste neu.');
    const found: Owned[] = []; let done = 0;
    setProgress('Steam-Spiele werden geladen');
    try {
      for (const part of chunks(ids, 1000)) {
        found.push(...await api<Owned[]>('POST', '/steam/library', { appids: part }));
        if (!alive.current) return;
        done += part.length; setProgress(`${done} von ${ids.length} Einträgen geprüft`);
      }
      found.sort((a, b) => a.title.localeCompare(b.title, 'de'));
      setGames(found); setPicked(new Set(found.filter((g) => !g.have).map((g) => g.extId)));
    } catch (e) { setError((e as Error).message); } finally { setProgress(null); }
  };

  const shown = useMemo(() => games?.filter((g) => g.title.toLowerCase().includes(q.trim().toLowerCase())) ?? [], [games, q]);
  const open = shown.filter((g) => !g.have);
  const mark = (ids: string[], on: boolean) => setPicked((p) => { const n = new Set(p); for (const id of ids) if (on) n.add(id); else n.delete(id); return n; });

  const run = async () => {
    const all = [...picked]; let added = 0; let done = 0;
    setError(null); setProgress(`0 von ${all.length} importiert`);
    try {
      for (const part of chunks(all, 200)) {
        added += (await api<{ added: number }>('POST', '/steam/import', { appids: part, status })).added;
        done += part.length;
        setGames((gs) => gs && gs.map((g) => (part.includes(g.extId) ? { ...g, have: g.have ?? status } : g))); mark(part, false);
        setProgress(`${done} von ${all.length} importiert`);
      }
      say(`${added} ${added === 1 ? 'Spiel' : 'Spiele'} importiert: ${STATUS[status]}`);
    } catch (e) { setError(`${(e as Error).message} ${added ? `${added} Spiele sind schon importiert, der Rest ist noch ausgewählt.` : ''}`); }
    finally { setProgress(null); refresh(); }
  };

  return <div className="narrow">
    <h1>Steam-Spiele importieren</h1>
    {!games ? <>
      <p>Steam zeigt die Liste deiner Spiele nur dir selbst. Deshalb holst du sie einmal kurz ab, ganz ohne API-Schlüssel.</p>
      <ol className="steps">
        <li><span>Öffne <a href={LIST} target="_blank" rel="noreferrer">deine Spieleliste bei Steam</a>. Du musst in diesem Browser im <a href="https://store.steampowered.com/login/" target="_blank" rel="noreferrer">Steam-Shop angemeldet</a> sein. Die Seite besteht nur aus Text und Zahlen, das ist richtig so.</span></li>
        <li><span>Kopiere alles: erst Strg + A, dann Strg + C. In Firefox klickst du vorher oben auf „Rohdaten“.</span></li>
        <li><label>Füge den Text hier mit Strg + V ein<textarea rows={4} value="" disabled={!!progress} spellCheck={false} placeholder={progress ?? 'Hier einfügen'} onChange={(e) => read(e.target.value)} /></label></li>
      </ol>
      <ErrorNote text={error} />
      {progress && <p role="status">{progress}</p>}
      <p className="muted">Die App liest daraus nur die Nummern deiner Spiele. Der übrige Text bleibt in deinem Browser.</p>
    </> : <>
      <p>{games.length} {games.length === 1 ? 'Spiel' : 'Spiele'} gefunden, {games.filter((g) => g.have).length} davon stehen schon in deiner Sammlung. Erweiterungen, Demos und Programme sind ausgelassen.</p>
      <div className="import-bar">
        <label className="inline">Liste<select value={status} disabled={!!progress} onChange={(e) => setStatus(e.target.value as Status)}>{(['backlog', 'playing', 'done', 'dropped'] as Status[]).map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}</select></label>
        <button className="primary" disabled={!picked.size || !!progress} onClick={run}>{progress ?? `${picked.size} ${picked.size === 1 ? 'Spiel' : 'Spiele'} importieren`}</button>
        <Link to="/">Zur Bibliothek</Link>
      </div>
      <ErrorNote text={error} />
      <div className="filters"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Titel suchen" aria-label="Titel suchen" />
        <button disabled={!!progress || !open.length} onClick={() => mark(open.map((g) => g.extId), true)}>Alle auswählen</button><button disabled={!!progress || !open.length} onClick={() => mark(open.map((g) => g.extId), false)}>Alle abwählen</button></div>
      {!shown.length && <p className="muted">Kein Spiel gefunden.</p>}
      <ul className="rows picks">{shown.map((g) => <li key={g.extId}><label>
        <input type="checkbox" checked={picked.has(g.extId)} disabled={!!g.have || !!progress} onChange={(e) => mark([g.extId], e.target.checked)} />
        <img src={g.thumb ?? undefined} alt="" loading="lazy" onError={(e) => e.currentTarget.removeAttribute('src')} className="thumb steam" /><span className="grow"><strong>{g.title}</strong>{g.have && <span className="muted">Schon in deiner Sammlung: {STATUS[g.have]}</span>}{g.gone && <span className="muted">Nicht mehr im Steam-Shop</span>}</span>
      </label></li>)}</ul>
    </>}
  </div>;
}
