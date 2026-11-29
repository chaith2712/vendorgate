import type { Doc, Submission } from '../engine/types';
import { DOC_LABEL } from '../format';

const eq = (a?: string, b?: string) => (a ?? '').replace(/\s/g, '').toUpperCase() === (b ?? '').replace(/\s/g, '').toUpperCase();

interface Line { label: string; value: string; bad?: boolean }

function lines(d: Doc, s: Submission): { title: string; sub: string; rows: Line[] } {
  const e = d.extracted;
  switch (d.type) {
    case 'GST_CERTIFICATE': return { title: 'Registration Certificate', sub: 'Goods and Services Tax · Form GST REG-06', rows: [
      { label: 'Registration No.', value: e.gstin, bad: !eq(e.gstin, s.vendor.gstin) }, { label: 'Legal name', value: e.legalName }, { label: 'Constitution', value: 'Private Limited Company' }, { label: 'Status', value: 'Active' }] };
    case 'PAN_CARD': return { title: 'Permanent Account Number', sub: 'Income Tax Department', rows: [
      { label: 'PAN', value: e.pan, bad: !eq(e.pan, s.vendor.pan) }, { label: 'Name', value: e.name }, { label: 'Holder type', value: e.pan?.[3] ? `${e.pan[3]}` : '—' }] };
    case 'CANCELLED_CHEQUE': return { title: 'Cancelled cheque', sub: e.bankName || 'Bank', rows: [
      { label: 'A/c holder', value: e.holderName, bad: !eq(e.holderName, s.bank.holderName) }, { label: 'A/c no.', value: e.accountNumber, bad: !eq(e.accountNumber, s.bank.accountNumber) }, { label: 'IFSC', value: e.ifsc, bad: !eq(e.ifsc, s.bank.ifsc) }] };
    case 'INCORPORATION_CERT': return { title: 'Certificate of Incorporation', sub: 'Ministry of Corporate Affairs', rows: [
      { label: 'CIN', value: e.cin, bad: !eq(e.cin, s.vendor.cin) }, { label: 'Company', value: e.legalName }, { label: 'Incorporated', value: e.incorporationDate ?? '—' }] };
  }
}

export function DocumentCard({ d, s }: { d: Doc; s: Submission }) {
  const { title, sub, rows } = lines(d, s);
  return (
    <div className={`doc ${d.scanQuality < 0.6 ? 'blurry' : ''}`}>
      <h5>{title}</h5><div className="sub">{sub}</div>
      {rows.map((r) => (<div key={r.label} className={`f ${r.bad ? 'bad' : ''}`}><span>{r.label}</span><span>{r.value || '—'}</span></div>))}
      <div className="stamp">{d.fileName} · scan {Math.round(d.scanQuality * 100)}%</div>
      <div style={{ height: 12 }} />
    </div>
  );
}

const confCls = (c: number) => (c >= 0.9 ? 'hi' : c >= 0.8 ? 'mid' : 'lo');

export function FieldTable({ s }: { s: Submission }) {
  const get = (t: string) => s.documents.find((d) => d.type === t);
  const rows: { field: string; form: string; doc: string; conf: number; src: string; ok: boolean }[] = [];
  const add = (field: string, form: string | undefined, d: Doc | undefined, key: string, src: string) => {
    if (!d) return;
    const v = d.extracted[key] ?? '';
    const c = d.confidence[key] ?? 0;
    rows.push({ field, form: form ?? '', doc: v, conf: c, src, ok: c >= 0.8 && eq(v, form) });
  };
  add('GSTIN', s.vendor.gstin, get('GST_CERTIFICATE'), 'gstin', DOC_LABEL.GST_CERTIFICATE);
  add('Legal name', s.vendor.legalName, get('GST_CERTIFICATE'), 'legalName', DOC_LABEL.GST_CERTIFICATE);
  add('PAN', s.vendor.pan, get('PAN_CARD'), 'pan', DOC_LABEL.PAN_CARD);
  add('CIN', s.vendor.cin, get('INCORPORATION_CERT'), 'cin', DOC_LABEL.INCORPORATION_CERT);
  add('Account no.', s.bank.accountNumber, get('CANCELLED_CHEQUE'), 'accountNumber', DOC_LABEL.CANCELLED_CHEQUE);
  add('IFSC', s.bank.ifsc, get('CANCELLED_CHEQUE'), 'ifsc', DOC_LABEL.CANCELLED_CHEQUE);
  add('Account holder', s.bank.holderName, get('CANCELLED_CHEQUE'), 'holderName', DOC_LABEL.CANCELLED_CHEQUE);
  return (
    <div className="scroll-x">
      <table className="tbl">
        <thead><tr><th>Field</th><th>Submitted</th><th>Read from document</th><th>Conf.</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.field + r.src}>
              <td><b style={{ fontWeight: 600 }}>{r.field}</b><div className="faint" style={{ fontSize: 11 }}>{r.src}</div></td>
              <td className="mono">{r.form || '—'}</td>
              <td className="mono" style={{ color: r.ok ? undefined : 'var(--bad)' }}>{r.doc || '—'}</td>
              <td><span className={`conf ${confCls(r.conf)}`}>{Math.round(r.conf * 100)}%</span></td>
              <td>{r.ok ? <span style={{ color: 'var(--ok)' }}>✓</span> : <span style={{ color: 'var(--bad)' }}>✗</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
