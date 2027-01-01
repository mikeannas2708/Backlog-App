import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, Gamepad2, KeyRound, LifeBuoy, Palette, Trash2, Trophy } from 'lucide-react';
import { api } from '../api';
import { applyDesign, DESIGNS, Girl, isAnime, useDesign } from '../design';
import { useApp } from '../main';
import { startSteam } from '../steam';
import { Dialog, ErrorNote, Section } from '../ui';

function Form({ children, onSave, button = 'Speichern' }: { children: ReactNode; onSave: (d: Record<string, string>) => Promise<unknown>; button?: string }) {
  const { refresh, say } = useApp(); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = e.currentTarget; setBusy(true); setError(null);
    try { await onSave(Object.fromEntries(new FormData(f)) as Record<string, string>); await refresh(); f.querySelectorAll<HTMLInputElement>('[type=password]').forEach((i) => { i.value = ''; }); say('Gespeichert'); }
    catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  return <form className="stack" onSubmit={submit}>{children}<ErrorNote text={error} /><div><button disabled={busy}>{button}</button></div></form>;
}
const Ext = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

const Mini = ({ id }: { id: string }) => <span className="mini-page" data-theme={id}><b /><i /><i className="short" /><em />{isAnime(id) && <Girl className="mini-girl" />}</span>;
function Designs() {
  const { say } = useApp(); const chosen = useDesign();
  const pick = async (id: string) => { const before = chosen; applyDesign(id); try { await api('PATCH', '/me', { design: id === 'auto' ? null : id }); } catch (e) { applyDesign(before); say((e as Error).message); } };
  return <Section title="Design" icon={Palette}><p className="muted">Gilt für dein Konto, auf jedem Gerät.</p>
    <div className="designs">{DESIGNS.map(([id, name, text]) => <button key={id} aria-pressed={id === chosen} onClick={() => pick(id)}>
      {id === 'auto' ? <span className="mini-both"><Mini id="hell" /><Mini id="dunkel" /></span> : <Mini id={id} />}<strong>{id === chosen && <Check size={16} />}{name}</strong><small>{text}</small></button>)}</div></Section>;
}

export function SettingsPage() {
  const { me, signOut, refresh, showCode, say } = useApp(); const [del, setDel] = useState(false); const [error, setError] = useState<string | null>(null);
  const drop = async (field: string) => { try { await api('PATCH', '/me', { [field]: null }); await refresh(); } catch (e) { say((e as Error).message); } };
  const key = (has: boolean, field: string) => (has ? <small>Ein Schlüssel ist gespeichert. <button type="button" className="link" onClick={() => drop(field)}>Löschen</button></small> : null);
  const disconnect = async () => { try { await api('PATCH', '/me', { steamId: '' }); await refresh(); } catch (e) { say((e as Error).message); } };
  const logout = async () => { try { await api('POST', '/logout', {}); signOut(); } catch (e) { say((e as Error).message); } };
  return <div className="narrow">
    <div className="title-row"><div><h1>{me.username}</h1><p className="muted">{me.email}</p></div><button onClick={logout}>Abmelden</button></div>
    <Designs />
    <Section title="RetroAchievements" icon={Trophy}><p>Nötig, um Retro-Spiele zu suchen. Den Schlüssel findest du in deinen <Ext href="https://retroachievements.org/settings">RetroAchievements-Einstellungen</Ext>.</p>
      <Form onSave={(d) => api('PATCH', '/me', d)}><label>Nutzername bei RetroAchievements<input name="raUser" defaultValue={me.raUser ?? ''} autoComplete="off" /></label>
        <label>API-Schlüssel<input name="raKey" type="password" autoComplete="off" placeholder={me.hasRaKey ? 'Unverändert lassen' : ''} />{key(me.hasRaKey, 'raKey')}</label></Form></Section>
    <Section title="Steam" icon={Gamepad2}>
      {me.steamId ? <><p>Verbunden mit <Ext href={`https://steamcommunity.com/profiles/${me.steamId}`}>deinem Steam-Profil</Ext>. Damit dein Fortschritt erscheint, müssen deine Spieldetails auf Steam <Ext href="https://steamcommunity.com/my/edit/settings">öffentlich sein</Ext>.</p><div><button onClick={disconnect}>Verbindung trennen</button></div></>
        : <><p>Melde dich einmal bei Steam an, dann siehst du bei jedem Spiel, welche Achievements du schon hast. Außerdem kannst du damit ein vergessenes Passwort zurücksetzen. Dein Steam-Passwort gibst du nur bei Steam ein.</p><div><button className="primary" onClick={() => startSteam()}>Mit Steam verbinden</button></div></>}
      <p><Link to="/steam-import">Alle Steam-Spiele importieren</Link></p>
      {me.hasSteamKey && <p>{key(true, 'steamKey')}</p>}</Section>
    <Section title="Passwort ändern" icon={KeyRound}><Form button="Passwort ändern" onSave={(d) => api('POST', '/me/password', d)}><label>Aktuelles Passwort<input name="password" type="password" required autoComplete="current-password" /></label><label>Neues Passwort<input name="newPassword" type="password" required minLength={8} autoComplete="new-password" /></label></Form></Section>
    <Section title="Notfallcode" icon={LifeBuoy}><p>{me.hasRecovery ? 'Mit deinem Notfallcode kannst du ein vergessenes Passwort zurücksetzen. Ein neuer Code macht den alten ungültig.' : 'Mit einem Notfallcode kannst du dein Passwort zurücksetzen, falls du es vergisst.'}</p>
      <Form button={me.hasRecovery ? 'Neuen Code erstellen' : 'Code erstellen'} onSave={async (d) => showCode((await api<{ recoveryCode: string }>('POST', '/me/recovery', d)).recoveryCode)}><label>Aktuelles Passwort<input name="password" type="password" required autoComplete="current-password" /></label></Form></Section>
    <Section title="Konto löschen" icon={Trash2}><p>Löscht deine Listen, Bewertungen, Notizen und Freundschaften endgültig.</p><div><button className="danger" onClick={() => setDel(true)}>Konto löschen</button></div></Section>
    {del && <Dialog title="Konto endgültig löschen?" onClose={() => setDel(false)}><form className="stack" onSubmit={async (e) => { e.preventDefault(); try { await api('POST', '/me/delete', Object.fromEntries(new FormData(e.currentTarget))); signOut(); } catch (x) { setError((x as Error).message); } }}>
      <label>Passwort zur Bestätigung<input name="password" type="password" required autoComplete="current-password" /></label><ErrorNote text={error} /><button className="danger solid">Endgültig löschen</button></form></Dialog>}
  </div>;
}
