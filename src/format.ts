export const fmtMs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour12: false });
export const ageDays = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));
export const ago = (iso: string) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return `${m}m ago`; if (m < 1440) return `${Math.floor(m / 60)}h ago`; return `${Math.floor(m / 1440)}d ago`;
};
export const evValue = (v: string | number | boolean) => (typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));
export const humanKey = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

export const REASON_LABEL: Record<string, string> = {
  MISSING_FIELD: 'Missing field', MISSING_DOCUMENT: 'Missing document', PAN_FORMAT_INVALID: 'PAN format', PAN_ENTITY_TYPE_MISMATCH: 'PAN type ≠ entity',
  GSTIN_INVALID: 'GSTIN invalid', GSTIN_PAN_MISMATCH: 'GSTIN ≠ PAN', GSTIN_NOT_FOUND: 'GSTIN not found', IFSC_INVALID: 'IFSC invalid', IFSC_BANK_MISMATCH: 'IFSC ≠ bank',
  CIN_INVALID: 'CIN invalid', CIN_NOT_FOUND: 'CIN not found', COMPANY_INACTIVE: 'Company inactive', REGISTRY_UNAVAILABLE: 'Registry down', REGISTRY_NAME_MISMATCH: 'Registry name ≠',
  GST_REGISTRATION_CANCELLED: 'GST cancelled', DOC_MISMATCH: 'Doc ≠ form', LOW_CONFIDENCE_EXTRACTION: 'Low-confidence read', DOC_EXPIRED: 'Doc expired',
  BANK_HOLDER_NAME_MISMATCH: 'Bank holder mismatch', DUPLICATE_BANK_ACCOUNT: 'Duplicate bank acct', SANCTIONS_EXACT_MATCH: 'Watchlist exact', SANCTIONS_POSSIBLE_MATCH: 'Watchlist possible',
  DUPLICATE_VENDOR: 'Duplicate vendor', IDENTITY_CONFLICT: 'Identity conflict', CIN_STATE_NOTE: 'CIN state note',
};
export const reasonLabel = (c: string) => REASON_LABEL[c] ?? c;
export const DOC_LABEL: Record<string, string> = { GST_CERTIFICATE: 'GST certificate', PAN_CARD: 'PAN card', CANCELLED_CHEQUE: 'Cancelled cheque', INCORPORATION_CERT: 'Certificate of incorporation' };
export const ASSIGNEE_LABEL: Record<string, string> = { VENDOR: 'Vendor', PROCUREMENT: 'Procurement', RISK: 'Risk', COMPLIANCE: 'Compliance', SYSTEM: 'System' };
