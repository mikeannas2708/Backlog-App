import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronDown, ExternalLink, Heart, Send, TriangleAlert, X } from 'lucide-react';
import { api, day, decimal, perfect, STATUS, useLoad, type Achievement, type Entry, type Game, type Guide, type Person, type Status, type Version } from '../api';
import { useApp } from '../main';
import { Cover, Dialog, ErrorNote, Loading, Medal, OfferList, StarInput, Stars, Tags } from '../ui';

type Detail = { game: Game; entry: Entry | null; guides: Guide[]; friends: (Person & { status: Status; rating: number | null })[] };

export function GamePage() {
  const { id } = useParams(); const go = useNavigate(); const { refresh, say } = useApp();
  const { data, error, reload, setData } = useLoad<Detail>(`/games/${id}`);
  const [dialog, setDialog] = useState<'recommend' | 'edit' | 'remove' | 'platform' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (!data) return error ? <ErrorNote text={error} retry={reload} /> : <Loading />;
  const { game, entry, guides, friends } = data;

  const patch = async (b: Partial<Entry>) => {
    setProblem(null);
    try { const e = await api<Entry>('PATCH', `/entries/${game.id}`, b); setData((d) => ({ ...d, entry: e })); if (b.status) refresh(); return true; }
    catch (e) { setProblem((e as Error).message); return false; }
  };
  const add = async (status: Status) => { try { await api('POST', '/entries', { gameId: game.id, status }); await reload(); refresh(); } catch (e) { setProblem((e as Error).message); } };
  const moved = (gameId: number) => { setDialog(null); refresh(); say('Plattform geändert'); go(`/spiel/${gameId}`, { replace: true }); };
  const remove = async () => { try { await api('DELETE', `/entries/${game.id}`); refresh(); say(`${game.title} entfernt`); go('/'); } catch (e) { setDialog(null); setProblem((e as Error).message); } };
  const facts = [game.platform, game.developer, game.released].filter(Boolean);
  const text = entry?.description ?? game.description;

  return <article className="game">
    <div className="game-side"><div className={`tile-cover ${perfect(entry) ? 'perfect' : ''}`}><Cover game={game} eager />{perfect(entry) && <Medal size={64} />}</div>
      {(game.source === 'steam' || game.offers.length > 0) && <div className="store"><h2>Preise</h2><OfferList game={game} />{!game.price && game.storeUrl && <a href={game.storeUrl} target="_blank" rel="noreferrer">Im Steam-Shop ansehen <ExternalLink size={14} /></a>}</div>}
    </div>
    <div className="game-main">
      <h1>{game.title}</h1>
      {facts.length > 0 && <p className="muted facts">{facts.join(', ')}</p>}
      <ErrorNote text={problem} />
      {entry ? <div className="panel">
        <label className="inline">Liste<select value={entry.status} onChange={(e) => patch({ status: e.target.value as Status })}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <span className="inline"><span>Plattform</span><button className="choice" aria-label={`Plattform ändern, jetzt ${game.platform ?? 'keine'}`} onClick={() => setDialog(game.source === 'manual' ? 'edit' : 'platform')}>{game.platform ?? 'Keine Angabe'}<ChevronDown size={16} /></button></span>
        {entry.status !== 'wishlist' && <StarInput value={entry.rating} onChange={(rating) => patch({ rating })} />}
        {entry.status !== 'wishlist' && <button className="fav" aria-pressed={entry.favorite} onClick={() => patch({ favorite: !entry.favorite })}><Heart size={18} />Lieblingsspiel</button>}
        {entry.finishedAt && <span className="muted">Durchgespielt am {day(entry.finishedAt)}</span>}
      </div> : <div className="panel"><button className="primary" onClick={() => add('backlog')}>In den Backlog</button><button onClick={() => add('wishlist')}>Auf die Wishlist</button><button onClick={() => add('done')}>Durchgespielt</button></div>}
      {text ? <p className="desc">{text}{!entry?.description && game.descriptionSource === 'Wikipedia' && <small className="muted"> Quelle: Wikipedia (CC BY-SA)</small>}</p>
        : <p className="muted">Noch keine Beschreibung.</p>}
      <Tags tags={entry?.tags ?? game.genres} onChange={entry ? (tags) => patch({ tags }) : undefined} />
      <div className="actions">
        <button onClick={() => setDialog('recommend')}><Send size={16} />Empfehlen</button>
        {entry && <button onClick={() => setDialog('edit')}>Bearbeiten</button>}
        {entry && <button className="danger" onClick={() => setDialog('remove')}>Entfernen</button>}
      </div>
      {friends.length > 0 && <ul className="friend-notes">{friends.map((f) => <li key={f.id}><Link to={`/freunde/${f.id}`}>{f.username}</Link> <span className="muted">{STATUS[f.status]}</span>{f.rating && <Stars value={f.rating} />}</li>)}</ul>}
    </div>

    <section className="wide"><h2>Trailer</h2><Trailer game={game} entry={entry} edit={entry ? () => setDialog('edit') : undefined} /></section>
    <Guides guides={guides} entry={entry} patch={patch} />
    {game.source !== 'manual' && <Achievements game={game} onOwn={(achievements) => setData((d) => (d.entry ? { ...d, entry: { ...d.entry, achievements } } : d))} friends={friends.filter((f) => f.status !== 'wishlist')} />}
    {entry && <Notes key={entry.id} value={entry.notes} save={(notes) => patch({ notes })} />}

    {dialog === 'recommend' && <Recommend game={game} close={() => setDialog(null)} />}
    {dialog === 'edit' && entry && <Edit game={game} entry={entry} close={() => setDialog(null)} saved={() => { setDialog(null); reload(); }} />}
    {dialog === 'platform' && <Platforms game={game} close={() => setDialog(null)} moved={moved} />}
    {dialog === 'remove' && <Dialog title={`${game.title} entfernen?`} onClose={() => setDialog(null)}><p>Bewertung, Tags und Notizen zu diesem Spiel werden gelöscht.</p><div className="actions"><button className="danger solid" onClick={remove}>Entfernen</button><button onClick={() => setDialog(null)}>Behalten</button></div></Dialog>}
  </article>;
}

/** Wechselt den Eintrag zu einer anderen Fassung desselben Spiels. */
function Platforms({ game, close, moved }: { game: Game; close: () => void; moved: (gameId: number) => void }) {
  const { data, error, reload } = useLoad<{ options: Version[]; missing: string[] }>(`/games/${game.id}/versions`);
  const [busy, setBusy] = useState<string | null>(null); const [problem, setProblem] = useState<string | null>(null);
  const pick = async (o: Version) => {
    setBusy(o.source + o.extId); setProblem(null);
    try { moved((await api<{ gameId: number }>('PUT', `/entries/${game.id}/platform`, { source: o.source, extId: o.extId })).gameId); }
    catch (e) { setProblem((e as Error).message); setBusy(null); }
  };
  return <Dialog title="Plattform ändern" onClose={close}><div className="stack">
    <p>Jetzt: <strong>{game.platform}</strong></p>
    {data ? <>
      {data.options.length > 0 ? <><div className="versions">{data.options.map((o) => <button key={o.source + o.extId} disabled={!!busy || !!o.entry} onClick={() => pick(o)}>{o.name}{busy === o.source + o.extId ? <span className="muted">Lädt …</span> : o.entry && <span className="muted">Schon in deiner Sammlung</span>}</button>)}</div>
        <p className="muted">Liste, Bewertung, Tags und Notizen bleiben erhalten. Achievements und Preise richten sich nach der neuen Plattform.</p></>
        : <p>Zu diesem Spiel wurde keine andere Fassung gefunden.</p>}
      {data.missing.length > 0 && <ErrorNote text={`Gerade nicht erreichbar: ${data.missing.join(', ')}.`} retry={reload} />}
    </> : error ? <ErrorNote text={error} retry={reload} /> : <Loading what="Fassungen werden gesucht" />}
    <ErrorNote text={problem} /></div></Dialog>;
}

function Trailer({ game, entry, edit }: { game: Game; entry: Entry | null; edit?: () => void }) {
  const video = useRef<HTMLVideoElement>(null); const [failed, setFailed] = useState(false);
  const own = entry?.trailerId ?? game.trailer?.youtube; const t = own ? null : game.trailer;
  const src = t?.hls ?? t?.mp4;
  const search = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${game.title} Trailer`)}`;
  useEffect(() => {
    setFailed(false);
    const v = video.current; if (!v || !src) return;
    if (!t?.hls) { v.src = src; return; }
    let stop = false; let hls: { destroy(): void } | undefined;
    import('hls.js').then(({ default: Hls }) => {
      if (stop) return;
      if (!Hls.isSupported()) { if (v.canPlayType('application/vnd.apple.mpegurl')) v.src = src; else setFailed(true); return; }
      // Erst beim Abspielen laden, damit die Seite schnell bleibt.
      const h = new Hls({ autoStartLoad: false, capLevelToPlayerSize: true }); hls = h;
      h.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) setFailed(true); });
      h.loadSource(src); h.attachMedia(v);
      v.addEventListener('play', () => h.startLoad(), { once: true });
    }, () => setFailed(true));
    return () => { stop = true; hls?.destroy(); };
  }, [src, t?.hls]);
  if (own) return <iframe className="trailer" src={`https://www.youtube-nocookie.com/embed/${own}`} title={`Trailer zu ${game.title}`} allow="fullscreen; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen loading="lazy" />;
  if (src && !failed) return <video ref={video} className="trailer" controls preload="none" playsInline poster={t?.poster} onError={() => setFailed(true)} aria-label={`Trailer zu ${game.title}`} />;
  return <div className="trailer-none"><p>{failed ? 'Der Steam-Trailer lässt sich gerade nicht abspielen.' : 'Zu diesem Spiel ist noch kein Trailer hinterlegt.'}</p>
    <div className="actions"><a className="button" href={search} target="_blank" rel="noreferrer">Auf YouTube suchen <ExternalLink size={14} /></a>{edit && <button onClick={edit}>YouTube-Link einfügen</button>}</div></div>;
}

function Guides({ guides, entry, patch }: { guides: Guide[]; entry: Entry | null; patch: (b: Partial<Entry>) => Promise<boolean> }) {
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f)) as unknown as Guide;
    if (await patch({ guides: [...entry!.guides, d] })) f.reset();
  };
  return <section className="wide"><h2>Guides</h2>
    <ul className="guides">
      {entry?.guides.map((g, i) => <li key={g.url + i}><a href={g.url} target="_blank" rel="noreferrer"><strong>{g.title}</strong><span>Dein Link, {new URL(g.url).hostname}</span></a>
        <button className="icon" aria-label={`${g.title} entfernen`} onClick={() => patch({ guides: entry.guides.filter((_, j) => j !== i) })}><X size={16} /></button></li>)}
      {guides.map((g) => <li key={g.url} className={g.missable ? 'miss' : ''}><a href={g.url} target="_blank" rel="noreferrer"><strong>{g.missable && <TriangleAlert size={15} />}{g.title}</strong><span>{g.site}</span></a></li>)}
    </ul>
    {entry && <details><summary>Eigenen Guide verlinken</summary><form className="filters" onSubmit={add}><input name="url" type="url" required placeholder="https://" aria-label="Link zum Guide" /><input name="title" placeholder="Titel (optional)" aria-label="Titel" maxLength={120} /><button>Speichern</button></form></details>}
  </section>;
}

type AchData = { state: 'ok' | 'none' | 'needs_ra_key' | 'unavailable'; progress?: 'ok' | 'not_connected' | 'private' | 'failed'; message?: string; items: Achievement[] };
const isMiss = (a: Achievement) => a.missable.official || a.missable.mine || a.missable.friends.length > 0;
function Achievements({ game, friends, onOwn }: { game: Game; friends: Person[]; onOwn: (p: { unlocked: number; total: number }) => void }) {
  const [params, setParams] = useSearchParams();
  const friend = friends.find((f) => String(f.id) === params.get('von'));
  const show = (id?: number) => { grab(); setParams(id ? { von: String(id) } : {}, { replace: true }); };
  const key = friend?.id ?? 0;
  const { data: fresh, error, reload, setData } = useLoad<AchData>(`/games/${game.id}/achievements${friend ? `?von=${friend.id}` : ''}`);
  // Beim Wechseln bleibt die bisherige Liste stehen, bis die neue da ist. Sonst würde die Seite kurz und nach oben springen.
  const seen = useRef(new Map<number, { key: number; who?: Person; data: AchData }>()); const last = useRef(0);
  if (fresh) seen.current.set(key, { key, who: friend, data: fresh });
  useEffect(() => { if (fresh?.progress === 'ok' && !key && fresh.items.length) onOwn({ unlocked: fresh.items.filter((a) => a.unlocked).length, total: fresh.items.length }); }, [fresh, key]);
  const view = seen.current.get(key) ?? (error ? undefined : seen.current.get(last.current));
  const waiting = !!view && view.key !== key;
  useEffect(() => { if (!waiting && view) last.current = view.key; });

  // Auch wenn darüber eine Zeile dazukommt, soll dasselbe Achievement an derselben Stelle bleiben.
  const head = useRef<HTMLDivElement>(null); const list = useRef<HTMLUListElement>(null); const anchor = useRef<{ id: string; index: number; top: number } | null>(null);
  const grab = () => {
    const edge = head.current?.getBoundingClientRect().bottom ?? 0; const rows = [...list.current?.children ?? []] as HTMLElement[];
    const index = rows.findIndex((li) => li.getBoundingClientRect().bottom > edge);
    anchor.current = index >= 0 && rows[0].getBoundingClientRect().top < edge ? { id: rows[index].dataset.id!, index, top: rows[index].getBoundingClientRect().top } : null;
  };
  useEffect(() => { if (!waiting) return; addEventListener('scroll', grab, { passive: true }); return () => removeEventListener('scroll', grab); }, [waiting]);
  useLayoutEffect(() => {
    const a = anchor.current; const row = a && list.current?.children[a.index] as HTMLElement | undefined;
    if (a && !waiting) { if (row?.dataset.id === a.id) scrollBy({ top: row.getBoundingClientRect().top - a.top, behavior: 'instant' }); anchor.current = null; }
  }, [view?.key, waiting]);
  const { say } = useApp();
  const [picked, setFilter] = useState<'all' | 'open' | 'miss'>('all'); const [reveal, setReveal] = useState<Set<string>>(new Set());
  const toggle = async (a: Achievement) => {
    const on = !a.missable.mine;
    const apply = (v: boolean) => setData((d) => ({ ...d, items: d.items.map((x) => (x.id === a.id ? { ...x, missable: { ...x.missable, mine: v } } : x)) }));
    apply(on);
    try { await api('PUT', `/games/${game.id}/missable`, { achievementId: a.id, on }); } catch (e) { apply(!on); say((e as Error).message); }
  };
  const body = () => {
    if (!view) return error ? <ErrorNote text={error} retry={reload} /> : <Loading what="Achievements werden geladen" />;
    const { data, who } = view;
    if (data.state === 'needs_ra_key') return <p>Hinterlege deinen <Link to="/einstellungen">RetroAchievements-Schlüssel</Link>, um die Achievements zu sehen.</p>;
    if (data.state === 'unavailable') return <ErrorNote text={data.message ?? 'Achievements sind gerade nicht abrufbar.'} retry={reload} />;
    if (data.state === 'none') return <p className="muted">Dieses Spiel hat keine Achievements.</p>;
    const filter = picked === 'open' && data.progress !== 'ok' ? 'all' : picked;
    const got = data.items.filter((a) => a.unlocked).length; const miss = data.items.filter(isMiss);
    const shown = data.items.filter((a) => (filter === 'miss' ? isMiss(a) : filter === 'open' ? !a.unlocked : true))
      .sort((a, b) => Number(isMiss(b) && !b.unlocked) - Number(isMiss(a) && !a.unlocked));
    return <>
      {data.progress === 'ok' ? got === data.items.length && <p className="perfect-note"><Medal size={52} /><span><strong>Alle {got} Achievements freigeschaltet</strong>{who ? `${who.username} hat dieses Spiel komplett gemeistert.` : 'Du hast dieses Spiel komplett gemeistert.'}</span></p>
        : who ? <p className="muted">{data.progress === 'failed' ? <>Der Fortschritt von {who.username} ist gerade nicht abrufbar. <button className="link" onClick={reload}>Noch einmal versuchen</button></>
          : data.progress === 'private' ? `Steam zeigt für ${who.username} keinen Fortschritt. Entweder fehlt das Spiel in der Steam-Bibliothek, oder die Spieldetails sind privat.`
            : `${who.username} hat ${game.source === 'steam' ? 'Steam' : 'RetroAchievements'} noch nicht mit der App verbunden.`}</p>
        : <p className="muted">{data.progress === 'failed' ? <>Dein Fortschritt ist gerade nicht abrufbar. {data.message} {game.source === 'ra' && <><Link to="/einstellungen">Zum Konto</Link> oder </>}<button className="link" onClick={reload}>noch einmal versuchen</button></>
          : data.progress === 'private' ? <>Steam zeigt für dieses Spiel keinen Fortschritt. Entweder ist es nicht in deiner Steam-Bibliothek, oder deine Spieldetails sind privat. Das änderst du in deinen <a href="https://steamcommunity.com/my/edit/settings" target="_blank" rel="noreferrer">Steam-Datenschutzeinstellungen</a>.</>
          : game.source === 'steam' ? <><Link to="/einstellungen">Verbinde dein Steam-Konto</Link>, um deinen Fortschritt zu sehen.</>
            : <>Trage deinen Nutzernamen im <Link to="/einstellungen">Konto</Link> ein, um deinen Fortschritt zu sehen.</>}</p>}
      {game.source === 'steam' && miss.length === 0 && <p className="hint"><TriangleAlert size={16} />Steam verrät nicht, welche Achievements verpassbar sind. Markiere sie hier selbst, deine Freunde sehen die Markierung auch.</p>}
      <div className="tabs small"><button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Alle<span className="count">{data.items.length}</span></button>
        {data.progress === 'ok' && <button aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>Offen<span className="count">{data.items.length - got}</span></button>}
        <button aria-pressed={filter === 'miss'} onClick={() => setFilter('miss')}>Verpassbar<span className="count">{miss.length}</span></button></div>
      <ul className="achs" ref={list}>{shown.map((a) => {
        const secret = a.hidden && (!a.unlocked || !!who) && !reveal.has(a.id); const m = a.missable;
        return <li key={a.id} data-id={a.id} className={`${isMiss(a) ? 'miss' : ''} ${a.unlocked === false ? 'locked' : ''}`}>
          {a.icon ? <img src={a.icon} alt="" width="48" height="48" loading="lazy" /> : <span className="ach-blank" />}
          <div className="grow"><strong>{a.title}</strong>
            {secret ? <button className="link" onClick={() => setReveal(new Set(reveal).add(a.id))}>Versteckt, Beschreibung anzeigen</button> : <span className="ach-desc">{a.desc || 'Steam gibt zu diesem versteckten Achievement keine Beschreibung heraus.'}</span>}
            <span className="muted ach-meta">{a.unlocked && <b>{a.unlockedAt ? `Freigeschaltet am ${day(a.unlockedAt)}` : 'Freigeschaltet'}</b>}{a.points != null && <span>{a.points} Punkte</span>}{a.percent != null && <span>{decimal(a.percent)} % der Spieler</span>}</span>
          </div>
          <div className="ach-miss">{isMiss(a) && <span className="miss-label" title={m.official ? 'Laut RetroAchievements' : m.friends.length ? `Markiert von ${m.friends.join(', ')}` : 'Von dir markiert'}><TriangleAlert size={14} />Verpassbar</span>}
            {!m.official && <button className="link" aria-pressed={m.mine} onClick={() => toggle(a)}>{m.mine ? 'Markierung aufheben' : m.friends.length ? 'Auch markieren' : 'Als verpassbar markieren'}</button>}</div>
        </li>;
      })}</ul>
      {shown.length === 0 && <p className="muted">{filter === 'miss' ? 'Keine verpassbaren Achievements markiert.' : 'Alles freigeschaltet.'}</p>}
    </>;
  };
  const current = waiting ? undefined : view?.data; const total = current?.items.length ?? 0;
  const got = current?.items.filter((a) => a.unlocked).length ?? 0;
  const bar = waiting || current?.state === 'ok';
  return <section className="wide ach-section"><h2>{game.source === 'ra' ? 'RetroAchievements' : 'Steam-Achievements'}</h2>
    {(friends.length > 0 || bar) && <div className="ach-head" ref={head}>{friends.length > 0 && <div className="tabs" role="group" aria-label="Wessen Fortschritt"><button aria-pressed={!friend} onClick={() => show()}>Dein Fortschritt</button>{friends.map((f) => <button key={f.id} aria-pressed={f === friend} onClick={() => show(f.id)}>{f.username}</button>)}</div>}
      {bar && <div className="progress" aria-live="polite"><progress max={total || 1} value={got} aria-label="Fortschritt" /><span>{waiting ? 'Wird geladen' : current?.progress === 'ok' ? `${got} von ${total} freigeschaltet` : 'Kein Fortschritt verfügbar'}</span></div>}</div>}
    <div className="ach-body" inert={waiting}>{body()}</div></section>;
}

function Notes({ value, save }: { value: string; save: (v: string) => Promise<boolean> }) {
  const [text, setText] = useState(value); const [saved, setSaved] = useState(value);
  return <section className="wide"><h2>Notizen</h2><textarea rows={4} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} aria-label="Notizen" placeholder="Nur für dich sichtbar" />
    {text !== saved && <button className="primary" onClick={async () => { if (await save(text)) setSaved(text); }}>Notiz speichern</button>}</section>;
}

function Recommend({ game, close }: { game: Game; close: () => void }) {
  const { data, error, reload } = useLoad<{ friends: Person[] }>('/friends'); const { say } = useApp();
  const [problem, setProblem] = useState<string | null>(null);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    try { await api('POST', '/recommendations', { gameId: game.id, friendId: Number(f.get('friend')), message: f.get('message') }); say('Empfehlung verschickt'); close(); } catch (x) { setProblem((x as Error).message); }
  };
  return <Dialog title={`${game.title} empfehlen`} onClose={close}>
    <ErrorNote text={problem ?? error} retry={error ? reload : undefined} />
    {!data ? !error && <Loading /> : data.friends.length === 0 ? <><p>Dafür brauchst du erst einen Freund in der App.</p><Link className="button primary" to="/freunde">Freunde hinzufügen</Link></>
      : <form className="stack" onSubmit={send}><label>An<select name="friend">{data.friends.map((f) => <option key={f.id} value={f.id}>{f.username}</option>)}</select></label>
        <label>Nachricht<textarea name="message" rows={3} maxLength={500} placeholder="Warum sollte man das spielen?" /></label><button className="primary">Empfehlung senden</button></form>}
  </Dialog>;
}

function Edit({ game, entry, close, saved }: { game: Game; entry: Entry; close: () => void; saved: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try {
      const desc = f.description.replace(/\r\n/g, '\n').trim();
      await api('PATCH', `/entries/${game.id}`, { trailerUrl: f.trailerUrl, description: desc === (game.description ?? '').trim() ? '' : desc });
      if (game.editable) await api('PATCH', `/games/${game.id}`, { title: f.title, platform: f.platform, cover: f.cover });
      saved();
    } catch (x) { setProblem((x as Error).message); }
  };
  return <Dialog title="Spiel bearbeiten" onClose={close}><form className="stack" onSubmit={save}>
    {game.editable && <><label>Titel<input name="title" required maxLength={200} defaultValue={game.title} /></label><label>Plattform<input name="platform" maxLength={60} defaultValue={game.platform ?? ''} /></label><label>Link zum Cover-Bild<input name="cover" type="url" defaultValue={game.cover ?? ''} /></label></>}
    <label>Trailer auf YouTube<input name="trailerUrl" type="url" defaultValue={entry.trailerUrl ?? ''} placeholder="https://www.youtube.com/watch?v=" />{game.trailer && <small>Leer lassen, um den mitgelieferten Trailer zu zeigen.</small>}</label>
    <label>Kurzbeschreibung<textarea name="description" rows={6} maxLength={3000} defaultValue={entry.description ?? game.description ?? ''} /></label>
    <ErrorNote text={problem} /><button className="primary">Speichern</button></form></Dialog>;
}
