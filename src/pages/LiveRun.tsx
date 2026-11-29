import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Loader2, ArrowRight } from 'lucide-react';
import { SCENARIOS } from '../engine/scenarios';
import type { Submission } from '../engine/types';
import { useStore } from '../store/useStore';
import { Card, PageHead, StatusPill } from '../components/ui';
import { Stepper } from '../components/Stepper';
import { DocumentCard, FieldTable } from '../components/Docs';
import { ChecksByStage } from '../components/LiveStream';
import { DecisionBanner, EmailDraft, TaskList } from '../components/Decision';
import { STAGES } from '../engine/types';

export default function LiveRun() {
  const nav = useNavigate();
  const { live, runs, settings, setSetting, startRun } = useStore();
  const [scId, setScId] = useState('S01');
  const [custom, setCustom] = useState('');
  const [err, setErr] = useState('');
  const [shown, setShown] = useState<string | null>(null);

  const sc = SCENARIOS.find((s) => s.id === scId);
  const parsed = useMemo<Submission | null>(() => {
    if (sc) return sc.submission;
    try { return JSON.parse(custom) as Submission; } catch { return null; }
  }, [sc, custom]);

  const mine = live && live.runId === shown ? live : null;
  const running = mine?.phase === 'running';
  const run = runs.find((r) => r.id === shown);
  const idle = Object.fromEntries(STAGES.map((s) => [s.id, { state: 'idle' as const }])) as NonNullable<typeof mine>['stages'];

  const go = async () => {
    if (!parsed) { setErr('That is not valid submission JSON.'); return; }
    const p = startRun({ submission: parsed, scenarioId: sc?.id });
    setShown(useStore.getState().live!.runId);
    await p;
  };
  const pick = (v: string) => {
    setScId(v); setShown(null); setErr('');
    if (v === 'custom') setCustom(JSON.stringify(SCENARIOS[0].submission, null, 2));
  };
  const extracted = mine && (mine.stages.extracted.state === 'done');

  return (
    <div className="page">
      <PageHead title="Live Run" sub="Choose a vendor submission and watch it move from documents to a defensible decision." right={
        <button className="btn primary" onClick={go} disabled={running || !parsed}>{running ? <Loader2 size={15} className="spin" /> : <Play size={15} />}{running ? 'Processing…' : 'Process submission'}</button>
      } />

      <Card pad>
        <div className="row" style={{ paddingTop: 14 }}>
          <span className="lbl">Sample vendor</span>
          <select id="scenario" value={scId} onChange={(e) => pick(e.target.value)} style={{ minWidth: 320 }} aria-label="Sample vendor">
            {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.n}. {s.label} · {s.vendorName}</option>)}
            <option value="custom">Custom submission (paste JSON)…</option>
          </select>
          {sc && <span className={`pill ${sc.expected === 'APPROVED' ? 'ok' : sc.expected === 'PENDING' ? 'warn' : 'bad'}`}>Expected: {sc.expected}</span>}
          <label className="row muted" style={{ marginLeft: 'auto', fontSize: 12 }}>
            <input type="checkbox" id="fast" checked={settings.fast} onChange={(e) => setSetting('fast', e.target.checked)} /> Fast mode
          </label>
        </div>
        {sc && <p className="muted" style={{ marginTop: 8 }}>{sc.proves}</p>}
        {!sc && (
          <div style={{ marginTop: 10 }}>
            <textarea id="custom" rows={10} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Custom submission JSON" />
            {(err || !parsed) && <div style={{ color: 'var(--bad)', marginTop: 6 }}>{err || 'Invalid JSON. Fix it to enable Process.'}</div>}
          </div>
        )}
      </Card>

      <Stepper stages={mine?.stages ?? idle} />

      <div className="grid2">
        <Card title="Source documents" sub="What arrived. Red marks a value that disagrees with the form.">
          {parsed ? <div className="docs">{parsed.documents.map((d) => <DocumentCard key={d.id} d={d} s={parsed} />)}</div> : <div className="empty">Enter a valid submission.</div>}
        </Card>
        <Card title="Extracted fields" sub="What the system read, with per-field confidence">
          {parsed && (extracted || mine?.phase === 'done') ? <FieldTable s={parsed} /> : <div className="empty">Fields appear once extraction completes.</div>}
        </Card>
      </div>

      {mine && (
        <Card title="Checks" sub={`${mine.checks.length} of 18 · expand any card for evidence`} right={running ? <Loader2 size={16} className="spin" /> : undefined}>
          <ChecksByStage checks={mine.checks} openFindings />
        </Card>
      )}

      {mine?.phase === 'done' && mine.result && (
        <>
          <DecisionBanner d={run?.decision ?? mine.result.decision} cycleMs={mine.result.cycleMs} />
          <div className="grid2">
            <Card title="What happens next" sub="Tasks created from the open findings"><TaskList tasks={run?.tasks ?? mine.result.tasks} /></Card>
            <Card title="Message to the vendor" sub={run?.status === 'PENDING' ? 'Tells them exactly what is needed, and nothing they should not know' : undefined}>
              {(run?.vendorEmail ?? mine.result.email) ? <EmailDraft email={(run?.vendorEmail ?? mine.result.email)!} /> : <div className="empty">No vendor message needed.</div>}
            </Card>
          </div>
          <div className="row">
            {run && <button className="btn primary" onClick={() => nav(`/runs/${run.id}`)}>Open run detail <ArrowRight size={14} /></button>}
            {run && <StatusPill status={run.status} />}
            {run?.status === 'PENDING' && sc?.resubmission && <span className="muted">This one can be resolved: open the run detail to simulate the vendor's resubmission.</span>}
          </div>
        </>
      )}
    </div>
  );
}
