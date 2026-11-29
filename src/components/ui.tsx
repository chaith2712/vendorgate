import type { ReactNode } from 'react';
import { AlertTriangle, BadgeCheck, CheckCircle2, CircleSlash, Clock3, ShieldAlert, XCircle, Sparkles, Globe2, Ruler } from 'lucide-react';
import type { CheckStatus, Risk, Source, Status } from '../engine/types';

export function StatusPill({ status }: { status: Status }) {
  const m = { APPROVED: ['ok', 'Approved', <CheckCircle2 size={13} key="i" />], PENDING: ['warn', 'Pending', <Clock3 size={13} key="i" />], REJECTED: ['bad', 'Rejected', <XCircle size={13} key="i" />] } as const;
  const [cls, label, icon] = m[status];
  return <span className={`pill ${cls}`}>{icon}{label}</span>;
}

export function CheckStatusPill({ status, reused }: { status: CheckStatus; reused?: boolean }) {
  const m: Record<CheckStatus, [string, string]> = { PASSED: ['ok', 'Passed'], FLAGGED: ['warn', 'Flagged'], FAILED: ['bad', 'Failed'], UNAVAILABLE: ['warn', 'Unavailable'], N_A: ['neutral', 'N/A'] };
  const [cls, label] = m[status];
  return <span className={`pill ${cls}`}>{reused ? 'Reused · ' : ''}{label}</span>;
}

export function RiskBadge({ risk }: { risk: Risk }) {
  const cls = risk === 'LOW' ? 'ok' : risk === 'MEDIUM' ? 'warn' : risk === 'HIGH' ? 'bad' : 'crit';
  return <span className={`pill ${cls}`}><ShieldAlert size={12} />{risk[0] + risk.slice(1).toLowerCase()} risk</span>;
}

export function SeverityChip({ sev }: { sev: string }) {
  return <span className="chip">{sev[0] + sev.slice(1).toLowerCase()}</span>;
}

export function SourceBadge({ source }: { source: Source }) {
  if (source === 'AI_ASSISTED') return <span className="src ai" title="AI writes the explanation. The score and threshold come from the rule.">AI-ASSISTED</span>;
  if (source === 'EXTERNAL_MOCK') return <span className="src ext" title="Simulated external registry in this demo">EXTERNAL · MOCK</span>;
  return <span className="src" title="Deterministic rule">RULE</span>;
}

export function Kpi({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'ok' | 'warn' | 'bad' }) {
  return (
    <div className="card kpi">
      <div className="lbl">{label}</div>
      <div className="v" style={tone ? { color: `var(--${tone})` } : undefined}>{value}</div>
      {hint && <div className="d">{hint}</div>}
    </div>
  );
}

export function Card({ title, sub, right, children, pad = true }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; pad?: boolean }) {
  return (
    <section className="card">
      {(title || right) && (
        <div className="card-h">
          <div><h3>{title}</h3>{sub && <small>{sub}</small>}</div>
          {right}
        </div>
      )}
      <div className={pad ? 'card-b' : ''}>{children}</div>
    </section>
  );
}

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {right && <div className="row">{right}</div>}
    </div>
  );
}

export const AiMark = () => <span className="chip" style={{ color: 'var(--info)' }}><Sparkles size={11} />AI</span>;
export const Icons = { AlertTriangle, BadgeCheck, CheckCircle2, CircleSlash, Clock3, XCircle, Globe2, Ruler };
