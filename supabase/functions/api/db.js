import postgres from 'postgres';

/** Kleine Hülle um Postgres: SQL mit ? als Platzhalter, get liefert eine Zeile, all alle, run die Zahl geänderter Zeilen. */
export function openDb(url) {
  // prepare: false, weil der Supabase-Pooler keine vorbereiteten Anweisungen behält.
  const sql = postgres(url, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 10, onnotice() {} });
  const query = (text, params) => { let i = 0; return sql.unsafe(text.replace(/\?/g, () => `$${++i}`), params); };
  return {
    get: async (text, ...p) => (await query(text, p))[0],
    all: async (text, ...p) => [...await query(text, p)],
    run: async (text, ...p) => (await query(text, p)).count,
    close: () => sql.end(),
  };
}
