import { Card, PageHead } from '../components/ui';

const REAL = ['Rules engine and decision policy (18 checks, policy v1.0)', 'GSTIN checksum, PAN holder type, CIN and IFSC validators', 'Name matching with normalisation', 'Partial re-run on resubmission', 'Hash-chained audit log', 'Task routing and no-tipping-off messages'];
const MOCK = ['GSTN, MCA21 and watchlist lookups (simulated responses)', 'Document OCR (extracted fields come from the scenario data)', 'Bank verification (penny-drop)', 'Email delivery (messages are drafted, not sent)', 'Persistence (browser storage instead of a database)', 'AI text (deterministic templates unless Live mode is configured)'];

const LAYERS: { name: string; body: string; kind?: 'real' | 'mock' }[] = [
  { name: 'Ingress', body: 'Vendor portal, email-to-ticket and API. Every submission is signed and deduplicated.' },
  { name: 'Object storage', body: 'Original documents kept immutable; the database stores metadata and a storage key.' },
  { name: 'Workflow orchestrator', body: 'A queue plus a durable workflow engine runs the six stages, retries failed external calls and pauses waiting for the vendor.' },
  { name: 'Extraction service', body: 'OCR plus a vision model turns PDFs and scans into fields with per-field confidence.' },
  { name: 'Rules service', body: 'Versioned policy as code. Same inputs always give the same decision; every result records the rule version.', kind: 'real' },
  { name: 'Verification providers', body: 'Licensed GST data provider, MCA21, a bank-account verification provider and a sanctions screening provider, each behind an adapter with timeouts.' },
  { name: 'Postgres', body: 'The nine tables below, with field-level encryption for tax and bank identifiers and an HMAC-peppered hash for duplicate detection.' },
  { name: 'Notifications', body: 'Vendor emails and reviewer assignments. Fraud-sensitive tasks never reach the vendor channel.' },
  { name: 'ERP write-back', body: 'On approval, the vendor master is created in the ERP (for example SAP, NetSuite or Zoho) and the ID is returned to the vendor.' },
  { name: 'Security and control', body: 'Role-based access, segregation of duties (the person who changes bank details cannot approve them), retention rules and audit export.' },
];

const TABLES: [string, string, string][] = [
  ['vendors', 'legal_name, entity_type, registration_number, vendor_status', 'Submission.vendor'],
  ['onboarding_applications', 'vendor_id, application_version, status, risk_level, decision_id', 'Run'],
  ['vendor_tax_records', 'tax_type, tax_id (encrypted), verification_status', 'GSTIN / PAN / CIN checks'],
  ['vendor_bank_accounts', 'account_number_encrypted, account_number_hash, routing_code', 'Submission.bank + R41'],
  ['vendor_documents', 'document_type, storage_key, extracted_data, extraction_confidence', 'Submission.documents'],
  ['verification_checks', 'check_type, status, severity, blocking, evidence, rule_version', 'Check[]'],
  ['application_decisions', 'decision_status, reason_codes, triggered_check_ids, policy_version', 'Decision'],
  ['onboarding_tasks', 'task_type, assigned_to, status, related_check_id, due_at', 'Task[]'],
  ['audit_events', 'actor_type, event_type, event_data, prev_hash, hash', 'AuditEvent[]'],
];

export default function Architecture() {
  return (
    <div className="page">
      <PageHead title="Architecture" sub="What runs in this demo, and what the production backend would look like." />
      <div className="grid2">
        <Card title="Real in this demo"><ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>{REAL.map((x) => <li key={x}>{x}</li>)}</ul></Card>
        <Card title="Simulated in this demo" sub="Clearly marked in the UI as mock"><ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>{MOCK.map((x) => <li key={x}>{x}</li>)}</ul></Card>
      </div>
      <Card title="Production architecture" sub="Left to right in the order a submission travels">
        <div className="arch">{LAYERS.map((l, i) => (<div key={l.name} className={`box ${l.kind ?? ''}`}><small className="mono">{String(i + 1).padStart(2, '0')}</small><b>{l.name}</b><small>{l.body}</small></div>))}</div>
      </Card>
      <Card title="Data model" sub="Nine tables, and what each maps to in this demo" pad={false}>
        <div className="scroll-x"><table className="tbl"><thead><tr><th>Table</th><th>Key fields</th><th>In this demo</th></tr></thead><tbody>{TABLES.map(([t, f, d]) => (<tr key={t}><td className="mono">{t}</td><td className="muted">{f}</td><td>{d}</td></tr>))}</tbody></table></div>
      </Card>
      <Card title="Design principles">
        <div className="grid3">
          <div><b>AI is the analyst, rules are the authority</b><p className="muted">AI reads, explains and drafts. It never changes a status. Every check shows whether a rule, an AI step or an external source produced it.</p></div>
          <div><b>Fail closed</b><p className="muted">An unreadable scan or a registry outage produces pending, never approved. Missing evidence is not treated as clean evidence.</p></div>
          <div><b>No tipping off</b><p className="muted">Signals of possible payment fraud go to an internal reviewer. The vendor only hears that further verification is needed.</p></div>
        </div>
      </Card>
    </div>
  );
}
