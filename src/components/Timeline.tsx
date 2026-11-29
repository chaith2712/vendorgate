import { AlertTriangle, Check, FileUp, Gavel, ListTodo, Mail, UserCheck, Fingerprint } from 'lucide-react';
import type { AuditEvent } from '../engine/types';
import { fmtTime } from '../format';
import { verifyChain } from '../engine/audit';

const icon = (t: string) => {
  if (t.includes('RECEIVED')) return <FileUp size={12} />;
  if (t === 'CHECK_FINDING') return <AlertTriangle size={12} />;
  if (t === 'DECISION' || t === 'MANUAL_DECISION') return <Gavel size={12} />;
  if (t.startsWith('TASK')) return <ListTodo size={12} />;
  if (t === 'VENDOR_NOTIFIED' || t === 'INFO_REQUESTED') return <Mail size={12} />;
  return <Check size={12} />;
};
const tone = (e: AuditEvent) => (e.type === 'CHECK_FINDING' ? 'warn' : e.actor === 'REVIEWER' ? 'bad' : e.actor === 'VENDOR' ? 'muted' : '');

export function ChainBadge({ events }: { events: AuditEvent[] }) {
  const v = verifyChain(events);
  return v.ok
    ? <span className="pill ok" title="Every event hash includes the previous one. Editing any event breaks the chain."><Fingerprint size={12} />Chain verified · {events.length} events</span>
    : <span className="pill bad"><Fingerprint size={12} />Chain broken at event {v.brokenAt}</span>;
}

export function Timeline({ events, showHash = true }: { events: AuditEvent[]; showHash?: boolean }) {
  return (
    <div className="tl">
      {events.map((e) => (
        <div key={e.id} className="tl-i">
          <div className={`tl-d ${tone(e)}`}>{e.actor === 'REVIEWER' ? <UserCheck size={12} /> : icon(e.type)}</div>
          <div>
            <div className="row" style={{ gap: 8 }}><b>{e.description}</b><span className="chip">{e.actor}</span><span className="faint num" style={{ fontSize: 11 }}>{fmtTime(e.at)}</span></div>
            {Object.keys(e.data).length > 0 && <small>{Object.entries(e.data).filter(([, v]) => v !== '').map(([k, v]) => `${k}=${String(v)}`).join(' · ')}</small>}
            {showHash && <span className="hash">#{e.seq} {e.hash.slice(0, 12)} ← {e.prevHash.slice(0, 8)}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
