import type { Check, Decision, Task, VendorEmail } from './types';
import { isNonPassing } from './decision';

export type TaskDraft = Pick<Task, 'key' | 'type' | 'assignee' | 'title' | 'description' | 'relatedCheckId' | 'visibleToVendor'>;

export function taskFor(c: Check): TaskDraft | null {
  const base = { relatedCheckId: c.id };
  switch (c.reasonCode) {
    case 'MISSING_FIELD': return { ...base, key: 'corr:fields', type: 'CORRECTION', assignee: 'VENDOR', visibleToVendor: true, title: 'Complete the missing details', description: c.message };
    case 'MISSING_DOCUMENT': return { ...base, key: 'doc:missing', type: 'DOC_REQUEST', assignee: 'VENDOR', visibleToVendor: true, title: 'Upload the missing documents', description: c.message };
    case 'PAN_FORMAT_INVALID': return { ...base, key: 'corr:pan', type: 'CORRECTION', assignee: 'VENDOR', visibleToVendor: true, title: 'Correct your PAN', description: c.message };
    case 'GSTIN_INVALID': case 'GSTIN_NOT_FOUND': return { ...base, key: 'corr:gstin', type: 'CORRECTION', assignee: 'VENDOR', visibleToVendor: true, title: 'Correct your GSTIN', description: c.message };
    case 'CIN_INVALID': case 'CIN_NOT_FOUND': return { ...base, key: 'corr:cin', type: 'CORRECTION', assignee: 'VENDOR', visibleToVendor: true, title: 'Correct your CIN', description: c.message };
    case 'IFSC_INVALID': case 'IFSC_BANK_MISMATCH': return { ...base, key: 'corr:ifsc', type: 'CORRECTION', assignee: 'VENDOR', visibleToVendor: true, title: 'Correct your bank IFSC / bank name', description: c.message };
    case 'PAN_ENTITY_TYPE_MISMATCH': case 'GSTIN_PAN_MISMATCH': case 'DOC_MISMATCH': case 'REGISTRY_NAME_MISMATCH':
      return { ...base, key: `corr:${c.reasonCode}`, type: 'CORRECTION', assignee: 'VENDOR', visibleToVendor: true, title: 'Resolve inconsistent details', description: c.message };
    case 'LOW_CONFIDENCE_EXTRACTION': return { ...base, key: 'doc:clear', type: 'DOC_REQUEST', assignee: 'VENDOR', visibleToVendor: true, title: 'Upload a clearer copy of the unreadable document', description: 'One or more documents could not be read reliably. Please upload a sharper, fully visible copy (PDF or a straight-on photo, no glare).' };
    case 'DOC_EXPIRED': return { ...base, key: 'doc:expired', type: 'DOC_REQUEST', assignee: 'VENDOR', visibleToVendor: true, title: 'Upload a current document', description: c.message };
    case 'BANK_HOLDER_NAME_MISMATCH': return { ...base, key: 'bank:holder', type: 'DOC_REQUEST', assignee: 'VENDOR', visibleToVendor: true, title: 'Provide a bank account in the company\'s name', description: 'The account holder name does not match your registered company name. Please provide a cancelled cheque or bank statement for an account held in the registered company name, or written evidence that the account owner is authorised to receive payments on the company\'s behalf.' };
    case 'REGISTRY_UNAVAILABLE': return { ...base, key: 'sys:retry', type: 'RETRY', assignee: 'SYSTEM', visibleToVendor: false, title: 'Retry GSTN registry lookup', description: 'The registry did not respond. The system will retry automatically; a reviewer can also trigger a retry.' };
    case 'DUPLICATE_BANK_ACCOUNT': return { ...base, key: 'risk:dupbank', type: 'REVIEW', assignee: 'RISK', visibleToVendor: false, title: 'Investigate shared bank account', description: c.message };
    case 'SANCTIONS_POSSIBLE_MATCH': return { ...base, key: 'comp:sanc', type: 'COMPLIANCE_REVIEW', assignee: 'COMPLIANCE', visibleToVendor: false, title: 'Review possible watchlist match', description: c.message };
    case 'DUPLICATE_VENDOR': return { ...base, key: 'proc:dupvendor', type: 'REVIEW', assignee: 'PROCUREMENT', visibleToVendor: false, title: 'Confirm whether vendor already exists', description: c.message };
    case 'COMPANY_INACTIVE': return { ...base, key: 'proc:inactive', type: 'REVIEW', assignee: 'PROCUREMENT', visibleToVendor: false, title: 'Review inactive company status', description: c.message };
    default: return { ...base, key: `proc:${c.ruleId}`, type: 'REVIEW', assignee: 'PROCUREMENT', visibleToVendor: false, title: `Review: ${c.title}`, description: c.message };
  }
}

export function desiredTasks(checks: Check[]): TaskDraft[] {
  const out: TaskDraft[] = [];
  for (const c of checks.filter(isNonPassing)) {
    if (c.effect === 'REJECT') continue;
    const t = taskFor(c);
    if (t && !out.some((o) => o.key === t.key)) out.push(t);
  }
  return out;
}

export function reconcileTasks(prev: Task[], desired: TaskDraft[], runId: string, now: string, rejected: boolean): Task[] {
  const out: Task[] = [];
  const keys = new Set(desired.map((d) => d.key));
  for (const t of prev) {
    if (t.status === 'OPEN' && (rejected || !keys.has(t.key))) out.push({ ...t, status: rejected ? 'CANCELLED' : 'DONE', completedAt: now });
    else out.push(t);
  }
  if (!rejected) {
    for (const d of desired) {
      if (out.some((t) => t.key === d.key && t.status === 'OPEN')) continue;
      out.push({ ...d, id: `TASK-${runId.slice(-4)}-${String(out.length + 1).padStart(2, '0')}`, status: 'OPEN', createdAt: now, dueAt: new Date(new Date(now).getTime() + 5 * 864e5).toISOString() });
    }
  }
  return out;
}

/** Vendor-facing messages never reveal fraud, duplicate-account or watchlist signals (no tipping off). */
export function buildEmail(decision: Decision, vendorName: string, tasks: Task[]): VendorEmail | undefined {
  const open = tasks.filter((t) => t.status === 'OPEN');
  const visible = open.filter((t) => t.visibleToVendor);
  const hidden = open.filter((t) => !t.visibleToVendor && t.assignee !== 'SYSTEM');
  if (decision.status === 'APPROVED') {
    return { generatedBy: 'TEMPLATE', subject: `Your onboarding is approved: ${vendorName}`, body: `Hello,\n\nThank you for completing onboarding. All checks on your submission are complete and ${vendorName} has been approved as a vendor.\n\nOur accounts payable team will activate your account and share your vendor ID shortly.\n\nRegards,\nVendor Onboarding Team` };
  }
  if (decision.status === 'REJECTED') {
    const r = decision.reasonCodes;
    let why = 'We are unable to onboard your company at this time.';
    if (r.includes('IDENTITY_CONFLICT')) why = 'The identity details across your submitted documents are inconsistent with each other, so we could not complete verification.';
    else if (r.includes('GST_REGISTRATION_CANCELLED')) why = 'The GST registration you submitted is not currently active.';
    return { generatedBy: 'TEMPLATE', subject: `Update on your onboarding application: ${vendorName}`, body: `Hello,\n\n${why}\n\nYou are welcome to submit a new application with corrected and consistent details if you believe this is in error.\n\nRegards,\nVendor Onboarding Team` };
  }
  if (!visible.length && !hidden.length) return undefined;
  if (!visible.length) {
    return { generatedBy: 'TEMPLATE', subject: `Update on your onboarding application: ${vendorName}`, body: `Hello,\n\nThank you for your submission. We need to complete an additional verification step before we can activate your account. Our team will contact you if anything further is needed from your side.\n\nRegards,\nVendor Onboarding Team` };
  }
  const list = visible.map((t, i) => `${i + 1}. ${t.title}\n   ${t.description}`).join('\n\n');
  const extra = hidden.length ? `${visible.length ? '\n\n' : ''}We also need to complete an additional verification step on our side before activating your account. Our team will contact you if anything further is needed.` : '';
  return { generatedBy: 'TEMPLATE', subject: `Action needed to complete your onboarding: ${vendorName}`, body: `Hello,\n\nThank you for your submission. Your application is on hold until the following is resolved:\n\n${list}${extra}\n\nReply to this message or use your onboarding link to send what is needed. We will re-check only the affected items.\n\nRegards,\nVendor Onboarding Team` };
}
