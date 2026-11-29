import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuditEvent, Check, Ctx, PipelineEvent, PipelineResult, Run, StageId, Submission } from '../engine/types';
import { STAGES } from '../engine/types';
import { runPipeline } from '../engine/pipeline';
import { makeEvent } from '../engine/audit';
import { manualDecision } from '../engine/decision';
import { buildEmail } from '../engine/comms';
import { SCENARIO_BY_ID } from '../engine/scenarios';
import { aiEmail, aiExplain, type DataSource } from '../ai';

export interface LiveState {
  runId: string;
  scenarioId?: string;
  vendorName: string;
  isResubmit: boolean;
  stages: Record<StageId, { state: 'idle' | 'running' | 'done'; ms?: number }>;
  checks: Check[];
  events: AuditEvent[];
  phase: 'running' | 'done';
  result?: PipelineResult;
}
interface Settings { dataSource: DataSource; theme: 'dark' | 'light'; baselineMin: number; fast: boolean }

interface Store {
  runs: Run[];
  gstnOverrides: Ctx['gstnOverrides'];
  settings: Settings;
  live: LiveState | null;
  toast: string | null;
  setSetting: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  startRun: (i: { submission: Submission; scenarioId?: string }) => Promise<string>;
  resubmit: (runId: string, submission: Submission, note: string) => Promise<void>;
  retryRegistry: (runId: string) => Promise<void>;
  reviewerAction: (runId: string, action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO', reason: string) => void;
  clearRuns: () => void;
  say: (m: string) => void;
}

const idleStages = () => Object.fromEntries(STAGES.map((s) => [s.id, { state: 'idle' as const }])) as LiveState['stages'];
const newId = () => `RUN-${Math.random().toString(16).slice(2, 8).toUpperCase()}`;
const mkCtx = (o: Ctx['gstnOverrides']): Ctx => ({ today: new Date().toISOString().slice(0, 10), gstnOverrides: o });

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      const consume = async (gen: AsyncGenerator<PipelineEvent>, runId: string) => {
        for await (const ev of gen) {
          set((s) => {
            const live = s.live;
            if (!live || live.runId !== runId) return s;
            const l: LiveState = { ...live, stages: { ...live.stages }, checks: live.checks, events: live.events };
            switch (ev.t) {
              case 'stage_started': l.stages[ev.stage] = { state: 'running' }; break;
              case 'stage_completed': l.stages[ev.stage] = { state: 'done', ms: ev.durationMs }; break;
              case 'check_completed': l.checks = [...live.checks, ev.check]; break;
              case 'audit': l.events = [...live.events, ev.event]; break;
              case 'run_completed': l.phase = 'done'; l.result = ev.result; break;
            }
            return { live: l };
          });
        }
      };

      const enhance = async (runId: string) => {
        const ds = get().settings.dataSource;
        if (ds === 'mock') return;
        const run = get().runs.find((r) => r.id === runId);
        if (!run) return;
        const checks = await Promise.all(run.checks.map(async (c) => {
          if (c.ruleId !== 'R40' || c.status === 'PASSED') return c;
          const text = await aiExplain(ds, c);
          return text ? { ...c, aiExplanation: text } : c;
        }));
        let email = run.vendorEmail;
        if (email && run.status === 'PENDING') email = await aiEmail(ds, run.decision, run.vendorName, run.tasks, email);
        set((s) => ({ runs: s.runs.map((r) => (r.id === runId ? { ...r, checks, vendorEmail: email } : r)) }));
      };

      return {
        runs: [],
        gstnOverrides: {},
        settings: { dataSource: 'mock', theme: 'dark', baselineMin: 30, fast: false },
        live: null,
        toast: null,
        say: (m) => { set({ toast: m }); setTimeout(() => set((s) => (s.toast === m ? { toast: null } : s)), 2600); },
        setSetting: (k, v) => set((s) => ({ settings: { ...s.settings, [k]: v } })),

        startRun: async ({ submission, scenarioId }) => {
          const runId = newId();
          const sc = scenarioId ? SCENARIO_BY_ID[scenarioId] : undefined;
          set({ live: { runId, scenarioId, vendorName: submission.vendor.legalName, isResubmit: false, stages: idleStages(), checks: [], events: [], phase: 'running' } });
          await consume(runPipeline({ runId, submission, ctx: mkCtx(get().gstnOverrides), fast: get().settings.fast }), runId);
          const res = get().live?.result;
          if (!res) return runId;
          const now = new Date().toISOString();
          const run: Run = {
            id: runId, applicationId: `APP-${1001 + get().runs.length}`, vendorName: submission.vendor.legalName, scenarioId: sc?.id, submission,
            versions: [{ version: 1, at: now, status: res.decision.status, total: res.total, rerun: res.rerun, reused: 0, changedPaths: [], note: 'Initial submission' }],
            currentVersion: 1, status: res.decision.status, risk: res.decision.risk, checks: res.checks, decision: res.decision, tasks: res.tasks, events: res.events,
            vendorEmail: res.email, cycleMs: res.cycleMs, createdAt: now, updatedAt: now,
          };
          set((s) => ({ runs: [run, ...s.runs] }));
          void enhance(runId);
          return runId;
        },

        resubmit: async (runId, submission, note) => {
          const run = get().runs.find((r) => r.id === runId);
          if (!run) return;
          set({ live: { runId, scenarioId: run.scenarioId, vendorName: run.vendorName, isResubmit: true, stages: idleStages(), checks: [], events: [], phase: 'running' } });
          await consume(runPipeline({ runId, submission, ctx: mkCtx(get().gstnOverrides), fast: get().settings.fast, note, prev: { submission: run.submission, checks: run.checks, events: run.events, tasks: run.tasks, version: run.currentVersion } }), runId);
          const res = get().live?.result;
          if (!res) return;
          const now = new Date().toISOString();
          set((s) => ({
            runs: s.runs.map((r) => r.id !== runId ? r : {
              ...r, submission, currentVersion: submission.version, status: res.decision.status, risk: res.decision.risk, checks: res.checks, decision: res.decision, tasks: res.tasks, events: res.events,
              vendorEmail: res.email, cycleMs: res.cycleMs, updatedAt: now,
              versions: [...r.versions, { version: submission.version, at: now, status: res.decision.status, total: res.total, rerun: res.rerun, reused: res.reused, changedPaths: res.changedPaths, note }],
            }),
          }));
          void enhance(runId);
        },

        retryRegistry: async (runId) => {
          const run = get().runs.find((r) => r.id === runId);
          if (!run) return;
          const g = run.submission.vendor.gstin.toUpperCase();
          set((s) => ({ gstnOverrides: { ...s.gstnOverrides, [g]: 'ACTIVE' } }));
          set({ live: { runId, scenarioId: run.scenarioId, vendorName: run.vendorName, isResubmit: true, stages: idleStages(), checks: [], events: [], phase: 'running' } });
          await consume(runPipeline({ runId, submission: run.submission, ctx: mkCtx(get().gstnOverrides), fast: get().settings.fast, note: 'Registry retry', forceRules: ['R20'], prev: { submission: run.submission, checks: run.checks, events: run.events, tasks: run.tasks, version: run.currentVersion } }), runId);
          const res = get().live?.result;
          if (!res) return;
          const now = new Date().toISOString();
          set((s) => ({
            runs: s.runs.map((r) => r.id !== runId ? r : { ...r, status: res.decision.status, risk: res.decision.risk, checks: res.checks, decision: res.decision, tasks: res.tasks, events: res.events, vendorEmail: res.email, updatedAt: now,
              versions: [...r.versions, { version: r.currentVersion, at: now, status: res.decision.status, total: res.total, rerun: res.rerun, reused: res.reused, changedPaths: [], note: 'System retried GSTN registry' }] }),
          }));
        },

        reviewerAction: (runId, action, reason) => {
          set((s) => ({
            runs: s.runs.map((r) => {
              if (r.id !== runId) return r;
              const now = new Date().toISOString();
              const events = [...r.events];
              const push = (type: string, description: string, data: AuditEvent['data']) => events.push(makeEvent(runId, events[events.length - 1], { actor: 'REVIEWER', type, description, data }, now));
              if (action === 'REQUEST_INFO') {
                push('INFO_REQUESTED', 'Reviewer requested more information from the vendor', { reason });
                return { ...r, events, updatedAt: now };
              }
              const decision = manualDecision(r.decision, action === 'APPROVE' ? 'APPROVE' : 'REJECT', reason, 'Reviewer (Procurement)', now);
              push('MANUAL_DECISION', `Reviewer ${action === 'APPROVE' ? 'approved' : 'rejected'} the application`, { reason, status: decision.status });
              const tasks = r.tasks.map((t) => (t.status === 'OPEN' ? { ...t, status: (action === 'APPROVE' ? 'DONE' : 'CANCELLED') as typeof t.status, completedAt: now } : t));
              return { ...r, decision, status: decision.status, tasks, events, vendorEmail: buildEmail(decision, r.vendorName, tasks), updatedAt: now };
            }),
          }));
        },

        clearRuns: () => set({ runs: [], live: null, gstnOverrides: {} }),
      };
    },
    { name: 'vendorgate-v1', partialize: (s) => ({ runs: s.runs, gstnOverrides: s.gstnOverrides, settings: s.settings }) },
  ),
);

export const useAllRuns = () => {
  const runs = useStore((s) => s.runs);
  return [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};
