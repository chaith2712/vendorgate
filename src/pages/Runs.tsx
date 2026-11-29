import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAllRuns } from '../store/useStore';
import { Card, PageHead, RiskBadge, StatusPill } from '../components/ui';
import { fmtDateTime, fmtMs, reasonLabel } from '../format';
import type { Status } from '../engine/types';

export default function Runs() {
  const nav = useNavigate();
  const all = useAllRuns();
  const [status, setStatus] = useState<Status | 'ALL'>('ALL');
  const [risk, setRisk] = useState('ALL');
  const [q, setQ] = useState('');
  const [reason, setReason] = useState('ALL');
  const reasons = useMemo(() => Array.from(new Set(all.flatMap((r) => r.decision.reasonCodes))).sort(), [all]);
  const rows = all.filter((r) => (status === 'ALL' || r.status === status) && (risk === 'ALL' || r.risk === risk) && (reason === 'ALL' || r.decision.reasonCodes.includes(reason)) && (!q || r.vendorName.toLowerCase().includes(q.toLowerCase()) || r.applicationId.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="page">
      <PageHead title="Runs" sub={`${all.length} onboarding runs across all vendors, newest first.`} />
      <Card pad={false}>
        <div className="row" style={{ padding: 14 }}>
          <div className="seg" role="group" aria-label="Status filter">
            {(['ALL', 'APPROVED', 'PENDING', 'REJECTED'] as const).map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s === 'ALL' ? 'All' : s[0] + s.slice(1).toLowerCase()}</button>)}
          </div>
          <select id="risk" value={risk} onChange={(e) => setRisk(e.target.value)} aria-label="Risk filter"><option value="ALL">Any risk</option><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select>
          <select id="reason" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason filter"><option value="ALL">Any reason</option>{reasons.map((r) => <option key={r} value={r}>{reasonLabel(r)}</option>)}</select>
          <div className="row" style={{ marginLeft: 'auto', position: 'relative' }}><Search size={14} style={{ position: 'absolute', left: 10 }} className="muted" /><input id="search" type="text" placeholder="Search vendor or application" value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingLeft: 30, minWidth: 240 }} /></div>
        </div>
        <div className="scroll-x">
          <table className="tbl">
            <thead><tr><th>Vendor</th><th>Application</th><th>Status</th><th>Risk</th><th>Reasons</th><th>Ver.</th><th>Cycle</th><th>Created</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="click" onClick={() => nav(`/runs/${r.id}`)}>
                  <td><b style={{ fontWeight: 600 }}>{r.vendorName}</b>{r.seeded && <span className="chip" style={{ marginLeft: 8 }}>seeded</span>}</td>
                  <td className="mono muted">{r.applicationId}</td>
                  <td><StatusPill status={r.status} /></td>
                  <td><RiskBadge risk={r.risk} /></td>
                  <td><div className="row" style={{ gap: 4 }}>{r.decision.reasonCodes.slice(0, 2).map((c) => <span key={c} className="chip">{reasonLabel(c)}</span>)}{r.decision.reasonCodes.length > 2 && <span className="chip">+{r.decision.reasonCodes.length - 2}</span>}{!r.decision.reasonCodes.length && <span className="faint">None</span>}</div></td>
                  <td className="num">v{r.currentVersion}</td>
                  <td className="num">{fmtMs(r.cycleMs)}</td>
                  <td className="muted">{fmtDateTime(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <div className="empty">No runs match these filters.</div>}
        </div>
      </Card>
    </div>
  );
}
