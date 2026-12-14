# LineGuard 8D Release Gate — ~4-Minute First-Time Walkthrough Script

**Target Duration:** `4:05` (strictly `< 5:00`, optimized for `Presentation` + `UX` = 40% of judging)  
**Opening Rule:** First 30 seconds show the exact human problem and pitch on live Jira — zero slide walls, zero jargon.  
**Synthetic Data Only:** *Apex Precision Drivetrain — Synthetic Demo Plant* (`MFG-3` / `MFG-104`, station `ST-14`, `SOP-402` Page `327691`).

---

## 0:00 – 0:30 | Hook, Pitch & Live Transition Blocked
- **Visual:** Open live Jira issue **`MFG-3`** on `<your-site>.atlassian.net` with **LineGuard 8D Release Gate** already open. Show the clear header, `Score`, `BLOCKED — CANNOT SHIP`, and plain-English repeat alert (`MFG-2, MFG-1`).
- **Voiceover:** *"LineGuard 8D Release Gate stops defective manufacturing tickets from reaching Done until the Confluence control plan is current and a Quality Lead authorizes release — then auto-revokes if the SOP changes. Try closing this containment ticket in Jira right now before evidence is verified..."*
- **Click:** Attempt transition `In Progress -> Done`. Jira stops cold with LineGuard's plain-English validator message.

## 0:30 – 1:05 | `BLOCKED` in Plain Shop-Floor English (What / Why / Fix)
- **Visual:** Point directly to the red **Why Shipping Is Blocked** section and **7-Step Release Checklist** table (showing real reference IDs like `HOLD-TAG-2026-409`, `CMM-LAB-8841`, `ECN-2026-119`, `QA-LOT-RUN-50` — not empty checkboxes — and `D7` blocked because `SOP-402` predates D4 Root Cause).
- **Voiceover:** *"Notice there are no checkboxes here. LineGuard requires real physical traceability IDs and upstream dependencies. Any shift supervisor immediately sees what is missing, why it matters, and exactly where to fix it."*

## 1:05 – 1:45 | `READY FOR REVIEW` — *"Perfect Score Isn't Permission"*
- **Visual:** Link live Confluence Page **`327691`** (`SOP-402 — Control Plan: Housing Bore Torque & Seal Seating (ST-14)` `v1`) and save. Score hits **`Score: 100/100`**, banner turns amber **`READY FOR REVIEW`** with headline *"Perfect Score Isn't Permission"*.
- **Click:** Try transitioning `MFG-3` to **Done** again! Show Jira still blocking with *"All evidence is complete (100/100), but a Quality Lead must click Authorize Lot Release in the LineGuard panel before shipping."*
- **Voiceover:** *"Even at 100 out of 100, LineGuard never lets paperwork auto-approve a shipment. Perfect score isn't permission."*

## 1:45 – 2:20 | Human Sign-Off (`AUTHORIZED`) + Closure Certificate
- **Visual:** Enter **`R. Chen`** and sign-off note, click **Authorize Lot Release**. Banner turns green **`AUTHORIZED TO SHIP`**, Audit Trail updates (`VERIFIED`), click **Compile Closure Certificate** to show real Confluence `v1`, repeat trace `MFG-2, MFG-1`, and ledger tip SHA-256. Move `MFG-3` cleanly to **`Done`**.
- **Voiceover:** *"One explicit human sign-off locks to a SHA-256 snapshot of all D1–D7 evidence plus the exact Confluence SOP version — and now Jira releases cleanly."*

## 2:20 – 3:25 | THE MONEY SHOT: Live Confluence `v1 → v2` Auto-Revocation (Longest Segment!)
- **Visual:** Reset `MFG-3` back to `In Progress`, switch to live Confluence page **`327691`**, click **Edit**, append a realistic floor change (`Revision 2: Added dual-sensor drawbar force interlock check per ECN-2026-119.`), click **Update** (now **`v2`**). Switch back to `MFG-3` and reload.
- **Action:** Show **`Prior Authorization Invalidated`**, Audit Trail logging revocation, state dropping straight back to **`READY FOR REVIEW`**, and show Jira's `Done` transition **re-blocking automatically**!
- **Voiceover:** *"Here is why teams can trust an approval tomorrow: in manufacturing, work instructions change. The moment someone updates the Confluence Control Plan to v2 after sign-off, LineGuard detects the SHA-256 snapshot mismatch, automatically revokes prior approval back to READY FOR REVIEW, and re-locks the Jira workflow gate until a Quality Lead reviews the new revision."*

## 3:25 – 3:55 | Rovo Agent & Atlassian MCP (`LineGuard Quality Auditor`)
- **Visual:** Switch smoothly to the clearly labeled **Local Walkthrough & Rovo/MCP Simulator (`localhost:4173`)** + `manifest.yml` Rovo/MCP definitions; run `check-8d-release-gate` and `trace-station-repeat-defects`.
- **Voiceover (one crisp, honest sentence):** *"In `manifest.yml`, LineGuard also declares a `rovo:agent`, `rovo:mcp` server, and four deterministic actions wired to the exact same gate engine. Because our free Atlassian developer site doesn't include Rovo Chat UI, here are those deployed Rovo/MCP handlers running cleanly through our labeled local simulator alongside our 14 automated tests."*

## 3:55 – 4:10 | Close on Pitch
- **Visual:** Back to `LineGuard 8D Release Gate (MFG-3)` with verified Audit Trail + three-state diagram summary.
- **Voiceover:** *"LineGuard 8D Release Gate — stops defective manufacturing tickets reaching Done until the control plan is current and a Quality Lead signs off, then auto-revokes if the SOP changes."*
