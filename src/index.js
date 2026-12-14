import { makeResolver } from "@forge/resolver";
import { asApp, asUser, route } from "@forge/api";
import { kvs } from "@forge/kvs";
import {
  analyzeStationRepeatDefects,
  appendLedgerEntry,
  buildLotBlastRadiusGraph,
  computeEvidenceSnapshotHash,
  createReleaseAuthorization,
  evaluateEightDReadiness,
  renderConfluence8DClosureReport,
  verifyLedgerChain,
} from "./core/eightDGateEngine.js";

function kvsRecordKey(issueKey) {
  return `8d:${issueKey}`;
}

function kvsLedgerKey(issueKey) {
  return `ledger:${issueKey}`;
}

function kvsDemoSopKey(issueKey) {
  return `demosop:${issueKey}`;
}

async function fetchConfluenceSopMetadata(sopPageId, issueKey = "", useAppAuth = false) {
  if (!sopPageId || !String(sopPageId).trim()) {
    return null;
  }
  const cleanId = String(sopPageId).trim();

  // Check synthetic local SOP override first if demo mode was loaded on a sandbox site without Confluence page
  if (issueKey) {
    const demoSop = await kvs.get(kvsDemoSopKey(issueKey));
    if (demoSop && demoSop.id === cleanId) {
      return demoSop;
    }
  }

  try {
    const client = useAppAuth ? asApp() : asUser();
    const res = await client.requestConfluence(
      route`/wiki/api/v2/pages/${cleanId}`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) {
      return { found: false, status: res.status };
    }
    const page = await res.json();
    return {
      found: true,
      id: page.id,
      title: page.title,
      version: page.version?.number ?? 1,
      lastUpdatedIso: page.version?.createdAt || null,
      webUrl: page._links?.webui || null,
    };
  } catch (err) {
    return { found: false, error: err?.message || "Confluence lookup error" };
  }
}

async function fetchStationHistory(stationId, partNumber, issueKey, useAppAuth = false) {
  if (!stationId && !partNumber) {
    return { historicalIssues: [], teamworkGraphLinked: false };
  }
  try {
    const client = useAppAuth ? asApp() : asUser();
    const terms = [];
    if (stationId) terms.push(`text ~ "${String(stationId).replace(/"/g, "")}"`);
    if (partNumber) terms.push(`text ~ "${String(partNumber).replace(/"/g, "")}"`);
    const jql = `(${terms.join(" OR ")}) ORDER BY created DESC`;

    const res = await client.requestJira(
      route`/rest/api/3/search/jql?jql=${jql}&maxResults=15&fields=summary,created,status`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) {
      return { historicalIssues: [], teamworkGraphLinked: false };
    }
    const data = await res.json();
    const issues = (data.issues || [])
      .filter((it) => it.key !== issueKey)
      .map((it) => ({
        issueKey: it.key,
        stationId: stationId || "",
        partNumber: partNumber || "",
        createdAtIso: it.fields?.created || new Date().toISOString(),
        status: it.fields?.status?.name || "Open",
      }));
    return { historicalIssues: issues, teamworkGraphLinked: true };
  } catch {
    return { historicalIssues: [], teamworkGraphLinked: false };
  }
}

async function loadIssueBundle(issueKey, useAppAuth = false) {
  const [recordRaw, ledgerRaw] = await Promise.all([
    kvs.get(kvsRecordKey(issueKey)),
    kvs.get(kvsLedgerKey(issueKey)),
  ]);
  const record = recordRaw || { issueKey };
  const ledger = Array.isArray(ledgerRaw) ? ledgerRaw : [];
  const sopInfo = await fetchConfluenceSopMetadata(record.sopPageId, issueKey, useAppAuth);
  const evaluation = evaluateEightDReadiness({ ...record, issueKey }, sopInfo);
  const ledgerVerification = verifyLedgerChain(ledger);
  const history = await fetchStationHistory(record.stationId, record.partNumber, issueKey, useAppAuth);
  const lotGraph = buildLotBlastRadiusGraph({
    issueKey,
    record,
    sopInfo,
    historicalIssues: history.historicalIssues,
  });

  return {
    issueKey,
    record: { ...record, issueKey },
    sopInfo,
    evaluation,
    ledger,
    ledgerVerification,
    repeatTrace: lotGraph.repeatTrace,
    lotGraph,
  };
}

// ---------------------------------------------------------------------------
// Forge UI Kit 2 Panel Resolvers
// ---------------------------------------------------------------------------

export const panelResolver = makeResolver({
  getLineGuardState: async ({ context }) => {
    const issueKey = context?.extension?.issue?.key || "DEMO-8D-1";
    return loadIssueBundle(issueKey, false);
  },

  loadDemoIncident: async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key || "MFG-104";
  const actor = context?.accountId || "demo-walkthrough";
  const stage = payload?.stage || "STALE_SOP";

  const d4Iso = "2026-12-10T08:00:00Z";
  const demoRecord = {
    issueKey,
    teamLead: "M. Alvarez",
    shiftCode: "Shift-B",
    partNumber: "APD-7740-Housing",
    stationId: "ST-14",
    defectDescription: "Seal bore runout exceeding 0.04mm tolerance on spindle pass",
    containmentLotRange: "LOT-20261209-B01..B18",
    containmentTagRef: "HOLD-TAG-2026-409",
    quarantinedQty: 48,
    sortedCleanQty: 112,
    containmentVerifiedAt: "2026-12-09T20:10:00Z",
    rootCauseSummary: "Collet drawbar spring fatigue caused 0.06mm concentricity drift under thermal load",
    rootCauseEvidenceRef: "CMM-LAB-8841",
    d4RootCauseVerifiedAt: d4Iso,
    permanentActionSummary: "Installed dual-sensor drawbar force interlock + 4,000-cycle preventive gauge check",
    changeOrderRef: "ECN-2026-119",
    verificationReportRef: "QA-LOT-RUN-50",
    verificationSampleSize: 50,
    verificationEscapes: 0,
    sopPageId: "SOP-402",
    releaseAuthorization: null,
  };

  const sopMeta =
    stage === "UPDATED_SOP"
      ? {
          found: true,
          id: "SOP-402",
          title: "Control Plan — Housing Bore Torque & Seal Seating (ST-14)",
          version: 5,
          lastUpdatedIso: "2026-12-10T10:15:00Z",
        }
      : {
          found: true,
          id: "SOP-402",
          title: "Control Plan — Housing Bore Torque & Seal Seating (ST-14)",
          version: 4,
          lastUpdatedIso: "2026-12-01T14:00:00Z",
        };

  await kvs.set(kvsRecordKey(issueKey), demoRecord);
  await kvs.set(kvsDemoSopKey(issueKey), sopMeta);

  const evaluation = evaluateEightDReadiness(demoRecord, sopMeta);
  const prevLedger = (await kvs.get(kvsLedgerKey(issueKey))) || [];
  const nextLedger = appendLedgerEntry(prevLedger, {
    actor,
    action: stage === "UPDATED_SOP" ? "DEMO_SOP_UPDATED_V5" : "DEMO_INCIDENT_LOADED",
    summary:
      stage === "UPDATED_SOP"
        ? "Control Plan SOP-402 updated to v5 post-D4 — ready for Quality Lead sign-off"
        : "Loaded sample ST-14 containment incident with stale SOP-402 v4",
    readinessScore: evaluation.score,
    lotState: evaluation.lotState,
    canReleaseLot: evaluation.canReleaseLot,
  });
    await kvs.set(kvsLedgerKey(issueKey), nextLedger);
    return loadIssueBundle(issueKey, false);
  },

  updateDisciplineData: async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key || "DEMO-8D-1";
  const actor = context?.accountId || "quality-engineer";
  const existing = (await kvs.get(kvsRecordKey(issueKey))) || {};
  const merged = {
    ...existing,
    ...payload.patch,
    issueKey,
    updatedAt: new Date().toISOString(),
  };

  const sopInfo = await fetchConfluenceSopMetadata(merged.sopPageId, issueKey, false);
  let revoked = false;
  if (existing.releaseAuthorization?.evidenceSnapshotHash) {
    const newHash = computeEvidenceSnapshotHash(merged, sopInfo);
    if (newHash !== existing.releaseAuthorization.evidenceSnapshotHash) {
      merged.releaseAuthorization = null;
      revoked = true;
    }
  }

  await kvs.set(kvsRecordKey(issueKey), merged);
  const evaluation = evaluateEightDReadiness(merged, sopInfo);

  const prevLedger = (await kvs.get(kvsLedgerKey(issueKey))) || [];
  const nextLedger = appendLedgerEntry(prevLedger, {
    actor,
    action: revoked ? "RELEASE_AUTHORIZATION_REVOKED" : payload.actionLabel || "DISCIPLINE_EVIDENCE_UPDATED",
    summary: revoked
      ? `Evidence edited after sign-off — prior release authorization cleared (${evaluation.lotState})`
      : payload.summary || `Updated 8D evidence (${Object.keys(payload.patch || {}).join(", ")})`,
    readinessScore: evaluation.score,
    lotState: evaluation.lotState,
    canReleaseLot: evaluation.canReleaseLot,
  });
    await kvs.set(kvsLedgerKey(issueKey), nextLedger);

    return loadIssueBundle(issueKey, false);
  },

  stageContainmentHold: async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key || "DEMO-8D-1";
  const actor = context?.accountId || "quality-engineer";
  const nowIso = new Date().toISOString();
  const existing = (await kvs.get(kvsRecordKey(issueKey))) || {};
  const merged = {
    ...existing,
    issueKey,
    containmentLotRange: payload?.containmentLotRange || existing.containmentLotRange || "LOT-HOLD-PENDING",
    containmentTagRef: payload?.containmentTagRef || existing.containmentTagRef || "HOLD-TAG-PENDING",
    quarantinedQty: Number(payload?.quarantinedQty ?? existing.quarantinedQty ?? 1),
    sortedCleanQty: Number(payload?.sortedCleanQty ?? existing.sortedCleanQty ?? 0),
    containmentVerifiedAt: nowIso,
    releaseAuthorization: null,
  };
  await kvs.set(kvsRecordKey(issueKey), merged);

  const sopInfo = await fetchConfluenceSopMetadata(merged.sopPageId, issueKey, false);
  const evaluation = evaluateEightDReadiness(merged, sopInfo);
  const prevLedger = (await kvs.get(kvsLedgerKey(issueKey))) || [];
  const nextLedger = appendLedgerEntry(prevLedger, {
    actor,
    action: "D3_CONTAINMENT_HOLD_STAGED",
    summary: `Tag ${merged.containmentTagRef} on ${merged.containmentLotRange} (${merged.quarantinedQty} quarantined)`,
    readinessScore: evaluation.score,
    lotState: evaluation.lotState,
    canReleaseLot: evaluation.canReleaseLot,
  });
    await kvs.set(kvsLedgerKey(issueKey), nextLedger);

    return loadIssueBundle(issueKey, false);
  },

  authorizeLotRelease: async ({ payload, context }) => {
    const issueKey = payload?.issueKey || context?.extension?.issue?.key || "DEMO-8D-1";
    const signer = String(payload?.authorizedBy || "").trim();
  const existing = (await kvs.get(kvsRecordKey(issueKey))) || { issueKey };
  const sopInfo = await fetchConfluenceSopMetadata(existing.sopPageId, issueKey, false);
  const preCheck = evaluateEightDReadiness(existing, sopInfo);

  if (preCheck.lotState === "BLOCKED") {
    return {
      ok: false,
      error: `Cannot authorize while lot is BLOCKED: ${preCheck.nextAction.why}`,
      ...(await loadIssueBundle(issueKey, false)),
    };
  }

  let authObj;
  try {
    authObj = createReleaseAuthorization({
      record: existing,
      sopInfo,
      authorizedBy: signer,
      note: payload?.note || "",
    });
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      ...(await loadIssueBundle(issueKey, false)),
    };
  }

  const merged = { ...existing, releaseAuthorization: authObj };
  await kvs.set(kvsRecordKey(issueKey), merged);
  const evaluation = evaluateEightDReadiness(merged, sopInfo);

  const prevLedger = (await kvs.get(kvsLedgerKey(issueKey))) || [];
  const nextLedger = appendLedgerEntry(prevLedger, {
    actor: authObj.authorizedBy,
    action: "LOT_RELEASE_AUTHORIZED",
    summary: `Quality Lead ${authObj.authorizedBy} authorized shipping (snapshot ${authObj.evidenceSnapshotHash.slice(0, 12)})`,
    readinessScore: evaluation.score,
    lotState: evaluation.lotState,
    canReleaseLot: evaluation.canReleaseLot,
  });
    await kvs.set(kvsLedgerKey(issueKey), nextLedger);

    return { ok: true, ...(await loadIssueBundle(issueKey, false)) };
  },

  publishClosureReport: async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key || "DEMO-8D-1";
  const actor = context?.accountId || "quality-engineer";
  const bundle = await loadIssueBundle(issueKey, false);

  if (bundle.evaluation.lotState !== "AUTHORIZED" || !bundle.evaluation.canReleaseLot) {
    return {
      ok: false,
      error: `Cannot compile final Closure Certificate in state ${bundle.evaluation.lotState}: ${bundle.evaluation.nextAction.why}`,
      ...bundle,
    };
  }

  const markdown = renderConfluence8DClosureReport(bundle);
  const nextLedger = appendLedgerEntry(bundle.ledger, {
    actor,
    action: "CLOSURE_CERTIFICATE_COMPILED",
    summary: `Compiled 8D certificate (${bundle.evaluation.lotState}, SOP v${bundle.sopInfo?.version ?? "?"})`,
    readinessScore: bundle.evaluation.score,
    lotState: bundle.evaluation.lotState,
    canReleaseLot: true,
  });
  await kvs.set(kvsLedgerKey(issueKey), nextLedger);

    return {
      ok: true,
      closureMarkdown: markdown,
      ...(await loadIssueBundle(issueKey, false)),
    };
  },

  resetDemoIncident: async ({ payload, context }) => {
    const issueKey = payload?.issueKey || context?.extension?.issue?.key || "DEMO-8D-1";
    await Promise.all([
      kvs.delete(kvsRecordKey(issueKey)),
      kvs.delete(kvsLedgerKey(issueKey)),
      kvs.delete(kvsDemoSopKey(issueKey)),
    ]);
    return {
      ok: true,
      ...(await loadIssueBundle(issueKey, false)),
    };
  },
});

// ---------------------------------------------------------------------------
// Jira Workflow Transition Hard Gate (jira:workflowValidator)
// ---------------------------------------------------------------------------

export async function lotReleaseValidator({ issue }) {
  const issueKey = issue?.key;
  if (!issueKey) {
    return { result: false, errorMessage: "LineGuard Gate Blocked: missing Jira issue key context." };
  }
  const bundle = await loadIssueBundle(issueKey, true);
  const ev = bundle.evaluation;
  if (ev.lotState === "AUTHORIZED" && ev.canReleaseLot) {
    return { result: true };
  }
  if (ev.lotState === "READY_FOR_REVIEW") {
    return {
      result: false,
      errorMessage:
        "All evidence is complete (100/100), but a Quality Lead must click Authorize Lot Release in the LineGuard panel before shipping.",
    };
  }
  return {
    result: false,
    errorMessage: `LineGuard BLOCKED (${ev.score}/100): ${ev.nextAction.why} — Fix: ${ev.nextAction.whereToFix}`,
  };
}

// ---------------------------------------------------------------------------
// Rovo Agent Actions & Model Context Protocol (rovo:mcp) Tool Handlers
// ---------------------------------------------------------------------------

export async function check8dReleaseGate(payload) {
  const issueKey = payload?.issueKey;
  if (!issueKey) {
    return { ok: false, error: "issueKey is required" };
  }
  const bundle = await loadIssueBundle(issueKey, false);
  return {
    issueKey,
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

export async function traceStationRepeatDefects(payload) {
  const issueKey = payload?.issueKey || "ADHOC";
  const record = payload?.issueKey ? (await kvs.get(kvsRecordKey(payload.issueKey))) || {} : {};
  const stationId = payload?.stationId || record.stationId;
  const partNumber = payload?.partNumber || record.partNumber;
  const history = await fetchStationHistory(stationId, partNumber, issueKey, false);
  return buildLotBlastRadiusGraph({
    issueKey,
    record: { ...record, stationId, partNumber },
    sopInfo: null,
    historicalIssues: history.historicalIssues,
  });
}

export async function stageContainmentHoldAction(payload, context) {
  const issueKey = payload?.issueKey;
  if (!issueKey) {
    return { ok: false, error: "issueKey is required" };
  }
  const existing = (await kvs.get(kvsRecordKey(issueKey))) || {};
  const merged = {
    ...existing,
    issueKey,
    containmentLotRange: payload.containmentLotRange || existing.containmentLotRange || "HOLD-STAGED",
    containmentTagRef: payload.containmentTagRef || existing.containmentTagRef || "HOLD-TAG-ROVO",
    quarantinedQty: Number(payload.quarantinedQty ?? existing.quarantinedQty ?? 1),
    sortedCleanQty: Number(payload.sortedCleanQty ?? existing.sortedCleanQty ?? 0),
    containmentVerifiedAt: new Date().toISOString(),
    releaseAuthorization: null,
  };
  await kvs.set(kvsRecordKey(issueKey), merged);
  const sopInfo = await fetchConfluenceSopMetadata(merged.sopPageId, issueKey, false);
  const evaluation = evaluateEightDReadiness(merged, sopInfo);
  const prevLedger = (await kvs.get(kvsLedgerKey(issueKey))) || [];
  const nextLedger = appendLedgerEntry(prevLedger, {
    actor: context?.accountId || "rovo-lineguard-agent",
    action: "ROVO_CONTAINMENT_HOLD_STAGED",
    summary: `Tag ${merged.containmentTagRef} held on ${merged.containmentLotRange} (${merged.quarantinedQty} quarantined)`,
    readinessScore: evaluation.score,
    lotState: evaluation.lotState,
    canReleaseLot: evaluation.canReleaseLot,
  });
  await kvs.set(kvsLedgerKey(issueKey), nextLedger);
  return {
    ok: true,
    issueKey,
    lotState: evaluation.lotState,
    readinessScore: evaluation.score,
    nextAction: evaluation.nextAction,
    detailedBlockers: evaluation.detailedBlockers,
  };
}

export async function draft8dClosureReport(payload) {
  const issueKey = payload?.issueKey;
  if (!issueKey) {
    return { ok: false, error: "issueKey is required" };
  }
  const bundle = await loadIssueBundle(issueKey, false);
  return {
    issueKey,
    lotState: bundle.evaluation.lotState,
    canReleaseLot: bundle.evaluation.canReleaseLot,
    readinessScore: bundle.evaluation.score,
    closureMarkdown: renderConfluence8DClosureReport(bundle),
  };
}
