import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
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
const DEMO_PLANT = JSON.parse(
  readFileSync(join(PROJECT_ROOT, "scripts", "synthetic_demo_plant.json"), "utf8")
);
const PREVIEW_HTML = readFileSync(
  join(PROJECT_ROOT, "scripts", "preview_ui.html"),
  "utf8"
);

function buildInitialState() {
  return {
    issueKey: "MFG-104",
    record: { issueKey: "MFG-104" },
    sopInfo: null,
    ledger: [],
  };
}

function createBundle(state) {
  const evaluation = evaluateEightDReadiness(state.record, state.sopInfo);
  const ledgerVerification = verifyLedgerChain(state.ledger);
  const lotGraph = buildLotBlastRadiusGraph({
    issueKey: state.issueKey,
    record: state.record,
    sopInfo: state.sopInfo,
    historicalIssues: DEMO_PLANT.historicalIssues,
  });

  return {
    plantName: DEMO_PLANT.plantName,
    disclaimer: DEMO_PLANT.disclaimer,
    issueKey: state.issueKey,
    record: { ...state.record, issueKey: state.issueKey },
    sopInfo: state.sopInfo,
    evaluation,
    ledger: state.ledger,
    ledgerVerification,
    repeatTrace: lotGraph.repeatTrace,
    lotGraph,
  };
}

function recordLedgerStep(state, actor, action, summary, evaluation) {
  state.ledger = appendLedgerEntry(state.ledger, {
    actor,
    action,
    summary,
    readinessScore: evaluation.score,
    lotState: evaluation.lotState,
    canReleaseLot: evaluation.canReleaseLot,
  });
}

function applyEvidenceMutation(state, patch, actor, actionLabel, summaryText) {
  const prevAuth = state.record.releaseAuthorization;
  const merged = {
    ...state.record,
    ...patch,
    issueKey: state.issueKey,
    updatedAt: new Date().toISOString(),
  };

  let revoked = false;
  if (prevAuth?.evidenceSnapshotHash) {
    const newHash = computeEvidenceSnapshotHash(merged, state.sopInfo);
    if (newHash !== prevAuth.evidenceSnapshotHash) {
      merged.releaseAuthorization = null;
      revoked = true;
    }
  }

  state.record = merged;
  const evaluation = evaluateEightDReadiness(state.record, state.sopInfo);
  recordLedgerStep(
    state,
    actor,
    revoked ? "RELEASE_AUTHORIZATION_REVOKED" : actionLabel,
    revoked
      ? `Evidence or SOP changed after sign-off — prior release authorization cleared (${evaluation.lotState})`
      : summaryText,
    evaluation
  );
  return { revoked, bundle: createBundle(state) };
}

function makeSopVersion(versionNumber) {
  const base = DEMO_PLANT.confluencesops["SOP-402"].stale;
  if (Number(versionNumber) === 4) {
    return { ...base };
  }
  if (Number(versionNumber) === 5) {
    return { ...DEMO_PLANT.confluencesops["SOP-402"].updatedPostD4 };
  }
  return {
    ...DEMO_PLANT.confluencesops["SOP-402"].updatedPostD4,
    version: Number(versionNumber),
    lastUpdatedIso: new Date(Date.now() + 60_000).toISOString(),
  };
}

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        rejectBody(new Error("Request payload too large"));
      }
    });
    req.on("end", () => {
      if (!raw.trim()) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(raw));
      } catch {
        rejectBody(new Error("Invalid JSON body"));
      }
    });
    req.on("error", rejectBody);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function handleRovoTool(toolName, payload, state) {
  const bundle = createBundle(state);
  if (toolName === "check-8d-release-gate") {
    return {
      tool: toolName,
      issueKey: bundle.issueKey,
      lotState: bundle.evaluation.lotState,
      readinessScore: bundle.evaluation.score,
      evidenceComplete: bundle.evaluation.evidenceComplete,
      canReleaseLot: bundle.evaluation.canReleaseLot,
      sopDriftDetected: bundle.evaluation.sopDriftDetected,
      nextAction: bundle.evaluation.nextAction,
      detailedBlockers: bundle.evaluation.detailedBlockers,
      ledgerIntegrity: bundle.ledgerVerification,
    };
  }
  if (toolName === "trace-station-repeat-defects") {
    return {
      tool: toolName,
      ...bundle.lotGraph,
    };
  }
  if (toolName === "stage-containment-hold") {
    const lotRange = payload?.containmentLotRange || state.record.containmentLotRange || "LOT-HOLD-STAGED";
    const qty = Number(payload?.quarantinedQty ?? state.record.quarantinedQty ?? 24);
    const { bundle: updated } = applyEvidenceMutation(
      state,
      {
        containmentLotRange: lotRange,
        containmentTagRef: payload?.containmentTagRef || state.record.containmentTagRef || "HOLD-TAG-ROVO",
        quarantinedQty: qty,
        containmentVerifiedAt: new Date().toISOString(),
      },
      "rovo-lineguard-agent",
      "ROVO_CONTAINMENT_HOLD_STAGED",
      `Rovo staged D3 containment hold on ${lotRange} (${qty} quarantined)`
    );
    return {
      tool: toolName,
      ok: true,
      issueKey: updated.issueKey,
      lotState: updated.evaluation.lotState,
      readinessScore: updated.evaluation.score,
      nextAction: updated.evaluation.nextAction,
      bundle: updated,
    };
  }
  if (toolName === "draft-8d-closure-report") {
    return {
      tool: toolName,
      issueKey: bundle.issueKey,
      lotState: bundle.evaluation.lotState,
      canReleaseLot: bundle.evaluation.canReleaseLot,
      readinessScore: bundle.evaluation.score,
      closureMarkdown: renderConfluence8DClosureReport(bundle),
    };
  }
  return null;
}

/**
 * Creates a standalone HTTP server wrapping the exact production LineGuard 8D engine.
 * Exported cleanly so automated tests can bind to port 0 and tear down reliably.
 */
export function createPreviewServer() {
  let state = buildInitialState();

  return createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const method = (req.method || "GET").toUpperCase();

    try {
      if (method === "GET" && url.pathname === "/") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(PREVIEW_HTML);
        return;
      }

      if (method === "GET" && url.pathname === "/api/state") {
        sendJson(res, 200, createBundle(state));
        return;
      }

      if (method === "POST" && url.pathname === "/api/reset") {
        state = buildInitialState();
        sendJson(res, 200, { ok: true, ...createBundle(state) });
        return;
      }

      if (method === "POST" && url.pathname === "/api/load-demo") {
        const body = await readJsonBody(req);
        const sopStage = body?.stage === "UPDATED_SOP" ? "updatedPostD4" : "stale";
        state = {
          issueKey: "MFG-104",
          record: { ...DEMO_PLANT.activeTicketReady, releaseAuthorization: null },
          sopInfo: { ...DEMO_PLANT.confluencesops["SOP-402"][sopStage] },
          ledger: state.ledger,
        };
        const ev = evaluateEightDReadiness(state.record, state.sopInfo);
        recordLedgerStep(
          state,
          "demo-walkthrough",
          sopStage === "updatedPostD4" ? "DEMO_SOP_UPDATED_V5" : "DEMO_INCIDENT_LOADED",
          sopStage === "updatedPostD4"
            ? "Loaded MFG-104 with SOP-402 v5 — ready for Quality Lead sign-off"
            : "Loaded sample ST-14 incident MFG-104 with stale SOP-402 v4",
          ev
        );
        sendJson(res, 200, { ok: true, ...createBundle(state) });
        return;
      }

      if (method === "POST" && url.pathname === "/api/sop-version") {
        const body = await readJsonBody(req);
        const ver = Number(body?.version ?? 5);
        state.sopInfo = makeSopVersion(ver);
        if (!state.record.sopPageId) {
          state.record.sopPageId = "SOP-402";
        }
        const { revoked, bundle } = applyEvidenceMutation(
          state,
          { sopPageId: state.record.sopPageId },
          "confluence-tracepoint",
          `SOP_VERSION_V${ver}`,
          `Confluence SOP-402 set to v${ver} (${state.sopInfo.lastUpdatedIso})`
        );
        sendJson(res, 200, { ok: true, revoked, ...bundle });
        return;
      }

      if (method === "POST" && url.pathname === "/api/update") {
        const body = await readJsonBody(req);
        const patch = body?.patch || body || {};
        const { revoked, bundle } = applyEvidenceMutation(
          state,
          patch,
          "quality-engineer",
          "DISCIPLINE_EVIDENCE_UPDATED",
          `Updated 8D evidence (${Object.keys(patch).join(", ")})`
        );
        sendJson(res, 200, { ok: true, revoked, ...bundle });
        return;
      }

      if (method === "POST" && url.pathname === "/api/authorize") {
        const body = await readJsonBody(req);
        const pre = evaluateEightDReadiness(state.record, state.sopInfo);
        if (pre.lotState === "BLOCKED") {
          sendJson(res, 409, {
            ok: false,
            error: `Cannot authorize while BLOCKED: ${pre.nextAction.why}`,
            ...createBundle(state),
          });
          return;
        }
        const auth = createReleaseAuthorization({
          record: state.record,
          sopInfo: state.sopInfo,
          authorizedBy: body?.authorizedBy || "",
          note: body?.note || "",
        });
        state.record = { ...state.record, releaseAuthorization: auth };
        const ev = evaluateEightDReadiness(state.record, state.sopInfo);
        recordLedgerStep(
          state,
          auth.authorizedBy,
          "LOT_RELEASE_AUTHORIZED",
          `Quality Lead ${auth.authorizedBy} authorized shipping (snapshot ${auth.evidenceSnapshotHash.slice(0, 12)})`,
          ev
        );
        sendJson(res, 200, { ok: true, ...createBundle(state) });
        return;
      }

      if (method === "POST" && url.pathname.startsWith("/api/rovo/")) {
        const toolName = url.pathname.slice("/api/rovo/".length);
        const body = await readJsonBody(req);
        const result = handleRovoTool(toolName, body, state);
        if (!result) {
          sendJson(res, 404, { ok: false, error: `Unknown Rovo/MCP tool: ${toolName}` });
          return;
        }
        sendJson(res, 200, result);
        return;
      }

      if (method === "GET" && url.pathname === "/api/closure-report") {
        const bundle = createBundle(state);
        sendJson(res, 200, {
          ok: true,
          lotState: bundle.evaluation.lotState,
          closureMarkdown: renderConfluence8DClosureReport(bundle),
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err?.message || "Bad request" });
    }
  });
}

const isCliEntry = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCliEntry) {
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || "127.0.0.1";
  const server = createPreviewServer();
  server.listen(port, host, () => {
    console.log(`LineGuard local walkthrough ready at http://${host}:${port}`);
  });
}
