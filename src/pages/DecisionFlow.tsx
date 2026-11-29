import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useAllRuns } from '../store/useStore';
import { Card, CheckStatusPill, PageHead, SeverityChip, SourceBadge } from '../components/ui';
import { RULES } from '../engine/rules';
import { STAGES, type StageId } from '../engine/types';
import { isNonPassing } from '../engine/decision';

const NOTE: Partial<Record<StageId, string>> = {
  received: 'The submission is hashed, assigned an application ID and logged. Resubmissions are diffed against the previous version.',
  decided: 'Policy v1.0 turns check results into a status, a risk level, reason codes, tasks and a vendor message.',
};

export default function DecisionFlow() {
  const all = useAllRuns();
  const real = all.filter((r) => !r.seeded);
  const [runId, setRunId] = useState<string>('');
  const [sel, setSel] = useState<StageId>('validated');
  const run = all.find((r) => r.id === (runId || real[0]?.id));
  const rules = RULES.filter((r) => r.stage === sel);
  const stageTone = (id: StageId) => {
    if (!run) return '';
    const cs = run.checks.filter((c) => c.stage === id);
    if (!cs.length) return run.decision.status ? 'ok' : '';
    if (cs.some((c) => isNonPassing(c) && c.effect === 'REJECT')) return 'bad';
    return cs.some(isNonPassing) ? 'warn' : 'ok';
  };
  return (
    <div className="page">
      <PageHead title="Decision Flow" sub="The policy as a picture. Pick a run to see which stages raised findings." right={
        <select id="flow-run" value={run?.id ?? ''} onChange={(e) => setRunId(e.target.value)} aria-label="Highlight run" style={{ minWidth: 260 }}>
          {real.length === 0 && <option value="">No runs yet</option>}
          {real.map((r) => <option key={r.id} value={r.id}>{r.vendorName} · {r.status}</option>)}
        </select>
      } />
      <Card title="Pipeline" sub="Click a stage to see its rules">
        <div className="flow">
          {STAGES.map((s, i) => {
            const n = RULES.filter((r) => r.stage === s.id).length;
            const f = run ? run.checks.filter((c) => c.stage === s.id && isNonPassing(c)).length : 0;
            return (
              <div key={s.id} style={{ display: 'contents' }}>
                <div className={`node ${sel === s.id ? 'sel' : ''} ${stageTone(s.id)}`} onClick={() => setSel(s.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(s.id)}>
                  <div className="lbl">Stage {i + 1}</div><b>{s.label}</b>
                  <div className="muted" style={{ fontSize: 12 }}>{n ? `${n} checks` : s.hint}</div>
                  {run && f > 0 && <div className="pill warn" style={{ marginTop: 6 }}>{f} finding{f > 1 ? 's' : ''}</div>}
                </div>
                {i < STAGES.length - 1 && <div className="arrow"><ChevronRight size={18} /></div>}
              </div>
            );
          })}
        </div>
      </Card>

      <Card title={`${STAGES.find((s) => s.id === sel)!.label}: rules`} sub={rules.length ? 'Severity and effect say what a non-pass does' : undefined} pad={false}>
        {NOTE[sel] && <div className="card-b muted">{NOTE[sel]}</div>}
        {rules.length > 0 && (
          <div className="scroll-x">
            <table className="tbl">
              <thead><tr><th>Rule</th><th>Source</th><th>Severity</th><th>If it fails</th><th>Reads</th>{run && <th>This run</th>}</tr></thead>
              <tbody>
                {rules.map((r) => {
                  const c = run?.checks.find((x) => x.ruleId === r.id);
                  return (
                    <tr key={r.id}>
                      <td><b style={{ fontWeight: 600 }}>{r.title}</b> <span className="faint mono" style={{ fontSize: 11 }}>{r.id}</span></td>
                      <td><SourceBadge source={r.source} /></td>
                      <td><SeverityChip sev={r.severity} /></td>
                      <td><span className={`pill ${r.defaultEffect === 'REJECT' ? 'bad' : 'warn'}`}>{r.defaultEffect === 'REJECT' ? 'Reject' : 'Pending'}</span></td>
                      <td className="mono muted" style={{ fontSize: 11 }}>{r.inputs.length ? r.inputs.join(', ') : (r.dependsOn ?? []).join(', ')}</td>
                      {run && <td>{c ? <CheckStatusPill status={c.status} reused={c.reused} /> : '—'}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid3">
        <Card title="Rejected"><p>Only when a check with the <b>reject</b> effect fails: an exact watchlist match, a cancelled GST registration, or an identity conflict corroborated by two or more independent signals.</p></Card>
        <Card title="Pending"><p>Any other non-passing blocking check. Includes <b>unavailable</b> checks: if a registry is down or a scan is unreadable, the answer is pending, never approved (fail closed). Each finding becomes a task with an owner.</p></Card>
        <Card title="Approved"><p>Every blocking check passed or is not applicable. Risk is the highest severity among unresolved findings, so an approval is always low risk.</p></Card>
      </div>
    </div>
  );
}
