import type { Submission } from './types';

/** Flatten a submission into comparable paths. Rules declare which paths they read (`inputs`). */
export function flatten(s: Submission): Record<string, string> {
  const o: Record<string, string> = {};
  const { address, ...vrest } = s.vendor;
  for (const [k, v] of Object.entries(vrest)) o[`vendor.${k}`] = String(v ?? '');
  o['vendor.address'] = JSON.stringify(address);
  for (const [k, v] of Object.entries(s.bank)) o[`bank.${k}`] = String(v ?? '');
  for (const d of s.documents) o[`doc:${d.type}`] = JSON.stringify([d.extracted, d.confidence, d.scanQuality, d.expiryDate ?? '']);
  o['docs:types'] = s.documents.map((d) => d.type).sort().join(',');
  return o;
}

export function diffPaths(a: Submission, b: Submission): string[] {
  const fa = flatten(a), fb = flatten(b);
  const keys = new Set([...Object.keys(fa), ...Object.keys(fb)]);
  return [...keys].filter((k) => fa[k] !== fb[k]).sort();
}
