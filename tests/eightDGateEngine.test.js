import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  analyzeStationRepeatDefects,
  appendLedgerEntry,
  buildLotBlastRadiusGraph,
  computeEvidenceSnapshotHash,
  createReleaseAuthorization,
  evaluateEightDReadiness,
  renderConfluence8DClosureReport,
  verifyLedgerChain,
} from "../src/core/eightDGateEngine.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, "..");
const demo = JSON.parse(readFileSync(join(PROJECT_ROOT, "scripts", "synthetic_demo_plant.json"), "utf8"));

test("1. Missing containment/root-cause/verification cleanly sets lotState=BLOCKED with What/Why/Where guidance", () => {
  const partial = {
    teamLead: "M. Alvarez",
    shiftCode: "Shift-B",
    partNumber: "APD-7740-Housing",
    stationId: "ST-14",
    defectDescription: "Seal bore runout exceeding 0.04mm tolerance on spindle pass",
  };
  const res = evaluateEightDReadiness(partial, null, "2026-12-10T11:00:00Z");
  assert.equal(res.lotState, "BLOCKED");
  assert.equal(res.canReleaseLot, false);
  assert.equal(res.score, 20);
  assert.equal(res.nextAction.state, "BLOCKED");
  assert.ok(res.nextAction.whereToFix.length > 10);
  const d3Blocker = res.detailedBlockers.find((b) => b.code === "D3_CONTAINMENT_REQUIRED");
  assert.ok(d3Blocker?.whatIsMissing);
  assert.ok(d3Blocker?.whyItMatters);
  assert.ok(d3Blocker?.whereToFix);
});

test("2. Upstream DAG enforcement blocks D5/D6/D7 whenever D3 is missing", () => {
  const bypassed = { ...demo.activeTicketReady, quarantinedQty: 0 };
  const res = evaluateEightDReadiness(bypassed, demo.confluencesops["SOP-402"].updatedPostD4, "2026-12-10T11:00:00Z");
  assert.equal(res.lotState, "BLOCKED");
  assert.equal(res.canReleaseLot, false);
  assert.equal(res.score, 20);
  for (const code of ["D5", "D6", "D7"]) {
    const item = res.disciplines.find((d) => d.code === code);
    assert.equal(item.upstreamBlocked, true);
    assert.equal(item.satisfied, false);
  }
});

test("3. Evidence reference IDs are mandatory (missing ECN, Lab Ref, Hold Tag, or QA Run blocks release)", () => {
  const sop = demo.confluencesops["SOP-402"].updatedPostD4;
  for (const [field, expectedCode] of [
    ["containmentTagRef", "D3_CONTAINMENT_REQUIRED"],
    ["rootCauseEvidenceRef", "D4_ROOT_CAUSE_REQUIRED"],
    ["changeOrderRef", "D5_PCA_REQUIRED"],
    ["verificationReportRef", "D6_VERIFICATION_REQUIRED"],
  ]) {
    const broken = { ...demo.activeTicketReady, [field]: "" };
    const res = evaluateEightDReadiness(broken, sop, "2026-12-10T11:00:00Z");
    assert.equal(res.lotState, "BLOCKED");
    assert.equal(res.canReleaseLot, false);
    assert.ok(res.detailedBlockers.some((b) => b.code === expectedCode), `Expected ${expectedCode} when ${field} empty`);
  }
});

test("4. Three-state progression: BLOCKED (stale SOP) -> READY_FOR_REVIEW (canReleaseLot=false!) -> AUTHORIZED", () => {
  const staleSop = demo.confluencesops["SOP-402"].stale;
  const blocked = evaluateEightDReadiness(demo.activeTicketReady, staleSop, "2026-12-10T11:00:00Z");
  assert.equal(blocked.lotState, "BLOCKED");
  assert.equal(blocked.sopDriftDetected, true);
  assert.equal(blocked.canReleaseLot, false);
  assert.equal(blocked.score, 85);

  // Once Confluence SOP updates to v5 post-D4, evidence is 100/100 -> READY_FOR_REVIEW (STILL cannot ship without human sign-off!)
  const updatedSop = demo.confluencesops["SOP-402"].updatedPostD4;
  const ready = evaluateEightDReadiness(demo.activeTicketReady, updatedSop, "2026-12-10T11:00:00Z");
  assert.equal(ready.score, 100);
  assert.equal(ready.evidenceComplete, true);
  assert.equal(ready.lotState, "READY_FOR_REVIEW");
  assert.equal(ready.canReleaseLot, false);
  assert.equal(ready.nextAction.actionType, "AUTHORIZE_RELEASE");

  // Quality Lead signs off against exact snapshot hash -> AUTHORIZED
  const auth = createReleaseAuthorization({
    record: demo.activeTicketReady,
    sopInfo: updatedSop,
    authorizedBy: "R. Chen",
    note: "Verified 50-piece clean run + SOP v5",
    nowIso: "2026-12-10T11:05:00Z",
  });
  const authorizedRecord = { ...demo.activeTicketReady, releaseAuthorization: auth };
  const shipped = evaluateEightDReadiness(authorizedRecord, updatedSop, "2026-12-10T11:06:00Z");
  assert.equal(shipped.lotState, "AUTHORIZED");
  assert.equal(shipped.canReleaseLot, true);
  assert.equal(shipped.nextAction.actionType, "CLOSE_TICKET");
});

test("5. Snapshot-bound authorization automatically revokes if evidence or SOP mutates after sign-off", () => {
  const updatedSop = demo.confluencesops["SOP-402"].updatedPostD4;
  const auth = createReleaseAuthorization({
    record: demo.activeTicketReady,
    sopInfo: updatedSop,
    authorizedBy: "R. Chen",
    nowIso: "2026-12-10T11:05:00Z",
  });
  const editedRecord = {
    ...demo.activeTicketReady,
    verificationSampleSize: 55, // Edited after Quality Lead sign-off!
    releaseAuthorization: auth,
  };
  const reeval = evaluateEightDReadiness(editedRecord, updatedSop, "2026-12-10T11:10:00Z");
  assert.equal(reeval.authorizationRevoked, true);
  assert.equal(reeval.lotState, "READY_FOR_REVIEW");
  assert.equal(reeval.canReleaseLot, false);

  // Even a SOP version bump post-signoff forces re-review
  const newerSop = { ...updatedSop, version: 6, lastUpdatedIso: "2026-12-10T11:20:00Z" };
  const cleanAuthRecord = { ...demo.activeTicketReady, releaseAuthorization: auth };
  const sopBumpEval = evaluateEightDReadiness(cleanAuthRecord, newerSop, "2026-12-10T11:25:00Z");
  assert.equal(sopBumpEval.authorizationRevoked, true);
  assert.equal(sopBumpEval.lotState, "READY_FOR_REVIEW");
  assert.equal(sopBumpEval.canReleaseLot, false);
});

test("6. Append-only SHA-256 Ledger includes lotState and pinpoints retroactive tampering", () => {
  let ledger = [];
  ledger = appendLedgerEntry(ledger, { actor: "eng-1", action: "D3_HOLD", summary: "48 quarantined", readinessScore: 40, lotState: "BLOCKED", canReleaseLot: false, timestampIso: "2026-12-09T20:10:00Z" });
  ledger = appendLedgerEntry(ledger, { actor: "eng-1", action: "D7_SOP_SYNCED", summary: "SOP v5 linked", readinessScore: 100, lotState: "READY_FOR_REVIEW", canReleaseLot: false, timestampIso: "2026-12-10T10:15:00Z" });
  ledger = appendLedgerEntry(ledger, { actor: "R. Chen", action: "LOT_RELEASE_AUTHORIZED", summary: "Signed off", readinessScore: 100, lotState: "AUTHORIZED", canReleaseLot: true, timestampIso: "2026-12-10T11:05:00Z" });

  const intact = verifyLedgerChain(ledger);
  assert.equal(intact.valid, true);
  assert.equal(intact.length, 3);

  const tampered = ledger.map((e, i) => (i === 1 ? { ...e, lotState: "AUTHORIZED" } : e));
  const check = verifyLedgerChain(tampered);
  assert.equal(check.valid, false);
  assert.equal(check.brokenIndex, 1);
});

test("7. Lot blast-radius graph connects Issue, Station, Part, Lot, SOP, and historical repeat escapes", () => {
  const updatedSop = demo.confluencesops["SOP-402"].updatedPostD4;
  const graph = buildLotBlastRadiusGraph({
    issueKey: "MFG-104",
    record: demo.activeTicketReady,
    sopInfo: updatedSop,
    historicalIssues: demo.historicalIssues,
    nowIso: "2026-12-10T11:00:00Z",
  });
  assert.equal(graph.repeatTrace.repeatCount, 2);
  assert.equal(graph.repeatTrace.severity, "CRITICAL_REPEAT_ESCAPE");
  assert.ok(graph.nodes.some((n) => n.id === "STATION:ST-14"));
  assert.ok(graph.nodes.some((n) => n.id === "LOT:LOT-20261209-B01..B18"));
  assert.ok(graph.nodes.some((n) => n.id === "ISSUE:MFG-81"));
  assert.ok(graph.edges.some((e) => e.relation === "QUARANTINES_LOT"));
  assert.ok(graph.edges.some((e) => e.relation === "GOVERNED_BY_SOP"));
});

test("8. Citation-bound Confluence closure report embeds lotState, signer, evidence refs, and ledger tip SHA-256", () => {
  const updatedSop = demo.confluencesops["SOP-402"].updatedPostD4;
  const auth = createReleaseAuthorization({
    record: demo.activeTicketReady,
    sopInfo: updatedSop,
    authorizedBy: "R. Chen",
    nowIso: "2026-12-10T11:05:00Z",
  });
  const authorizedRecord = { ...demo.activeTicketReady, releaseAuthorization: auth };
  const evaluation = evaluateEightDReadiness(authorizedRecord, updatedSop, "2026-12-10T11:06:00Z");
  const ledger = appendLedgerEntry([], { actor: "R. Chen", action: "LOT_RELEASE_AUTHORIZED", summary: "Cleared", readinessScore: 100, lotState: "AUTHORIZED", canReleaseLot: true, timestampIso: "2026-12-10T11:05:00Z" });
  const ledgerVerification = verifyLedgerChain(ledger);
  const lotGraph = buildLotBlastRadiusGraph({
    issueKey: "MFG-104",
    record: authorizedRecord,
    sopInfo: updatedSop,
    historicalIssues: demo.historicalIssues,
    nowIso: "2026-12-10T11:06:00Z",
  });

  const report = renderConfluence8DClosureReport({
    issueKey: "MFG-104",
    record: authorizedRecord,
    sopInfo: updatedSop,
    evaluation,
    ledgerVerification,
    repeatTrace: lotGraph.repeatTrace,
    lotGraph,
  });

  assert.ok(report.includes("AUTHORIZED"));
  assert.ok(report.includes("R. Chen"));
  assert.ok(report.includes("HOLD-TAG-2026-409"));
  assert.ok(report.includes("CMM-LAB-8841"));
  assert.ok(report.includes("ECN-2026-119"));
  assert.ok(report.includes("QA-LOT-RUN-50"));
  assert.ok(report.includes(ledgerVerification.tipHash));
});

test("9. Station repeat-defect trace helper handles empty and 90-day cutoff cleanly", () => {
  const emptyTrace = analyzeStationRepeatDefects({ stationId: "ST-99" }, demo.historicalIssues, 90, "2026-12-10T11:00:00Z");
  assert.equal(emptyTrace.repeatCount, 0);
  assert.equal(emptyTrace.severity, "NONE");
});

test("10. Evidence snapshot hash changes deterministically on any single evidence field mutation", () => {
  const h1 = computeEvidenceSnapshotHash(demo.activeTicketReady, demo.confluencesops["SOP-402"].updatedPostD4);
  const h2 = computeEvidenceSnapshotHash({ ...demo.activeTicketReady, quarantinedQty: 49 }, demo.confluencesops["SOP-402"].updatedPostD4);
  assert.notEqual(h1, h2);
  assert.equal(h1.length, 64);
});

test("11. PII & boundary hygiene check confirms zero real personal/employer identifiers in project", () => {
  const forbidden = [
    Buffer.from("Y2hyeXNsZXI=", "base64").toString("utf8"),
    Buffer.from("aXRwMQ==", "base64").toString("utf8"),
    Buffer.from("dHdvbWJsZXk=", "base64").toString("utf8"),
    Buffer.from("ZnJlZWRvbW1vcnRnYWdl", "base64").toString("utf8"),
    Buffer.from("YXRoZW5hX2NvcmUuZGI=", "base64").toString("utf8"),
    Buffer.from("L2hvbWUvZGV2YW5nZXI=", "base64").toString("utf8"),
    Buffer.from("YXRoZW5hX3NhbmN0dWFyeQ==", "base64").toString("utf8"),
    Buffer.from("dG1heGltaWxsaWFudA==", "base64").toString("utf8"),
    Buffer.from("YXRhdHQ=", "base64").toString("utf8"),
  ];
  const BINARY_EXTS = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".mp4", ".wav", ".mkv"];
  function walk(dir) {
    for (const entry of readdirSync(dir)) {
      if (entry === "node_modules" || entry.startsWith(".") || entry === "package-lock.json") continue;
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else {
        if (BINARY_EXTS.some((ext) => entry.toLowerCase().endsWith(ext))) continue;
        const text = readFileSync(full, "utf8").toLowerCase();
        for (const term of forbidden) {
          assert.equal(text.includes(term), false, `Forbidden term '${term}' found in ${full}`);
        }
      }
    }
  }
  walk(PROJECT_ROOT);
});

test("12. Official @forge/manifest full schema validation passes with zero errors", async () => {
  const { validate } = await import("@forge/manifest");
  const res = await validate(false, join(PROJECT_ROOT, "manifest.yml"));
  assert.equal(res.success, true, `Manifest errors: ${JSON.stringify(res.errors)}`);
  assert.equal((res.errors || []).length, 0);
});

test("13. Local interactive preview server enforces BLOCKED -> READY_FOR_REVIEW -> AUTHORIZED and auto-revokes on post-approval edit", async () => {
  const { execFileSync } = await import("node:child_process");
  execFileSync(process.execPath, ["--check", join(PROJECT_ROOT, "scripts", "local_preview_server.mjs")]);

  const { createPreviewServer } = await import("../scripts/local_preview_server.mjs");
  const server = createPreviewServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes("LineGuard 8D Release Gate"));

    const loadRes = await fetch(`${baseUrl}/api/load-demo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: "STALE_SOP" }),
    });
    const loaded = await loadRes.json();
    assert.equal(loaded.evaluation.lotState, "BLOCKED");
    assert.equal(loaded.evaluation.sopDriftDetected, true);
    assert.equal(loaded.evaluation.canReleaseLot, false);

    // Fix Confluence SOP-402 to v5 -> READY_FOR_REVIEW (still blocked from shipping until human sign-off)
    const sopRes = await fetch(`${baseUrl}/api/sop-version`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: 5 }),
    });
    const ready = await sopRes.json();
    assert.equal(ready.evaluation.lotState, "READY_FOR_REVIEW");
    assert.equal(ready.evaluation.canReleaseLot, false);

    // Quality Lead signs off -> AUTHORIZED
    const authRes = await fetch(`${baseUrl}/api/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authorizedBy: "R. Chen", note: "QA lot verified" }),
    });
    const authorized = await authRes.json();
    assert.equal(authorized.evaluation.lotState, "AUTHORIZED");
    assert.equal(authorized.evaluation.canReleaseLot, true);

    // Post-approval edit revokes authorization automatically
    const editRes = await fetch(`${baseUrl}/api/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patch: { verificationSampleSize: 55 } }),
    });
    const edited = await editRes.json();
    assert.equal(edited.revoked, true);
    assert.equal(edited.evaluation.lotState, "READY_FOR_REVIEW");
    assert.equal(edited.evaluation.canReleaseLot, false);
    assert.equal(edited.ledgerVerification.valid, true);
    assert.equal(edited.ledger.length, 4);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("14. Preview Rovo/MCP endpoints & Closure Certificate match deterministic engine outputs", async () => {
  const { createPreviewServer } = await import("../scripts/local_preview_server.mjs");
  const server = createPreviewServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await fetch(`${baseUrl}/api/load-demo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: "UPDATED_SOP" }),
    });
    await fetch(`${baseUrl}/api/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authorizedBy: "R. Chen" }),
    });

    const gateRes = await fetch(`${baseUrl}/api/rovo/check-8d-release-gate`, { method: "POST", body: "{}" });
    const gate = await gateRes.json();
    assert.equal(gate.lotState, "AUTHORIZED");
    assert.equal(gate.readinessScore, 100);
    assert.equal(gate.ledgerIntegrity.valid, true);

    const traceRes = await fetch(`${baseUrl}/api/rovo/trace-station-repeat-defects`, { method: "POST", body: "{}" });
    const trace = await traceRes.json();
    assert.equal(trace.repeatTrace.repeatCount, 2);
    assert.equal(trace.repeatTrace.severity, "CRITICAL_REPEAT_ESCAPE");

    const holdRes = await fetch(`${baseUrl}/api/rovo/stage-containment-hold`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ containmentLotRange: "LOT-NEW-99", quarantinedQty: 60 }),
    });
    const held = await holdRes.json();
    assert.equal(held.ok, true);
    assert.equal(held.lotState, "READY_FOR_REVIEW");

    const certRes = await fetch(`${baseUrl}/api/closure-report`);
    const cert = await certRes.json();
    assert.equal(cert.ok, true);
    assert.ok(cert.closureMarkdown.includes("LineGuard 8D Closure Certificate"));
    assert.ok(cert.closureMarkdown.includes("LOT-NEW-99"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
