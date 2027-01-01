import { useEffect } from 'react';
import { markSeen, releases } from '../changelog';
import { day } from '../api';

export function NewsPage({ seen }: { seen: () => void }) {
  useEffect(() => { markSeen(); seen(); }, [seen]);
  return <div className="narrow"><h1>Neuigkeiten</h1>{releases.map((r) => <section key={r.version} className="release">
    <h2>Version {r.version}</h2><p className="muted">{day(Date.parse(r.date))}</p><ul>{r.changes.map((c) => <li key={c}>{c}</li>)}</ul></section>)}</div>;
}
