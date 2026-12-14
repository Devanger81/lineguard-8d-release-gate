# LineGuard 8D Release Gate — Manufacturing Control-Plan Gate for Jira & Confluence (Codegeist 2026)

- **Hackathon:** Codegeist 2026 (*"Build with context. Ship with confidence."*)
- **Deadline:** December 22, 2026 @ 12:00 PM PST (`3:00 PM EST`)
- **Project Name:** `LineGuard 8D Release Gate` *(Manufacturing Control-Plan Gate for Jira & Confluence — distinct from commercial Linear product `lineguard.app`)*
- **Main Track:** **Apps for Specialized Industries** *(manufacturing / automotive / regulated discrete production)*
- **Bonus Tracks Targeted:** **Best Rovo Agents** | **Best Atlassian MCP App** | **Best Teamwork Graph Integration** | *(Optional post-submission: **Best Marketplace Published App**)*
- **Live Cloud Forge App ID:** `ari:cloud:ecosystem::app/5f6e6635-a513-4d38-80db-1d3dbecb05cd` (`production v2.0.0`, `Runs on Atlassian` eligible)
- **Official Forge Installation Link (Sharing Active):** [Install LineGuard 8D Release Gate on Atlassian Cloud](https://developer.atlassian.com/console/install/5f6e6635-a513-4d38-80db-1d3dbecb05cd?signature=AYABeEOJQfYR3W83%2FG40aDG4rjcAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBd6TX7j%2BfeNuKzSA%2BT4dY4QAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDCK6pC0FDeOegsM0ZQIBEIA7nLK6X%2B8HYv4HTwaG33QAn8rLg0bqGkWUStHagcReDbha1gUYr7gIf8F8wlj2KFS2X14kSpBi0eiIfi8AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHXEubTzoCVjm25sxVbjJ7jAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMEuoTyJ1JqkQoAc1RAgEQgDtXdW3wA1E3TL%2FmvXVhofkH1m%2BnjimvTmqbY1PbKvoqMsAY3%2BeT4cQWVQ0OkfCquwBGRU8g8r%2FDMSEXjgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAeC1xRqLcn88V44JIfUuNq4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzp%2BqUB4QtfZ5n6iLYCARCAO0LCRrY8RZ%2FEBmzz3xe%2FJpoC%2BMf%2FpLbgknCs46dKN4259hH9om00WkBo9wyn04KjNrSir4sNCEKk4Yh8AgAAAAAMAAAQAAAAAAAAAAAAAAAAAMHy2WLeKji1OD6eo%2FBpiQ7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIxVMjwiDLeYO4LT11RlTGEo6Vp%2BaM49BbQ1v5OuqgnoirARGco3WTEX7yJ2D%2FdAp80ePgrRaLxd93rRcOZ%2BBgYlMk%3D&product=jira)
- **Live Demo Video URL:** `[PENDING ONE-CLICK FILE SELECT IN YOUTUBE STUDIO — Local 1080p MP4 verified: docs/demo/LineGuard_8D_Release_Gate_Codegeist_2026_Demo.mp4, 3m 44s (224.23s), 26,174,400 bytes]`
- **Repository / Try-It Link:** `https://github.com/Devanger81/lineguard-8d-release-gate` *(Public MIT repository, 14/14 passing tests, zero PII/tokens)*
- **Privacy Policy:** `https://github.com/Devanger81/lineguard-8d-release-gate/blob/main/PRIVACY.md`

---

## Pitch
**LineGuard 8D Release Gate stops defective manufacturing tickets from reaching `Done` until the Confluence control plan is current and a Quality Lead authorizes release — then automatically revokes authorization if the Confluence SOP changes.**

> **Core rule:** *Perfect score isn't permission.*

---

## 1. What It Prevents
In automotive, aerospace, and discrete manufacturing, teams coordinate 8D containment defects in **Jira** and publish Standard Operating Procedures / Control Plans in **Confluence**. Yet standard Jira lets any user drag an open containment ticket straight to `Done` with no physical hold tag, no lab report, no Engineering Change Order, and a stale Confluence Control Plan that was never updated after Root Cause (D4). Worse, if someone approves a ticket today and edits the evidence or updates the SOP tomorrow, nobody catches the silent mismatch before defective parts ship.

LineGuard makes premature shipment **structurally impossible** inside Jira and Confluence without any external server.

---

## 2. Three Unmistakable States (`BLOCKED` → `READY FOR REVIEW` → `AUTHORIZED`)
Every ticket renders a plain shop-floor control panel answering four immediate Quality-Lead questions: **What prevents closure? What do I do next? Who approves release? Can I trust that approval tomorrow?**

1. **`BLOCKED` (Red):** Any missing physical reference ID (`Hold Tag`, `Lab Report`, `ECN`, `Clean Run QA ID`), violated upstream dependency (`D5–D7` locked until `D3` physical hold exists), or stale Confluence SOP (`SOP updated < D4 Root Cause timestamp`) locks the panel and fails Jira's workflow transition with plain-English **What / Why / Where to Fix** instructions.
2. **`READY FOR REVIEW` (Amber — *"Perfect score isn't permission."*):** Once all 7 disciplines reach `100/100` and the Confluence Control Plan is synced, Jira's `Done` transition **still remains blocked** until a named human Quality Lead enters sign-off inside the LineGuard panel.
3. **`AUTHORIZED` (Green):** Quality Lead approval binds cryptographically to a canonical **SHA-256 snapshot** of all D1–D7 evidence fields plus the exact Confluence page version and timestamp, unlocking the Jira `Done` transition and enabling a citation-bound **8D Closure Certificate**.

---

## 3. Live Confluence `v1 → v2` Auto-Revocation & Tamper-Evident Ledger
- **Cross-Product Integrity Check:** LineGuard queries the linked Confluence Control Plan directly via Confluence REST v2 (`/wiki/api/v2/pages/{id}`).
- **Verified Live Behavior (`MFG-3` ↔ Confluence Page `327691`):** When Quality Lead `R. Chen` signs off against `v1`, `MFG-3` unlocks cleanly. The moment an engineer publishes `v2` of the Confluence SOP (or edits any D1–D7 field), LineGuard detects the SHA-256 snapshot mismatch on next evaluation, displays **Prior Authorization Invalidated**, logs `RELEASE_AUTHORIZATION_REVOKED` to the append-only SHA-256 audit ledger, drops state back to **`READY FOR REVIEW`**, and **re-blocks Jira's `Done` transition**.
- **90-Day Repeat-Escape Blast Radius:** Automatically scans live Jira history matching the same work station (`ST-14`) and part (`APD-7740-Housing`) to surface repeat-escape alerts (`CRITICAL_REPEAT_ESCAPE`).

---

## 4. How We Built It (Verified on Atlassian Cloud)
- **Atlassian Forge Native Stack (`Runs on Atlassian` eligible):**
  - `jira:issuePanel` (`@forge/react` UI Kit 2 single-column shop-floor layout, uncontrolled `useRef` zero-drop inputs, dynamic audit & checklist tables)
  - `jira:workflowValidator` (`LineGuard 8D Lot Release Gate` hard-gating `Done` transitions)
  - `@forge/kvs` persistent per-issue 8D evidence + hash-chained SHA-256 ledger (`verifyLedgerChain`)
  - Live Jira Search v3 & Confluence REST v2 (`/wiki/api/v2/pages/{id}`) integration
- **Test & Live Cloud Proof:**
  - **`14/14`** automated tests passing (`node --test`), covering three-state gating, upstream DAG enforcement, snapshot-hash revocation, ledger tampering detection, `@forge/manifest` schema check, and local HTTP round-trip endpoints.
  - Deployed to live Atlassian Cloud sandbox (`Runs on Atlassian` eligible, zero Forge runtime errors during end-to-end `MFG-3` + Confluence `327691` `v1 → v2` live verification).

---

## 5. Rovo & Model Context Protocol (`rovo:agent`, `rovo:mcp`, 4 `action` Modules)
- `manifest.yml` declares **`rovo:agent`** (`LineGuard Quality Auditor`), **`rovo:mcp`** (`LineGuard 8D MCP`), and 4 deterministic Forge actions (`check-8d-release-gate`, `trace-station-repeat-defects`, `stage-containment-hold`, `draft-8d-closure-report`) sharing the exact same `eightDGateEngine.js` source of truth.
- **Transparent Sandbox Note:** Our free Atlassian Cloud Developer site does not include the Rovo Chat UI add-on, so Rovo Chat could not be screenshotted inside the tenant. In our walkthrough, we state that once plainly and demonstrate the identical Rovo/MCP JSON handlers running through our labeled **Local Walkthrough & Rovo/MCP Simulator** (`npm run preview`) alongside our automated `Test #14` suite.

---

## 6. Try It Yourself in 60 Seconds
1. **In Jira Cloud (Sandbox `MFG` project):** Open a Jira ticket, open **LineGuard 8D Release Gate**, and click **Load Sample Plant Incident** (loads synthetic plant `Apex Precision Drivetrain`, `MFG-104`, station `ST-14`).
2. Try transitioning the ticket to **Done** -> blocked with plain-English reason (`BLOCKED 85/100`).
3. Link a live Confluence page ID or click **Simulate SOP Update to v5 (Demo)** -> moves to `READY FOR REVIEW` (`100/100`) -> try **Done** again -> still blocked (*"Perfect score isn't permission."*).
4. Enter Quality Lead name and click **Authorize Lot Release** -> transitions cleanly to **Done**, then edit the Confluence SOP or any field to watch automatic SHA-256 revocation re-lock the ticket.
5. **Or Locally (Zero Login Needed):** `npm test` (`14/14`) and `npm run preview` at `http://127.0.0.1:4173`.
