import { useMemo } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAllRuns } from '../store/useStore';
import { Card, Kpi, PageHead } from '../components/ui';
import { RULES } from '../engine/rules';
import { isNonPassing } from '../engine/decision';
import { ageDays, fmtMs, reasonLabel } from '../format';

const C = { APPROVED: '#22C55E', PENDING: '#F59E0B', REJECTED: '#EF4444' };
const RISK_C: Record<string, string> = { LOW: '#22C55E', MEDIUM: '#F59E0B', HIGH: '#F97316', CRITICAL: '#EF4444' };

export default function Dashboard() {
  const all = useAllRuns();
  const m = useMemo(() => {
    const total = all.length;
    const stp = all.filter((r) => r.status === 'APPROVED' && r.versions.length === 1 && r.decision.method === 'AUTOMATED').length;
    const count = (s: string) => all.filter((r) => r.status === s).length;
    const avg = all.reduce((a, r) => a + r.cycleMs, 0) / Math.max(1, total);
    const openTasks = all.filter((r) => r.status === 'PENDING').reduce((a, r) => a + r.tasks.filter((t) => t.status === 'OPEN').length, 0);
    const high = all.filter((r) => r.risk === 'HIGH' || r.risk === 'CRITICAL').length;
    const days: { day: string; APPROVED: number; PENDING: number; REJECTED: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(Date.now() - i * 864e5);
      days.push({ day: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }), APPROVED: 0, PENDING: 0, REJECTED: 0 });
    }
    for (const r of all) { const i = 29 - ageDays(r.createdAt); if (i >= 0 && i < 30) days[i][r.status]++; }
    const reasons: Record<string, number> = {};
    for (const r of all) for (const c of r.decision.reasonCodes) reasons[c] = (reasons[c] ?? 0) + 1;
    const topReasons = Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ name: reasonLabel(k), v }));
    const hit = RULES.map((rule) => {
      const seen = all.filter((r) => r.checks.some((c) => c.ruleId === rule.id));
      const bad = seen.filter((r) => r.checks.some((c) => c.ruleId === rule.id && isNonPassing(c))).length;
      return { id: rule.id, title: rule.title, rate: seen.length ? bad / seen.length : 0, bad };
    }).filter((x) => x.bad > 0).sort((a, b) => b.rate - a.rate).slice(0, 9);
    const risk = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((k) => ({ name: k[0] + k.slice(1).toLowerCase(), v: all.filter((r) => r.risk === k).length, k }));
    const pend = all.filter((r) => r.status === 'PENDING');
    const buckets = [['0–2 d', 0, 2], ['3–5 d', 3, 5], ['6–10 d', 6, 10], ['10 d +', 11, 999]].map(([n, lo, hi]) => ({ name: n as string, v: pend.filter((r) => ageDays(r.createdAt) >= (lo as number) && ageDays(r.createdAt) <= (hi as number)).length }));
    return { total, stp, approved: count('APPROVED'), pending: count('PENDING'), rejected: count('REJECTED'), avg, openTasks, high, days, topReasons, hit, risk, buckets };
  }, [all]);
  const pct = (n: number) => `${Math.round((n / Math.max(1, m.total)) * 100)}%`;
  const donut = [{ name: 'Approved', v: m.approved, k: 'APPROVED' }, { name: 'Pending', v: m.pending, k: 'PENDING' }, { name: 'Rejected', v: m.rejected, k: 'REJECTED' }];

  return (
    <div className="page">
      <PageHead title="Dashboard" sub="Outcomes, risk and workload across every onboarding run." />
      <div className="kpis">
        <Kpi label="Total runs" value={m.total} hint="all runs so far" />
        <Kpi label="Straight-through approvals" value={pct(m.stp)} hint={`${m.stp} approved with no human touch`} tone="ok" />
        <Kpi label="Pending" value={pct(m.pending)} hint={`${m.openTasks} open tasks`} tone="warn" />
        <Kpi label="Rejected" value={pct(m.rejected)} hint={`${m.rejected} definitive disqualifiers`} tone="bad" />
        <Kpi label="Avg cycle time" value={fmtMs(m.avg)} hint="submission to decision" />
        <Kpi label="High / critical risk" value={m.high} hint="runs needing close attention" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.7fr) minmax(0,1fr)', gap: 16 }}>
        <Card title="Outcomes over time" sub="Runs per day by outcome">
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <AreaChart data={m.days} margin={{ left: -18, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="day" interval={4} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                <Tooltip />
                <Area isAnimationActive={false} type="monotone" dataKey="APPROVED" stackId="1" stroke={C.APPROVED} fill={C.APPROVED} fillOpacity={0.35} name="Approved" />
                <Area isAnimationActive={false} type="monotone" dataKey="PENDING" stackId="1" stroke={C.PENDING} fill={C.PENDING} fillOpacity={0.35} name="Pending" />
                <Area isAnimationActive={false} type="monotone" dataKey="REJECTED" stackId="1" stroke={C.REJECTED} fill={C.REJECTED} fillOpacity={0.45} name="Rejected" />
                <Legend iconType="circle" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Outcome mix">
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie isAnimationActive={false} data={donut} dataKey="v" nameKey="name" innerRadius={56} outerRadius={88} paddingAngle={2} stroke="none">{donut.map((d) => <Cell key={d.k} fill={C[d.k as keyof typeof C]} />)}</Pie>
                <Tooltip /><Legend iconType="circle" />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid2">
        <Card title="Why runs are held or rejected" sub="Top reason codes">
          <div style={{ height: 290 }}>
            <ResponsiveContainer>
              <BarChart data={m.topReasons} layout="vertical" margin={{ left: 40, right: 12 }}>
                <CartesianGrid horizontal={false} />
                <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" width={150} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: 'transparent' }} />
                <Bar isAnimationActive={false} dataKey="v" name="Runs" fill="#F59E0B" radius={[0, 4, 4, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Check hit-rate" sub="Share of runs where each check raised a finding">
          <div className="stack" style={{ gap: 10 }}>
            {m.hit.map((h) => (
              <div key={h.id} style={{ display: 'grid', gridTemplateColumns: '1fr 56px', gap: 10, alignItems: 'center' }}>
                <div><div className="row" style={{ justifyContent: 'space-between' }}><span>{h.title} <span className="faint mono" style={{ fontSize: 11 }}>{h.id}</span></span></div><div className="bar" style={{ marginTop: 4 }}><i style={{ width: `${Math.max(3, h.rate * 100 * 3)}%` }} /></div></div>
                <span className="num muted" style={{ textAlign: 'right' }}>{(h.rate * 100).toFixed(0)}%</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid2">
        <Card title="Risk distribution" sub="Highest severity among unresolved findings">
          <div style={{ height: 210 }}>
            <ResponsiveContainer><BarChart data={m.risk} margin={{ left: -18 }}><CartesianGrid vertical={false} /><XAxis dataKey="name" tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} /><Tooltip cursor={{ fill: 'transparent' }} /><Bar isAnimationActive={false} dataKey="v" name="Runs" radius={[4, 4, 0, 0]} barSize={36}>{m.risk.map((r) => <Cell key={r.k} fill={RISK_C[r.k]} />)}</Bar></BarChart></ResponsiveContainer>
          </div>
        </Card>
        <Card title="How long pending runs have waited" sub="Age of open pending runs">
          <div style={{ height: 210 }}>
            <ResponsiveContainer><BarChart data={m.buckets} margin={{ left: -18 }}><CartesianGrid vertical={false} /><XAxis dataKey="name" tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} /><Tooltip cursor={{ fill: 'transparent' }} /><Bar isAnimationActive={false} dataKey="v" name="Pending runs" fill="#F59E0B" radius={[4, 4, 0, 0]} barSize={36} /></BarChart></ResponsiveContainer>
          </div>
        </Card>
      </div>
      {m.total === 0 && <p className="faint">No runs yet. Start one from Live Run and the numbers appear here.</p>}
    </div>
  );
}
