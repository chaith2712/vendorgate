import type { Doc, DocType, EntityType, Status, Submission } from './types';

interface Spec {
  legalName: string; tradingName?: string; entity?: EntityType; cin: string; pan: string; gstin: string;
  address: Submission['vendor']['address']; email: string; category?: string;
  bank: Submission['bank'];
  certName?: string; panCardName?: string; panCardPan?: string;
  docOverride?: Partial<Record<DocType, { extracted?: Record<string, string>; confidence?: Record<string, number>; scanQuality?: number }>>;
}

function buildDocs(s: Spec): Doc[] {
  const docs: Doc[] = [
    { id: 'DOC-GST', type: 'GST_CERTIFICATE', fileName: 'gst_registration_certificate.pdf', extracted: { gstin: s.gstin, legalName: s.certName ?? s.legalName }, confidence: { gstin: 0.98, legalName: 0.97 }, scanQuality: 0.92 },
    { id: 'DOC-PAN', type: 'PAN_CARD', fileName: 'pan_card.pdf', extracted: { pan: s.panCardPan ?? s.pan, name: (s.panCardName ?? s.legalName).toUpperCase() }, confidence: { pan: 0.99, name: 0.96 }, scanQuality: 0.93 },
    { id: 'DOC-CHQ', type: 'CANCELLED_CHEQUE', fileName: 'cancelled_cheque.jpg', extracted: { accountNumber: s.bank.accountNumber, ifsc: s.bank.ifsc, holderName: s.bank.holderName, bankName: s.bank.bankName }, confidence: { accountNumber: 0.97, ifsc: 0.98, holderName: 0.95, bankName: 0.96 }, scanQuality: 0.9 },
    { id: 'DOC-INC', type: 'INCORPORATION_CERT', fileName: 'certificate_of_incorporation.pdf', extracted: { cin: s.cin, legalName: s.legalName, incorporationDate: '2021-06-15' }, confidence: { cin: 0.97, legalName: 0.96, incorporationDate: 0.95 }, scanQuality: 0.91 },
  ];
  for (const d of docs) {
    const o = s.docOverride?.[d.type];
    if (!o) continue;
    d.extracted = { ...d.extracted, ...o.extracted };
    d.confidence = { ...d.confidence, ...o.confidence };
    if (o.scanQuality !== undefined) d.scanQuality = o.scanQuality;
  }
  return docs;
}

export function buildSubmission(s: Spec): Submission {
  return {
    vendor: { legalName: s.legalName, tradingName: s.tradingName, entityType: s.entity ?? 'PRIVATE_LIMITED', country: 'IN', cin: s.cin, pan: s.pan, gstin: s.gstin, address: s.address, category: s.category ?? 'IT_SERVICES', contactEmail: s.email },
    bank: s.bank,
    documents: buildDocs(s),
    channel: 'PORTAL',
    version: 1,
  };
}

export interface Scenario {
  id: string;
  n: number;
  label: string;
  vendorName: string;
  expected: Status;
  expectedNote: string;
  proves: string;
  submission: Submission;
  resubmission?: { note: string; apply: (s: Submission) => Submission };
}

const withVersion = (s: Submission): Submission => ({ ...s, version: s.version + 1 });
const upsertDoc = (s: Submission, d: Doc): Submission => ({ ...s, documents: s.documents.map((x) => (x.type === d.type ? d : x)) });

const acme = buildSubmission({
  legalName: 'Acme Technologies Private Limited', tradingName: 'Acme', cin: 'U72900KA2024PTC123456', pan: 'AABCA4521M', gstin: '29AABCA4521M1ZM',
  address: { line1: '12, Residency Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560025' }, email: 'finance@acmetech.in',
  bank: { holderName: 'Rahul Kumar', accountNumber: '004501987654', ifsc: 'ICIC0002145', bankName: 'ICICI Bank', accountType: 'SAVINGS' },
});

const bluefin = buildSubmission({
  legalName: 'Bluefin Marine Exports Private Limited', cin: 'U51109KL2019PTC059821', pan: 'AABCB7740Q', gstin: '32AABCB7740Q1ZF', category: 'LOGISTICS',
  address: { line1: 'Marine Drive Annexe, Willingdon Island', city: 'Kochi', state: 'Kerala', pincode: '682031' }, email: 'accounts@bluefinmarine.in',
  bank: { holderName: 'BLUEFIN MARINE EXPORTS PVT LTD', accountNumber: '7712345098', ifsc: 'KKBK0000958', bankName: 'Kotak Mahindra Bank', accountType: 'CURRENT' },
  docOverride: { GST_CERTIFICATE: { extracted: { gstin: '32AABCB77?0Q1ZF' }, confidence: { gstin: 0.55, legalName: 0.78 }, scanQuality: 0.45 } },
});

export const SCENARIOS: Scenario[] = [
  {
    id: 'S01', n: 1, label: 'Clean vendor', vendorName: 'Meridian Data Systems Pvt Ltd', expected: 'APPROVED', expectedNote: 'Straight-through approval, no tasks',
    proves: 'The happy path: every check passes and the vendor is approved with zero human touch.',
    submission: buildSubmission({
      legalName: 'Meridian Data Systems Private Limited', cin: 'U72200KA2021PTC145872', pan: 'AAGCM3827K', gstin: '29AAGCM3827K1Z2',
      address: { line1: '4th Floor, Prestige Tech Park, Outer Ring Road', city: 'Bengaluru', state: 'Karnataka', pincode: '560103' }, email: 'accounts@meridiandata.in',
      bank: { holderName: 'MERIDIAN DATA SYSTEMS PVT LTD', accountNumber: '50200047281936', ifsc: 'HDFC0001234', bankName: 'HDFC Bank', accountType: 'CURRENT' },
    }),
  },
  {
    id: 'S02', n: 2, label: 'Bank holder mismatch → resubmission', vendorName: 'Acme Technologies Pvt Ltd', expected: 'PENDING', expectedNote: 'Pending, then APPROVED after the vendor fixes the bank details',
    proves: 'Pending with a precise ask, then a resubmission loop where only the affected checks re-run and the rest are reused.',
    submission: acme,
    resubmission: {
      note: 'Vendor uploads a cancelled cheque for a company-named Axis Bank current account',
      apply: (s) => {
        const next = withVersion({ ...s, bank: { holderName: 'Acme Technologies Pvt Ltd', accountNumber: '918020045671234', ifsc: 'UTIB0000212', bankName: 'Axis Bank', accountType: 'CURRENT' } });
        return upsertDoc(next, { id: 'DOC-CHQ-2', type: 'CANCELLED_CHEQUE', fileName: 'cancelled_cheque_axis.pdf', extracted: { accountNumber: '918020045671234', ifsc: 'UTIB0000212', holderName: 'Acme Technologies Pvt Ltd', bankName: 'Axis Bank' }, confidence: { accountNumber: 0.98, ifsc: 0.98, holderName: 0.97, bankName: 0.97 }, scanQuality: 0.94 });
      },
    },
  },
  {
    id: 'S03', n: 3, label: 'Cross-document identity conflict', vendorName: 'Nimbus Digital Pvt Ltd', expected: 'REJECTED', expectedNote: 'Rejected: several independent signals conflict',
    proves: 'Rejection is narrow: one anomaly would only be pending, but corroborating identity conflicts across sources are a rejection.',
    submission: buildSubmission({
      legalName: 'Nimbus Digital Private Limited', cin: 'U72900MH2023PTC401122', pan: 'AAKCN3318D', gstin: '27BQRPR8821K1ZX', panCardPan: 'BQRPR8821K', panCardName: 'Nikhil Rao',
      address: { line1: 'Unit 504, Trade Centre, BKC', city: 'Mumbai', state: 'Maharashtra', pincode: '400051' }, email: 'hello@nimbusdigital.in',
      bank: { holderName: 'Nimbus Digital Pvt Ltd', accountNumber: '50100233445566', ifsc: 'HDFC0002210', bankName: 'HDFC Bank', accountType: 'CURRENT' },
    }),
  },
  {
    id: 'S04', n: 4, label: 'Bank account already used by another vendor', vendorName: 'Orbit Cloudworks Pvt Ltd', expected: 'PENDING', expectedNote: 'Pending, high risk, escalated internally',
    proves: 'Payment-redirection risk is escalated to a reviewer, and the vendor email stays generic so a fraudster is not tipped off.',
    submission: buildSubmission({
      legalName: 'Orbit Cloudworks Private Limited', cin: 'U72200TG2022PTC158934', pan: 'AAECO6150F', gstin: '36AAECO6150F1ZK',
      address: { line1: 'Plot 22, HITEC City', city: 'Hyderabad', state: 'Telangana', pincode: '500081' }, email: 'ap@orbitcloudworks.in',
      bank: { holderName: 'Orbit Cloudworks Pvt Ltd', accountNumber: '50200091234567', ifsc: 'HDFC0004410', bankName: 'HDFC Bank', accountType: 'CURRENT' },
    }),
  },
  {
    id: 'S05', n: 5, label: 'Smart name match (Sri/Shri, Pvt/Private)', vendorName: 'Sri Lakshmi Tech Services Pvt Ltd', expected: 'APPROVED', expectedNote: 'Approved: names normalise to the same entity',
    proves: 'Fuzzy matching helps where it should (spelling and abbreviation variants) while thresholds from rules still decide.',
    submission: buildSubmission({
      legalName: 'Sri Lakshmi Tech Services Private Limited', cin: 'U72200TN2020PTC136655', pan: 'AAJCS9042H', gstin: '33AAJCS9042H1Z8',
      address: { line1: '88, Anna Salai', city: 'Chennai', state: 'Tamil Nadu', pincode: '600002' }, email: 'accounts@srilakshmitech.in',
      bank: { holderName: 'SHRI LAKSHMI TECH SERVICES PVT. LTD.', accountNumber: '39481726504', ifsc: 'SBIN0001234', bankName: 'State Bank of India', accountType: 'CURRENT' },
    }),
  },
  {
    id: 'S06', n: 6, label: 'Unreadable scan + registry down (fail closed)', vendorName: 'Bluefin Marine Exports Pvt Ltd', expected: 'PENDING', expectedNote: 'Pending: never passes on missing evidence',
    proves: 'Fail-closed behaviour: when evidence is unreadable or a registry is down, the answer is pending, never approved.',
    submission: bluefin,
    resubmission: {
      note: 'Vendor uploads a sharp, fully legible GST certificate',
      apply: (s) => upsertDoc(withVersion(s), { id: 'DOC-GST-2', type: 'GST_CERTIFICATE', fileName: 'gst_certificate_rescan.pdf', extracted: { gstin: '32AABCB7740Q1ZF', legalName: 'Bluefin Marine Exports Private Limited' }, confidence: { gstin: 0.98, legalName: 0.97 }, scanQuality: 0.93 }),
    },
  },
  {
    id: 'S07', n: 7, label: 'Watchlist exact match', vendorName: 'Zorvan Exports Pvt Ltd', expected: 'REJECTED', expectedNote: 'Rejected: one definitive disqualifier',
    proves: 'Everything else is clean, yet a single definitive disqualifier rejects. Demo watchlist is fictional.',
    submission: buildSubmission({
      legalName: 'Zorvan Exports Private Limited', cin: 'U74999GJ2021PTC123987', pan: 'AAFCZ2209R', gstin: '24AAFCZ2209R1ZW', category: 'TRADING',
      address: { line1: 'Survey 14, Sarkhej Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380054' }, email: 'office@zorvanexports.in',
      bank: { holderName: 'ZORVAN EXPORTS PVT LTD', accountNumber: '62014455102', ifsc: 'BARB0AHMEDA', bankName: 'Bank of Baroda', accountType: 'CURRENT' },
    }),
  },
];

export const SCENARIO_BY_ID: Record<string, Scenario> = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));
