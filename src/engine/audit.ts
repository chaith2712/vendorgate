import { sha256 } from './hash';
import type { AuditEvent } from './types';

export const GENESIS = '0'.repeat(64);

type Partial_ = { actor: AuditEvent['actor']; type: string; description: string; data?: AuditEvent['data'] };

const payload = (e: Omit<AuditEvent, 'hash'>) => JSON.stringify([e.seq, e.runId, e.actor, e.type, e.description, e.data, e.at, e.prevHash]);

/** Append-only, hash-chained event: hash = sha256(prevHash + payload). Editing any past event breaks every later hash. */
export function makeEvent(runId: string, prev: AuditEvent | undefined, p: Partial_, at: string = new Date().toISOString()): AuditEvent {
  const seq = (prev?.seq ?? 0) + 1;
  const base = { id: `EVT-${runId.slice(-4)}-${String(seq).padStart(3, '0')}`, runId, seq, actor: p.actor, type: p.type, description: p.description, data: p.data ?? {}, at, prevHash: prev?.hash ?? GENESIS };
  return { ...base, hash: sha256(base.prevHash + payload(base)) };
}

export function verifyChain(events: AuditEvent[]): { ok: boolean; brokenAt?: number } {
  let prev = GENESIS;
  for (const e of events) {
    const { hash, ...rest } = e;
    if (rest.prevHash !== prev || sha256(rest.prevHash + payload(rest)) !== hash) return { ok: false, brokenAt: e.seq };
    prev = hash;
  }
  return { ok: true };
}
