import { api } from './api';

const KEY = 'steam-anmeldung';

/** Schickt den Nutzer zur Steam-Anmeldung. Steam leitet danach mit der bestätigten Steam-ID hierher zurück. */
export function startSteam() {
  const state = crypto.randomUUID();
  sessionStorage.setItem(KEY, state);
  const here = location.origin + location.pathname;
  const any = 'http://specs.openid.net/auth/2.0/identifier_select';
  location.assign(`https://steamcommunity.com/openid/login?${new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'checkid_setup', 'openid.identity': any, 'openid.claimed_id': any,
    'openid.return_to': `${here}?steam=${state}`, 'openid.realm': here,
  })}`);
}

// Die Antwort steht in der Adresse und wird sofort entfernt, damit sie nicht im Verlauf oder in geteilten Links landet.
const answer = new URLSearchParams(location.search);
if (answer.has('openid.mode')) history.replaceState(null, '', `${location.pathname}#/einstellungen`);

/** Liefert eine Meldung für den Nutzer oder null, wenn er gar nicht von Steam kommt. */
export async function finishSteam(): Promise<string | null> {
  if (!answer.has('openid.mode')) return null;
  const params = Object.fromEntries(answer); answer.delete('openid.mode');
  const expected = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY);
  if (params['openid.mode'] === 'cancel') return 'Steam wurde nicht verbunden';
  if (!expected || params.steam !== expected) return 'Die Steam-Anmeldung ist abgelaufen. Versuche es noch einmal.';
  try { await api('POST', '/me/steam', { params }); return 'Steam ist verbunden'; } catch (e) { return (e as Error).message; }
}
