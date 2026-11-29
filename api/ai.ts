// Optional Vercel serverless function. Without ANTHROPIC_API_KEY the app silently uses deterministic templates.
// Env: ANTHROPIC_API_KEY, ANTHROPIC_MODEL (default claude-sonnet-5-5)
export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(501).json({ error: 'No API key configured' });
  const { task, payload } = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;

  const system =
    'You help a procurement team. You only write prose. You never decide approval status. ' +
    'Never mention fraud, duplicates, sanctions, watchlists or other vendors in anything the vendor will read. Be concise and professional.';
  const prompts: Record<string, string> = {
    explain_name_match: `In 2-3 plain sentences, explain why this bank-account-holder name check came out as it did. Do not change the outcome.\nCheck: ${payload?.message}\nEvidence: ${JSON.stringify(payload?.evidence)}\nNormalisation steps: ${JSON.stringify(payload?.steps)}`,
    draft_email: `Write a short, courteous email to a vendor (status: ${payload?.status}, vendor: ${payload?.vendorName}). It must ask for exactly these items and nothing else: ${JSON.stringify(payload?.tasks)}. Reply as JSON {"subject": string, "body": string}. Plain text body, sign off "Vendor Onboarding Team".`,
  };
  if (!prompts[task]) return res.status(400).json({ error: 'Unknown task' });
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 500, system, messages: [{ role: 'user', content: prompts[task] }] }),
    });
    const data: any = await r.json();
    const text: string = data?.content?.[0]?.text ?? '';
    if (task === 'draft_email') {
      const m = text.match(/\{[\s\S]*\}/);
      return res.status(200).json(m ? JSON.parse(m[0]) : {});
    }
    return res.status(200).json({ text });
  } catch (e: any) {
    return res.status(502).json({ error: String(e?.message || e) });
  }
}
