import { Check, Loader2 } from 'lucide-react';
import { STAGES, type StageId } from '../engine/types';
import { fmtMs } from '../format';

export function Stepper({ stages }: { stages: Record<StageId, { state: 'idle' | 'running' | 'done'; ms?: number }> }) {
  return (
    <div className="card">
      <div className="stepper" role="list" aria-label="Pipeline stages">
        {STAGES.map((s, i) => {
          const st = stages[s.id];
          return (
            <div key={s.id} className={`step ${st.state}`} role="listitem">
              <div className="dot">{st.state === 'done' ? <Check size={16} /> : st.state === 'running' ? <Loader2 size={16} className="spin" /> : i + 1}</div>
              <b>{s.label}</b>
              <small>{st.state === 'done' && st.ms !== undefined ? fmtMs(st.ms) : s.hint}</small>
            </div>
          );
        })}
      </div>
    </div>
  );
}
