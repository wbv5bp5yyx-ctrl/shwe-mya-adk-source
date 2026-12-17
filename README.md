# Shwe & Mya Botpress source snapshot

This repository contains a read-only reconstruction snapshot of the current Botpress Draft specification. It is NOT yet a runnable ADK project and does not replace or modify the existing Botpress agent.

- Bot: Shwe and Mya AI Assistant
- Draft revision captured: 1797527307500
- Playbooks captured: 13
- Knowledge files: none in the current Draft
- Google Sheets: actions are listed as enabled, but runtime execution and setup remain unverified.
- Credentials and private production spreadsheet identifiers are intentionally excluded.

## Cost and safety

- No GitHub Actions, Codespaces, package installation, build, tests, Cloudflare deployment, or Botpress deployment were run or configured.
- Do not run adk dev, adk build, or adk deploy until a development-only environment and safe credentials are prepared.
- Do not publish or change the existing production agent from this repository without separate approval.

## Contents

- botpress-snapshot/playbooks/: full Markdown text and triggers from all current Draft playbooks.
- botpress-snapshot/agent-config.json: non-secret agent configuration summary and tool inventory.
- docs/RECONSTRUCTION-STATUS.md: known gaps before a deployable ADK project exists.

## Next stage

Reconstruct a real ADK v2 TypeScript project from these specifications, preserve behavior, and validate against a development bot first. The existing Botpress agent remains the production reference.

Official references:
- https://botpress.com/docs/adk/get-started/introduction/
- https://botpress.com/docs/adk/get-started/quickstart/
- https://botpress.com/docs/adk/setup/configuration/
