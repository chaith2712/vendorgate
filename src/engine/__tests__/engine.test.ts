import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { sha256 } from '../hash';
import { gstinChecksum, validateGstin, decodePan, decodeCin } from '../validators';
import { nameMatch } from '../nameMatch';
import { runToCompletion } from '../pipeline';
import { SCENARIOS, SCENARIO_BY_ID, buildSubmission } from '../scenarios';
import { makeEvent, verifyChain } from '../audit';
import type { Ctx, Submission } from '../types';

const ctx = (over: Ctx['gstnOverrides'] = {}): Ctx => ({ today: '2026-11-26', gstnOverrides: over });
const run = (sub: Submission, c = ctx(), extra = {}) => runToCompletion({ runId: 'RUN-TEST-0001', submission: sub, ctx: c, ...extra });

describe('primitives', () => {
  it('sha256 matches node:crypto', () => {
    for (const s of ['', 'abc', 'vendorgate', 'x'.repeat(200), 'नमस्ते']) expect(sha256(s)).toBe(createHash('sha256').update(s).digest('hex'));
  });
  it('GSTIN checksum validates the scenario GSTINs and rejects tampering', () => {
    for (const g of ['29AAGCM3827K1Z2', '29AABCA4521M1ZM', '27BQRPR8821K1ZX', '36AAECO6150F1ZK', '33AAJCS9042H1Z8', '32AABCB7740Q1ZF', '24AAFCZ2209R1ZW']) {
      expect(validateGstin(g).ok).toBe(true);
      expect(gstinChecksum(g.slice(0, 14))).toBe(g[14]);
    }
    expect(validateGstin('29AAGCM3827K1Z3').ok).toBe(false);
    expect(validateGstin('99AAGCM3827K1Z2').ok).toBe(false);
  });
  it('decodes PAN and CIN', () => {
    expect(decodePan('AAGCM3827K').typeLabel).toBe('Company');
    expect(decodePan('BQRPR8821K').typeLabel).toBe('Individual');
    expect(decodeCin('U72900KA2024PTC123456')).toMatchObject({ ok: true, stateCode: 'KA', year: '2024', ownership: 'PTC' });
  });
  it('name matching', () => {
    expect(nameMatch('ACME TECHNOLOGIES PVT LTD', 'Acme Technologies Private Limited').score).toBeGreaterThanOrEqual(98);
    expect(nameMatch('SHRI LAKSHMI TECH SERVICES PVT. LTD.', 'Sri Lakshmi Tech Services Private Limited').score).toBeGreaterThanOrEqual(95);
    expect(nameMatch('Rahul Kumar', 'Acme Technologies Private Limited').score).toBeLessThan(40);
    expect(nameMatch('Acme Technologies LLP', 'Acme Technologies Private Limited').score).toBeLessThan(92);
  });
});

describe('scenarios (policy v1.0)', () => {
  it('S01 clean vendor is approved with low risk and no tasks', async () => {
    const r = await run(SCENARIO_BY_ID.S01.submission);
    expect(r.decision.status).toBe('APPROVED');
    expect(r.decision.risk).toBe('LOW');
    expect(r.tasks).toHaveLength(0);
    expect(r.checks.length).toBeGreaterThanOrEqual(18);
  });
  it('S02 bank holder mismatch is pending/high with a vendor task, then approved after resubmission re-running only affected checks', async () => {
    const sc = SCENARIO_BY_ID.S02;
    const v1 = await run(sc.submission);
    expect(v1.decision.status).toBe('PENDING');
    expect(v1.decision.risk).toBe('HIGH');
    expect(v1.decision.reasonCodes).toEqual(['BANK_HOLDER_NAME_MISMATCH']);
    expect(v1.tasks.filter((t) => t.status === 'OPEN' && t.visibleToVendor)).toHaveLength(1);
    expect(v1.checks.find((c) => c.ruleId === 'R40')!.evidence.holderIsDirector).toBe(true);
    const sub2 = sc.resubmission!.apply(sc.submission);
    const v2 = await run(sub2, ctx(), { prev: { submission: sc.submission, checks: v1.checks, events: v1.events, tasks: v1.tasks, version: 1 } });
    expect(v2.decision.status).toBe('APPROVED');
    expect(v2.rerun).toBeLessThan(v2.total);
    expect(v2.reused).toBeGreaterThan(0);
    expect(v2.checks.filter((c) => !c.reused).map((c) => c.ruleId).sort()).toEqual(['R01', 'R16', 'R30', 'R31', 'R32', 'R40', 'R41', 'X01']);
    expect(v2.tasks.filter((t) => t.status === 'OPEN')).toHaveLength(0);
    expect(verifyChain(v2.events).ok).toBe(true);
  });
  it('S03 identity conflict is rejected, and a single signal alone would only be pending', async () => {
    const r = await run(SCENARIO_BY_ID.S03.submission);
    expect(r.decision.status).toBe('REJECTED');
    expect(r.decision.risk).toBe('CRITICAL');
    expect(r.decision.reasonCodes).toEqual(expect.arrayContaining(['IDENTITY_CONFLICT', 'GSTIN_PAN_MISMATCH', 'PAN_ENTITY_TYPE_MISMATCH', 'DOC_MISMATCH']));
    // Only ONE signal: form uses Meridian's identity, but GSTIN belongs to another company's PAN (company-type PAN, docs agree with form)
    const one = buildSubmission({
      legalName: 'Meridian Data Systems Private Limited', cin: 'U72200KA2021PTC145872', pan: 'AAGCM3827K', gstin: '29AABCA4521M1ZM',
      address: { line1: 'x', city: 'Bengaluru', state: 'Karnataka', pincode: '560103' }, email: 'a@b.in',
      bank: { holderName: 'MERIDIAN DATA SYSTEMS PVT LTD', accountNumber: '50200047281936', ifsc: 'HDFC0001234', bankName: 'HDFC Bank', accountType: 'CURRENT' },
    });
    const r1 = await run(one);
    expect(r1.checks.find((c) => c.ruleId === 'R13')!.status).toBe('FLAGGED');
    expect(r1.checks.find((c) => c.ruleId === 'X01')!.status).toBe('PASSED');
    expect(r1.decision.status).toBe('PENDING');
  });
  it('S04 duplicate bank account is pending/high and the vendor message does not tip them off', async () => {
    const r = await run(SCENARIO_BY_ID.S04.submission);
    expect(r.decision.status).toBe('PENDING');
    expect(r.decision.risk).toBe('HIGH');
    expect(r.decision.reasonCodes).toEqual(['DUPLICATE_BANK_ACCOUNT']);
    expect(r.tasks.every((t) => !t.visibleToVendor && t.assignee === 'RISK')).toBe(true);
    const text = `${r.email!.subject} ${r.email!.body}`.toLowerCase();
    for (const w of ['duplicate', 'fraud', 'sanction', 'watchlist', 'helix', 'another vendor']) expect(text).not.toContain(w);
  });
  it('S05 smart name match approves with normalisation steps', async () => {
    const r = await run(SCENARIO_BY_ID.S05.submission);
    expect(r.decision.status).toBe('APPROVED');
    const c = r.checks.find((x) => x.ruleId === 'R40')!;
    expect(c.evidence.score as number).toBeGreaterThanOrEqual(95);
    expect(c.steps!.join(' ')).toMatch(/SHRI → SRI/);
    expect(c.aiExplanation).toBeTruthy();
  });
  it('S06 fails closed: unreadable scan and registry outage are pending, never approved', async () => {
    const sc = SCENARIO_BY_ID.S06;
    const v1 = await run(sc.submission);
    expect(v1.decision.status).toBe('PENDING');
    expect(v1.decision.reasonCodes).toEqual(expect.arrayContaining(['LOW_CONFIDENCE_EXTRACTION', 'REGISTRY_UNAVAILABLE']));
    expect(v1.tasks.map((t) => t.assignee).sort()).toEqual(['SYSTEM', 'VENDOR']);
    // retry registry only -> still pending (scan still unreadable)
    const overrides = { '32AABCB7740Q1ZF': 'ACTIVE' as const };
    const prev1 = { submission: sc.submission, checks: v1.checks, events: v1.events, tasks: v1.tasks, version: 1 };
    const retry = await run(sc.submission, ctx(overrides), { prev: prev1, forceRules: ['R20'] });
    expect(retry.checks.find((c) => c.ruleId === 'R20')!.status).toBe('PASSED');
    expect(retry.decision.status).toBe('PENDING');
    // clearer scan -> approved
    const sub2 = sc.resubmission!.apply(sc.submission);
    const v2 = await run(sub2, ctx(overrides), { prev: { submission: sc.submission, checks: retry.checks, events: retry.events, tasks: retry.tasks, version: 1 } });
    expect(v2.decision.status).toBe('APPROVED');
  });
  it('S07 watchlist exact match rejects even though everything else passes', async () => {
    const r = await run(SCENARIO_BY_ID.S07.submission);
    expect(r.decision.status).toBe('REJECTED');
    expect(r.decision.reasonCodes[0]).toBe('SANCTIONS_EXACT_MATCH');
    expect(r.checks.filter((c) => c.status !== 'PASSED' && c.status !== 'N_A' && c.ruleId !== 'R50')).toHaveLength(0);
    const text = `${r.email!.subject} ${r.email!.body}`.toLowerCase();
    for (const w of ['sanction', 'watchlist']) expect(text).not.toContain(w);
  });
  it('cancelled GST registration is a definitive reject', async () => {
    const s = SCENARIO_BY_ID.S01.submission;
    const r = await run(s, ctx({ '29AAGCM3827K1Z2': 'CANCELLED' }));
    expect(r.decision.status).toBe('REJECTED');
    expect(r.decision.reasonCodes).toContain('GST_REGISTRATION_CANCELLED');
  });
  it('missing documents are pending, not rejected', async () => {
    const s = { ...SCENARIO_BY_ID.S01.submission, documents: SCENARIO_BY_ID.S01.submission.documents.filter((d) => d.type !== 'GST_CERTIFICATE') };
    const r = await run(s);
    expect(r.decision.status).toBe('PENDING');
    expect(r.decision.reasonCodes).toContain('MISSING_DOCUMENT');
  });
  it('every scenario matches its declared expected status', async () => {
    for (const sc of SCENARIOS) expect((await run(sc.submission)).decision.status).toBe(sc.expected);
  });
});

describe('audit chain', () => {
  it('verifies, and fails when any past event is edited', async () => {
    const r = await run(SCENARIO_BY_ID.S02.submission);
    expect(r.events.length).toBeGreaterThan(5);
    expect(verifyChain(r.events)).toEqual({ ok: true });
    const tampered = r.events.map((e, i) => (i === 2 ? { ...e, description: 'edited' } : e));
    expect(verifyChain(tampered)).toEqual({ ok: false, brokenAt: 3 });
  });
  it('chains genesis correctly', () => {
    const a = makeEvent('RUN-1', undefined, { actor: 'SYSTEM', type: 'T', description: 'd' });
    const b = makeEvent('RUN-1', a, { actor: 'SYSTEM', type: 'T2', description: 'd2' });
    expect(b.prevHash).toBe(a.hash);
    expect(verifyChain([a, b]).ok).toBe(true);
  });
});
