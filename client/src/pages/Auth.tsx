import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, useLoad } from '../api';
import { finishReset, resetPending, startSteam, type ResetAccount } from '../steam';
import { ErrorNote, Loading } from '../ui';

const MODES = {
  login: { title: 'Anmelden', path: '/login', button: 'Anmelden' },
  register: { title: 'Neues Konto', path: '/register', button: 'Konto erstellen' },
  reset: { title: 'Passwort zurücksetzen', path: '/reset', button: 'Passwort ändern' },
};

export function Auth({ mode, done, showCode }: { mode: keyof typeof MODES; done: () => Promise<void>; showCode: (code: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = useNavigate();
  const m = MODES[mode]; const neu = mode === 'register'; const reset = mode === 'reset';
  const [params] = useSearchParams();
  const config = useLoad<{ needsInvite: boolean }>(neu ? '/config' : null);
  const [accounts, setAccounts] = useState<ResetAccount[] | null>(null); const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (!reset || !resetPending()) return;
    setChecking(true);
    finishReset().then((a) => setAccounts(a.length ? a : null), (e) => setError((e as Error).message)).finally(() => setChecking(false));
  }, [reset]);
  const bySteam = reset && !!accounts;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const { recoveryCode } = await api<{ recoveryCode?: string }>('POST', bySteam ? '/reset/ticket' : m.path, Object.fromEntries(new FormData(e.currentTarget)));
      if (recoveryCode) showCode(recoveryCode);
      await done(); if (mode !== 'login') go('/');
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  const clear = () => setError(null);
  return <main className="auth">
    <div className="auth-card">
      <p className="brand big"><img src={`${import.meta.env.BASE_URL}icon.svg?2`} alt="" width="64" height="64" /><span>Backlog<i>/</i><wbr />Spielesammlung</span></p>
      <h1>{m.title}</h1>
      {checking ? <Loading what="Steam-Anmeldung wird geprüft" /> : <>
      {reset && !bySteam && <section className="stack"><p>Hast du dein Konto mit Steam verbunden? Dann bestätige dich dort und wähle danach ein neues Passwort.</p>
        <button type="button" className="primary" onClick={() => startSteam('passwort')}>Mit Steam bestätigen</button><p className="muted">Oder nimm deinen Notfallcode:</p></section>}
      {bySteam && accounts.length === 1 && <p>Steam hat dich bestätigt. Wähle ein neues Passwort für <strong>{accounts[0].username}</strong>.</p>}
      <form onSubmit={submit} className="stack" key={mode + bySteam}>
        {bySteam ? accounts.length > 1 ? <label>Konto<select name="ticket">{accounts.map((a) => <option key={a.username} value={a.ticket}>{a.username}</option>)}</select></label> : <input type="hidden" name="ticket" value={accounts[0].ticket} />
          : neu ? <label>E-Mail<input name="email" type="email" autoComplete="email" required maxLength={200} /></label>
          : <label>E-Mail oder Nutzername<input name="login" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={200} /></label>}
        {neu && <label>Nutzername<input name="username" autoComplete="username" required minLength={3} maxLength={24} /><small>So finden dich deine Freunde.</small></label>}
        {reset && !bySteam && <label>Notfallcode<input name="code" required maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} /><small>Du hast ihn bei der Registrierung oder im Konto bekommen.</small></label>}
        <label>{reset ? 'Neues Passwort' : 'Passwort'}<input name={reset ? 'newPassword' : 'password'} type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'login' ? 1 : 8} maxLength={200} />{mode !== 'login' && <small>Mindestens 8 Zeichen.</small>}</label>
        {neu && config.data?.needsInvite && <label>Einladungscode<input name="invite" required maxLength={200} autoComplete="off" defaultValue={params.get('code') ?? ''} /></label>}
        <ErrorNote text={error} />
        <button className={reset && !bySteam ? '' : 'primary'} disabled={busy}>{m.button}</button>
      </form></>}
      {mode === 'login' && <p><Link to="/passwort-vergessen" onClick={clear}>Passwort vergessen?</Link></p>}
      <p>{mode === 'login' ? <>Noch kein Konto? <Link to="/registrieren" onClick={clear}>Konto erstellen</Link></> : <>{neu ? 'Schon ein Konto? ' : 'Wieder eingefallen? '}<Link to="/" onClick={clear}>Anmelden</Link></>}</p>
    </div>
  </main>;
}
