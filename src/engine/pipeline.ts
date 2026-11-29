import type { AuditEvent, Check, Ctx, PipelineEvent, StageId, Submission, Task } from './types';
import { RULES, type RuleDef } from './rules';
import { decide, isNonPassing } from './decision';
import { makeEvent } from './audit';
import { diffPaths } from './resubmit';
import { buildEmail, desiredTasks, reconcileTasks } from './comms';
import { sha256 } from './hash';

export interface PipelineInput {
  runId: string;
  submission: Submission;
  ctx: Ctx;
  fast?: boolean;
  prev?: { submission: Submission; checks: Check[]; events: AuditEvent[]; tasks: Task[]; version: number };
  /** rule ids to re-run regardless of input changes (e.g. registry retry) */
  forceRules?: string[];
  note?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const STAGE_ORDER: StageId[] = ['extracted', 'validated', 'crosschecked', 'risk'];

export async function* runPipeline(inp: PipelineInput): AsyncGenerator<PipelineEvent> {
  const t0 = Date.now();
  const { runId, submission, ctx, prev } = inp;
  const version = submission.version;
  const wait = (ms: number) => (inp.fast ? Promise.resolve() : sleep(ms));
  const events: AuditEvent[] = [...(prev?.events ?? [])];
  const pushAudit = (actor: AuditEvent['actor'], type: string, description: string, data: AuditEvent['data'] = {}) => {
    const e = makeEvent(runId, events[events.length - 1], { actor, type, description, data });
    events.push(e);
    return e;
  };

  // ── 1. Received
  yield { t: 'stage_started', stage: 'received' };
  await wait(160);
  const changedPaths = prev ? diffPaths(prev.submission, submission) : [];
  if (!prev) {
    yield { t: 'audit', event: pushAudit('VENDOR', 'SUBMISSION_RECEIVED', `Onboarding submission received for ${submission.vendor.legalName}`, { channel: submission.channel, documents: submission.documents.length, payloadHash: sha256(JSON.stringify(submission)).slice(0, 16) }) };
  } else {
    yield { t: 'audit', event: pushAudit('VENDOR', 'RESUBMISSION_RECEIVED', `Vendor resubmitted (v${version}); ${changedPaths.length} field${changedPaths.length === 1 ? '' : 's'} changed`, { version, changed: changedPaths.join(', ') || 'none', note: inp.note ?? '' }) };
  }
  yield { t: 'stage_completed', stage: 'received', durationMs: 160 };

  // ── 2-5. Rule stages
  const checks: Check[] = [];
  const rerunIds = new Set<string>();
  const stageStart: Partial<Record<StageId, number>> = {};
  let currentStage: StageId | null = null;

  const closeStage = async function* (stage: StageId): AsyncGenerator<PipelineEvent> {
    const mine = checks.filter((c) => c.stage === stage);
    const ran = mine.filter((c) => !c.reused).length;
    const bad = mine.filter(isNonPassing).length;
    const dur = Date.now() - (stageStart[stage] ?? Date.now());
    yield { t: 'audit', event: pushAudit('SYSTEM', 'STAGE_COMPLETED', `${stage} stage complete: ${mine.length} checks (${ran} run, ${mine.length - ran} reused), ${bad} open finding${bad === 1 ? '' : 's'}`, { stage, checks: mine.length, ran, findings: bad }) };
    yield { t: 'stage_completed', stage, durationMs: dur };
  };

  for (const rule of RULES) {
    if (rule.stage !== currentStage) {
      if (currentStage) yield* closeStage(currentStage);
      currentStage = rule.stage;
      stageStart[rule.stage] = Date.now();
      yield { t: 'stage_started', stage: rule.stage };
      await wait(140);
    }
    const prevCheck = prev?.checks.find((c) => c.ruleId === rule.id);
    const mustRun =
      !prev || !prevCheck || inp.forceRules?.includes(rule.id) || prevCheck.status === 'UNAVAILABLE' ||
      rule.inputs.some((i) => changedPaths.includes(i)) || (rule.dependsOn ?? []).some((d) => rerunIds.has(d));

    if (!mustRun && prevCheck) {
      const reusedCheck: Check = { ...prevCheck, reused: true, reusedFromVersion: prevCheck.reusedFromVersion ?? prevCheck.version, version };
      checks.push(reusedCheck);
      yield { t: 'check_completed', check: reusedCheck };
      continue;
    }
    rerunIds.add(rule.id);
    const startedAt = new Date().toISOString();
    await wait(Math.min(rule.simMs, 340));
    const res = rule.run(submission, ctx, checks);
    const dur = rule.simMs + (parseInt(sha256(rule.id + runId).slice(0, 2), 16) % 9);
    const pass = res.status === 'PASSED' || res.status === 'N_A';
    const check: Check = {
      id: `${runId.slice(-4)}-${rule.id}`, ruleId: rule.id, title: rule.title, group: rule.group, stage: rule.stage, source: rule.source,
      status: res.status, severity: res.severity ?? rule.severity, blocking: rule.blocking,
      effect: res.effect ?? (pass ? 'NONE' : rule.defaultEffect), reasonCode: res.reasonCode, message: res.message,
      evidence: res.evidence ?? {}, steps: res.steps, inputs: rule.inputs, aiExplanation: res.aiExplanation,
      startedAt, durationMs: dur, ruleVersion: '1.0', version,
    };
    checks.push(check);
    yield { t: 'check_completed', check };
    if (!pass && check.effect !== 'NONE') {
      yield { t: 'audit', event: pushAudit('SYSTEM', 'CHECK_FINDING', `${rule.id} ${rule.title}: ${check.status}${check.reasonCode ? ` (${check.reasonCode})` : ''}`, { rule: rule.id, status: check.status, severity: check.severity, reason: check.reasonCode ?? '' }) };
    }
  }
  if (currentStage) yield* closeStage(currentStage);

  // ── 6. Decided
  yield { t: 'stage_started', stage: 'decided' };
  await wait(220);
  const now = new Date().toISOString();
  const decision = decide(checks, now);
  const tasks = reconcileTasks(prev?.tasks ?? [], desiredTasks(checks), runId, now, decision.status === 'REJECTED');
  const newTasks = tasks.filter((t) => !prev?.tasks.some((p) => p.id === t.id));
  const closed = tasks.filter((t) => t.status !== 'OPEN' && prev?.tasks.find((p) => p.id === t.id)?.status === 'OPEN');
  yield { t: 'audit', event: pushAudit('SYSTEM', 'DECISION', `Decision: ${decision.status} (risk ${decision.risk})`, { status: decision.status, risk: decision.risk, reasons: decision.reasonCodes.join(', ') || 'none', policy: decision.policyVersion }) };
  for (const t of newTasks) yield { t: 'audit', event: pushAudit('SYSTEM', 'TASK_CREATED', `Task for ${t.assignee}: ${t.title}`, { task: t.id, assignee: t.assignee, vendorVisible: t.visibleToVendor }) };
  for (const t of closed) yield { t: 'audit', event: pushAudit('SYSTEM', 'TASK_CLOSED', `Task ${t.status === 'DONE' ? 'resolved' : 'cancelled'}: ${t.title}`, { task: t.id, status: t.status }) };
  const email = buildEmail(decision, submission.vendor.legalName, tasks);
  if (email) yield { t: 'audit', event: pushAudit('SYSTEM', 'VENDOR_NOTIFIED', `Vendor message drafted: "${email.subject}"`, { generatedBy: email.generatedBy }) };
  const durDecided = Date.now() - t0;
  yield { t: 'stage_completed', stage: 'decided', durationMs: 220 };

  const rerun = checks.filter((c) => !c.reused).length;
  yield {
    t: 'run_completed',
    result: { checks, decision, tasks, email, events, cycleMs: Math.max(durDecided, 1), total: checks.length, rerun, reused: checks.length - rerun, changedPaths },
  };
}

/** Convenience for tests / seeding: run to completion and return the result. */
export async function runToCompletion(inp: PipelineInput) {
  let result;
  for await (const ev of runPipeline({ fast: true, ...inp })) if (ev.t === 'run_completed') result = ev.result;
  return result!;
}
void STAGE_ORDER;
export type { RuleDef };
