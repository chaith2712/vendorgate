import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, MailQuestion, RefreshCw, RotateCcw, X, Info } from 'lucide-react';
import { useAllRuns, useStore } from '../store/useStore';
import { SCENARIO_BY_ID } from '../engine/scenarios';
import { Card, PageHead, StatusPill } from '../components/ui';
import { DecisionBanner, EmailDraft, TaskList } from '../components/Decision';
import { ChecksByStage } from '../components/LiveStream';
import { DocumentCard } from '../components/Docs';
import { Stepper } from '../components/Stepper';
import { ChainBadge, Timeline } from '../components/Timeline';
import { fmtDateTime } from '../format';

export default function RunDetail() {
  const { id } = useParams();
  const all = useAllRuns();
  const run = all.find((r) => r.id === id);
  const { live, resubmit, retryRegistry, reviewerAction, say } = useStore();
  const [only, setOnly] = useState(false);
  const [mode, setMode] = useState<null | 'APPROVE' | 'REJECT' | 'REQUEST_INFO'>(null);
  const [reason, setReason] = useState('');

  if (!run) return <div className="page"><div className="empty">Run not found. <Link to="/runs" style={{ color: 'var(--accent)' }}>Back to runs</Link></div></div>;
  const sc = run.scenarioId ? SCENARIO_BY_ID[run.scenarioId] : undefined;
  const streaming = live && live.runId === run.id && live.phase === 'running' ? live : null;
  const pending = run.status === 'PENDING';
  const canAct = pending && !run.seeded && !streaming;
  const canResubmit = canAct && !!sc?.resubmission && run.currentVersion === 1;
  const hasRetry = canAct && run.tasks.some((t) => t.key === 'sys:retry' && t.status === 'OPEN');

  const submitReviewer = () => {
    if (!mode) return;
    if (reason.trim().length < 10) { say('Add a reason of at least 10 characters. It goes in the audit trail.'); return; }
    reviewerAction(run.id, mode, reason.trim());
    setMode(null); setReason('');
  };

  return (
    <div className="page">
      <Link to="/runs" className="muted row" style={{ fontSize: 12 }}><ArrowLeft size={13} />All runs</Link>
      <PageHead title={run.vendorName} sub={<span className="mono">{run.applicationId} · {run.id} · v{run.currentVersion} · {fmtDateTime(run.createdAt)}{run.seeded ? ' · seeded demo run' : ''}</span>} right={<StatusPill status={run.status} />} />

      {streaming && (<><Stepper stages={streaming.stages} /><Card title="Re-running affected checks" sub="Only checks whose inputs changed run again; the rest are reused."><ChecksByStage checks={streaming.checks} /></Card></>)}

      {!streaming && <DecisionBanner d={run.decision} cycleMs={run.cycleMs} version={run.currentVersion} />}

      {canAct && (
        <Card title="Next actions" sub="Simulate the other side of the workflow, or act as the reviewer">
          <div className="row">
            {canResubmit && sc?.resubmission && (
              <button className="btn primary" onClick={() => resubmit(run.id, sc.resubmission!.apply(run.submission), sc.resubmission!.note)}><RotateCcw size={14} />Simulate vendor resubmission</button>
            )}
            {hasRetry && <button className="btn" onClick={() => retryRegistry(run.id)}><RefreshCw size={14} />Retry registry now</button>}
            <button className="btn good" onClick={() => setMode('APPROVE')}><Check size={14} />Approve with reason</button>
            <button className="btn danger" onClick={() => setMode('REJECT')}><X size={14} />Reject</button>
            <button className="btn" onClick={() => setMode('REQUEST_INFO')}><MailQuestion size={14} />Request info</button>
          </div>
          {canResubmit && sc?.resubmission && <p className="muted" style={{ marginTop: 8 }}><Info size={12} style={{ verticalAlign: -1 }} /> Resubmission: {sc.resubmission.note}.</p>}
          {mode && (
            <div className="stack" style={{ marginTop: 12 }}>
              <label htmlFor="reason" className="lbl">{mode === 'APPROVE' ? 'Why is it safe to approve?' : mode === 'REJECT' ? 'Why reject?' : 'What do you need from the vendor?'}</label>
              <textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Recorded in the tamper-evident audit trail" />
              <div className="row"><button className="btn primary sm" onClick={submitReviewer}>Confirm</button><button className="btn sm" onClick={() => { setMode(null); setReason(''); }}>Cancel</button></div>
            </div>
          )}
        </Card>
      )}
      {run.seeded && <div className="muted"><Info size={12} style={{ verticalAlign: -1 }} /> This is seeded history for the dashboard, so actions are disabled. Run a sample vendor from Live Run to get a fully interactive run.</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: 16 }}>
        <Card title="Checks" sub={`${run.checks.length} total · ${run.checks.filter((c) => c.reused).length} reused`} right={<label className="row muted" style={{ fontSize: 12 }}><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} id="only" />Findings only</label>}>
          <ChecksByStage checks={run.checks} onlyFindings={only} openFindings />
        </Card>
        <div className="stack">
          <Card title="Tasks"><TaskList tasks={run.tasks} /></Card>
          {run.vendorEmail && <Card title="Message to the vendor"><EmailDraft email={run.vendorEmail} /></Card>}
          <Card title="Versions" sub="Each resubmission re-runs only what changed">
            <div className="stack" style={{ gap: 8 }}>
              {run.versions.map((v, i) => (
                <div key={i} className="row" style={{ justifyContent: 'space-between' }}>
                  <div><b>v{v.version}</b> <span className="muted">· {v.note}</span><div className="faint" style={{ fontSize: 11 }}>{fmtDateTime(v.at)}{v.changedPaths.length ? ` · changed: ${v.changedPaths.join(', ')}` : ''}</div></div>
                  <div className="row"><span className="chip num">{v.rerun} of {v.total} re-run</span><StatusPill status={v.status} /></div>
                </div>
              ))}
            </div>
          </Card>
          {!run.seeded && <Card title="Documents"><div className="docs" style={{ gridTemplateColumns: '1fr' }}>{run.submission.documents.map((d) => <DocumentCard key={d.id} d={d} s={run.submission} />)}</div></Card>}
        </div>
      </div>

      <Card title="Audit trail" sub="Immutable stage log: rule fired, values, actor, timestamp" right={<ChainBadge events={run.events} />}><Timeline events={run.events} /></Card>
    </div>
  );
}
