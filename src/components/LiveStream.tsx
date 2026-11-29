import { STAGES, type Check, type StageId } from '../engine/types';
import { CheckCard } from './CheckCard';

export function ChecksByStage({ checks, onlyFindings = false, openFindings = false }: { checks: Check[]; onlyFindings?: boolean; openFindings?: boolean }) {
  const shown = onlyFindings ? checks.filter((c) => c.status !== 'PASSED' && c.status !== 'N_A') : checks;
  const stages = STAGES.filter((s) => shown.some((c) => c.stage === s.id));
  if (!shown.length) return <div className="empty">{onlyFindings ? 'No open findings.' : 'Checks appear here as each stage runs.'}</div>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      {stages.map((s) => (
        <div key={s.id} className="stack" style={{ gap: 8 }}>
          <div className="stage-h">{s.label} <span className="faint">· {s.hint}</span></div>
          {shown.filter((c) => c.stage === (s.id as StageId)).map((c) => (
            <CheckCard key={c.id + c.version + (c.reused ? 'r' : '')} c={c} open={openFindings && c.status !== 'PASSED' && c.status !== 'N_A'} />
          ))}
        </div>
      ))}
    </div>
  );
}
