export type Status = 'APPROVED' | 'PENDING' | 'REJECTED';
export type Risk = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type Severity = Risk;
export type CheckStatus = 'PASSED' | 'FLAGGED' | 'FAILED' | 'UNAVAILABLE' | 'N_A';
export type Source = 'RULE' | 'AI_ASSISTED' | 'EXTERNAL_MOCK';
export type Effect = 'NONE' | 'PENDING' | 'REJECT';
export type StageId = 'received' | 'extracted' | 'validated' | 'crosschecked' | 'risk' | 'decided';
export type EntityType = 'PRIVATE_LIMITED' | 'PUBLIC_LIMITED' | 'LLP' | 'PARTNERSHIP' | 'PROPRIETORSHIP';
export type DocType = 'GST_CERTIFICATE' | 'PAN_CARD' | 'CANCELLED_CHEQUE' | 'INCORPORATION_CERT';

export interface Doc {
  id: string;
  type: DocType;
  fileName: string;
  extracted: Record<string, string>;
  confidence: Record<string, number>;
  scanQuality: number;
  expiryDate?: string;
}

export interface Submission {
  vendor: {
    legalName: string;
    tradingName?: string;
    entityType: EntityType;
    country: 'IN';
    cin?: string;
    pan: string;
    gstin: string;
    address: { line1: string; city: string; state: string; pincode: string };
    category: string;
    contactEmail: string;
  };
  bank: { holderName: string; accountNumber: string; ifsc: string; bankName: string; accountType: 'CURRENT' | 'SAVINGS' };
  documents: Doc[];
  channel: 'PORTAL' | 'EMAIL' | 'API';
  version: number;
}

export interface Check {
  id: string;
  ruleId: string;
  title: string;
  group: string;
  stage: StageId;
  source: Source;
  status: CheckStatus;
  severity: Severity;
  blocking: boolean;
  effect: Effect;
  reasonCode?: string;
  message: string;
  evidence: Record<string, string | number | boolean>;
  steps?: string[];
  inputs: string[];
  aiExplanation?: string;
  startedAt: string;
  durationMs: number;
  ruleVersion: '1.0';
  reused?: boolean;
  reusedFromVersion?: number;
  version: number;
}

export interface Decision {
  status: Status;
  risk: Risk;
  summary: string;
  reasonCodes: string[];
  triggeredCheckIds: string[];
  method: 'AUTOMATED' | 'MANUAL';
  decidedBy: string;
  manualReason?: string;
  policyVersion: '1.0';
  decidedAt: string;
}

export interface Task {
  id: string;
  key: string;
  type: 'DOC_REQUEST' | 'CORRECTION' | 'REVIEW' | 'RETRY' | 'COMPLIANCE_REVIEW';
  assignee: 'VENDOR' | 'PROCUREMENT' | 'RISK' | 'COMPLIANCE' | 'SYSTEM';
  status: 'OPEN' | 'DONE' | 'CANCELLED';
  title: string;
  description: string;
  relatedCheckId: string;
  visibleToVendor: boolean;
  createdAt: string;
  dueAt: string;
  completedAt?: string;
}

export interface AuditEvent {
  id: string;
  runId: string;
  seq: number;
  actor: 'SYSTEM' | 'AI' | 'VENDOR' | 'REVIEWER';
  type: string;
  description: string;
  data: Record<string, string | number | boolean>;
  at: string;
  prevHash: string;
  hash: string;
}

export interface VendorEmail {
  subject: string;
  body: string;
  generatedBy: 'AI' | 'TEMPLATE';
}

export interface VersionInfo {
  version: number;
  at: string;
  status: Status;
  total: number;
  rerun: number;
  reused: number;
  changedPaths: string[];
  note: string;
}

export interface Run {
  id: string;
  applicationId: string;
  vendorName: string;
  scenarioId?: string;
  submission: Submission;
  versions: VersionInfo[];
  currentVersion: number;
  status: Status;
  risk: Risk;
  checks: Check[];
  decision: Decision;
  tasks: Task[];
  events: AuditEvent[];
  vendorEmail?: VendorEmail;
  cycleMs: number;
  seeded?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Ctx {
  today: string;
  gstnOverrides: Record<string, 'ACTIVE' | 'CANCELLED' | 'SUSPENDED' | 'UNAVAILABLE'>;
}

export type StageEventName = 'stage_started' | 'stage_completed';
export type PipelineEvent =
  | { t: 'stage_started'; stage: StageId }
  | { t: 'stage_completed'; stage: StageId; durationMs: number }
  | { t: 'check_completed'; check: Check }
  | { t: 'audit'; event: AuditEvent }
  | { t: 'run_completed'; result: PipelineResult };

export interface PipelineResult {
  checks: Check[];
  decision: Decision;
  tasks: Task[];
  email?: VendorEmail;
  events: AuditEvent[];
  cycleMs: number;
  total: number;
  rerun: number;
  reused: number;
  changedPaths: string[];
}

export const STAGES: { id: StageId; label: string; hint: string }[] = [
  { id: 'received', label: 'Received', hint: 'Ingest & hash' },
  { id: 'extracted', label: 'Extracted', hint: 'Read documents' },
  { id: 'validated', label: 'Validated', hint: 'Formats & checksums' },
  { id: 'crosschecked', label: 'Cross-checked', hint: 'Registries & names' },
  { id: 'risk', label: 'Risk-scored', hint: 'Watchlist & fraud' },
  { id: 'decided', label: 'Decided', hint: 'Policy & next steps' },
];
