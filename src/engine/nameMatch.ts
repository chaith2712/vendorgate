export interface NameMatch { score: number; a: string; b: string; steps: string[]; exact: boolean }

const ALIASES: Record<string, string> = {
  PVT: 'PRIVATE', LTD: 'LIMITED', CO: 'COMPANY', CORP: 'CORPORATION', SHRI: 'SRI', SHREE: 'SRI',
  TECHNOLOGY: 'TECHNOLOGIES', ENTERPRISE: 'ENTERPRISES', SERVICE: 'SERVICES', SYSTEM: 'SYSTEMS', SOLUTION: 'SOLUTIONS',
};
const LEGAL = new Set(['PRIVATE', 'LIMITED', 'LLP', 'PUBLIC', 'INC', 'LLC', 'OPC']);

function lev(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

function normalise(raw: string, steps: string[], label: string) {
  const upper = (raw || '').toUpperCase().replace(/&/g, ' AND ');
  if (/[^A-Z0-9 ]/.test(upper.replace(/\s+/g, ' ')) ) steps.push(`${label}: punctuation removed`);
  const tokens = upper.replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const out = tokens.map((t) => {
    const r = ALIASES[t];
    if (r) { steps.push(`${label}: ${t} → ${r}`); return r; }
    return t;
  });
  const core = out.filter((t) => !LEGAL.has(t));
  const legal = Array.from(new Set(out.filter((t) => LEGAL.has(t)))).sort();
  return { core, legal, text: out.join(' ') };
}

export function nameMatch(a: string, b: string): NameMatch {
  const steps: string[] = [];
  const A = normalise(a, steps, 'A');
  const B = normalise(b, steps, 'B');
  const setA = new Set(A.core), setB = new Set(B.core);
  const inter = [...setA].filter((t) => setB.has(t)).length;
  const dice = setA.size + setB.size === 0 ? 0 : (2 * inter) / (setA.size + setB.size);
  const ja = A.core.join(' '), jb = B.core.join(' ');
  const maxLen = Math.max(ja.length, jb.length) || 1;
  const levRatio = 1 - lev(ja, jb) / maxLen;
  let score = 100 * (0.6 * dice + 0.4 * levRatio);
  const bothLegal = A.legal.length > 0 && B.legal.length > 0;
  if (bothLegal && A.legal.join(' ') !== B.legal.join(' ')) {
    score -= 15;
    steps.push(`Legal form differs (${A.legal.join(' ')} vs ${B.legal.join(' ')}): −15`);
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  const exact = ja === jb && (!bothLegal || A.legal.join(' ') === B.legal.join(' '));
  return { score, a: A.text, b: B.text, steps: Array.from(new Set(steps)), exact };
}
