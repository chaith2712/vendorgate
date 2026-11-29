import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight, Lock, Sparkles } from 'lucide-react';
import type { Check } from '../engine/types';
import { CheckStatusPill, SeverityChip, SourceBadge } from './ui';
import { evValue, humanKey } from '../format';

export function CheckCard({ c, open: initial = false }: { c: Check; open?: boolean }) {
  const [open, setOpen] = useState(initial);
  const ev = Object.entries(c.evidence);
  const internal = c.evidence.internalOnly === true;
  return (
    <div className={`check s-${c.status} ${c.reused ? 'reused' : ''}`}>
      <div className="check-h" onClick={() => setOpen(!open)} role="button" tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setOpen(!open)} aria-expanded={open}>
        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        <CheckStatusPill status={c.status} reused={c.reused} />
        <span className="t">{c.title} <span className="faint mono" style={{ fontSize: 11 }}>{c.ruleId}</span></span>
        {internal && <span className="chip" title="Never shown to the vendor"><Lock size={11} />Internal only</span>}
        <SourceBadge source={c.source} />
        <SeverityChip sev={c.severity} />
        {c.blocking && c.effect !== 'NONE' && <span className="chip">{c.effect === 'REJECT' ? 'Can reject' : 'Blocking'}</span>}
      </div>
      <div className="check-m">{c.message}</div>
      {open && (
        <div className="check-x">
          {ev.length > 0 && (
            <div>
              <div className="lbl" style={{ marginBottom: 6 }}>Evidence</div>
              <dl className="kv">{ev.map(([k, v]) => (<Fragment key={k}><dt>{humanKey(k)}</dt><dd>{evValue(v)}</dd></Fragment>))}</dl>
            </div>
          )}
          {c.steps && c.steps.length > 0 && (
            <div>
              <div className="lbl" style={{ marginBottom: 6 }}>Normalisation steps</div>
              <div className="row">{c.steps.map((s) => <span key={s} className="chip mono">{s}</span>)}</div>
            </div>
          )}
          {c.aiExplanation && (
            <div>
              <div className="lbl" style={{ marginBottom: 6 }}><Sparkles size={11} style={{ verticalAlign: -1 }} /> Why (AI explanation, advisory only)</div>
              <div>{c.aiExplanation}</div>
            </div>
          )}
          <div className="faint" style={{ fontSize: 11 }}>
            Rule {c.ruleId} v{c.ruleVersion} · {c.durationMs} ms{c.reused ? ` · reused from v${c.reusedFromVersion}` : ''} · reads: {c.inputs.length ? c.inputs.join(', ') : 'other checks'}
          </div>
        </div>
      )}
    </div>
  );
}
