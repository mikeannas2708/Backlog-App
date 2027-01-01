import { api } from './api';

const KEY = 'steam-anmeldung';

/** Schickt den Nutzer zur Steam-Anmeldung. Steam leitet danach mit der bestätigten Steam-ID hierher zurück. */
export function startSteam(purpose: 'verbinden' | 'passwort' = 'verbinden') {
  const state = crypto.randomUUID();
  sessionStorage.setItem(KEY, state);
  const here = location.origin + location.pathname;
  const any = 'http://specs.openid.net/auth/2.0/identifier_select';
  location.assign(`https://steamcommunity.com/openid/login?${new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'checkid_setup', 'openid.identity': any, 'openid.claimed_id': any,
    'openid.return_to': `${here}?steam=${state}&zweck=${purpose}`, 'openid.realm': here,
  })}`);
}

// Die Antwort steht in der Adresse und wird sofort entfernt, damit sie nicht im Verlauf oder in geteilten Links landet.
const answer = new URLSearchParams(location.search);
const forReset = answer.get('zweck') === 'passwort';
if (answer.has('openid.mode')) history.replaceState(null, '', `${location.pathname}#${forReset ? '/passwort-vergessen' : '/einstellungen'}`);

/** Die Antwort von Steam gibt es nur einmal. Sie zählt nur, wenn dieser Browser die Anmeldung selbst begonnen hat. */
function take() {
  const params = Object.fromEntries(answer); answer.delete('openid.mode');
  const expected = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY);
  return { params, cancelled: params['openid.mode'] === 'cancel', valid: !!expected && params.steam === expected };
}
const EXPIRED = 'Die Steam-Anmeldung ist abgelaufen. Versuche es noch einmal.';

export type ResetAccount = { username: string; ticket: string };
/** Nach der Steam-Anmeldung für „Passwort vergessen“: die Konten, deren Passwort geändert werden darf. */
export const resetPending = () => forReset && answer.has('openid.mode');
export async function finishReset(): Promise<ResetAccount[]> {
  const { params, cancelled, valid } = take();
  if (cancelled) return [];
  if (!valid) throw new Error(EXPIRED);
  return (await api<{ accounts: ResetAccount[] }>('POST', '/reset/steam', { params })).accounts;
}

/** Liefert eine Meldung für den Nutzer oder null, wenn er gar nicht von Steam kommt. */
export async function finishSteam(): Promise<string | null> {
  if (forReset || !answer.has('openid.mode')) return null;
  const { params, cancelled, valid } = take();
  if (cancelled) return 'Steam wurde nicht verbunden';
  if (!valid) return EXPIRED;
  try { await api('POST', '/me/steam', { params }); return 'Steam ist verbunden'; } catch (e) { return (e as Error).message; }
}
