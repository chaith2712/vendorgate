import type { Check, Task, VendorEmail, Decision } from './engine/types';

export type DataSource = 'auto' | 'live' | 'mock';
const FORBIDDEN = ['duplicate', 'fraud', 'sanction', 'watchlist', 'suspicious'];

async function post(body: unknown, ms = 4500): Promise<any | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; } finally { clearTimeout(t); }
}

/** AI only ever writes prose. It cannot change a status; rules decide. Falls back to deterministic templates. */
export async function aiExplain(ds: DataSource, check: Check): Promise<string | undefined> {
  if (ds === 'mock') return undefined;
  const r = await post({ task: 'explain_name_match', payload: { message: check.message, evidence: check.evidence, steps: check.steps, fallback: check.aiExplanation } });
  return typeof r?.text === 'string' && r.text.length > 20 ? r.text : undefined;
}

export async function aiEmail(ds: DataSource, decision: Decision, vendorName: string, tasks: Task[], fallback: VendorEmail): Promise<VendorEmail> {
  if (ds === 'mock') return fallback;
  const visible = tasks.filter((t) => t.status === 'OPEN' && t.visibleToVendor).map((t) => ({ title: t.title, description: t.description }));
  const r = await post({ task: 'draft_email', payload: { status: decision.status, vendorName, tasks: visible, reasonCodes: decision.reasonCodes, fallback } });
  const body: string | undefined = r?.body, subject: string | undefined = r?.subject;
  if (!body || !subject) return fallback;
  const low = `${subject} ${body}`.toLowerCase();
  if (FORBIDDEN.some((w) => low.includes(w))) return fallback; // guardrail: never leak fraud signals
  return { subject, body, generatedBy: 'AI' };
}
