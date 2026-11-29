import type { Check, CheckStatus, Ctx, Doc, DocType, Effect, Severity, Source, StageId, Submission } from './types';
import { BANK_CODES, CIN_STATE_TO_GST, GST_STATES, IFSC_RE, PAN_RE, PAN_TYPES, decodeCin, decodePan, expectedPanType, validateGstin } from './validators';
import { nameMatch } from './nameMatch';
import { GSTN_REGISTRY, MCA_REGISTRY, VENDOR_MASTER, WATCHLIST, bankHash } from './mocks';

type Ev = Record<string, any>; // evidence values are rendered as strings in the UI
export interface RuleResult {
  status: CheckStatus;
  effect?: Effect;
  severity?: Severity;
  reasonCode?: string;
  message: string;
  evidence?: Ev;
  steps?: string[];
  aiExplanation?: string;
}
export interface RuleDef {
  id: string;
  title: string;
  group: string;
  stage: StageId;
  source: Source;
  severity: Severity;
  blocking: boolean;
  defaultEffect: Effect;
  inputs: string[];
  dependsOn?: string[];
  simMs: number;
  run: (sub: Submission, ctx: Ctx, prior: Check[]) => RuleResult;
}

const DOC_PATHS: string[] = ['doc:GST_CERTIFICATE', 'doc:PAN_CARD', 'doc:CANCELLED_CHEQUE', 'doc:INCORPORATION_CERT'];
const getDoc = (s: Submission, t: DocType): Doc | undefined => s.documents.find((d) => d.type === t);
const conf = (d: Doc, f: string) => d.confidence[f] ?? 0;
const readable = (d: Doc, f: string) => !!d.extracted[f] && conf(d, f) >= 0.8 && d.scanQuality >= 0.6;
const find = (prior: Check[], id: string) => prior.find((c) => c.ruleId === id);
const isCompany = (e: string) => e === 'PRIVATE_LIMITED' || e === 'PUBLIC_LIMITED';
const ENTITY_LABEL: Record<string, string> = {
  PRIVATE_LIMITED: 'Private Limited', PUBLIC_LIMITED: 'Public Limited', LLP: 'LLP', PARTNERSHIP: 'Partnership', PROPRIETORSHIP: 'Proprietorship',
};

export function explainNameMatch(holder: string, legal: string, score: number, steps: string[], isDirector: boolean): string {
  if (score >= 92) {
    return `"${holder}" and "${legal}" refer to the same entity once legal-form abbreviations and spelling variants are normalised${steps.length ? ` (${steps.slice(0, 3).join('; ')})` : ''}. Rule score ${score} is above the auto-pass threshold of 92.`;
  }
  const dir = isDirector ? ' The holder is listed as a director of the vendor in company records, but a director\'s personal account is not an acceptable payee without separate verification: paying it would redirect company payments to an individual.' : '';
  return `"${holder}" shares little or nothing with "${legal}" after normalisation (score ${score}, threshold 92). It cannot be established that this account belongs to the vendor.${dir}`;
}

const RULES_LIST: RuleDef[] = [
  // ───────────── Extracted ─────────────
  {
    id: 'R31', title: 'Extraction confidence', group: 'Documents', stage: 'extracted', source: 'RULE', severity: 'MEDIUM', blocking: true, defaultEffect: 'PENDING',
    inputs: DOC_PATHS, simMs: 38,
    run: (s) => {
      const crit: Record<DocType, string[]> = {
        GST_CERTIFICATE: ['gstin', 'legalName'], PAN_CARD: ['pan', 'name'], CANCELLED_CHEQUE: ['accountNumber', 'ifsc', 'holderName'], INCORPORATION_CERT: ['cin', 'legalName'],
      };
      const low: string[] = [];
      for (const d of s.documents) {
        if (d.scanQuality < 0.6) low.push(`${d.type} scan quality ${d.scanQuality.toFixed(2)}`);
        for (const f of crit[d.type]) if (conf(d, f) < 0.8) low.push(`${d.type}.${f} confidence ${conf(d, f).toFixed(2)}`);
      }
      if (low.length) {
        return { status: 'FLAGGED', reasonCode: 'LOW_CONFIDENCE_EXTRACTION', severity: 'MEDIUM', message: `Could not read ${low.length} critical value${low.length > 1 ? 's' : ''} reliably (threshold 0.80). The system will not trust a low-confidence read.`, evidence: { lowConfidence: low.join(' · '), threshold: 0.8 } };
      }
      return { status: 'PASSED', message: `All ${s.documents.length} documents read with confidence ≥ 0.80 on every critical field.`, evidence: { documents: s.documents.length, minConfidence: Math.min(...s.documents.flatMap((d) => Object.values(d.confidence))) } };
    },
  },
  {
    id: 'R32', title: 'Document validity / expiry', group: 'Documents', stage: 'extracted', source: 'RULE', severity: 'MEDIUM', blocking: true, defaultEffect: 'PENDING',
    inputs: DOC_PATHS, simMs: 12,
    run: (s, ctx) => {
      const expired = s.documents.filter((d) => d.expiryDate && d.expiryDate < ctx.today);
      if (expired.length) return { status: 'FLAGGED', reasonCode: 'DOC_EXPIRED', message: `${expired.map((d) => `${d.type} expired on ${d.expiryDate}`).join('; ')}.`, evidence: { expired: expired.map((d) => d.type).join(', ') } };
      return { status: 'PASSED', message: 'No submitted document is expired.', evidence: { checkedOn: ctx.today } };
    },
  },
  // ───────────── Validated ─────────────
  {
    id: 'R01', title: 'Required fields present', group: 'Completeness', stage: 'validated', source: 'RULE', severity: 'HIGH', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.legalName', 'vendor.entityType', 'vendor.pan', 'vendor.gstin', 'vendor.cin', 'vendor.address', 'vendor.contactEmail', 'bank.holderName', 'bank.accountNumber', 'bank.ifsc', 'bank.bankName'], simMs: 6,
    run: (s) => {
      const v = s.vendor, b = s.bank;
      const req: [string, string | undefined][] = [
        ['Legal name', v.legalName], ['Entity type', v.entityType], ['PAN', v.pan], ['GSTIN', v.gstin], ['Address', v.address?.line1], ['City', v.address?.city],
        ['State', v.address?.state], ['Pincode', v.address?.pincode], ['Contact email', v.contactEmail], ['Account holder name', b.holderName],
        ['Account number', b.accountNumber], ['IFSC', b.ifsc], ['Bank name', b.bankName],
      ];
      if (isCompany(v.entityType)) req.push(['CIN', v.cin]);
      const missing = req.filter(([, val]) => !val || !String(val).trim()).map(([k]) => k);
      if (missing.length) return { status: 'FAILED', reasonCode: 'MISSING_FIELD', message: `Missing required field${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`, evidence: { missing: missing.join(', ') } };
      return { status: 'PASSED', message: `All ${req.length} required fields are present.`, evidence: { fields: req.length } };
    },
  },
  {
    id: 'R02', title: 'Required documents present', group: 'Completeness', stage: 'validated', source: 'RULE', severity: 'HIGH', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.entityType', 'docs:types'], simMs: 7,
    run: (s) => {
      const base: DocType[] = ['GST_CERTIFICATE', 'PAN_CARD', 'CANCELLED_CHEQUE'];
      const need: DocType[] = s.vendor.entityType === 'PARTNERSHIP' || s.vendor.entityType === 'PROPRIETORSHIP' ? base : [...base, 'INCORPORATION_CERT'];
      const have = new Set(s.documents.map((d) => d.type));
      const missing = need.filter((t) => !have.has(t));
      if (missing.length) return { status: 'FAILED', reasonCode: 'MISSING_DOCUMENT', message: `Missing document${missing.length > 1 ? 's' : ''} for a ${ENTITY_LABEL[s.vendor.entityType]}: ${missing.join(', ')}.`, evidence: { missing: missing.join(', '), required: need.join(', ') } };
      return { status: 'PASSED', message: `All ${need.length} documents required for a ${ENTITY_LABEL[s.vendor.entityType]} are present.`, evidence: { required: need.join(', ') } };
    },
  },
  {
    id: 'R10', title: 'PAN format', group: 'Tax identity', stage: 'validated', source: 'RULE', severity: 'HIGH', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.pan'], simMs: 5,
    run: (s) => {
      const pan = (s.vendor.pan || '').toUpperCase();
      if (!PAN_RE.test(pan)) return { status: 'FAILED', reasonCode: 'PAN_FORMAT_INVALID', message: `PAN "${pan}" does not match the required pattern AAAAA9999A (4th letter must be a valid holder type).`, evidence: { pan } };
      const d = decodePan(pan);
      return { status: 'PASSED', message: `PAN ${pan} is well-formed (holder type ${d.typeChar} = ${d.typeLabel}).`, evidence: { pan, holderType: `${d.typeChar} (${d.typeLabel})` } };
    },
  },
  {
    id: 'R11', title: 'PAN holder type matches entity type', group: 'Tax identity', stage: 'validated', source: 'RULE', severity: 'MEDIUM', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.pan', 'vendor.gstin', 'vendor.entityType', 'doc:PAN_CARD'], simMs: 9,
    run: (s) => {
      const expected = expectedPanType(s.vendor.entityType);
      if (!expected.length) return { status: 'N_A', message: 'No expected PAN type for this entity type.' };
      const sources: [string, string][] = [];
      if (PAN_RE.test((s.vendor.pan || '').toUpperCase())) sources.push(['Submitted form', s.vendor.pan.toUpperCase()]);
      const g = validateGstin(s.vendor.gstin);
      if (g.ok && g.pan) sources.push(['PAN embedded in GSTIN', g.pan]);
      const pc = getDoc(s, 'PAN_CARD');
      if (pc && readable(pc, 'pan') && PAN_RE.test(pc.extracted.pan)) sources.push(['PAN card document', pc.extracted.pan]);
      if (!sources.length) return { status: 'N_A', message: 'No valid PAN available to evaluate.' };
      const bad = sources.filter(([, p]) => !expected.includes(p[3]));
      const ev: Ev = {};
      sources.forEach(([k, p]) => (ev[k] = `${p} → type ${p[3]} (${PAN_TYPES[p[3]]})`));
      ev.expected = `${expected.join('/')} for ${ENTITY_LABEL[s.vendor.entityType]}`;
      if (bad.length) {
        return { status: 'FLAGGED', reasonCode: 'PAN_ENTITY_TYPE_MISMATCH', message: `${bad.map(([k, p]) => `${k} PAN ${p} is type ${p[3]} (${PAN_TYPES[p[3]]})`).join('; ')}, but a ${ENTITY_LABEL[s.vendor.entityType]} must hold a type ${expected.join('/')} PAN.`, evidence: { ...ev, mismatch: true } };
      }
      return { status: 'PASSED', message: `Every PAN source is type ${expected.join('/')}, consistent with a ${ENTITY_LABEL[s.vendor.entityType]}.`, evidence: ev };
    },
  },
  {
    id: 'R12', title: 'GSTIN format + checksum', group: 'Tax identity', stage: 'validated', source: 'RULE', severity: 'HIGH', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.gstin'], simMs: 8,
    run: (s) => {
      const g = validateGstin(s.vendor.gstin);
      if (!g.ok) return { status: 'FAILED', reasonCode: 'GSTIN_INVALID', message: `GSTIN "${s.vendor.gstin}" is invalid: ${g.reason}.`, evidence: { gstin: s.vendor.gstin } };
      return { status: 'PASSED', message: `GSTIN ${s.vendor.gstin} is valid: state ${g.stateCode} (${g.state}), embedded PAN ${g.pan}, checksum ${g.expectedChecksum} verified.`, evidence: { gstin: s.vendor.gstin, state: `${g.stateCode} ${g.state}`, embeddedPan: g.pan || '', checksum: g.expectedChecksum || '' } };
    },
  },
  {
    id: 'R13', title: 'GSTIN embeds the submitted PAN', group: 'Tax identity', stage: 'validated', source: 'RULE', severity: 'CRITICAL', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.pan', 'vendor.gstin'], simMs: 6,
    run: (s) => {
      const g = validateGstin(s.vendor.gstin);
      if (!g.ok || !PAN_RE.test((s.vendor.pan || '').toUpperCase())) return { status: 'N_A', message: 'Skipped: GSTIN or PAN is not well-formed (reported by R10/R12).' };
      const embedded = g.pan!;
      const pan = s.vendor.pan.toUpperCase();
      if (embedded !== pan) return { status: 'FLAGGED', reasonCode: 'GSTIN_PAN_MISMATCH', message: `GSTIN characters 3–12 are ${embedded}, but the submitted PAN is ${pan}. A GSTIN always embeds the PAN of the same taxpayer.`, evidence: { gstinEmbeddedPan: embedded, submittedPan: pan, mismatch: true } };
      return { status: 'PASSED', message: `GSTIN characters 3–12 (${embedded}) equal the submitted PAN.`, evidence: { gstinEmbeddedPan: embedded, submittedPan: pan } };
    },
  },
  {
    id: 'R14', title: 'CIN decode + state consistency', group: 'Tax identity', stage: 'validated', source: 'RULE', severity: 'LOW', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.cin', 'vendor.gstin'], simMs: 6,
    run: (s) => {
      if (!s.vendor.cin) return { status: 'N_A', message: 'No CIN supplied (not required for this entity type).' };
      const c = decodeCin(s.vendor.cin);
      if (!c.ok) return { status: 'FAILED', severity: 'HIGH', reasonCode: 'CIN_INVALID', message: `CIN "${s.vendor.cin}" is invalid: ${c.reason}.`, evidence: { cin: s.vendor.cin } };
      const g = validateGstin(s.vendor.gstin);
      const cinGst = CIN_STATE_TO_GST[c.stateCode!];
      const ev: Ev = { cin: s.vendor.cin, listed: c.listed ? 'Listed' : 'Unlisted', nic: c.nic!, state: c.stateCode!, year: c.year!, type: c.ownership! };
      if (g.ok && cinGst && g.stateCode !== cinGst) {
        return { status: 'FLAGGED', effect: 'NONE', severity: 'LOW', reasonCode: 'CIN_STATE_NOTE', message: `CIN state ${c.stateCode} differs from GSTIN state ${g.stateCode} (${g.state}). Noted only: a company can hold GST registrations outside its home state.`, evidence: ev };
      }
      return { status: 'PASSED', message: `CIN decodes cleanly: ${c.listed ? 'listed' : 'unlisted'}, incorporated ${c.year} in ${c.stateCode}, type ${c.ownership}.`, evidence: ev };
    },
  },
  {
    id: 'R16', title: 'IFSC format + bank consistency', group: 'Bank', stage: 'validated', source: 'RULE', severity: 'MEDIUM', blocking: true, defaultEffect: 'PENDING',
    inputs: ['bank.ifsc', 'bank.bankName'], simMs: 8,
    run: (s) => {
      const ifsc = (s.bank.ifsc || '').toUpperCase();
      if (!IFSC_RE.test(ifsc)) return { status: 'FAILED', severity: 'HIGH', reasonCode: 'IFSC_INVALID', message: `IFSC "${ifsc}" is invalid: expected 4 letters, a zero, then 6 alphanumerics.`, evidence: { ifsc } };
      const bank = BANK_CODES[ifsc.slice(0, 4)];
      if (!bank) return { status: 'PASSED', message: `IFSC ${ifsc} is well-formed (bank code ${ifsc.slice(0, 4)} not in the demo directory).`, evidence: { ifsc } };
      const m = nameMatch(bank, s.bank.bankName);
      if (m.score < 85) return { status: 'FLAGGED', reasonCode: 'IFSC_BANK_MISMATCH', message: `IFSC ${ifsc} belongs to ${bank}, but the form says "${s.bank.bankName}".`, evidence: { ifsc, directoryBank: bank, declaredBank: s.bank.bankName } };
      return { status: 'PASSED', message: `IFSC ${ifsc} is well-formed and belongs to ${bank}, matching the declared bank.`, evidence: { ifsc, bank } };
    },
  },
  // ───────────── Cross-checked ─────────────
  {
    id: 'R20', title: 'GSTN registry status', group: 'Registry', stage: 'crosschecked', source: 'EXTERNAL_MOCK', severity: 'CRITICAL', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.gstin', 'vendor.legalName'], simMs: 320,
    run: (s, ctx, prior) => {
      if (find(prior, 'R12')?.status !== 'PASSED') return { status: 'N_A', message: 'Skipped: GSTIN is not valid (see R12).' };
      const g = s.vendor.gstin.toUpperCase();
      const entry = GSTN_REGISTRY[g];
      const status = ctx.gstnOverrides[g] ?? entry?.status;
      if (!entry && !status) return { status: 'FLAGGED', severity: 'HIGH', reasonCode: 'GSTIN_NOT_FOUND', message: `GSTIN ${g} was not found in the GSTN registry.`, evidence: { gstin: g } };
      if (status === 'UNAVAILABLE') return { status: 'UNAVAILABLE', severity: 'MEDIUM', reasonCode: 'REGISTRY_UNAVAILABLE', message: 'GSTN registry did not respond (timeout). The system fails closed: it will not treat an unverified GSTIN as verified.', evidence: { gstin: g, registry: 'TIMEOUT', failMode: 'closed' } };
      if (status === 'CANCELLED' || status === 'SUSPENDED') return { status: 'FAILED', effect: 'REJECT', severity: 'CRITICAL', reasonCode: 'GST_REGISTRATION_CANCELLED', message: `GST registration is ${status}. A vendor without an active registration cannot be onboarded.`, evidence: { gstin: g, registry: status } };
      const name = entry?.legalName || '';
      const m = nameMatch(name, s.vendor.legalName);
      // Legal name must match. A trade name is not accepted for a registered company (it would mask an individual's GSTIN).
      if (m.score < 80) return { status: 'FLAGGED', severity: 'HIGH', reasonCode: 'REGISTRY_NAME_MISMATCH', message: `GSTN lists this GSTIN under "${name}", which does not match the submitted legal name "${s.vendor.legalName}" (score ${m.score}).`, evidence: { registry: status || 'ACTIVE', registryName: name, submittedName: s.vendor.legalName, score: m.score } };
      return { status: 'PASSED', message: `GSTIN is ACTIVE and registered to "${name}" (name score ${m.score}).`, evidence: { registry: status || 'ACTIVE', registryName: name, score: m.score } };
    },
  },
  {
    id: 'R21', title: 'MCA company status', group: 'Registry', stage: 'crosschecked', source: 'EXTERNAL_MOCK', severity: 'MEDIUM', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.cin', 'vendor.legalName'], simMs: 260,
    run: (s) => {
      if (!s.vendor.cin || !decodeCin(s.vendor.cin).ok) return { status: 'N_A', message: 'No valid CIN to look up.' };
      const rec = MCA_REGISTRY[s.vendor.cin.toUpperCase()];
      if (!rec) return { status: 'FLAGGED', reasonCode: 'CIN_NOT_FOUND', message: `CIN ${s.vendor.cin} was not found in MCA records.`, evidence: { cin: s.vendor.cin } };
      if (rec.status !== 'ACTIVE') return { status: 'FAILED', severity: 'HIGH', reasonCode: 'COMPANY_INACTIVE', message: `MCA lists the company as ${rec.status}.`, evidence: { cin: s.vendor.cin, mca: rec.status } };
      const m = nameMatch(rec.name, s.vendor.legalName);
      if (m.score < 85) return { status: 'FLAGGED', reasonCode: 'DOC_MISMATCH', message: `MCA lists CIN ${s.vendor.cin} under "${rec.name}", not "${s.vendor.legalName}" (score ${m.score}).`, evidence: { mcaName: rec.name, submittedName: s.vendor.legalName, score: m.score } };
      return { status: 'PASSED', message: `Company is ACTIVE at MCA as "${rec.name}" with ${rec.directors.length} directors on record.`, evidence: { mca: rec.status, directors: rec.directors.join(', ') } };
    },
  },
  {
    id: 'R30', title: 'Documents agree with the form', group: 'Documents', stage: 'crosschecked', source: 'RULE', severity: 'HIGH', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.legalName', 'vendor.pan', 'vendor.gstin', 'vendor.cin', 'bank.holderName', 'bank.accountNumber', 'bank.ifsc', ...DOC_PATHS], simMs: 44,
    run: (s) => {
      const mism: string[] = [];
      const unread: string[] = [];
      let panDocMismatch = false, gstinDocMismatch = false;
      const eq = (a: string, b: string) => a.replace(/\s/g, '').toUpperCase() === b.replace(/\s/g, '').toUpperCase();
      const nameOk = (a: string, b: string) => nameMatch(a, b).score >= 92;
      const gc = getDoc(s, 'GST_CERTIFICATE');
      if (gc) {
        if (!readable(gc, 'gstin')) unread.push('GST certificate GSTIN');
        else if (!eq(gc.extracted.gstin, s.vendor.gstin)) { mism.push(`GST certificate GSTIN ${gc.extracted.gstin} ≠ form ${s.vendor.gstin}`); gstinDocMismatch = true; }
        if (!readable(gc, 'legalName')) unread.push('GST certificate legal name');
        else if (!nameOk(gc.extracted.legalName, s.vendor.legalName)) mism.push(`GST certificate name "${gc.extracted.legalName}" ≠ "${s.vendor.legalName}"`);
      }
      const pc = getDoc(s, 'PAN_CARD');
      if (pc) {
        if (!readable(pc, 'pan')) unread.push('PAN card number');
        else if (!eq(pc.extracted.pan, s.vendor.pan)) { mism.push(`PAN card ${pc.extracted.pan} ≠ form PAN ${s.vendor.pan}`); panDocMismatch = true; }
        if (readable(pc, 'name') && !nameOk(pc.extracted.name, s.vendor.legalName)) mism.push(`PAN card name "${pc.extracted.name}" ≠ "${s.vendor.legalName}"`);
      }
      const ch = getDoc(s, 'CANCELLED_CHEQUE');
      if (ch) {
        if (!readable(ch, 'accountNumber') || !readable(ch, 'ifsc') || !readable(ch, 'holderName')) unread.push('cancelled cheque details');
        else {
          if (!eq(ch.extracted.accountNumber, s.bank.accountNumber)) mism.push('Cheque account number ≠ form');
          if (!eq(ch.extracted.ifsc, s.bank.ifsc)) mism.push(`Cheque IFSC ${ch.extracted.ifsc} ≠ form ${s.bank.ifsc}`);
          if (nameMatch(ch.extracted.holderName, s.bank.holderName).score < 92) mism.push(`Cheque holder "${ch.extracted.holderName}" ≠ form holder "${s.bank.holderName}"`);
        }
      }
      const ic = getDoc(s, 'INCORPORATION_CERT');
      if (ic) {
        if (readable(ic, 'cin') && s.vendor.cin && !eq(ic.extracted.cin, s.vendor.cin)) mism.push(`Incorporation CIN ${ic.extracted.cin} ≠ form ${s.vendor.cin}`);
        if (readable(ic, 'legalName') && !nameOk(ic.extracted.legalName, s.vendor.legalName)) mism.push(`Incorporation name "${ic.extracted.legalName}" ≠ "${s.vendor.legalName}"`);
      }
      const ev: Ev = { panDocMismatch, gstinDocMismatch, compared: s.documents.length };
      if (mism.length) return { status: 'FLAGGED', reasonCode: 'DOC_MISMATCH', message: `${mism.join('. ')}.`, evidence: { ...ev, mismatches: mism.join(' · ') } };
      if (unread.length) return { status: 'UNAVAILABLE', severity: 'MEDIUM', reasonCode: 'LOW_CONFIDENCE_EXTRACTION', message: `Could not compare ${unread.join(', ')} because the read is not reliable. Unverifiable is treated as not verified.`, evidence: { ...ev, unreadable: unread.join(' · ') } };
      return { status: 'PASSED', message: `All ${s.documents.length} documents agree with the submitted form (GSTIN, PAN, names, bank details${ic ? ', CIN' : ''}).`, evidence: ev };
    },
  },
  {
    id: 'R40', title: 'Bank holder name matches vendor', group: 'Bank', stage: 'crosschecked', source: 'AI_ASSISTED', severity: 'HIGH', blocking: true, defaultEffect: 'PENDING',
    inputs: ['bank.holderName', 'vendor.legalName', 'vendor.tradingName'], simMs: 210,
    run: (s) => {
      const holder = s.bank.holderName;
      const m1 = nameMatch(holder, s.vendor.legalName);
      const m2 = s.vendor.tradingName ? nameMatch(holder, s.vendor.tradingName) : null;
      const best = m2 && m2.score > m1.score ? m2 : m1;
      const mca = s.vendor.cin ? MCA_REGISTRY[s.vendor.cin.toUpperCase()] : undefined;
      const isDirector = !!mca?.directors.some((d) => nameMatch(holder, d).score >= 90);
      const ev: Ev = { holder, vendorLegalName: s.vendor.legalName, score: best.score, autoPassAt: 92, reviewBelow: 80 };
      if (best.score >= 92) return { status: 'PASSED', message: `Account holder "${holder}" matches "${s.vendor.legalName}" (score ${best.score}, threshold 92).`, evidence: ev, steps: best.steps, aiExplanation: explainNameMatch(holder, s.vendor.legalName, best.score, best.steps, false) };
      const close = best.score >= 80;
      if (isDirector) ev.holderIsDirector = true;
      return {
        status: 'FLAGGED', severity: close && !isDirector ? 'MEDIUM' : 'HIGH', reasonCode: 'BANK_HOLDER_NAME_MISMATCH',
        message: `Account holder "${holder}" does not match registered vendor "${s.vendor.legalName}" (score ${best.score}, threshold 92).${isDirector ? ' The holder is a listed director, but a personal account cannot be accepted as the vendor payee.' : ''}`,
        evidence: ev, steps: best.steps, aiExplanation: explainNameMatch(holder, s.vendor.legalName, best.score, best.steps, isDirector),
      };
    },
  },
  {
    id: 'R41', title: 'Bank account not used by another vendor', group: 'Bank', stage: 'crosschecked', source: 'RULE', severity: 'HIGH', blocking: true, defaultEffect: 'PENDING',
    inputs: ['bank.accountNumber', 'bank.ifsc', 'vendor.pan'], simMs: 58,
    run: (s) => {
      const h = bankHash(s.bank.ifsc, s.bank.accountNumber);
      const hit = VENDOR_MASTER.find((v) => bankHash(v.ifsc, v.account) === h);
      if (!hit) return { status: 'PASSED', message: 'No other vendor in the master uses this account (matched on a protected hash, never the raw number).', evidence: { hashPrefix: h.slice(0, 10), vendorsCompared: VENDOR_MASTER.length } };
      if (hit.pan === s.vendor.pan.toUpperCase()) return { status: 'N_A', message: 'Account already belongs to this same vendor (see duplicate-vendor check).', evidence: { hashPrefix: h.slice(0, 10) } };
      return { status: 'FLAGGED', severity: 'HIGH', reasonCode: 'DUPLICATE_BANK_ACCOUNT', message: `This bank account is already registered to a different vendor, ${hit.legalName} (${hit.id}, PAN ${hit.pan}). Possible payment redirection or undisclosed related party. Escalated internally; vendor is not told why.`, evidence: { hashPrefix: h.slice(0, 10), matchedVendor: hit.legalName, matchedVendorId: hit.id, matchedPan: hit.pan, submittedPan: s.vendor.pan, internalOnly: true } };
    },
  },
  // ───────────── Risk ─────────────
  {
    id: 'R50', title: 'Watchlist / sanctions screening', group: 'Risk', stage: 'risk', source: 'EXTERNAL_MOCK', severity: 'CRITICAL', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.legalName', 'vendor.tradingName'], simMs: 290,
    run: (s) => {
      const names = [s.vendor.legalName, s.vendor.tradingName].filter(Boolean) as string[];
      let best = { w: '', score: 0, exact: false, n: '' };
      for (const n of names) for (const w of WATCHLIST) {
        const m = nameMatch(n, w);
        if (m.exact || m.score > best.score) best = { w, score: m.score, exact: m.exact, n };
        if (m.exact) break;
      }
      if (best.exact) return { status: 'FAILED', effect: 'REJECT', severity: 'CRITICAL', reasonCode: 'SANCTIONS_EXACT_MATCH', message: `"${best.n}" is an exact match for a watchlist entry (demo list, fictional). Onboarding is prohibited.`, evidence: { screened: names.join(' / '), match: best.w, list: 'DEMO WATCHLIST (fictional)' } };
      if (best.score >= 85) return { status: 'FLAGGED', severity: 'CRITICAL', reasonCode: 'SANCTIONS_POSSIBLE_MATCH', message: `Possible (not exact) watchlist match: "${best.n}" ~ "${best.w}" (score ${best.score}). Needs compliance review. Vendor is not told why.`, evidence: { match: best.w, score: best.score, internalOnly: true } };
      return { status: 'PASSED', message: `No watchlist match for ${names.length} screened name${names.length > 1 ? 's' : ''} (best similarity ${best.score}, alert at 85).`, evidence: { screened: names.join(' / '), list: 'DEMO WATCHLIST (fictional)', bestScore: best.score } };
    },
  },
  {
    id: 'R51', title: 'Vendor already exists', group: 'Risk', stage: 'risk', source: 'RULE', severity: 'MEDIUM', blocking: true, defaultEffect: 'PENDING',
    inputs: ['vendor.pan', 'vendor.gstin'], simMs: 40,
    run: (s) => {
      const hit = VENDOR_MASTER.find((v) => v.pan === s.vendor.pan.toUpperCase() || v.gstin === s.vendor.gstin.toUpperCase());
      if (hit) return { status: 'FLAGGED', reasonCode: 'DUPLICATE_VENDOR', message: `PAN or GSTIN already belongs to active vendor ${hit.legalName} (${hit.id}). This may be a re-registration.`, evidence: { existingVendor: hit.id, internalOnly: true } };
      return { status: 'PASSED', message: `PAN and GSTIN are new to the vendor master (${VENDOR_MASTER.length} vendors compared).`, evidence: { vendorsCompared: VENDOR_MASTER.length } };
    },
  },
  {
    id: 'X01', title: 'Identity conflict across sources', group: 'Risk', stage: 'risk', source: 'RULE', severity: 'CRITICAL', blocking: true, defaultEffect: 'REJECT',
    inputs: [], dependsOn: ['R11', 'R13', 'R30'], simMs: 14,
    run: (_s, _c, prior) => {
      const signals: string[] = [];
      if (find(prior, 'R11')?.status === 'FLAGGED') signals.push('PAN holder type contradicts entity type');
      if (find(prior, 'R13')?.status === 'FLAGGED') signals.push('GSTIN embeds a different PAN');
      const r30 = find(prior, 'R30');
      if (r30?.evidence.panDocMismatch === true) signals.push('PAN card differs from submitted PAN');
      if (r30?.evidence.gstinDocMismatch === true) signals.push('GST certificate GSTIN differs from submitted GSTIN');
      if (signals.length >= 2) return { status: 'FAILED', effect: 'REJECT', severity: 'CRITICAL', reasonCode: 'IDENTITY_CONFLICT', message: `${signals.length} independent identity signals conflict: ${signals.join('; ')}. One anomaly can be a typo; several corroborating ones indicate the submitted identity is not consistent or genuine.`, evidence: { signals: signals.join(' · '), count: signals.length, threshold: 2 } };
      return { status: 'PASSED', message: signals.length === 1 ? 'Only one identity signal fired. It is handled by its own check as a correctable issue, not a rejection.' : 'No conflicting identity signals across form, GSTIN and documents.', evidence: { signals: signals.join(' · ') || 'none', count: signals.length, threshold: 2 } };
    },
  },
];

export const RULES: RuleDef[] = RULES_LIST;
export const RULE_BY_ID: Record<string, RuleDef> = Object.fromEntries(RULES.map((r) => [r.id, r]));
void GST_STATES;
