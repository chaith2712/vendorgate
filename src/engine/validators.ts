const CH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function gstinChecksum(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = CH.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CH[(36 - (sum % 36)) % 36];
}

export const GST_STATES: Record<string, string> = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
  '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland',
  '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman & Nicobar', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory', '99': 'Centre Jurisdiction',
};

/** CIN state abbreviation -> GST state code (subset used for consistency notes) */
export const CIN_STATE_TO_GST: Record<string, string> = {
  KA: '29', MH: '27', TG: '36', TN: '33', KL: '32', GJ: '24', DL: '07', UP: '09', WB: '19', HR: '06', RJ: '08', AP: '37', PB: '03',
};

export interface GstinResult { ok: boolean; reason?: string; stateCode?: string; state?: string; pan?: string; expectedChecksum?: string }
export function validateGstin(g: string): GstinResult {
  const v = (g || '').trim().toUpperCase();
  if (v.length !== 15) return { ok: false, reason: `GSTIN must be 15 characters (got ${v.length})` };
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v)) return { ok: false, reason: 'GSTIN structure is invalid (state + PAN + entity no. + Z + checksum)' };
  const stateCode = v.slice(0, 2);
  if (!GST_STATES[stateCode]) return { ok: false, reason: `State code ${stateCode} is not a valid GST state code`, stateCode };
  const expected = gstinChecksum(v.slice(0, 14));
  if (expected !== v[14]) return { ok: false, reason: `Checksum digit is ${v[14]}, expected ${expected}`, stateCode, expectedChecksum: expected };
  return { ok: true, stateCode, state: GST_STATES[stateCode], pan: v.slice(2, 12), expectedChecksum: expected };
}

export const PAN_RE = /^[A-Z]{3}[ABCFGHLJPT][A-Z][0-9]{4}[A-Z]$/;
export const PAN_TYPES: Record<string, string> = {
  C: 'Company', F: 'Firm / LLP', P: 'Individual', H: 'HUF', T: 'Trust', A: 'AOP', B: 'BOI', G: 'Government', L: 'Local authority', J: 'Artificial juridical person',
};
export function decodePan(pan: string) {
  const v = (pan || '').trim().toUpperCase();
  const valid = PAN_RE.test(v);
  return { valid, typeChar: valid ? v[3] : undefined, typeLabel: valid ? PAN_TYPES[v[3]] : undefined };
}
/** Expected 4th PAN character for a declared entity type */
export function expectedPanType(entity: string): string[] {
  switch (entity) {
    case 'PRIVATE_LIMITED': case 'PUBLIC_LIMITED': return ['C'];
    case 'LLP': case 'PARTNERSHIP': return ['F'];
    case 'PROPRIETORSHIP': return ['P'];
    default: return [];
  }
}

export interface CinResult { ok: boolean; reason?: string; listed?: boolean; nic?: string; stateCode?: string; year?: string; ownership?: string; regNo?: string }
export function decodeCin(cin: string): CinResult {
  const v = (cin || '').trim().toUpperCase();
  const m = /^([LU])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})$/.exec(v);
  if (!m) return { ok: false, reason: 'CIN must be 21 characters: L/U + 5-digit NIC + state + year + type + 6-digit number' };
  return { ok: true, listed: m[1] === 'L', nic: m[2], stateCode: m[3], year: m[4], ownership: m[5], regNo: m[6] };
}

export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const BANK_CODES: Record<string, string> = {
  HDFC: 'HDFC Bank', ICIC: 'ICICI Bank', UTIB: 'Axis Bank', SBIN: 'State Bank of India', KKBK: 'Kotak Mahindra Bank',
  YESB: 'Yes Bank', PUNB: 'Punjab National Bank', BARB: 'Bank of Baroda', CNRB: 'Canara Bank', IDIB: 'Indian Bank',
};
