# Japan Domestic Packing Workflow — Apps Script Installation

This branch contains the proposed source changes for staff-assigned Order IDs, bounded Telegram notifications, Telegram packing-size selection, domestic delivery-fee calculation, and invoice packing details.

## Files in this branch

- `apps-script/Code.gs` — bounded row-isolated Telegram notifications, staff-assigned Order ID handling, packing callback routing, domestic invoice validation, and domestic payment-proof matching.
- `apps-script/Packing.gs` — new staff packing-size callback, exact H+I delivery-rate lookup (J is informational region metadata), Letter Pack checks, quote relay, and read-only preflight.
- `apps-script/Invoice.gs` — invoice integration; existing payment-confirmed invoice gate is preserved.
- `workers/shwe-mya-invoice/worker.js` — proposed Worker additions for Messenger delivery of the staff-approved order total and packing type on the final invoice.

## Required owner configuration

The dispatch origin is read from Delivery Rate column H (`発送元`); no separate `JP_ORIGIN_PREFECTURE` Script Property is required.

- Column H must contain exactly one distinct, nonblank canonical Japanese prefecture across the domestic rate rows. The code derives that value and uses it as the Shwe & Mya dispatch origin.
- Column I (`都道府県`) is the customer's destination prefecture/district.
- Column J (`地域`) contains the destination's regional classification (for example `関東`), not a city or ward.
- The exact rate row is matched using H (dispatch origin) + I (destination prefecture) only. J is informational metadata and is ignored by lookup. The fee is selected from K:Q or S:T on the unique H+I row.
- If H contains multiple different origins, blank-only data, or a noncanonical value, the callback stops safely rather than guessing. If Shwe & Mya uses multiple dispatch origins, the owner must approve a trusted per-order origin source before implementation.

Existing `INVOICE_WORKER_URL` and `APPS_SCRIPT_WEBHOOK_SECRET` properties must remain unchanged.

## Apps Script installation sequence

1. Back up the current Production Apps Script project source.
2. Replace the existing `Code.gs` with this branch's complete `apps-script/Code.gs`.
3. Add a new Apps Script file named `Packing.gs` and paste this branch's complete `apps-script/Packing.gs`.
4. Replace `Invoice.gs` with this branch's complete `apps-script/Invoice.gs`.
5. Do not set a `JP_ORIGIN_PREFECTURE` Script Property; the dispatch origin is read from Delivery Rate column H.
6. Run `diagnosePackingSetup_()` as a read-only preflight. It checks the existing Orders A:T headers, Delivery Rate H:T headers, the unique H-column origin, and existing Worker URL/secret presence. It does not write to Sheets or send messages.
7. Redeploy the existing Apps Script Web App deployment using the same URL. Do not create a new Web App URL or change existing webhook properties.
8. Do not manually run `processStaffNotifications()`: it sends real Telegram messages. The processor is capped at 10 attempts per trigger run, isolates row failures, and marks uncertain sends `UNKNOWN` so they are not retried automatically. Let the existing trigger run only after the owner approves deployment.

## Data and workflow contract

- Orders A:T remains unchanged. No new tab or column is created.
- The chatbot appends the Pending order with Order ID blank. Staff assigns the Order ID after reviewing the order; Apps Script must never generate it.
- For a domestic order whose Order ID is still blank, the staff notification's packing buttons carry the immutable requestKey stored in Orders column T. After staff assigns a unique Order ID, the callback resolves the exact row by requestKey and verifies that the assigned Order ID uniquely identifies the same row before changing delivery fee, total or snapshot.
- Domestic orders use T JSON object version 2 with `deliveryMode: "JP_DOMESTIC_SIZE"`. Japan → Myanmar per-kilogram orders retain version 1 and the existing A:F route calculation.
- Staff buttons select 60/80/100/120/140/160/170 Size, Letter Pack Light, or Letter Pack Plus. Before staff assigns an Order ID, callback data carries the immutable requestKey; after assignment the callback verifies the exact row and unique Order ID. No “latest row” lookup is used.
- Domestic rate lookup requires an exact Delivery Rate H (origin) + I (destination prefecture) match only. J (`地域`) is a regional label such as `関東` and is not a lookup key. The H+I pair must resolve to exactly one row; duplicate H+I rows fail safely. Fees come from K:Q or S:T and currency from R. H:T headers are checked exactly and fees are tax-inclusive.
- Letter Pack is blocked above 4 kg. Selecting Light/Plus is the staff's explicit confirmation of the corresponding thickness category (Light ≤3 cm; Plus >3 cm).
- Domestic free delivery is applied only when currency is ¥, every line is confirmed non-sale, and goods subtotal is at least ¥8,000. A sale line or Ks currency means the table fee is charged. Japan → Myanmar per-kilogram shipping always charges the A:F rate.
- Apps Script updates only Orders H, I and T after staff selection. Payment proof still creates/links a pending payment record; only the existing staff Confirm callback marks Paid and triggers the final invoice.
- The final invoice includes the staff-selected packing type, delivery fee and grand total.

## Cloudflare deployment status

- The deployed Worker source was compared with the repository base branch `payment-review-row-creation-draft-2026-12-20`; the source matched exactly after accounting for the trailing newline.
- A new Cloudflare Worker **version 25** was uploaded with the `/send-order-total` route, exact quote idempotency, domestic invoice packing display and amount checks. All 10 existing bindings were preserved.
- Version 25 is **staged only and not deployed**. The active deployment remains on the previous version at 100% traffic. No production Worker route has changed yet.
- Deploy version 25 only after the Apps Script changes are installed and the owner confirms the origin prefecture and approves the live cutover.

## Validation already performed

- JavaScript syntax parsing was completed before the latest destination-city mapping edit; the updated files still require a fresh syntax check.
- The earlier mocked domestic rate lookup covered a unique H+I row; after this correction, a fresh H+I+J city-key test is still required. Duplicate rows, wrong currency and incorrect H:T headers must continue to be rejected.
- Packing keyboard produced 9 options and callback data remained below Telegram's 64-byte limit.
- Invoice validation accepted a valid domestic packing invoice, rejected a domestic invoice without a packing type, and accepted the legacy per-kilogram invoice shape.
- No Production Apps Script code was deployed, no Cloudflare Worker was deployed, no Botpress agent was published, and no live Telegram/Messenger messages or Production Sheet writes were performed.

