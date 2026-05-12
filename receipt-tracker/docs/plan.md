# Costco Receipt Tracker — Project Plan

## What this is

A personal-use Costco receipt tracker with three layers:
1. **Ingestion** — photo of receipt → Claude vision API → structured line items with abbreviations expanded (e.g. `KS ORG QUIN` → `Kirkland Signature Organic Quinoa`) → stored in Postgres
2. **Analysis** — spending breakdowns by category, price trends, trip frequency
3. **Smart pantry + recipes** (future) — inventory tracking, recipe suggestions prioritizing expiring items

Why Claude over dedicated receipt OCR: Costco abbreviations require world knowledge to decode, not just optical character recognition.

---

## Tech Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 16 (App Router) + TypeScript + Tailwind + shadcn/ui |
| Database | Postgres on Supabase, Drizzle ORM |
| Image storage | Supabase Storage |
| Auth | Supabase Auth (hardcoded user for v1) |
| LLM | Anthropic SDK — Sonnet for vision/parsing, Haiku for enrichment |
| Hosting | Vercel |
| Background jobs (future) | Inngest or Trigger.dev |

---

## Build Phases

| # | Phase | Status | Notes |
|---|---|---|---|
| 0 | Accounts + CLI tools | ✅ Done | Vercel, Supabase, Anthropic accounts |
| 1 | Next.js skeleton + deps + shadcn | ✅ Done | Nova preset, Radix, `src/db/index.ts` with Drizzle client |
| 2 | Supabase setup + DB connection | ✅ Done | Session pooler URL required (direct connection DNS issue) |
| 3 | Drizzle schema + push to Supabase | ⏳ Next | `src/db/schema.ts` — receipts, products, receipt_items |
| 4 | Receipt upload UI | — | Camera capture via `<input capture="environment">` |
| 5 | `parse_receipt` API route | — | Claude tool use, forced structured output |
| 6 | Receipts list + detail view | — | Verify parse quality per receipt |
| 7 | Product canonicalization | — | `enrich_product` with Haiku, once per item code, cached in DB |
| 8 | Spending dashboard | — | Tremor charts |
| 9 | Inventory events + decay | — | Append-only event log, daily decay job |
| 10 | Recipe suggestions | — | Claude call against current inventory |
| 11 | Real auth + multi-user | — | Supabase Auth + row-level security |

---

## Database Schema

### `receipts`
```
id (uuid, pk)
user_id (uuid)
image_url (text)
store_location (text)
purchased_at (timestamp)
subtotal (numeric)
tax (numeric)
total (numeric)
raw_parse_result (jsonb)   -- keep Claude's full response for debugging
created_at (timestamp)
```

### `products`
```
id (uuid, pk)
costco_item_code (text, unique)   -- stable dedup key across visits/warehouses
canonical_name (text)
category (text)                   -- produce, dairy, packaged, household, etc.
estimated_shelf_life_days (int)
created_at (timestamp)
```

### `receipt_items`
```
id (uuid, pk)
receipt_id (uuid → receipts.id)
product_id (uuid → products.id, nullable)
raw_code (text)            -- Costco item number
raw_name (text)            -- exactly as printed, e.g. "KS ORG QUIN"
expanded_name (text)       -- e.g. "Kirkland Signature Organic Quinoa"
quantity (numeric)
unit_price (numeric)
total (numeric)
needs_review (boolean)     -- flagged when Claude was uncertain
```

### Future
```
inventory_events (id, user_id, product_id, event_type, quantity, occurred_at)
  event_type: purchased | consumed | expired | discarded
```

---

## Claude API Design

Three distinct LLM calls, prompts stored in `/prompts/*.md`:

### 1. `parse_receipt` (Phase 5)
- Model: Claude Sonnet (vision)
- Input: receipt image as base64
- Output: structured receipt JSON via tool use
- `tool_choice: { type: "tool", name: "record_receipt" }` — forces structured response
- Prompt tells Claude to preserve `raw_name` exactly as printed, expand into `expanded_name`, flag uncertainty via `needs_review`

### 2. `enrich_product` (Phase 7)
- Model: Claude Haiku (cheap)
- Input: raw item code + abbreviated name
- Output: canonical name, category, estimated shelf life
- Runs **once per new Costco item code ever seen** — result cached forever in `products` table

### 3. `suggest_recipes` (Phase 10)
- Model: Claude Sonnet
- Input: current inventory snapshot + user constraints (dietary, time, skill)
- Output: ranked dinner ideas prioritizing about-to-expire items

---

## Key Implementation Notes

- **Costco item codes** (the long number on the left of each line) are stable across visits and warehouses — use as the dedup key in `products`, not the abbreviated name
- **Returns and discounts** appear as separate lines with negative amounts — schema handles this via `total` allowing negative values
- **Session pooler** required for Supabase DB connection (direct connection DNS unresolvable on current Supabase infrastructure)
- **`prepare: false`** on the postgres.js client — required for PgBouncer/pooler compatibility
- Store original receipt images in Supabase Storage — needed to re-run parsing if a result looks wrong
- Log every Claude API call (model, prompt, response, cost, latency) to a `llm_calls` table or at minimum to console — essential for debugging bad parses
