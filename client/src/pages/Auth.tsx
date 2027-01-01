import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, useLoad } from '../api';
import { ErrorNote } from '../ui';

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
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const { recoveryCode } = await api<{ recoveryCode?: string }>('POST', m.path, Object.fromEntries(new FormData(e.currentTarget)));
      if (recoveryCode) showCode(recoveryCode);
      await done(); if (mode !== 'login') go('/');
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  const clear = () => setError(null);
  return <main className="auth">
    <div className="auth-card">
      <p className="brand big"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="40" height="40" />Speicherstand</p>
      <h1>{m.title}</h1>
      <form onSubmit={submit} className="stack" key={mode}>
        {neu ? <label>E-Mail<input name="email" type="email" autoComplete="email" required maxLength={200} /></label>
          : <label>E-Mail oder Nutzername<input name="login" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={200} /></label>}
        {neu && <label>Nutzername<input name="username" autoComplete="username" required minLength={3} maxLength={24} /><small>So finden dich deine Freunde.</small></label>}
        {reset && <label>Notfallcode<input name="code" required maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} /><small>Du hast ihn bei der Registrierung oder im Konto bekommen.</small></label>}
        <label>{reset ? 'Neues Passwort' : 'Passwort'}<input name={reset ? 'newPassword' : 'password'} type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'login' ? 1 : 8} maxLength={200} />{mode !== 'login' && <small>Mindestens 8 Zeichen.</small>}</label>
        {neu && config.data?.needsInvite && <label>Einladungscode<input name="invite" required maxLength={200} autoComplete="off" defaultValue={params.get('code') ?? ''} /></label>}
        <ErrorNote text={error} />
        <button className="primary" disabled={busy}>{m.button}</button>
      </form>
      {mode === 'login' && <p><Link to="/passwort-vergessen" onClick={clear}>Passwort vergessen?</Link></p>}
      <p>{mode === 'login' ? <>Noch kein Konto? <Link to="/registrieren" onClick={clear}>Konto erstellen</Link></> : <>{neu ? 'Schon ein Konto? ' : 'Wieder eingefallen? '}<Link to="/" onClick={clear}>Anmelden</Link></>}</p>
    </div>
  </main>;
}
