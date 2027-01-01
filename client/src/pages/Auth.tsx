import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, useLoad } from '../api';
import { ErrorNote } from '../ui';

export function Auth({ mode, done }: { mode: 'login' | 'register'; done: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = useNavigate();
  const neu = mode === 'register';
  const [params] = useSearchParams();
  const config = useLoad<{ needsInvite: boolean }>(neu ? '/config' : null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      await api('POST', neu ? '/register' : '/login', Object.fromEntries(new FormData(e.currentTarget)));
      await done(); if (neu) go('/');
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  return <main className="auth">
    <div className="auth-card">
      <p className="brand big"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="40" height="40" />Speicherstand</p>
      <h1>{neu ? 'Neues Konto' : 'Anmelden'}</h1>
      <form onSubmit={submit} className="stack" key={mode}>
        <label>E-Mail<input name="email" type="email" autoComplete="email" required maxLength={200} /></label>
        {neu && <label>Nutzername<input name="username" autoComplete="username" required minLength={3} maxLength={24} /><small>So finden dich deine Freunde.</small></label>}
        <label>Passwort<input name="password" type="password" autoComplete={neu ? 'new-password' : 'current-password'} required minLength={neu ? 8 : 1} maxLength={200} />{neu && <small>Mindestens 8 Zeichen.</small>}</label>
        {neu && config.data?.needsInvite && <label>Einladungscode<input name="invite" required maxLength={200} autoComplete="off" defaultValue={params.get('code') ?? ''} /></label>}
        <ErrorNote text={error} />
        <button className="primary" disabled={busy}>{neu ? 'Konto erstellen' : 'Anmelden'}</button>
      </form>
      <p>{neu ? <>Schon ein Konto? <Link to="/" onClick={() => setError(null)}>Anmelden</Link></> : <>Noch kein Konto? <Link to="/registrieren" onClick={() => setError(null)}>Konto erstellen</Link></>}</p>
    </div>
  </main>;
}
