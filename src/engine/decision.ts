import type { Check, Decision, Risk, Severity } from './types';

const ORDER: Record<Severity, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
const BY_ORDER: Risk[] = ['LOW', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export const isNonPassing = (c: Check) => (c.status === 'FLAGGED' || c.status === 'FAILED' || c.status === 'UNAVAILABLE') && c.effect !== 'NONE';

/**
 * Policy v1.0
 *  1. any non-passing check with effect REJECT          -> REJECTED
 *  2. else any non-passing blocking check               -> PENDING   (fail closed: UNAVAILABLE counts as non-passing)
 *  3. else                                              -> APPROVED
 * Risk = highest severity among unresolved findings.
 */
export function decide(checks: Check[], now: string = new Date().toISOString()): Decision {
  const bad = checks.filter(isNonPassing).sort((a, b) => ORDER[b.severity] - ORDER[a.severity]);
  const rejecters = bad.filter((c) => c.effect === 'REJECT');
  const status = rejecters.length ? 'REJECTED' : bad.length ? 'PENDING' : 'APPROVED';
  const risk: Risk = bad.length ? BY_ORDER[Math.max(...bad.map((c) => ORDER[c.severity]))] : 'LOW';
  const ordered = rejecters.length ? [...rejecters, ...bad.filter((c) => c.effect !== 'REJECT')] : bad;
  const reasonCodes = Array.from(new Set(ordered.map((c) => c.reasonCode).filter(Boolean) as string[]));
  const passed = checks.filter((c) => c.status === 'PASSED').length;
  let summary: string;
  if (status === 'APPROVED') summary = `All ${passed} applicable checks passed. The vendor is eligible for onboarding.`;
  else if (status === 'REJECTED') summary = `Rejected: ${rejecters[0].message}`;
  else summary = `${bad[0].message}${bad.length > 1 ? ` (+${bad.length - 1} more open issue${bad.length > 2 ? 's' : ''})` : ''}`;
  return { status, risk, summary, reasonCodes, triggeredCheckIds: ordered.map((c) => c.id), method: 'AUTOMATED', decidedBy: 'system', policyVersion: '1.0', decidedAt: now };
}

export function manualDecision(prev: Decision, action: 'APPROVE' | 'REJECT', reason: string, reviewer: string, now: string = new Date().toISOString()): Decision {
  return {
    ...prev, status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED', method: 'MANUAL', decidedBy: reviewer, manualReason: reason, decidedAt: now,
    summary: `${action === 'APPROVE' ? 'Approved' : 'Rejected'} by ${reviewer} after review: ${reason}`,
  };
}
