import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

/** Postgres ohne Installation, für Tests und zum Entwickeln. Ohne Ordner bleibt alles im Arbeitsspeicher. */
export async function startDatabase({ port, dir } = {}) {
  const pg = await PGlite.create(dir);
  const { rows } = await pg.query("SELECT 1 FROM information_schema.schemata WHERE schema_name = 'app'");
  if (!rows.length) {
    const migrations = path.resolve(import.meta.dirname, '../supabase/migrations');
    for (const f of fs.readdirSync(migrations).sort()) await pg.exec(fs.readFileSync(path.join(migrations, f), 'utf8'));
  }
  const server = new PGLiteSocketServer({ db: pg, port, host: '127.0.0.1' });
  await server.start();
  return { url: `postgres://postgres@127.0.0.1:${port}/postgres?sslmode=disable`, stop: async () => { await server.stop(); await pg.close(); } };
}
