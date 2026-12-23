# Multi-account Botpress backup and failover foundation

**Status:** Planning/source preparation only. No destination account has been connected, no credentials have been stored, and no bot has been imported, deployed, published, or connected to Messenger.

**Prepared:** 2026-12-23  
**Base source:** `adk2-full-workflow-reconstruction-2026-12-23`  
**Preparation branch:** `multi-account-backup-foundation-2026-12-23`

## 1. Target outcome

Maintain four Botpress accounts/bots for the Shwe & Mya service:

- **A — Main:** current Production Bot and the only bot permitted to serve the Facebook Messenger Page while A is active.
- **B, C, D — Standby backups:** each has its own Botpress account/workspace, imported source, integrations, and account-specific credentials. They must not answer customers until deliberately activated.
- **GitHub — Canonical source:** the version-controlled ADK project is the single source of truth for workflow/code changes.
- **ChatGPT account 2 — Operator/control plane:** the other ChatGPT account will continue implementation from this handoff. It should change GitHub source first, validate it, and then coordinate account-specific deployments only after explicit approval.
- **Shared production services:** the existing Production Google Sheet, Apps Script Web App, Cloudflare Worker, and Telegram staff notification path may be reused by all bot accounts, subject to secure per-account configuration and duplicate-write safeguards.

## 2. Core design decisions

1. **One source of truth:** GitHub is canonical. Do not treat Botpress A's cloud-side draft as the master editing surface. Direct Botpress edits will not automatically sync back to GitHub.
2. **Forward synchronization:** change source in GitHub, run validation/export, then deploy the same commit to A/B/C/D using an account-aware deployment controller.
3. **No blind multi-account deploy:** every target must be explicitly mapped to its Botpress account, workspace ID, bot ID, and environment. A profile switch alone is not proof that the correct bot is targeted.
4. **One active Messenger bot:** never connect A and B/C/D to the same Page simultaneously. Standby bots remain disconnected from the customer Page.
5. **Shared services need idempotency:** multiple bot copies may call the same Production Sheet and Worker. Order creation must remain idempotent across bot accounts, not merely within one process. Only one active Messenger bot reduces the risk but does not replace server-side duplicate protection.
6. **No secrets in GitHub source:** use encrypted secret storage in the chosen runner/secret manager. Each Botpress account needs its own token/credentials. Shared-service secrets should be scoped and rotated deliberately.
7. **Separate import from deployment:** a valid `.adk` archive is an importable source package, not proof that a destination bot is configured or serving traffic.
8. **Production protection:** no production publish/deploy, Messenger/Telegram connection change, Sheet write, Apps Script deployment, Worker deployment, customer message, or live test without the user's explicit approval.

## 3. Current verified starting point

- Repository: `wbv5bp5yyx-ctrl/shwe-mya-adk-source`.
- Existing source branch: `adk2-full-workflow-reconstruction-2026-12-23`.
- This preparation branch is based on that source branch.
- Production Bot: `Shwe and Mya AI Assistant`; Bot ID `fc682b75-20ba-4e5d-990e-162e79243dee`; Workspace ID `wkspace_01M9HX811KXWR2JNK35W4J7X5J`.
- Production Google Sheet is the live data source. Do not create or switch to a test sheet.
- Existing Cloudflare Worker: `shwe-mya-invoice`; URL `https://shwe-mya-invoice.tz94s44kjv.workers.dev`. Current deployed version must be rechecked read-only before any future integration change.
- Apps Script read-only packing preflight passed on 2026-12-23: Orders A:T headers, domestic rate H:T headers, unique dispatch origin `埼玉県`, approved Worker URL flag, and non-empty Apps Script secret flag. This does not prove secret equality or end-to-end transaction behavior.
- The ADK source currently contains 13 captured Production Draft playbooks and 10 ADK tools. Source reconstruction is not yet a validated runnable backup.
- Node.js 22+ is required. Local export command: `npm run export:backup`. The expected archive is `dist/shwe-mya-adk-backup.adk`.
- The GitHub Actions quota was exhausted; its workflow was made manual-only. The local export pipeline exists, but no successful dependency install, ADK check/build, or archive export has yet been confirmed.
- No Botpress Account B/C/D destination workspace is connected in the current ChatGPT connector context.
- Current Production model/defaultModels and some hidden cloud-side configuration were not exposed and must not be guessed.

## 4. Components that still need to be built

### A. Account inventory and target registry

Create a non-secret manifest for A/B/C/D with these fields:

- logical name: A, B, C, D
- role: main or standby
- Botpress account label
- workspace ID
- bot ID
- expected source commit SHA
- imported ADK archive checksum
- integration readiness: Google Sheets, Messenger, Telegram, Apps Script, Worker
- Messenger state: disconnected / connected / unknown
- last read-only verification timestamp
- deployment state: not imported / imported / validated / approved to deploy / deployed

Do not put API tokens, OAuth refresh tokens, webhook secrets, or passwords in this manifest.

### B. Multi-account deploy runner

Choose and implement a runner because GitHub Actions is currently unavailable. Candidate paths to evaluate:

- User's laptop as an initial operator-runner (simplest first milestone; not unattended).
- A separately authorized cloud runner/worker with encrypted per-account secrets (later milestone).
- GitHub Actions only after the quota/usage issue is resolved.

The runner must:
- pin Node and ADK versions;
- build/export from a specific commit SHA;
- verify the archive checksum;
- require an explicit target account selection;
- show the resolved account/workspace/bot identity before a write;
- refuse unknown or mismatched target IDs;
- deploy one target at a time and record the exact source SHA;
- never default to Production deployment;
- keep secrets out of logs and artifacts.

### C. Account bootstrap

For each B/C/D account:
1. Obtain explicit account authorization through the official Botpress login/OAuth flow.
2. Read the account/workspace list and identify the destination workspace.
3. Create or select the intended backup bot; record its bot ID.
4. Import the validated `.adk` archive.
5. Configure the correct account-specific Botpress credentials and shared-service settings securely.
6. Configure Google Sheets access to the existing Production Sheet.
7. Configure the existing Apps Script Web App URL and secret references without exposing values.
8. Configure Cloudflare Worker access and image/handover credentials securely.
9. Configure Telegram staff notifications only if required; prevent duplicate notification workers/triggers.
10. Keep Messenger disconnected.
11. Run only safe read-only checks first. Any write or message test requires separate approval.

### D. Messenger failover controller

Implement only after official Botpress and Meta API capabilities are confirmed.

Required sequence:
1. Read current active-bot registry and verify exactly one active bot.
2. Verify target standby bot source SHA, account identity, required integrations, and readiness.
3. Verify the user has authorized the Meta Page connection for the target bot.
4. Disconnect the old bot from the Page.
5. Confirm the old connection is inactive before connecting the new one.
6. Connect the new bot and confirm the Page subscription/connection state.
7. Update active-bot registry only after confirmation.
8. Perform a controlled message-delivery check only with explicit user approval.

If Botpress or Meta does not expose a supported API for disconnect/connect, stop and present the required user authorization/UI action. Do not emulate unsupported endpoints or claim a fully automatic switch.

## 5. Failover operating model

When the user requests: “A ရဲ့ Messenger ကိုဖြုတ်ပြီး B မှာ Messenger ချိတ်ပေးပါ”:

- Interpret it as a request to switch the active Messenger bot from A to B, not permission to deploy new source or change unrelated services.
- First perform read-only preflight: verify A and B IDs, source version parity, integration readiness, Page connection state, and shared-service configuration.
- If any required check is unknown or failing, stop before disconnecting A.
- Ask for approval immediately before the first production connection change if the current request does not explicitly authorize that specific cutover.
- Never have two bots connected to the Page concurrently.
- Do not run order, payment, or staff-notification tests as part of a cutover unless separately approved.
- Record the outcome, source SHA, timestamps, and any manual action required.

## 6. Work phases and acceptance criteria

| Phase | Deliverable | Acceptance criteria |
|---|---|---|
| 0. Source readiness | Validated portable `.adk` archive | Local validation, tests, typecheck, `adk check`, `adk build`, export all pass; archive non-empty and checksum recorded |
| 1. Backup B | Imported and configured B | Correct account/workspace/bot identity; source SHA recorded; integrations configured; Messenger disconnected |
| 2. B safe verification | Read-only integration checks | Correct Production Sheet identity and endpoint configuration; no production writes or messages |
| 3. Runner | Account-aware deployment runner | Explicit target allowlist, identity confirmation, secret-safe logs, commit/artefact traceability, no implicit Production deploy |
| 4. C and D | Two more standby backups | Same acceptance criteria as B; all standby Messenger channels disconnected |
| 5. A/B/C/D sync | Controlled multi-target sync | Same validated source commit deployed to each approved target; drift report lists exact source SHA per bot |
| 6. Failover | Messenger switch workflow | Supported API/auth path verified; disconnect-before-connect enforced; one active bot invariant; rollback path documented |

## 7. Open decisions / blockers

- Which runner should be used first: laptop-operated or a new cloud runner? Do not select a paid service or incur charges without user approval.
- What are the actual Botpress account/workspace/bot IDs for B, C and D? They are not available yet.
- Can the current Botpress API safely import/deploy the ADK archive to separate accounts with separate credentials? Must be confirmed using official supported APIs.
- Does Botpress expose supported Messenger integration connect/disconnect APIs, and can Meta Page authorization be granted without the user manually completing OAuth?
- What is the approved secure secret store for the eventual runner?
- The source archive must be successfully exported and validated before any backup import.
- Need a safe strategy for cross-account order idempotency if any duplicate active event or stale connection occurs.

## 8. Handoff instructions for ChatGPT account 2

Start from this repository branch and read this document first:

`multi-account-backup-foundation-2026-12-23`

Then:
1. Read the source README and inspect the ADK source and export script.
2. Do not change Production Bot, Production Sheet, Apps Script deployment, Cloudflare deployment, Messenger/Telegram connections, or publish/deploy anything.
3. First help the user complete `npm run export:backup` on their laptop and inspect the full output. If it fails, diagnose from the actual error; do not invent an archive.
4. Verify official Botpress ADK import/deploy APIs and cross-account auth requirements from current documentation.
5. Build the account registry and runner design in code only after choosing the runner and receiving necessary authorization.
6. Keep all secrets outside the repository. Never ask the user to paste secrets into chat.
7. Keep B/C/D as disconnected standbys. Never connect two bots to the same Messenger Page.
8. Ask for explicit approval before every production write, deploy, publish, channel switch, live test, or external message.
9. Update this document with verified changes and source commit references; do not mark planned work complete.

## 9. Not yet done

- No valid `.adk` archive exists yet.
- No B/C/D Botpress accounts are connected or mapped.
- No multi-account runner or deployment controller exists.
- No Messenger failover controller exists.
- No account credentials or secret store have been configured.
- No production resources were changed by this preparation.
