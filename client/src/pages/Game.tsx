import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, Check, ChevronDown, ExternalLink, Film, Heart, NotebookPen, Puzzle, Send, TriangleAlert, Trophy, X } from 'lucide-react';
import { api, day, decimal, perfect, STATUS, useLoad, type Achievement, type Entry, type Game, type Guide, type Person, type Status, type Version } from '../api';
import { useApp } from '../main';
import { Dialog, ErrorNote, Loading, Medal, OfferList, Section, StarInput, Stars, Tags, TileCover } from '../ui';

type Detail = { game: Game; entry: Entry | null; guides: Guide[]; friends: (Person & { status: Status; rating: number | null })[] };

export function GamePage() {
  const { id } = useParams(); const go = useNavigate(); const { refresh, say } = useApp();
  const { data, error, reload, setData } = useLoad<Detail>(`/games/${id}`);
  const [dialog, setDialog] = useState<'recommend' | 'edit' | 'remove' | 'platform' | null>(null);
  const [problem, setProblem] = useState<string | null>(null); const [earned, setEarned] = useState<string[]>([]); const [hasDlcs, setHasDlcs] = useState(false);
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
    <div className="game-side"><TileCover game={game} perfect={perfect(entry)} eager medal={64} />
      {(game.source === 'steam' || game.offers.length > 0) && <div className="store box"><header><h2>Preise</h2></header><div className="box-body"><OfferList game={game} />{!game.price && game.storeUrl && <a href={game.storeUrl} target="_blank" rel="noreferrer">Im Steam-Shop ansehen <ExternalLink size={14} /></a>}</div></div>}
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

    <nav className="jump wide" aria-label="Abschnitte">{([['trailer', 'Trailer', Film], ['guides', 'Guides', BookOpen], ['dlcs', 'DLCs', Puzzle], ['achievements', 'Achievements', Trophy], ['notizen', 'Notizen', NotebookPen]] as const)
      .filter(([k]) => (k === 'dlcs' ? hasDlcs : k === 'achievements' ? tracked(game) : k === 'notizen' ? !!entry : true))
      .map(([k, l, Icon]) => <button key={k} onClick={() => document.getElementById(k)?.scrollIntoView()}><Icon size={17} aria-hidden="true" />{k === 'achievements' ? noun(game) : l}</button>)}</nav>
    <Section id="trailer" title="Trailer" icon={Film} className="wide"><Trailer game={game} entry={entry} edit={entry ? () => setDialog('edit') : undefined} /></Section>
    <Guides guides={guides} entry={entry} patch={patch} />
    <Dlcs game={game} entry={entry} earned={earned} found={setHasDlcs} />
    {tracked(game) && <Achievements key={game.id} game={game} canTick={!!entry && game.byHand} onOwn={(achievements, dlcs) => { setEarned(dlcs); setData((d) => (d.entry ? { ...d, entry: { ...d.entry, achievements } } : d)); }} friends={friends.filter((f) => f.status !== 'wishlist')} />}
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

/** Meldet, wann ein Element zu sehen ist. Wer im System Animationen abgeschaltet hat, startet Videos selbst. */
function watchVisible(el: Element, change: (visible: boolean) => void) {
  const o = new IntersectionObserver(([e]) => change(e.isIntersecting), { threshold: .4 }); o.observe(el); return () => o.disconnect();
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** YouTube startet stumm, sobald der Trailer zu sehen ist. Ohne Ton erlauben Browser das. */
function YouTube({ id, title }: { id: string; title: string }) {
  const box = useRef<HTMLDivElement>(null); const [seen, setSeen] = useState(calm);
  useEffect(() => (seen ? undefined : watchVisible(box.current!, (v) => { if (v) setSeen(true); })), [seen]);
  return <div className="trailer" ref={box}>{seen && <iframe src={`https://www.youtube-nocookie.com/embed/${id}${calm() ? '' : '?autoplay=1&mute=1&playsinline=1'}`} title={title} allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}</div>;
}

function Trailer({ game, entry, edit }: { game: Game; entry: Entry | null; edit?: () => void }) {
  const video = useRef<HTMLVideoElement>(null); const [failed, setFailed] = useState(false);
  const own = entry?.trailerId ?? game.trailer?.youtube; const t = own ? null : game.trailer;
  const src = t?.hls ?? t?.mp4;
  const search = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${game.title} Trailer`)}`;
  useEffect(() => {
    setFailed(false);
    const v = video.current; if (!v || !src) return;
    // Stumm abspielen, solange der Trailer zu sehen ist. Wer selbst pausiert, behält die Pause.
    let forget = () => { /* noch nichts beobachtet */ };
    const auto = () => {
      if (calm()) return;
      let ours = false; let done = false; const paused = () => { if (!ours) done = true; ours = false; }; v.addEventListener('pause', paused);
      const off = watchVisible(v, (on) => { if (on && !done) v.play().catch(() => { /* dann startet der Klick */ }); else if (!on && !v.paused) { ours = true; v.pause(); } });
      forget = () => { off(); v.removeEventListener('pause', paused); };
    };
    if (!t?.hls) { v.src = src; auto(); return () => forget(); }
    let stop = false; let hls: { destroy(): void } | undefined;
    import('hls.js').then(({ default: Hls }) => {
      if (stop) return;
      if (!Hls.isSupported()) { if (v.canPlayType('application/vnd.apple.mpegurl')) { v.src = src; auto(); } else setFailed(true); return; }
      // Erst beim Abspielen laden, damit die Seite schnell bleibt.
      const h = new Hls({ autoStartLoad: false, capLevelToPlayerSize: true }); hls = h;
      h.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) setFailed(true); });
      h.loadSource(src); h.attachMedia(v);
      v.addEventListener('play', () => h.startLoad(), { once: true }); auto();
    }, () => setFailed(true));
    return () => { stop = true; forget(); hls?.destroy(); };
  }, [src, t?.hls]);
  if (own) return <YouTube key={own} id={own} title={`Trailer zu ${game.title}`} />;
  if (src && !failed) return <video ref={video} className="trailer" controls muted preload="none" playsInline poster={t?.poster} onError={() => setFailed(true)} aria-label={`Trailer zu ${game.title}`} />;
  return <div className="trailer-none"><p>{failed ? 'Der Steam-Trailer lässt sich gerade nicht abspielen.' : 'Zu diesem Spiel ist noch kein Trailer hinterlegt.'}</p>
    <div className="actions"><a className="button" href={search} target="_blank" rel="noreferrer">Auf YouTube suchen <ExternalLink size={14} /></a>{edit && <button onClick={edit}>YouTube-Link einfügen</button>}</div></div>;
}

function Guides({ guides, entry, patch }: { guides: Guide[]; entry: Entry | null; patch: (b: Partial<Entry>) => Promise<boolean> }) {
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f)) as unknown as Guide;
    if (await patch({ guides: [...entry!.guides, d] })) f.reset();
  };
  return <Section id="guides" title="Guides" icon={BookOpen} className="wide">
    <ul className="guides">
      {entry?.guides.map((g, i) => <li key={g.url + i}><a href={g.url} target="_blank" rel="noreferrer"><strong>{g.title}</strong><span>Dein Link, {new URL(g.url).hostname}</span></a>
        <button className="icon" aria-label={`${g.title} entfernen`} onClick={() => patch({ guides: entry.guides.filter((_, j) => j !== i) })}><X size={16} /></button></li>)}
      {guides.map((g) => <li key={g.url} className={g.missable ? 'miss' : ''}><a href={g.url} target="_blank" rel="noreferrer"><strong>{g.missable && <TriangleAlert size={15} />}{g.title}</strong><span>{g.site}</span></a></li>)}
    </ul>
    {entry && <details><summary>Eigenen Guide verlinken</summary><form className="filters" onSubmit={add}><input name="url" type="url" required placeholder="https://" aria-label="Link zum Guide" /><input name="title" placeholder="Titel (optional)" aria-label="Titel" maxLength={120} /><button>Speichern</button></form></details>}
  </Section>;
}

type Dlc = { id: string; name: string; at: number | null; url: string | null; mine: boolean | null; steam: boolean };
/** Eigene DLCs zuerst. Ein freigeschaltetes DLC-Achievement beweist, dass das DLC vorhanden ist. */
function Dlcs({ game, entry, earned, found }: { game: Game; entry: Entry | null; earned: string[]; found: (some: boolean) => void }) {
  const { data, reload, setData } = useLoad<{ imported: boolean; items: Dlc[] }>(game.source === 'steam' || game.source === 'igdb' ? `/games/${game.id}/dlcs` : null);
  const { say } = useApp(); const [importing, setImporting] = useState(false);
  const some = !!data?.items.length; useEffect(() => found(some), [some, found]);
  if (!data || !some) return null;
  const has = (d: Dlc) => d.mine ?? (d.steam || earned.includes(d.id));
  const toggle = async (d: Dlc) => {
    const apply = (mine: boolean | null) => setData((x) => ({ ...x, items: x.items.map((i) => (i.id === d.id ? { ...i, mine } : i)) })); const on = !has(d);
    apply(on); try { await api('PUT', `/games/${game.id}/dlcs/${d.id}`, { on }); } catch (e) { apply(d.mine); say((e as Error).message); }
  };
  const list = (items: Dlc[]) => <ul className="dlcs">{items.map((d) => <li key={d.id}><div className="grow"><strong>{d.url ? <a href={d.url} target="_blank" rel="noreferrer">{d.name}</a> : d.name}</strong><span className="muted">{!d.at ? 'Noch ohne Termin' : d.at > Date.now() ? `Erscheint am ${day(d.at)}` : `Erschienen am ${day(d.at)}`}</span></div>
    {entry && <button className="own" aria-pressed={has(d)} aria-label={`${d.name} habe ich`} onClick={() => toggle(d)}>{has(d) && <Check size={16} />}Habe ich</button>}</li>)}</ul>;
  const mine = entry ? data.items.filter(has) : []; const rest = data.items.filter((d) => !mine.includes(d));
  return <Section id="dlcs" title="DLCs" icon={Puzzle} count={data.items.length} className="wide">
    {entry && <p className="muted">{mine.length ? `Du hast ${mine.length} von ${data.items.length}.` : 'Noch keins als vorhanden markiert.'}{game.source === 'steam' && <> <button className="link" onClick={() => setImporting(true)}>{data.imported ? 'Käufe aus Steam erneuern' : 'Käufe aus Steam übernehmen'}</button></>}</p>}
    {mine.length > 0 && list(mine)}
    {rest.length > 0 && (mine.length || rest.length > 6 ? <details><summary>{mine.length ? `${rest.length} weitere` : `Alle ${rest.length} anzeigen`}</summary>{list(rest)}</details> : list(rest))}
    {importing && <SteamApps close={() => setImporting(false)} done={() => { setImporting(false); say('Deine Steam-Käufe sind übernommen'); reload(); }} />}
  </Section>;
}

/** Welche DLCs jemand besitzt, zeigt Steam nur im eigenen Browser. Übertragen werden nur die Nummern der Käufe. */
function SteamApps({ close, done }: { close: () => void; done: () => void }) {
  const [problem, setProblem] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const text = String(new FormData(e.currentTarget).get('text')); setProblem(null);
    const ids = (text.match(/"rgOwnedApps"\s*:\s*\[([\d\s,]*)\]/)?.[1].match(/\d+/g) ?? []).map(Number);
    if (!ids.length) return setProblem('In diesem Text stehen keine Käufe. Prüfe, ob du im Browser bei Steam angemeldet bist, und kopiere die ganze Seite. In Firefox geht das unter „Rohdaten“.');
    setBusy(true); try { await api('PUT', '/me/steam-apps', { ids }); done(); } catch (x) { setProblem((x as Error).message); setBusy(false); }
  };
  return <Dialog title="Käufe aus Steam übernehmen" onClose={close}><form className="stack" onSubmit={save}>
    <ol className="steps"><li>Melde dich im Browser bei <a href="https://store.steampowered.com/login/" target="_blank" rel="noreferrer">Steam</a> an.</li>
      <li>Öffne <a href="https://store.steampowered.com/dynamicstore/userdata/" target="_blank" rel="noreferrer">deine Kaufübersicht <ExternalLink size={14} /></a>. Du siehst dort viel technischen Text.</li><li>Markiere alles mit Strg + A, kopiere es mit Strg + C und füge es hier ein.</li></ol>
    <label>Kopierter Text<textarea name="text" rows={4} required spellCheck={false} /></label>
    <p className="muted">Gespeichert werden nur die Nummern deiner Spiele und DLCs. Das gilt dann für alle Steam-Spiele in deiner Sammlung.</p>
    <ErrorNote text={problem} /><button className="primary" disabled={busy}>Übernehmen</button></form></Dialog>;
}

const tracked = (g: Game) => g.byHand || g.source === 'steam' || g.source === 'ra';
const noun = (g: Game) => (/PlayStation|\bPS/i.test(g.platform ?? '') && g.byHand ? 'Trophäen' : 'Achievements');
type AchData = { origin?: 'own' | 'steam' | 'friend'; by?: string; scan?: boolean; assign?: boolean; state: 'ok' | 'none' | 'needs_ra_key' | 'unavailable'; progress?: 'ok' | 'not_connected' | 'private' | 'failed'; message?: string; items: Achievement[] };
const isMiss = (a: Achievement) => a.missable.official || a.missable.mine || a.missable.friends.length > 0 || !!a.missable.guide;
function Achievements({ game, friends, canTick, onOwn }: { game: Game; canTick: boolean; friends: Person[]; onOwn: (p: { unlocked: number; total: number }, dlcs: string[]) => void }) {
  const [params, setParams] = useSearchParams();
  const friend = friends.find((f) => String(f.id) === params.get('von'));
  const show = (id?: number) => { grab(); setParams(id ? { von: String(id) } : {}, { replace: true }); };
  const key = friend?.id ?? 0;
  const { data: fresh, error, reload, setData } = useLoad<AchData>(`/games/${game.id}/achievements${friend ? `?von=${friend.id}` : ''}`);
  // Beim Wechseln bleibt die bisherige Liste stehen, bis die neue da ist. Sonst würde die Seite kurz und nach oben springen.
  const seen = useRef(new Map<number, { key: number; who?: Person; data: AchData }>()); const last = useRef(0);
  if (fresh) seen.current.set(key, { key, who: friend, data: fresh });
  useEffect(() => { if (fresh?.progress === 'ok' && !key && fresh.items.length) onOwn({ unlocked: fresh.items.filter((a) => a.unlocked).length, total: fresh.items.length }, [...new Set(fresh.items.flatMap((a) => (a.unlocked && a.set?.dlc ? [a.set.dlc] : [])))]); }, [fresh, key]);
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
  // Auswahl, solange Achievements einem DLC zugeordnet werden.
  const [chosen, setChosen] = useState<Set<string> | null>(null); const lastPick = useRef(-1); const [target, setTarget] = useState(''); const [saving, setSaving] = useState(false);
  const { data: dlcs } = useLoad<{ items: Dlc[] }>(chosen ? `/games/${game.id}/dlcs` : null);
  const choose = (shown: Achievement[], i: number, range: boolean) => setChosen((c) => {
    const next = new Set(c); const on = !next.has(shown[i].id); const from = range && lastPick.current >= 0 ? lastPick.current : i;
    shown.slice(Math.min(from, i), Math.max(from, i) + 1).forEach((a) => (on ? next.add(a.id) : next.delete(a.id))); lastPick.current = i; return next;
  });
  const assign = async () => {
    setSaving(true);
    try { await api('PUT', `/games/${game.id}/sets`, { achievementIds: [...chosen!], dlc: target }); await reload(); setChosen(new Set()); lastPick.current = -1; say('Zuordnung gespeichert'); } catch (e) { say((e as Error).message); }
    setSaving(false);
  };
  // Beim ersten Öffnen eines Steam-Spiels sucht die App in Guides nach verpassbaren Achievements.
  const [scanning, setScanning] = useState(false); const due = !!fresh?.scan;
  useEffect(() => {
    if (!due) return; let gone = false; setScanning(true);
    api<{ changed: boolean }>('POST', `/games/${game.id}/missable-scan`, {}).then(async ({ changed }) => { if (changed && !gone) { grab(); await reload(); } }, () => { /* beim nächsten Besuch */ }).finally(() => { if (!gone) setScanning(false); });
    return () => { gone = true; };
  }, [due, game.id]);
  const toggle = async (a: Achievement) => {
    const on = !(a.missable.mine || a.missable.guide);
    const apply = (missable: Partial<Achievement['missable']>) => setData((d) => ({ ...d, items: d.items.map((x) => (x.id === a.id ? { ...x, missable: { ...x.missable, ...missable } } : x)) }));
    apply({ mine: on, guide: null });
    try { await api('PUT', `/games/${game.id}/missable`, { achievementId: a.id, on }); } catch (e) { apply(a.missable); say((e as Error).message); }
  };
  const [editing, setEditing] = useState(false); const [sure, setSure] = useState(false); const name = noun(game);
  const tick = async (ids: string[], on: boolean) => {
    const apply = (to: boolean) => setData((d) => ({ ...d, items: d.items.map((x) => (ids.includes(x.id) ? { ...x, unlocked: to } : x)) }));
    apply(on); setSure(false); try { await api('PUT', `/games/${game.id}/ticks`, { achievementIds: ids, on }); } catch (e) { apply(!on); say((e as Error).message); }
  };
  const body = () => {
    if (!view) return error ? <ErrorNote text={error} retry={reload} /> : <Loading what="Achievements werden geladen" />;
    const { data, who } = view;
    if (data.state === 'needs_ra_key') return <p>Hinterlege deinen <Link to="/einstellungen">RetroAchievements-Schlüssel</Link>, um die Achievements zu sehen.</p>;
    const write = canTick && !who && <button onClick={() => setEditing(true)}>Liste einfügen</button>;
    if (data.state === 'unavailable') return <><ErrorNote text={data.message ?? 'Achievements sind gerade nicht abrufbar.'} retry={reload} />{write}</>;
    if (data.state === 'none' && game.byHand) return <><p className="muted">{who ? `${who.username} hat für dieses Spiel noch keine Liste.` : `Für dieses Spiel wurde keine Liste gefunden. ${canTick ? `Kopiere die ${name} aus einem Guide, dann kannst du sie hier abhaken.` : 'Nimm das Spiel in deine Sammlung auf, um selbst eine einzufügen.'}`}</p>{write}</>;
    if (data.state === 'none') return <p className="muted">Dieses Spiel hat keine Achievements.</p>;
    const filter = picked === 'open' && data.progress !== 'ok' ? 'all' : picked;
    const got = data.items.filter((a) => a.unlocked).length; const miss = data.items.filter(isMiss);
    const sets = [...new Map(data.items.map((a) => [a.set?.name ?? '', a.set])).entries()].sort(([a], [b]) => Number(!!a) - Number(!!b)).map(([name]) => name);
    const picking = !who && !waiting ? chosen : null;
    const shown = data.items.filter((a) => (filter === 'miss' ? isMiss(a) : filter === 'open' ? !a.unlocked : true))
      // Beim Abhaken von Hand soll die Zeile nicht wegspringen.
      .sort((a, b) => Number(isMiss(b) && (game.byHand || !b.unlocked)) - Number(isMiss(a) && (game.byHand || !a.unlocked)));
    // Erst nach Hauptspiel und DLC, innerhalb davon bleibt die Reihenfolge.
    if (sets.length > 1) shown.sort((a, b) => sets.indexOf(a.set?.name ?? '') - sets.indexOf(b.set?.name ?? ''));
    const head = (name: string) => { const all = data.items.filter((a) => (a.set?.name ?? '') === name); const n = all.filter((a) => a.unlocked).length; const dlc = all[0].set?.dlc;
      return <li className="ach-set" data-id={`set-${name}`}><h3>{name || 'Hauptspiel'}</h3>{dlc && <span className="tag">DLC</span>}<span className="muted">{data.progress === 'ok' ? `${n} von ${all.length}` : all.length}</span>{data.progress === 'ok' && n === all.length && <Medal size={26} />}</li>; };
    return <>
      {data.progress === 'ok' ? got === data.items.length && <p className="perfect-note"><Medal size={52} /><span><strong>Alle {got} {name} freigeschaltet</strong>{who ? `${who.username} hat dieses Spiel komplett gemeistert.` : 'Du hast dieses Spiel komplett gemeistert.'}</span></p>
        : who ? <p className="muted">{data.progress === 'failed' ? <>Der Fortschritt von {who.username} ist gerade nicht abrufbar. <button className="link" onClick={reload}>Noch einmal versuchen</button></>
          : data.progress === 'private' ? `Steam zeigt für ${who.username} keinen Fortschritt. Entweder fehlt das Spiel in der Steam-Bibliothek, oder die Spieldetails sind privat.`
            : `${who.username} hat ${game.source === 'steam' ? 'Steam' : 'RetroAchievements'} noch nicht mit der App verbunden.`}</p>
        : <p className="muted">{data.progress === 'failed' ? <>Dein Fortschritt ist gerade nicht abrufbar. {data.message} {game.source === 'ra' && <><Link to="/einstellungen">Zum Konto</Link> oder </>}<button className="link" onClick={reload}>noch einmal versuchen</button></>
          : data.progress === 'private' ? <>Steam zeigt für dieses Spiel keinen Fortschritt. Entweder ist es nicht in deiner Steam-Bibliothek, oder deine Spieldetails sind privat. Das änderst du in deinen <a href="https://steamcommunity.com/my/edit/settings" target="_blank" rel="noreferrer">Steam-Datenschutzeinstellungen</a>.</>
          : game.source === 'steam' ? <><Link to="/einstellungen">Verbinde dein Steam-Konto</Link>, um deinen Fortschritt zu sehen.</>
            : <>Trage deinen Nutzernamen im <Link to="/einstellungen">Konto</Link> ein, um deinen Fortschritt zu sehen.</>}</p>}
      {game.byHand && !who && <p className="muted">{data.origin === 'steam' ? `Die Liste stammt von der Steam-Fassung und kann auf deiner Plattform leicht abweichen${name === 'Trophäen' ? ', zum Beispiel fehlt oft die Platin-Trophäe' : ''}.` : data.origin === 'friend' ? `Diese Liste hat ${data.by} eingetragen.` : 'Das ist deine eigene Liste.'} {canTick && 'Hake ab, was du schon hast.'}</p>}
      {scanning ? <p className="hint" role="status"><TriangleAlert size={16} />Guides werden nach verpassbaren Achievements durchsucht …</p>
        : miss.some((a) => a.missable.guide) ? <p className="hint"><TriangleAlert size={16} />Die Angaben „Laut Guide verpassbar“ stammen aus den verlinkten Guides. Sie können unvollständig oder falsch sein, du kannst sie jederzeit ändern.</p>
        : game.source === 'steam' && miss.length === 0 && <p className="hint"><TriangleAlert size={16} />In den Guides wurde nichts gefunden, und Steam verrät nicht, welche Achievements verpassbar sind. Markiere sie hier selbst, deine Freunde sehen die Markierung auch.</p>}
      <div className="tabs small"><button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Alle<span className="count">{data.items.length}</span></button>
        {data.progress === 'ok' && <button aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>Offen<span className="count">{data.items.length - got}</span></button>}
        <button aria-pressed={filter === 'miss'} onClick={() => setFilter('miss')}>Verpassbar<span className="count">{miss.length}</span></button>
        {data.assign && !who && <button aria-pressed={!!chosen} onClick={() => { setChosen(chosen ? null : new Set()); lastPick.current = -1; }}>DLC zuordnen</button>}
        {canTick && !who && <button onClick={() => setEditing(true)}>Liste bearbeiten</button>}
        {canTick && !who && got < data.items.length && <button onClick={() => (sure ? tick(data.items.filter((a) => !a.unlocked).map((a) => a.id), true) : setSure(true))}>{sure ? `Wirklich alle ${data.items.length - got} offenen abhaken?` : 'Alle abhaken'}</button>}</div>
      {picking && <p className="hint">Steam trennt bei diesem Spiel nicht nach DLC. Wähle Achievements aus und ordne sie unten zu. Mit gedrückter Umschalttaste markierst du einen ganzen Bereich. Deine Freunde sehen die Zuordnung auch.</p>}
      <ul className="achs" ref={list}>{shown.map((a, i) => {
        const secret = a.hidden && (!a.unlocked || !!who) && !reveal.has(a.id); const m = a.missable;
        return <Fragment key={a.id}>{sets.length > 1 && (i === 0 || shown[i - 1].set?.name !== a.set?.name) && head(a.set?.name ?? '')}<li data-id={a.id} className={`${isMiss(a) ? 'miss' : ''} ${a.unlocked === false ? 'locked' : ''}`}>
          {picking && <input type="checkbox" aria-label={`${a.title} auswählen`} checked={picking.has(a.id)} onChange={() => { /* onClick kennt die Umschalttaste */ }} onClick={(e) => choose(shown, i, e.shiftKey)} />}
          {canTick && !who && <input type="checkbox" aria-label={`${a.title} freigeschaltet`} checked={!!a.unlocked} onChange={(e) => tick([a.id], e.target.checked)} />}
          {a.icon ? <img src={a.icon} alt="" width="48" height="48" loading="lazy" /> : <span className="ach-blank" />}
          <div className="grow"><strong>{a.title}</strong>
            {secret ? <button className="link" onClick={() => setReveal(new Set(reveal).add(a.id))}>Versteckt, Beschreibung anzeigen</button> : <span className="ach-desc">{a.desc || (a.hidden ? 'Steam gibt zu diesem versteckten Achievement keine Beschreibung heraus.' : '')}</span>}
            <span className="muted ach-meta">{a.unlocked && <b>{a.unlockedAt ? `Freigeschaltet am ${day(a.unlockedAt)}` : 'Freigeschaltet'}</b>}{a.points != null && <span>{a.points} Punkte</span>}{a.percent != null && <span>{decimal(a.percent)} % der Spieler</span>}</span>
          </div>
          <div className="ach-miss">{isMiss(a) && <span className="miss-label" title={m.official ? 'Laut RetroAchievements' : m.friends.length ? `Markiert von ${m.friends.join(', ')}` : 'Von dir markiert'}><TriangleAlert size={14} />{m.guide && !m.official && !m.mine && !m.friends.length ? <a href={m.guide.url} target="_blank" rel="noreferrer" title={m.guide.title}>Laut Guide verpassbar</a> : 'Verpassbar'}</span>}
            {!m.official && <button className="link" aria-pressed={m.mine} onClick={() => toggle(a)}>{m.mine ? 'Markierung aufheben' : m.guide ? 'Stimmt nicht' : m.friends.length ? 'Auch markieren' : 'Als verpassbar markieren'}</button>}</div>
        </li></Fragment>;
      })}</ul>
      {picking && <div className="assign-bar"><strong>{picking.size} ausgewählt</strong><select aria-label="Zuordnen zu" value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Hauptspiel</option>{dlcs?.items.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select><button className="primary" disabled={!picking.size || saving} onClick={assign}>Zuordnen</button><button onClick={() => setChosen(null)}>Fertig</button></div>}
      {shown.length === 0 && <p className="muted">{filter === 'miss' ? 'Keine verpassbaren Achievements markiert.' : 'Alles freigeschaltet.'}</p>}
    </>;
  };
  const current = waiting ? undefined : view?.data; const total = current?.items.length ?? 0;
  const got = current?.items.filter((a) => a.unlocked).length ?? 0;
  const bar = waiting || current?.state === 'ok';
  return <Section id="achievements" title={game.byHand ? name : game.source === 'ra' ? 'RetroAchievements' : 'Steam-Achievements'} icon={Trophy} className="wide ach-section">
    {(friends.length > 0 || bar) && <div className="ach-head" ref={head}>{friends.length > 0 && <div className="tabs" role="group" aria-label="Wessen Fortschritt"><button aria-pressed={!friend} onClick={() => show()}>Dein Fortschritt</button>{friends.map((f) => <button key={f.id} aria-pressed={f === friend} onClick={() => show(f.id)}>{f.username}</button>)}</div>}
      {bar && <div className="progress" aria-live="polite"><progress max={total || 1} value={got} aria-label="Fortschritt" /><span>{waiting ? 'Wird geladen' : current?.progress === 'ok' ? `${got} von ${total} freigeschaltet` : 'Kein Fortschritt verfügbar'}</span></div>}</div>}
    <div className="ach-body" inert={waiting}>{body()}</div>
    {editing && <OwnList game={game} data={view?.data} close={() => setEditing(false)} saved={async () => { setEditing(false); say('Liste gespeichert'); await reload(); }} />}</Section>;
}

/** Liest eine Zeile je Trophäe, auch aus kopierten Tabellen. Spalten nur mit Stufe oder Zahlen zählen nicht. */
function readList(text: string, pairs: boolean): { title: string; desc: string }[] {
  const extra = /^(gold|silber|silver|bronze|[\d.,%\s]+)$/i;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !extra.test(l) && !/^(name|titel|title|trophy|trophäe)\s*[\t|]/i.test(l));
  if (pairs) return lines.flatMap((l, i) => (i % 2 ? [] : [{ title: l, desc: lines[i + 1] ?? '' }]));
  return lines.map((l) => {
    let cells = l.split(/\t|\s*\|\s*/).map((c) => c.trim()).filter((c) => c && !extra.test(c));
    // Bei drei Spalten kann „Platin“ auch nur die Stufe sein, bei zweien ist es der Name.
    if (cells.length > 2) cells = cells.filter((c) => !/^platin(um)?$/i.test(c));
    if (cells.length > 1) return { title: cells[0], desc: cells.slice(1).join(' ') };
    const m = (cells[0] ?? l).match(/^(.+?)(?:\s+[–—-]\s+|:\s+)(.+)$/); return m ? { title: m[1], desc: m[2] } : { title: cells[0] ?? l, desc: '' };
  });
}
function OwnList({ game, data, close, saved }: { game: Game; data?: AchData; close: () => void; saved: () => void }) {
  const [text, setText] = useState(() => (data?.items ?? []).map((a) => `${a.title} | ${a.desc}`).join('\n')); const [pairs, setPairs] = useState(false);
  const [problem, setProblem] = useState<string | null>(null); const [busy, setBusy] = useState(false); const items = readList(text, pairs); const name = noun(game);
  const send = async (list: typeof items) => { setBusy(true); setProblem(null); try { await api('PUT', `/games/${game.id}/own-list`, { items: list }); saved(); } catch (e) { setProblem((e as Error).message); setBusy(false); } };
  return <Dialog title={`${name}-Liste`} onClose={close}><form className="stack" onSubmit={(e) => { e.preventDefault(); send(items); }}>
    <p className="muted">Eine Zeile je Eintrag: Name, senkrechter Strich, Beschreibung. Eine kopierte Tabelle aus einem Guide funktioniert auch. Deine Haken bleiben bei gleichem Namen erhalten.</p>
    <label>Liste<textarea rows={10} required value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder="Platin | Alle anderen Trophäen erhalten" /></label>
    <div className="checks"><label><input type="checkbox" checked={pairs} onChange={(e) => setPairs(e.target.checked)} />Name und Beschreibung stehen in getrennten Zeilen</label></div>
    {items.length > 0 && <p role="status"><strong>{items.length} erkannt.</strong> <span className="muted">Die erste: {items[0].title}{items[0].desc && `, „${items[0].desc}“`}</span></p>}
    <ErrorNote text={problem} /><button className="primary" disabled={busy || !items.length}>Liste speichern</button>
    {data?.origin === 'own' && <button type="button" disabled={busy} onClick={() => send([])}>Eigene Liste verwerfen</button>}</form></Dialog>;
}

function Notes({ value, save }: { value: string; save: (v: string) => Promise<boolean> }) {
  const [text, setText] = useState(value); const [saved, setSaved] = useState(value);
  return <Section id="notizen" title="Notizen" icon={NotebookPen} className="wide"><textarea rows={4} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} aria-label="Notizen" placeholder="Nur für dich sichtbar" />
    {text !== saved && <button className="primary" onClick={async () => { if (await save(text)) setSaved(text); }}>Notiz speichern</button>}</Section>;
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
