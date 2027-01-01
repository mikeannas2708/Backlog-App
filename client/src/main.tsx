import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/jersey-20';
import './style.css';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Library, Plus, Settings, Tag, User, Users, X } from 'lucide-react';
import { api, ApiError, session, type Me } from './api';
import { Auth } from './pages/Auth';
import { ImportPage } from './pages/Import';
import { LibraryPage } from './pages/Library';
import { AddPage } from './pages/Add';
import { GamePage } from './pages/Game';
import { WishlistPage } from './pages/Wishlist';
import { FriendPage, FriendsPage } from './pages/Friends';
import { ProfilePage } from './pages/Profile';
import { SettingsPage } from './pages/Settings';
import { finishSteam } from './steam';
import { NewsPage } from './pages/News';
import { current, hasNews, markSeen } from './changelog';
import { applyDesign, Girl, GREETING, isAnime, Pixels, Planet, Scene, useDesign } from './design';
import { Dialog, ErrorNote, Loading } from './ui';

type Ctx = { me: Me; refresh: () => Promise<void>; signOut: () => void; showCode: (code: string) => void; say: (text: string) => void };
const AppCtx = createContext<Ctx>(null!);
export const useApp = () => useContext(AppCtx);

const ICON = `${import.meta.env.BASE_URL}icon.svg`;
const Mark = () => <img src={ICON} alt="" width="32" height="32" />;

let prepared = false;
/** Lädt im Hintergrund die Spielelisten von RetroAchievements für die Suche. Langsam, denn zu schnelle Anfragen werden dort abgewiesen. */
async function prepare() {
  if (prepared) return; prepared = true;
  try {
    for (let i = 0; i < 90; i++) {
      const { more, wait } = await api<{ more: boolean; wait?: number }>('POST', '/search/prepare', {});
      if (!more) return;
      await new Promise((r) => { setTimeout(r, (wait ?? 3) * 1000); });
    }
  } catch { prepared = false; }
}

function Shell({ news, closeNews, code, closeCode }: { news: boolean; closeNews: () => void; code: string | null; closeCode: () => void }) {
  const { me } = useApp();
  const { pathname } = useLocation(); const design = useDesign();
  // Das Design gehört zum Konto und gilt auf jedem Gerät.
  useEffect(() => { applyDesign(me.design ?? 'auto'); }, [me.id]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => { if (me.hasRaKey) prepare(); }, [me.hasRaKey]);
  const hintKey = `notfallcode-hinweis-zu-${me.id}`;
  const [hint, setHint] = useState(() => { try { return !localStorage.getItem(hintKey); } catch { return true; } });
  const closeHint = () => { setHint(false); try { localStorage.setItem(hintKey, '1'); } catch { /* dann gilt es nur bis zum Neuladen */ } };
  const social = me.badges.recommendations + me.badges.requests;
  const badge = (n: number, what: string) => n > 0 && <b className="badge" aria-label={`${n} ${what}`}>{n}</b>;
  return <>
    <header className="top"><div className="top-in">
      <NavLink to="/" className="brand"><Mark /><span>Backlog/<wbr />Spielesammlung</span></NavLink>
      <nav aria-label="Hauptmenü">
        <NavLink to="/" end><Library size={20} /><span>Bibliothek</span></NavLink>
        <NavLink to="/wishlist"><Tag size={20} /><span>Wishlist</span></NavLink>
        <NavLink to="/hinzufuegen" className="nav-add"><Plus size={20} /><span>Hinzufügen</span></NavLink>
        <NavLink to="/freunde"><Users size={20} /><span>Freunde</span>{badge(social, 'Neuigkeiten')}</NavLink>
        <NavLink to="/profil"><User size={20} /><span>Profil</span></NavLink>
        <NavLink to="/einstellungen" className="nav-account"><Settings size={20} /><span>Konto</span></NavLink>
      </nav>
    </div></header>
    <main>{pathname === '/' && GREETING[design] && <div className="hero">{design.startsWith('pixel') && <Pixels design={design} />}<p><strong>Hallo {me.username}!</strong><span>{GREETING[design]}</span></p>{isAnime(design) && <Girl className="hero-girl" />}{design === 'galaxy' && <Planet className="hero-planet" />}</div>}{news && <p className="news closable"><span>Version {current} ist da.</span><Link to="/neuigkeiten">Was ist neu?</Link><button className="icon" aria-label="Hinweis auf neue Version schließen" title="Hinweis schließen" onClick={closeNews}><X size={18} /></button></p>}
      {hint && !me.hasRecovery && !code && <p className="news closable"><span>Du hast noch keinen Notfallcode, falls du dein Passwort vergisst.</span><Link to="/einstellungen">Im Konto erstellen</Link><button className="icon" aria-label="Hinweis schließen" title="Hinweis schließen" onClick={closeHint}><X size={18} /></button></p>}<Outlet /></main>
    {code && <Dialog title="Dein Notfallcode" onClose={closeCode}>
      <p>Damit kannst du dein Passwort zurücksetzen, falls du es vergisst. Speichere ihn jetzt an einem sicheren Ort, denn er wird nur dieses eine Mal angezeigt.</p>
      <p className="code">{code}</p>
      <div className="actions"><button onClick={(e) => { const b = e.currentTarget; navigator.clipboard.writeText(code).then(() => { b.textContent = 'Kopiert'; }, () => { b.textContent = 'Bitte von Hand kopieren'; }); }}>Kopieren</button><button className="primary" onClick={closeCode}>Ich habe ihn gespeichert</button></div>
    </Dialog>}
    <footer><Link to="/neuigkeiten">Version {current}, Neuigkeiten</Link></footer>
  </>;
}

function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const timer = useRef(0);
  const say = useCallback((t: string) => { setToast(t); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(''), 4000); }, []);
  const refresh = useCallback(async () => {
    if (!session.get()) { setMe(null); return; }
    try {
      const steam = await finishSteam(); if (steam) say(steam);
      setMe(await api<Me>('GET', '/me')); setError(null);
    }
    catch (e) { if ((e as ApiError).status === 401) setMe(null); else setError((e as Error).message); }
  }, [say]);
  useEffect(() => { refresh(); const out = () => setMe(null); window.addEventListener('abgemeldet', out); return () => window.removeEventListener('abgemeldet', out); }, [refresh]);
  const [news, setNews] = useState(hasNews);
  const seen = useCallback(() => setNews(false), []);
  const [code, setCode] = useState<string | null>(null);
  const signOut = () => { session.clear(); setMe(null); setCode(null); };

  let view;
  if (me === undefined) view = <main>{error ? <ErrorNote text={error} retry={refresh} /> : <Loading />}</main>;
  else if (!me) view = <Routes><Route path="/registrieren" element={<Auth mode="register" done={refresh} showCode={setCode} />} /><Route path="/passwort-vergessen" element={<Auth mode="reset" done={refresh} showCode={setCode} />} /><Route path="*" element={<Auth mode="login" done={refresh} showCode={setCode} />} /></Routes>;
  else view = <AppCtx.Provider value={{ me, refresh, signOut, showCode: setCode, say }}><Routes><Route element={<Shell news={news} closeNews={() => { markSeen(); seen(); }} code={code} closeCode={() => setCode(null)} />}>
    <Route index element={<LibraryPage />} />
    <Route path="wishlist" element={<WishlistPage />} />
    <Route path="hinzufuegen" element={<AddPage />} />
    <Route path="steam-import" element={<ImportPage />} />
    <Route path="spiel/:id" element={<GamePage />} />
    <Route path="freunde" element={<FriendsPage />} />
    <Route path="freunde/:id" element={<FriendPage />} />
    <Route path="profil" element={<ProfilePage />} />
    <Route path="einstellungen" element={<SettingsPage />} />
    <Route path="neuigkeiten" element={<NewsPage seen={seen} />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></AppCtx.Provider>;
  return <><Scene guest={!me} />{view}<div className="toast" role="status" data-on={!!toast}>{toast}</div></>;
}
createRoot(document.getElementById('root')!).render(<HashRouter><App /></HashRouter>);
