import { useCallback, useEffect, useRef, useState } from 'react';

export type Status = 'backlog' | 'playing' | 'done' | 'dropped' | 'wishlist';
export type Price = { free?: true; currency: string; initial: number; final: number; discount: number };
export type Offer = Price & { shop: string; url: string };
export type Platform = { id: number; name: string };
export type Game = {
  id: number; source: 'steam' | 'ra' | 'igdb' | 'manual'; extId: string; title: string; cover: string | null; header: string | null;
  description: string | null; descriptionSource: string | null; genres: string[];
  trailer: { youtube?: string; hls?: string; mp4?: string; poster?: string; name?: string } | null;
  platform: string | null; platforms: Platform[]; developer: string | null; released: string | null; price: Price | null; offers: Offer[]; storeUrl: string | null; byHand: boolean; editable?: boolean;
};
export type Guide = { title: string; url: string; site?: string; missable?: boolean };
export type Progress = { unlocked: number; total: number };
export type Entry = {
  id: number; status: Status; rating: number | null; favorite: boolean; achievements: Progress | null; tags: string[]; finishedAt: number | null; createdAt: number;
  notes: string; guides: Guide[]; trailerUrl: string | null; trailerId: string | null; description: string | null;
};
export type Item = { game: Game; entry: Entry };
export type Version = { source: 'steam' | 'ra' | 'igdb'; extId: string; name: string; entry: { gameId: number; status: Status } | null };
export type SearchHit = { title: string; cover: string | null; year: number | null; options: Version[] };
export type Achievement = {
  set: { dlc: string | null; name: string } | null;
  id: string; title: string; desc: string; icon: string | null; hidden: boolean; percent: number | null; points?: number;
  unlocked: boolean | null; unlockedAt: number | null; missable: { official: boolean; mine: boolean; friends: string[]; guide: { title: string; url: string } | null };
};
export type Me = {
  design: string | null; background: string | null;
  bio: string; id: number; email: string; username: string; steamId: string | null; hasSteamKey: boolean; raUser: string | null; hasRaKey: boolean; hasRecovery: boolean;
  inviteCode: string | null; share: { backlog: boolean; done: boolean; wishlist: boolean }; badges: { recommendations: number; requests: number };
};
export type Person = { id: number; username: string };

export const STATUS: Record<Status, string> = { backlog: 'Backlog', playing: 'Spiele ich gerade', done: 'Durchgespielt', dropped: 'Abgebrochen', wishlist: 'Wishlist' };

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';
const KEY = 'sitzung';
export const session = {
  get: () => localStorage.getItem(KEY) ?? '',
  set: (token: string) => localStorage.setItem(KEY, token),
  clear: () => localStorage.removeItem(KEY),
};

export async function api<T = { ok: true }>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, { method, headers: { ...(session.get() ? { 'X-Sitzung': session.get() } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch { throw new ApiError(0, 'Keine Verbindung zum Server. Prüfe dein Internet und versuche es noch einmal.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') session.clear();
    if (res.status === 401 && path !== '/login' && path !== '/me') window.dispatchEvent(new Event('abgemeldet'));
    throw new ApiError(res.status, data.error ?? 'Da ist etwas schiefgelaufen.');
  }
  if (data.token) session.set(data.token);
  return data;
}

/** Lädt Daten und verwirft Antworten, die durch eine neuere Anfrage überholt sind. */
export function useLoad<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data?: T; error?: string }>({ path });
  const run = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++run.current;
    if (!path) return;
    try { const data = await api<T>('GET', path); if (mine === run.current) setState({ path, data }); }
    catch (e) { if (mine === run.current) setState((s) => ({ path, data: s.path === path ? s.data : undefined, error: (e as Error).message })); }
  }, [path]);
  useEffect(() => { reload(); return () => { run.current++; }; }, [reload]);
  const current = state.path === path ? state : { path };
  const setData = useCallback((f: (d: T) => T) => setState((s) => (s.data ? { ...s, data: f(s.data) } : s)), []);
  return { data: (current as typeof state).data, error: (current as typeof state).error, reload, setData };
}

/** Alle Achievements eines Spiels freigeschaltet. */
export const perfect = (e: Pick<Entry, 'achievements'> | null) => !!e?.achievements && e.achievements.unlocked >= e.achievements.total;

let synced = '';
/** Holt einmal pro Besuch den Achievement-Fortschritt nach, den eigenen oder den eines Freundes, in kleinen Schritten, damit Steam nicht bremst. */
export function useProgressSync(ready: boolean, apply: (renew: (item: Item) => Item) => void, friend?: string) {
  const latest = useRef(apply); latest.current = apply;
  useEffect(() => {
    const who = `${session.get()}|${friend ?? ''}`; if (!ready || synced === who) return;
    const mine = synced = who; let stop = false;
    (async () => {
      for (let i = 0; i < 80 && !stop; i++) {
        const { updated, covers, more } = await api<{ updated: { gameId: number; achievements: Progress | null }[]; covers: { gameId: number; cover: string }[]; more: boolean }>('POST', `/achievements/sync${friend ? `?von=${friend}` : ''}`, {});
        const progress = new Map(updated.map((u) => [u.gameId, u.achievements])); const pictures = new Map(covers.map((c) => [c.gameId, c.cover]));
        if (!stop && (progress.size || pictures.size)) latest.current(({ game, entry }) => ({
          game: pictures.has(game.id) ? { ...game, cover: pictures.get(game.id)! } : game,
          entry: progress.has(game.id) ? { ...entry, achievements: progress.get(game.id)! } : entry,
        }));
        if (!more) return;
        await new Promise((r) => { setTimeout(r, 1000); });
      }
    })().catch(() => { /* beim nächsten Besuch noch einmal */ });
    return () => { stop = true; if (synced === mine) synced = ''; };
  }, [ready, friend]);
}

/** Alle bekannten Preise eines Spiels, der günstigste zuerst. */
export const offersOf = (g: Game): Offer[] => [...(g.price && g.storeUrl ? [{ ...g.price, ...(g.price.free && { final: 0, initial: 0, discount: 0, currency: 'EUR' }), shop: 'Steam', url: g.storeUrl }] : []), ...g.offers].sort((a, b) => a.final - b.final);

export const euro = (cents: number, currency = 'EUR') => new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(cents / 100);
export const day = (ms: number) => new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }).format(ms);
/** „vor 5 Minuten“, nach einer Woche das Datum. */
export const ago = (ms: number) => {
  const min = Math.max(0, (Date.now() - ms) / 60e3); const f = new Intl.RelativeTimeFormat('de', { numeric: 'auto' });
  if (min < 1) return 'gerade eben';
  return min < 60 ? f.format(-Math.floor(min), 'minute') : min < 1440 ? f.format(-Math.floor(min / 60), 'hour') : min < 10080 ? f.format(-Math.floor(min / 1440), 'day') : day(ms);
};
export const decimal = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
