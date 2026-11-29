import { useState } from 'react';
import { CheckCircle2, Clock3, Copy, Lock, Mail, XCircle, Sparkles } from 'lucide-react';
import type { Decision, Task, VendorEmail } from '../engine/types';
import { ASSIGNEE_LABEL, fmtMs, reasonLabel, ageDays } from '../format';
import { RiskBadge } from './ui';

export function DecisionBanner({ d, cycleMs, version }: { d: Decision; cycleMs: number; version?: number }) {
  const Icon = d.status === 'APPROVED' ? CheckCircle2 : d.status === 'PENDING' ? Clock3 : XCircle;
  return (
    <div className={`banner ${d.status}`}>
      <div className="ic"><Icon size={24} /></div>
      <div className="stack" style={{ gap: 6 }}>
        <div className="row" style={{ gap: 10 }}>
          <h2>{d.status === 'APPROVED' ? 'Approved' : d.status === 'PENDING' ? 'Pending' : 'Rejected'}</h2>
          <RiskBadge risk={d.risk} />
          {d.method === 'MANUAL' && <span className="chip">Manual decision</span>}
        </div>
        <div>{d.summary}</div>
        {d.reasonCodes.length > 0 && <div className="row" style={{ gap: 6 }}>{d.reasonCodes.map((c) => <span key={c} className="chip mono" title={reasonLabel(c)}>{c}</span>)}</div>}
      </div>
      <div className="muted" style={{ textAlign: 'right', fontSize: 12 }}>
        <div>Policy v{d.policyVersion}{version ? ` · v${version}` : ''}</div>
        <div className="num">Cycle {fmtMs(cycleMs)}</div>
        <div>Decided by {d.decidedBy}</div>
      </div>
    </div>
  );
}

export function TaskList({ tasks }: { tasks: Task[] }) {
  if (!tasks.length) return <div className="empty">No tasks. Nothing is needed from anyone.</div>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      {tasks.map((t) => (
        <div key={t.id} className="check" style={{ opacity: t.status === 'OPEN' ? 1 : 0.6 }}>
          <div className="check-h" style={{ cursor: 'default' }}>
            <span className={`pill ${t.status === 'OPEN' ? 'warn' : t.status === 'DONE' ? 'ok' : 'neutral'}`}>{t.status === 'OPEN' ? 'Open' : t.status === 'DONE' ? 'Resolved' : 'Cancelled'}</span>
            <span className="t">{t.title}</span>
            <span className="chip">{ASSIGNEE_LABEL[t.assignee]}</span>
            {!t.visibleToVendor && t.assignee !== 'SYSTEM' && <span className="chip" title="The vendor is not told about this task"><Lock size={11} />Internal only</span>}
            <span className="faint num" style={{ fontSize: 11 }}>{t.status === 'OPEN' ? `due in ${Math.max(0, 5 - ageDays(t.createdAt))}d` : ''}</span>
          </div>
          <div className="check-m muted">{t.description}</div>
        </div>
      ))}
    </div>
  );
}

export function EmailDraft({ email }: { email: VendorEmail }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(`Subject: ${email.subject}\n\n${email.body}`); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row"><Mail size={15} className="muted" /><b>{email.subject}</b></div>
        <div className="row">
          <span className="chip" style={email.generatedBy === 'AI' ? { color: 'var(--info)' } : undefined}>{email.generatedBy === 'AI' ? <><Sparkles size={11} />AI-drafted</> : 'Template'}</span>
          <button className="btn sm" onClick={copy}><Copy size={13} />{copied ? 'Copied' : 'Copy'}</button>
        </div>
      </div>
      <div className="email">{email.body}</div>
    </div>
  );
}
