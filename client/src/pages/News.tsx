import { useEffect } from 'react';
import { markSeen, releases } from '../changelog';
import { day } from '../api';
import { Section } from '../ui';

export function NewsPage({ seen }: { seen: () => void }) {
  useEffect(() => { markSeen(); seen(); }, [seen]);
  return <div className="narrow"><h1>Neuigkeiten</h1>{releases.map((r) => <Section key={r.version} className="release" title={`Version ${r.version}`} aside={<span className="muted">{day(Date.parse(r.date))}</span>}>
    <ul>{r.changes.map((c) => <li key={c}>{c}</li>)}</ul></Section>)}</div>;
}
