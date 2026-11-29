import { sha256 } from '../hash';

export type RegistryStatus = 'ACTIVE' | 'CANCELLED' | 'SUSPENDED' | 'UNAVAILABLE';

/** Mock GSTN registry (a real build would call a licensed GST Suvidha Provider). */
export const GSTN_REGISTRY: Record<string, { status: RegistryStatus; legalName: string; tradeName?: string }> = {
  '29AAGCM3827K1Z2': { status: 'ACTIVE', legalName: 'MERIDIAN DATA SYSTEMS PRIVATE LIMITED' },
  '29AABCA4521M1ZM': { status: 'ACTIVE', legalName: 'ACME TECHNOLOGIES PRIVATE LIMITED', tradeName: 'ACME' },
  '27BQRPR8821K1ZX': { status: 'ACTIVE', legalName: 'NIKHIL RAO', tradeName: 'NIMBUS DIGITAL' },
  '36AAECO6150F1ZK': { status: 'ACTIVE', legalName: 'ORBIT CLOUDWORKS PRIVATE LIMITED' },
  '33AAJCS9042H1Z8': { status: 'ACTIVE', legalName: 'SRI LAKSHMI TECH SERVICES PRIVATE LIMITED' },
  '32AABCB7740Q1ZF': { status: 'UNAVAILABLE', legalName: 'BLUEFIN MARINE EXPORTS PRIVATE LIMITED' },
  '24AAFCZ2209R1ZW': { status: 'ACTIVE', legalName: 'ZORVAN EXPORTS PRIVATE LIMITED' },
  '27AAKCN3318D1ZM': { status: 'ACTIVE', legalName: 'NIMBUS DIGITAL PRIVATE LIMITED' },
};

/** Mock MCA21 registry (company master data + directors). */
export const MCA_REGISTRY: Record<string, { status: 'ACTIVE' | 'STRUCK_OFF'; name: string; directors: string[] }> = {
  U72200KA2021PTC145872: { status: 'ACTIVE', name: 'MERIDIAN DATA SYSTEMS PRIVATE LIMITED', directors: ['Anita Deshpande', 'Suresh Menon'] },
  U72900KA2024PTC123456: { status: 'ACTIVE', name: 'ACME TECHNOLOGIES PRIVATE LIMITED', directors: ['Rahul Kumar', 'Meera Iyer'] },
  U72900MH2023PTC401122: { status: 'ACTIVE', name: 'NIMBUS DIGITAL PRIVATE LIMITED', directors: ['Karan Shah', 'Pooja Verma'] },
  U72200TG2022PTC158934: { status: 'ACTIVE', name: 'ORBIT CLOUDWORKS PRIVATE LIMITED', directors: ['Imran Sheikh', 'Divya Reddy'] },
  U72200TN2020PTC136655: { status: 'ACTIVE', name: 'SRI LAKSHMI TECH SERVICES PRIVATE LIMITED', directors: ['Lakshmi Narayanan', 'Ravi Chandran'] },
  U51109KL2019PTC059821: { status: 'ACTIVE', name: 'BLUEFIN MARINE EXPORTS PRIVATE LIMITED', directors: ['Thomas Mathew', 'Anjali Nair'] },
  U74999GJ2021PTC123987: { status: 'ACTIVE', name: 'ZORVAN EXPORTS PRIVATE LIMITED', directors: ['Dev Patel', 'Nisha Shah'] },
};

/** Demo watchlist: fictional entries, for demonstration only. */
export const WATCHLIST = ['ZORVAN EXPORTS PRIVATE LIMITED', 'KARAKUM TRADING FZE'];

const PEPPER = 'demo-pepper-v1'; // production: per-tenant secret in a KMS/HSM; HMAC rather than plain SHA
export const bankHash = (ifsc: string, acct: string) => sha256(`${PEPPER}|${ifsc.trim().toUpperCase()}|${acct.trim()}`);

export interface MasterVendor { id: string; legalName: string; pan: string; gstin: string; ifsc: string; account: string; since: string }
export const VENDOR_MASTER: MasterVendor[] = [
  { id: 'VEN-0412', legalName: 'Helix Logistics Private Limited', pan: 'AABCH5512L', gstin: '29AABCH5512L1Z9', ifsc: 'HDFC0004410', account: '50200091234567', since: '2023-02-14' },
  { id: 'VEN-0388', legalName: 'Kestrel Facility Services Private Limited', pan: 'AAHCK1120B', gstin: '27AAHCK1120B1Z4', ifsc: 'ICIC0000118', account: '000405012233', since: '2022-11-03' },
  { id: 'VEN-0291', legalName: 'Palmyra Office Supplies LLP', pan: 'AAGFP7783E', gstin: '33AAGFP7783E1Z1', ifsc: 'SBIN0002219', account: '31205557790', since: '2021-08-19' },
  { id: 'VEN-0517', legalName: 'Tandem Consulting Private Limited', pan: 'AAKCT4409M', gstin: '07AAKCT4409M1Z6', ifsc: 'UTIB0000099', account: '917020011223344', since: '2024-01-22' },
  { id: 'VEN-0120', legalName: 'Orchid Print & Pack Private Limited', pan: 'AABCO8821R', gstin: '29AABCO8821R1Z0', ifsc: 'KKBK0000761', account: '8812200451', since: '2019-05-30' },
  { id: 'VEN-0603', legalName: 'Northwind Cloud Services Private Limited', pan: 'AAHCN2091J', gstin: '36AAHCN2091J1Z3', ifsc: 'HDFC0000262', account: '50200066770011', since: '2025-03-09' },
];
