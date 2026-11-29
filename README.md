# VendorGate — automated vendor onboarding (Zamp case study, PS-2)

Submission → **Approved / Pending / Rejected**, with visible reasoning, a live run view, a dashboard and a tamper-evident audit trail.

## Run
```
npm install
npm run dev        # http://localhost:5173
npm test           # 16 engine tests (all 7 scenarios)
npm run build      # dist/index.html — one self-contained file, host anywhere
```
Deploy: push to GitHub → import in Vercel/Netlify (build `npm run build`, output `dist`).
Optional Claude-written explanations/emails: set `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`) on Vercel, then switch the sidebar data source to Auto/Live. Default is **Mock** (deterministic templates; works offline).

## Principles
1. **AI is the analyst, rules are the authority** – AI only writes prose; status comes from the versioned policy.
2. **Fail closed** – unavailable registry / unreadable scan → PENDING, never APPROVED.
3. **Narrow rejection** – reject only on a hard disqualifier or ≥2 corroborating identity signals.
4. **No tipping off** – fraud-sensitive tasks are internal; the vendor email stays generic.
5. **Partial re-run** – on resubmission only rules whose inputs changed re-run; the rest are reused.
6. **Hash-chained audit log** – edit any event and the chain visibly breaks (Audit page has a tamper demo).

## Scenarios (sidebar → New run)
| # | Vendor | Expected | Proves |
|---|---|---|---|
| S01 | Meridian Data | Approved | straight-through |
| S02 | Acme Technologies | Pending → Approved | bank-holder mismatch, resubmission with partial re-run |
| S03 | Nimbus Digital | Rejected | GSTIN/PAN identity conflict; ≥2 signals |
| S04 | Orbit Cloudworks | Pending (High) | bank account shared with another vendor; generic vendor email |
| S05 | Sri Lakshmi Tech | Approved | Shri/Sri, Pvt/Private name normalisation |
| S06 | Bluefin Marine | Pending → retry/resubmit | unreadable scan + registry down, fail closed |
| S07 | Zorvan Exports | Rejected | watchlist exact match (fictional list) |

## Demo script (5 min)
1. Dashboard (10s) → 2. S01 live run (30s) → 3. S03 reject, show the 2+ signals (45s) → 4. S04, show internal task vs generic email (45s) → 5. S02 pending, resubmit, point at "N re-run / M reused" (60s) → 6. S06 retry registry (30s) → 7. Audit chain + tamper (30s) → 8. Decision Flow + Architecture, production backend story (45s). Click **Reset demo** before recording.

## Assumptions
Registries (GSTN, MCA, bank directory), OCR and the watchlist are mocked with deterministic fixtures; GSTIN/PAN/CIN/IFSC validation logic is real. State is in browser localStorage. Production: queue + workflow engine (Temporal), Postgres, object store, real GSTN/MCA/penny-drop/sanctions APIs, RBAC, append-only audit store – see the Architecture page.
