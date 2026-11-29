import { useMemo, useState } from 'react';
import { Download, ShieldCheck, ShieldX } from 'lucide-react';
import { useAllRuns } from '../store/useStore';
import { Card, PageHead } from '../components/ui';
import { ChainBadge } from '../components/Timeline';
import { verifyChain } from '../engine/audit';
import { fmtDateTime } from '../format';

export default function AuditTrail() {
  const all = useAllRuns();
  const [runId, setRunId] = useState('ALL');
  const [actor, setActor] = useState('ALL');
  const [tamper, setTamper] = useState(false);
  const real = all.filter((r) => !r.seeded);
  const focus = all.find((r) => r.id === runId) ?? real[0] ?? all[0];
  const events = useMemo(() => all.filter((r) => runId === 'ALL' || r.id === runId).flatMap((r) => r.events.map((e) => ({ e, name: r.vendorName }))).filter(({ e }) => actor === 'ALL' || e.actor === actor).sort((a, b) => b.e.at.localeCompare(a.e.at)).slice(0, 300), [all, runId, actor]);
  const bad = all.filter((r) => !verifyChain(r.events).ok).length;
  const tampered = focus ? focus.events.map((e, i) => (i === 1 ? { ...e, description: e.description + ' (edited)' } : e)) : [];
  const exportJson = () => {
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(events.map((x) => x.e), null, 2)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = 'vendorgate-audit.json'; a.click(); URL.revokeObjectURL(url);
    } catch { /* downloads can be blocked in embedded viewers */ }
  };
  return (
    <div className="page">
      <PageHead title="Audit Trail" sub="Every submission, check finding, decision, task and human action, hash-chained so nothing can be edited quietly." right={<button className="btn" onClick={exportJson}><Download size={14} />Export JSON</button>} />
      <div className="grid2">
        <Card title="Chain integrity" sub={`${all.length} chains verified`}>
          <div className="row">{bad === 0 ? <span className="pill ok"><ShieldCheck size={13} />All {all.length} chains verify</span> : <span className="pill bad"><ShieldX size={13} />{bad} chains broken</span>}</div>
          <p className="muted" style={{ marginTop: 10 }}>Each event stores the hash of the one before it. Change any past event and every later hash stops matching.</p>
        </Card>
        <Card title="Try to tamper" sub={focus ? `${focus.vendorName} · ${focus.id}` : ''}>
          {focus && (
            <div className="stack">
              <div className="row"><ChainBadge events={focus.events} /> {tamper && <ChainBadge events={tampered} />}</div>
              <div className="row"><button className="btn sm" onClick={() => setTamper(!tamper)}>{tamper ? 'Reset' : 'Edit event #2 in a copy'}</button><span className="muted" style={{ fontSize: 12 }}>The original is untouched; this verifies an edited copy.</span></div>
            </div>
          )}
        </Card>
      </div>
      <Card pad={false}>
        <div className="row" style={{ padding: 14 }}>
          <select id="audit-run" value={runId} onChange={(e) => setRunId(e.target.value)} aria-label="Run filter"><option value="ALL">All runs</option>{all.slice(0, 80).map((r) => <option key={r.id} value={r.id}>{r.vendorName}{r.seeded ? ' (seeded)' : ''}</option>)}</select>
          <select id="audit-actor" value={actor} onChange={(e) => setActor(e.target.value)} aria-label="Actor filter"><option value="ALL">Any actor</option><option>SYSTEM</option><option>VENDOR</option><option>REVIEWER</option><option>AI</option></select>
          <span className="muted">{events.length} events{events.length === 300 ? ' (latest 300)' : ''}</span>
        </div>
        <div className="scroll-x">
          <table className="tbl">
            <thead><tr><th>Time</th><th>Vendor</th><th>Actor</th><th>Event</th><th>Hash</th></tr></thead>
            <tbody>{events.map(({ e, name }) => (<tr key={e.runId + e.id}><td className="muted num" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(e.at)}</td><td>{name}</td><td><span className="chip">{e.actor}</span></td><td>{e.description}<div className="faint mono" style={{ fontSize: 11 }}>{e.type}</div></td><td className="hash">{e.hash.slice(0, 12)}</td></tr>))}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
