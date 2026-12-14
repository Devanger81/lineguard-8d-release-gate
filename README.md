# LineGuard 8D Release Gate

**Manufacturing Control-Plan Gate for Jira & Confluence**  
*Codegeist 2026 — `Apps for Specialized Industries` | Bonus Targets: `Best Rovo Agents` · `Best Atlassian MCP App` · `Best Teamwork Graph Integration`*

> **LineGuard 8D Release Gate stops defective manufacturing tickets from reaching `Done` until the Confluence control plan is current and a Quality Lead authorizes release — then automatically revokes authorization if the Confluence SOP changes.**  
>  
> **Core rule:** *Perfect score isn't permission.*

---

## Why Manufacturing Teams Need This
Standard Jira lets anyone transition an 8D containment ticket straight to `Done` without a physical Hold Tag, Lab Report, Engineering Change Order, Clean Run QA sample, or an updated Confluence Control Plan / SOP. Even when everything passes once, editing the SOP later silently leaves shipped approvals out of sync.

**LineGuard 8D Release Gate** makes premature shipment structurally impossible inside Jira & Confluence on native Atlassian Forge (`storage:app`, **Runs on Atlassian** eligible, zero external servers).

---

## Three Unmistakable Release States
1. **`BLOCKED` (Red):** Missing physical traceability references (`HOLD-TAG`, `Lab Ref`, `ECN`, `QA Sample`), upstream D1–D7 dependency gaps, or a stale Confluence Control Plan (`SOP updated < D4 Root Cause timestamp`) lock the panel and fail Jira's `Done` workflow validator with plain shop-floor **What / Why / Where to Fix** instructions.
2. **`READY FOR REVIEW` (Amber — *"Perfect score isn't permission."*):** All 7 disciplines hit `100/100` and Confluence SOP drift is resolved — yet Jira's `Done` transition **remains blocked** until a named human Quality Lead clicks **Authorize Lot Release**.
3. **`AUTHORIZED` (Green):** Quality Lead approval locks cryptographically to a canonical **SHA-256 snapshot** of all D1–D7 evidence plus the exact Confluence SOP page version and timestamp, unlocking Jira `Done` and generating a citation-bound **8D Closure Certificate**.

### Live Confluence `v1 → v2` Auto-Revocation
Any post-approval edit to D1–D7 evidence **or** a new revision (`v1 → v2`) on the linked Confluence Control Plan triggers automatic snapshot-mismatch detection, writes a hash-chained revocation entry to the append-only SHA-256 audit ledger, drops state back to **`READY FOR REVIEW`**, and **re-blocks Jira `Done` transitions**.

---

## Architecture (`Runs on Atlassian`)
- [`src/core/eightDGateEngine.js`](src/core/eightDGateEngine.js): Deterministic D1–D7 readiness DAG (`evaluateEightDReadiness`), Confluence SOP drift check, SHA-256 evidence snapshot hashing & append-only audit ledger (`appendLedgerEntry`, `verifyLedgerChain`), 90-day station/part repeat-defect tracer (`analyzeStationRepeatDefects`), and citation-bound closure certificate generator (`renderConfluence8DClosureReport`).
- [`src/index.js`](src/index.js): Forge backend handlers for `jira:issuePanel` (`panelResolver`), `jira:workflowValidator` (`lotReleaseValidator`), Confluence REST v2 + Jira Search v3 queries, and Rovo / `rovo:mcp` actions.
- [`src/frontend/index.jsx`](src/frontend/index.jsx): Native `@forge/react` UI Kit 2 panel with mobile-safe checklist & audit tables, collapsed 4-group zero-drop Evidence Editor (`useRef`), human sign-off form, and Closure Certificate view.
- [`manifest.yml`](manifest.yml): Declares `jira:issuePanel`, `jira:workflowValidator`, `rovo:agent` (`LineGuard Quality Auditor`), `rovo:mcp` (`LineGuard 8D MCP`), and 4 deterministic `action` modules.

### Honest Rovo & Atlassian MCP Note
`manifest.yml` deploys both **`rovo:agent`** (`LineGuard Quality Auditor`) and **`rovo:mcp`** (`LineGuard 8D MCP`) wired to the exact same `eightDGateEngine.js` source of truth (`check-8d-release-gate`, `trace-station-repeat-defects`, `stage-containment-hold`, `draft-8d-closure-report`). Because standard free Atlassian Cloud Developer sites do not include the Rovo Chat UI add-on, Rovo/MCP execution is demonstrated cleanly via our labeled local simulator (`npm run preview`) and automated integration tests (`Test #14`).

---

## 60-Second Local Quickstart (Zero Atlassian Login Required)
```bash
npm install
npm test        # Runs all 14 deterministic unit, manifest & HTTP/Rovo simulator checks
npm run preview # Launches labeled local walkthrough & Rovo/MCP simulator on http://127.0.0.1:4173
```

To install **LineGuard 8D Release Gate (`production v2.0.0`, Runs on Atlassian)** directly onto an Atlassian Cloud Jira site, use the official Forge distribution link:
- **[Install on Atlassian Cloud (Official Forge Sharing Link)](https://developer.atlassian.com/console/install/5f6e6635-a513-4d38-80db-1d3dbecb05cd?signature=AYABeEOJQfYR3W83%2FG40aDG4rjcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBd6TX7j%2BfeNuKzSA%2BT4dY4QAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDCK6pC0FDeOegsM0ZQIBEIA7nLK6X%2B8HYv4HTwaG33QAn8rLg0bqGkWUStHagcReDbha1gUYr7gIf8F8wlj2KFS2X14kSpBi0eiIfi8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHXEubTzoCVjm25sxVbjJ7jAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMEuoTyJ1JqkQoAc1RAgEQgDtXdW3wA1E3TL%2FmvXVhofkH1m%2BnjimvTmqbY1PbKvoqMsAY3%2BeT4cQWVQ0OkfCquwBGRU8g8r%2FDMSEXjgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAeC1xRqLcn88V44JIfUuNq4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzp%2BqUB4QtfZ5n6iLYCARCAO0LCRrY8RZ%2FEBmzz3xe%2FJpoC%2BMf%2FpLbgknCs46dKN4259hH9om00WkBo9wyn04KjNrSir4sNCEKk4Yh8AgAAAAAMAAAQAAAAAAAAAAAAAAAAAMHy2WLeKji1OD6eo%2FBpiQ7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIxVMjwiDLeYO4LT11RlTGEo6Vp%2BaM49BbQ1v5OuqgnoirARGco3WTEX7yJ2D%2FdAp80ePgrRaLxd93rRcOZ%2BBgYlMk%3D&product=jira)**

To build and deploy your own Forge instance onto an Atlassian Cloud Developer Sandbox (Jira + Confluence), see [`docs/SANDBOX_DEPLOY_RUNBOOK.md`](docs/SANDBOX_DEPLOY_RUNBOOK.md).

---

## Live Cloud Screenshots (`v2.5.0`)
- [`docs/screenshots/01_blocked_validator_gate.png`](docs/screenshots/01_blocked_validator_gate.png) — Live Jira workflow validator blocking `Done` + plain-English `What / Why / Fix` guidance
- [`docs/screenshots/02_ready_auto_revoke_desktop.png`](docs/screenshots/02_ready_auto_revoke_desktop.png) — `100/100` `READY FOR REVIEW` state & post-Confluence-edit automatic revocation
- [`docs/screenshots/03_mobile_375px_checklist.png`](docs/screenshots/03_mobile_375px_checklist.png) & [`03b_mobile_375px_audit_trail.png`](docs/screenshots/03b_mobile_375px_audit_trail.png) — Shop-floor mobile viewport (`375×812`)
- [`docs/screenshots/04_authorized_desktop.png`](docs/screenshots/04_authorized_desktop.png) & [`04b_authorized_closure_certificate.png`](docs/screenshots/04b_authorized_closure_certificate.png) — Quality Lead sign-off, verified SHA-256 ledger, & Closure Certificate
- [`docs/screenshots/05_confluence_sop_v2.png`](docs/screenshots/05_confluence_sop_v2.png) — Linked Confluence Control Plan (`SOP-402` `v2`)
- [`docs/screenshots/06_rovo_mcp_simulator_labeled.png`](docs/screenshots/06_rovo_mcp_simulator_labeled.png) — Labeled local Rovo Agent & MCP tool simulator

---

## License & Privacy
MIT — see [`LICENSE`](LICENSE) and [`PRIVACY.md`](PRIVACY.md). Built using synthetic demo plant data (*Apex Precision Drivetrain*, `ST-14`, `APD-7740-Housing`).
