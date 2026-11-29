import { useEffect } from 'react';
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom';
import { Fingerprint, GitBranch, Inbox, LayoutDashboard, ListChecks, Moon, Network, Play, RotateCcw, ShieldCheck, Sun } from 'lucide-react';
import { useAllRuns, useStore } from './store/useStore';
import LiveRun from './pages/LiveRun';
import RunDetail from './pages/RunDetail';
import Runs from './pages/Runs';
import ReviewQueue from './pages/ReviewQueue';
import Dashboard from './pages/Dashboard';
import AuditTrail from './pages/AuditTrail';
import DecisionFlow from './pages/DecisionFlow';
import Architecture from './pages/Architecture';

function Sidebar() {
  const { settings, setSetting, clearRuns, say } = useStore();
  const all = useAllRuns();
  const open = all.filter((r) => r.status === 'PENDING').flatMap((r) => r.tasks.filter((t) => t.status === 'OPEN' && t.assignee !== 'VENDOR' && t.assignee !== 'SYSTEM')).length;
  const link = (to: string, icon: JSX.Element, label: string, badge?: number) => (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')} title={label}>{icon}<span>{label}</span>{badge ? <em className="badge">{badge}</em> : null}</NavLink>
  );
  return (
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><ShieldCheck size={18} /></div><div><b>VendorGate</b><small>Onboarding</small></div></div>
      <nav className="nav" aria-label="Main">
        {link('/', <Play size={16} />, 'Live Run')}
        {link('/flow', <GitBranch size={16} />, 'Decision Flow')}
        {link('/dashboard', <LayoutDashboard size={16} />, 'Dashboard')}
        {link('/runs', <ListChecks size={16} />, 'Runs')}
        {link('/queue', <Inbox size={16} />, 'Review Queue', open)}
        {link('/audit', <Fingerprint size={16} />, 'Audit Trail')}
        {link('/architecture', <Network size={16} />, 'Architecture')}
      </nav>
      <div className="side-foot">
        <div className="lbl">Data source</div>
        <div className="seg" role="group" aria-label="Data source">
          {(['auto', 'live', 'mock'] as const).map((d) => (
            <button key={d} className={settings.dataSource === d ? 'on' : ''} onClick={() => setSetting('dataSource', d)} title={d === 'mock' ? 'Deterministic templates, works offline' : 'Uses Claude via /api/ai when configured'}>{d[0].toUpperCase() + d.slice(1)}</button>
          ))}
        </div>
        <button className="btn sm" onClick={() => setSetting('theme', settings.theme === 'dark' ? 'light' : 'dark')}>{settings.theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}{settings.theme === 'dark' ? 'Light mode' : 'Dark mode'}</button>
        <button className="btn sm" onClick={() => { clearRuns(); say('Demo reset. Seeded history is kept.'); }}><RotateCcw size={13} />Reset demo</button>
      </div>
    </aside>
  );
}

export default function App() {
  const { settings, toast } = useStore();
  useEffect(() => { document.documentElement.dataset.theme = settings.theme; }, [settings.theme]);
  return (
    <HashRouter>
      <div className="app">
        <Sidebar />
        <main className="main">
          <Routes>
            <Route path="/" element={<LiveRun />} />
            <Route path="/runs/:id" element={<RunDetail />} />
            <Route path="/runs" element={<Runs />} />
            <Route path="/queue" element={<ReviewQueue />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/audit" element={<AuditTrail />} />
            <Route path="/flow" element={<DecisionFlow />} />
            <Route path="/architecture" element={<Architecture />} />
            <Route path="*" element={<LiveRun />} />
          </Routes>
        </main>
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </HashRouter>
  );
}
