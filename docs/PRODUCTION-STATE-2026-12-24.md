# Production state — 2026-12-24

This file records what production Account A actually does as of 2026-12-24, so
GitHub `main` can be reconciled with the live system. It contains no secrets,
tokens, or customer PSIDs. Nothing in this update was deployed; it only
backports/documents production behaviour into source.

## Shared backend architecture

All Botpress accounts share one backend. Only the Botpress bot differs:

- One production Google Sheet (Products, Delivery Rate, Orders, Payments,
  Promotion, Handover Queue).
- One Apps Script project ("Shwe and Mya Staff Notification") for staff
  Telegram notifications, packing callbacks, payment Confirm/Reject, trusted
  invoice/quote verification, Meta activity/payment-proof handling.
- One Cloudflare Worker (`shwe-mya-invoice`) for invoice PDF generation and
  Messenger sends, product-image sends, order-quote sends, the Meta webhook,
  the Telegram staff-callback relay, and the Botpress custom tools.
- One GitHub repo (this one) as central source.

Cloudflare, GitHub, Sheets, and Apps Script do **not** need per-bot copies.
At account-switch time only Messenger + Telegram channel connections move,
and only one bot may be active on them at a time.

## Canonical workflow (Account A)

1. Customer messages on Messenger; intent is classified
   (product/price/delivery/order/payment/status/staff).
2. Product lookup in Products A:M — SKU exact on A; name B first, category D
   only if B finds nothing; not found/ambiguous goes to staff, never ask the
   customer to choose. Wholesale price, SKU, weight (including weight inside
   Size/Color), and image URL are never shown. The Drive image is sent as a
   Messenger image attachment automatically with product info. Blank weight
   and blank expiry are OK (still sell/show; expiry question with blank cell
   goes to Human Admin). Expired products are not sold. Sale/promotion items
   (Products H not exact "No") go to staff; the Promotion tab is not read.
3. Delivery is Japan domestic only. Delivery Rate H:T lookup key is H
   (dispatch prefecture) + I (destination prefecture) only; J is region
   (地域), not city/ward and never a match key. Staff select packing size;
   the AI never guesses it. Letter Pack max 4 kg (Light ≤3 cm, else Plus).
   Free delivery: non-sale ¥ goods subtotal ≥ ¥8,000; any sale item means the
   fee applies; Ks orders have no free delivery.
4. Checkout collects quantity/type, name, phone, address, preferred delivery
   date/time; summary is shown; on customer confirm the bot appends Orders
   Pending **before replying**, even though delivery fee/total are not yet
   known (fee 0, total = goods subtotal initially). Reply in Burmese unless
   the customer writes a full Japanese/English sentence; a Japanese address
   alone still gets a Burmese reply.
5. Order ID is auto-generated `SM-XXXXXXXX`, collision-checked; staff never
   assign IDs. The Studio bot appends column A blank, so Apps Script
   `processStaffNotifications()` generates the ID before the Telegram
   notification (Version 31).
6. Every New Order Telegram notification carries packing buttons. Staff pick
   a size; fee/total/snapshot update; the customer receives the final total
   plus bank-transfer details (Japan Post ゆうちょ and PayPay Bank details as
   supplied by the owner, ending "လွှဲပြီး screenshot ပို့ပေးပါရှင့်။"). The
   earlier "ငွေပေးချေမှု ဆက်လုပ်ရန်…" instruction line was removed.
7. Payment is screenshot-led. A screenshot never equals Paid; only staff
   Telegram Confirm makes Payments Paid + Orders Confirmed; Reject marks
   Rejected and does not confirm the order. No payer-name/amount collection
   flow.
8. Invoice only after staff Confirm: Worker asks Apps Script to verify
   Paid + verified by Order ID + Payment ID, builds the PDF from the trusted
   snapshot, and sends it on Messenger.
9. Human handover sends the fixed payload `{"event":"human_handover"}`
   exactly once, no customer data, no retry. Payment screenshots and product
   inquiries are not handover triggers.

Verified end to end on the Tom's Market test Page 2026-12-24: order →
packing quote + bank info → payment screenshot → Telegram Confirm → invoice
PDF on Messenger. Never test on the Shwe&Mya production Page.

## Worker backports in this update

- PDF `format: "a4"` (lowercase; `"A4"` failed Browser Run).
- Order-quote PSID regex fixed (`/^\d{5,30}$/`; the double-escaped version
  rejected every numeric PSID).
- `/telegram/webhook` relay: Telegram POSTs to the Apps Script `/exec` URL
  404 on redirect, so the staff bot webhook points at the Worker, which
  forwards the raw update to Apps Script preserving `?key=`.
- `/botpress/handover` route for the Human Handover custom tool (fixed
  payload, secret added server-side).
- Meta webhook extracts `SM-[A-Z0-9]{8}` Order IDs from message text and
  relays them with activity events for PSID backfill.
- Meta error messages are surfaced (`metaError`) in quote/image/invoice
  failure responses and delivery markers.
- Quote message carries bank-transfer details and no longer carries the
  unwanted "ဆက်လုပ်ပါ" instruction.

### Production fallbacks — risks, not production-safe

These exist in production because the LLM cannot reliably pass the Messenger
PSID and Orders column R backfill does not fire reliably. They are
backported faithfully and must be replaced before relying on them with real
concurrent customers:

- **Global latest-PSID fallback:** the Meta webhook stores the most recent
  sender in R2 `latest_psid`; product-image, invoice, and order-quote sends
  with a missing/non-numeric PSID resolve to it. Wrong-customer risk when
  several customers are active.
- **Blank `lastCustomerMessageAt` fallback:** falls back to "now", bypassing
  Messenger 24-hour-window validation when the timestamp is missing.
- **Latest-Pending payment-proof match (Apps Script v42):** when PSID
  matching does not yield exactly one active order, the proof is matched to
  the latest Pending order with packing + total, and blank PSID is
  backfilled. Wrong-order risk; also any Messenger image (e.g. a book
  photo) is treated as payment proof.

Proper fix: per-order/per-conversation PSID capture at order append time,
then remove all three fallbacks.

## Apps Script versions 33–42 (backported)

Source in `apps-script/` now reflects, as far as the production behaviour is
known:

- v31 auto `SM-XXXXXXXX` ID when column A is blank, before notification.
- v32 webhook auth accepts `?key=` OR `?secret=`.
- v33 Delivery Rate lookup H+I only (J = region).
- v34 invoice error surfaces `result.reason` first.
- v35 verification script lock removed (it deadlocked with the payment
  callback lock: `verification_busy`). Re-adding a lock needs a
  non-deadlock design, approval, deploy, and retest — still pending.
- v36 PSID/Last-Customer-At backfill from Order ID in Meta activity events
  (not verified firing generally).
- v37 product-image header check accepts Burmese `ပစ္စည်းအမည်`.
- v38 packing buttons always attached, including re-notifications after
  packing was already selected; re-notify text no longer claims fee pending.
- v39 order quote returned even when PSID/Last Customer At are blank
  (Worker fallback fills them).
- v40 packing callback always calls the Worker `/send-order-total`,
  falling back to the approved Worker URL; only the shared-secret presence
  gates the call.
- v41 packing-saved Telegram message appends `Quote error: <reason>` when
  the customer quote is not confirmed.
- v42 payment-proof latest-Pending fallback (risk above); creates the
  Pending Payments row and Telegram Confirm/Reject flow.

Note: production files are `Code.gs`, `Invoice.gs`, `Packing.gs.gs`
(double extension) and `Diangostics.gs` (misspelled) in the editor; repo
copies keep the clean names. Temporary diagnostic functions/Logger lines in
production still need cleanup.

## Playbook / Identity hard rules (Studio, Account A)

Studio playbooks 00–12 plus Identity/Guardrails/Knowledge (6 FAQs) carry, in
summary: append Orders Pending before replying after confirm and never block
on unknown fee/total; never show weight/grams/SKU/wholesale/image URL,
including in summaries; auto-send product image with product info; blank
weight/expiry OK; Burmese replies (Japanese address alone ≠ Japanese reply);
payment screenshot appends Payments Pending before replying, never handover,
Playbooks 06/08 never apply to payment proof, duplicate appends only on a
new screenshot/explicit paid statement; Japan-domestic-only delivery, H+I
rate lookup, staff-selected packing; human handover fixed payload once.
Model is fast-only (`["fast"]` for autonomous and zai) to minimise AI usage.

Known Studio text debt: stale Playbook 04 internal-status paragraph and
Payment ID wording, old optional/blank-PSID sentences in Playbook 03, and a
payment-handover section in Playbook 06's body. ADK deploy would overwrite
Studio edits — do not deploy ADK to Account A without back-porting first.

## Backup accounts B and C

- **Agent 1 / Account B** (`shwemyachatbot1@gmail.com`): Identity, Safety,
  Knowledge FAQs verbatim; playbooks 01, 02, 04–12 and 00 verbatim and
  published; **03 is a screenshot transcription** (trigger/examples exact,
  instructions best-effort, tool chips in a chips line) — not byte-identical.
  Sheets connected (production sheet, Always allow), image + handover tools
  with owner-entered `X-Api-Key` Header secret, fast model, published Live
  on Webchat only, no Messenger/Telegram.
- **Agent 2 / Account C** (`shwemyachatbot2@gmail.com`): functional-equivalent
  recreation (13 playbooks, Identity/Safety/6 FAQs, Sheets connected Always
  allow, image + handover tools with owner-entered secret, fast model via
  API), published Live on Webchat only, no channels. Not verbatim.
- **Agent 3 / Account D** (`shwemyachatbot3@gmail.com`): not started.
- Neither B nor C is yet an exact, switch-ready copy of A: no backup
  Preview end-to-end order/payment test, B 03 and all of C are
  non-verbatim, and channel switching itself is untested. Do not claim
  ready until those are verified. Only one bot active on Messenger/Telegram
  at a time; switch only on the owner's explicit instruction.

## Auto-sync status

`.github/workflows/sync-botpress.yml` is manual-dispatch, first-backup-only,
with a 10-minute timeout. A run completed successfully, but **ADK deploy
does not create Viber Studio playbooks** (backup playbook count stayed 0),
so the pipeline cannot sync playbooks. Backups were built by manual Studio
copying instead. The repo is public by owner approval for free Actions;
make it private again only when the owner says so (private would lose free
Actions while minutes are exhausted).

## Remaining gaps

- Replace the three fallbacks above with per-order PSID capture.
- Non-deadlock invoice verification lock redesign + retest.
- Product image type audit (at least one product image failed
  `unsupported_image_type`); intermittent image-not-sent report unchecked.
- Order-status lookup and fresh bot-appended screenshot payment with unique
  suffixed Payment ID still unverified.
- Backup B 03 verbatim copy, C verbatim copy, Agent 3 setup, backup Preview
  E2E tests, channel-switch test.
- Studio text debt cleanup; Apps Script diagnostic cleanup.
- Before any production Page connection: fresh Page token in the Worker,
  webhook subscription check, and a smoke-test plan that does not message
  real customers.
