import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAllRuns } from '../store/useStore';
import { Card, PageHead, RiskBadge } from '../components/ui';
import { ASSIGNEE_LABEL, ageDays } from '../format';
import type { Task, Run } from '../engine/types';

type Tab = 'review' | 'vendor' | 'system';
export default function ReviewQueue() {
  const nav = useNavigate();
  const all = useAllRuns();
  const [tab, setTab] = useState<Tab>('review');
  const items: { run: Run; task: Task }[] = all.filter((r) => r.status === 'PENDING').flatMap((run) => run.tasks.filter((t) => t.status === 'OPEN').map((task) => ({ run, task })));
  const by = (t: Tab) => items.filter(({ task }) => (t === 'vendor' ? task.assignee === 'VENDOR' : t === 'system' ? task.assignee === 'SYSTEM' : !['VENDOR', 'SYSTEM'].includes(task.assignee)));
  const rows = by(tab).sort((a, b) => a.task.createdAt.localeCompare(b.task.createdAt));
  const groups = ['RISK', 'COMPLIANCE', 'PROCUREMENT', 'VENDOR', 'SYSTEM'].filter((g) => rows.some((r) => r.task.assignee === g));
  const counts = { review: by('review').length, vendor: by('vendor').length, system: by('system').length };
  return (
    <div className="page">
      <PageHead title="Review Queue" sub="Everything waiting on a human or on the vendor. Open a row to act on it." />
      <div className="seg" style={{ width: 'fit-content' }} role="tablist">
        <button className={tab === 'review' ? 'on' : ''} onClick={() => setTab('review')}>Needs review ({counts.review})</button>
        <button className={tab === 'vendor' ? 'on' : ''} onClick={() => setTab('vendor')}>Waiting on vendor ({counts.vendor})</button>
        <button className={tab === 'system' ? 'on' : ''} onClick={() => setTab('system')}>System retries ({counts.system})</button>
      </div>
      {!rows.length && <Card><div className="empty">Nothing here. Run a sample vendor to create work.</div></Card>}
      {groups.map((g) => (
        <Card key={g} title={ASSIGNEE_LABEL[g]} sub={`${rows.filter((r) => r.task.assignee === g).length} open`} pad={false}>
          <div className="scroll-x">
            <table className="tbl">
              <thead><tr><th>Vendor</th><th>Task</th><th>Risk</th><th>Age</th><th>SLA</th></tr></thead>
              <tbody>
                {rows.filter((r) => r.task.assignee === g).map(({ run, task }) => {
                  const age = ageDays(task.createdAt); const left = 5 - age;
                  return (
                    <tr key={task.id + run.id} className="click" onClick={() => nav(`/runs/${run.id}`)}>
                      <td><b style={{ fontWeight: 600 }}>{run.vendorName}</b><div className="faint mono" style={{ fontSize: 11 }}>{run.applicationId}{run.seeded ? ' · seeded' : ''}</div></td>
                      <td>{task.title}<div className="muted" style={{ fontSize: 12, maxWidth: 520 }}>{task.description.slice(0, 140)}{task.description.length > 140 ? '…' : ''}</div></td>
                      <td><RiskBadge risk={run.risk} /></td>
                      <td className="num">{age}d</td>
                      <td><span className={`pill ${left < 0 ? 'bad' : left < 2 ? 'warn' : 'neutral'}`}>{left < 0 ? `${-left}d overdue` : `${left}d left`}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ))}
    </div>
  );
}
