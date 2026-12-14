import { createHash } from "node:crypto";

/**
 * Deterministic 8D Manufacturing Quality & Lot-Release Engine (Milestone 2).
 * Implements:
 *  - Three unmistakable lot states: BLOCKED -> READY_FOR_REVIEW -> AUTHORIZED
 *  - Evidence reference requirements (hold tags, lab reports, ECNs, test runs, SOP links)
 *  - Plain shop-floor blocker messages (what is missing, why it matters, where to fix it)
 *  - Tracepoint Confluence Work Instruction / Control Plan drift gate (SOP > D4)
 *  - Cryptographic release authorization bound to exact evidence snapshot hash
 *  - Tamper-evident SHA-256 append-only ledger & deterministic lot blast-radius graph
 */

const DISCIPLINE_WEIGHTS = {
  D1: 10,
  D2: 10,
  D3: 20,
  D4: 20,
  D5: 10,
  D6: 15,
  D7: 15,
};

function hasText(val, minLen = 1) {
  return typeof val === "string" && val.trim().length >= minLen;
}

function parseIsoMs(val) {
  if (!hasText(val)) return NaN;
  return Date.parse(val);
}

/**
 * Computes a deterministic SHA-256 fingerprint of all D1-D7 evidence plus the linked
 * Confluence SOP version & revision timestamp. Any post-approval edit or SOP change
 * immediately alters this hash and revokes prior authorization.
 */
export function computeEvidenceSnapshotHash(record = {}, sopInfo = null) {
  const canonical = JSON.stringify({
    teamLead: String(record.teamLead || "").trim(),
    shiftCode: String(record.shiftCode || "").trim(),
    partNumber: String(record.partNumber || "").trim(),
    stationId: String(record.stationId || "").trim(),
    defectDescription: String(record.defectDescription || "").trim(),
    containmentLotRange: String(record.containmentLotRange || "").trim(),
    containmentTagRef: String(record.containmentTagRef || "").trim(),
    quarantinedQty: Number(record.quarantinedQty || 0),
    sortedCleanQty: Number(record.sortedCleanQty || 0),
    containmentVerifiedAt: String(record.containmentVerifiedAt || "").trim(),
    rootCauseSummary: String(record.rootCauseSummary || "").trim(),
    rootCauseEvidenceRef: String(record.rootCauseEvidenceRef || "").trim(),
    d4RootCauseVerifiedAt: String(record.d4RootCauseVerifiedAt || "").trim(),
    permanentActionSummary: String(record.permanentActionSummary || "").trim(),
    changeOrderRef: String(record.changeOrderRef || "").trim(),
    verificationReportRef: String(record.verificationReportRef || "").trim(),
    verificationSampleSize: Number(record.verificationSampleSize || 0),
    verificationEscapes: Number(record.verificationEscapes ?? 0),
    sopPageId: String(record.sopPageId || "").trim(),
    sopVersion: sopInfo?.found ? Number(sopInfo.version ?? 0) : null,
    sopLastUpdatedIso: sopInfo?.found ? String(sopInfo.lastUpdatedIso || "").trim() : null,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Creates a cryptographically snapshot-bound human Quality Lead authorization record.
 */
export function createReleaseAuthorization({
  record,
  sopInfo,
  authorizedBy,
  note = "",
  nowIso = new Date().toISOString(),
}) {
  if (!hasText(authorizedBy, 2)) {
    throw new Error("Quality Lead signer name (authorizedBy) is required to authorize lot release.");
  }
  return {
    authorizedBy: authorizedBy.trim(),
    authorizedAtIso: nowIso,
    note: String(note || "").trim(),
    evidenceSnapshotHash: computeEvidenceSnapshotHash(record, sopInfo),
  };
}

/**
 * Evaluates an 8D record + linked Confluence SOP + Quality Lead sign-off under strict
 * upstream DAG dependencies and the 3-state release machine:
 *   BLOCKED -> READY_FOR_REVIEW -> AUTHORIZED
 */
export function evaluateEightDReadiness(record = {}, sopInfo = null, nowIso = new Date().toISOString()) {
  const detailedBlockers = [];
  const warnings = [];
  let sopDriftDetected = false;

  const pushBlocker = ({ code, step, whatIsMissing, whyItMatters, whereToFix }) => {
    detailedBlockers.push({ code, step, whatIsMissing, whyItMatters, whereToFix });
  };

  // D1: Team & Shift Owner
  const d1Ok = hasText(record.teamLead, 2) && hasText(record.shiftCode, 1);
  const d1 = {
    code: "D1",
    label: "Team Owner & Shift",
    weight: DISCIPLINE_WEIGHTS.D1,
    satisfied: d1Ok,
    upstreamBlocked: false,
    score: d1Ok ? DISCIPLINE_WEIGHTS.D1 : 0,
    evidenceRef: d1Ok ? `${record.teamLead} (${record.shiftCode})` : "None",
    reason: d1Ok
      ? `Owned by ${record.teamLead} on ${record.shiftCode}`
      : "Enter Quality Team Lead and Shift Code",
  };
  if (!d1.satisfied) {
    pushBlocker({
      code: "D1_INCOMPLETE",
      step: "Step 1 — Team Owner",
      whatIsMissing: "Team Lead name and Shift Code are missing.",
      whyItMatters: "Every active hold needs a named shift owner responsible for lot containment.",
      whereToFix: "Fill in 'Team Lead' and 'Shift Code' in the Evidence & References form below.",
    });
  }

  // D2: Part, Station & Problem Definition
  const d2Ok = hasText(record.partNumber, 2) && hasText(record.stationId, 2) && hasText(record.defectDescription, 8);
  const d2 = {
    code: "D2",
    label: "Part, Station & Defect",
    weight: DISCIPLINE_WEIGHTS.D2,
    satisfied: d2Ok,
    upstreamBlocked: false,
    score: d2Ok ? DISCIPLINE_WEIGHTS.D2 : 0,
    evidenceRef: d2Ok ? `${record.partNumber} @ ${record.stationId}` : "None",
    reason: d2Ok
      ? `${record.partNumber} at ${record.stationId}`
      : "Enter Part Number, Work Station, and plain defect description",
  };
  if (!d2.satisfied) {
    pushBlocker({
      code: "D2_INCOMPLETE",
      step: "Step 2 — Affected Part & Station",
      whatIsMissing: "Part Number, Work Station, or Defect Description is missing.",
      whyItMatters: "LineGuard cannot isolate repeat escapes or quarantine lots without the exact part and station.",
      whereToFix: "Fill in 'Part Number', 'Work Station', and 'Defect Description' below.",
    });
  }

  // D3: Containment Hold (requires D2 + physical hold tag reference)
  const d3UpstreamOk = d2.satisfied;
  const d3FieldsOk =
    hasText(record.containmentLotRange, 2) &&
    hasText(record.containmentTagRef, 3) &&
    Number(record.quarantinedQty) > 0 &&
    Number.isFinite(Number(record.sortedCleanQty)) &&
    Number(record.sortedCleanQty) >= 0 &&
    Number.isFinite(parseIsoMs(record.containmentVerifiedAt));
  const d3Satisfied = d3UpstreamOk && d3FieldsOk;
  const d3 = {
    code: "D3",
    label: "Lot Containment Hold",
    weight: DISCIPLINE_WEIGHTS.D3,
    satisfied: d3Satisfied,
    upstreamBlocked: !d3UpstreamOk,
    score: d3Satisfied ? DISCIPLINE_WEIGHTS.D3 : 0,
    evidenceRef: d3FieldsOk ? `${record.containmentTagRef} (${record.containmentLotRange})` : "None",
    reason: !d3UpstreamOk
      ? "Waiting on Step 2 (Part & Station)"
      : d3FieldsOk
        ? `Hold Tag ${record.containmentTagRef}: ${record.quarantinedQty} quarantined in ${record.containmentLotRange}`
        : "Needs Lot Range, Physical Hold Tag Number, Quarantined Count > 0, and Verification Time",
  };
  if (!d3.satisfied) {
    pushBlocker({
      code: "D3_CONTAINMENT_REQUIRED",
      step: "Step 3 — Lot Containment Hold",
      whatIsMissing: !d3UpstreamOk
        ? "Blocked until Step 2 (Part & Station) is completed."
        : "Missing Lot Range, Physical Hold Tag Number, Quarantined Qty (> 0), or containment timestamp.",
      whyItMatters: "Suspect parts must be physically quarantined and tagged before investigating or releasing stock.",
      whereToFix: "Click 'Stage Hold Tag' or fill in Hold Tag Number, Lot Range, and Quarantined Qty below.",
    });
  }

  // D4: Verified Root Cause (requires D3 + measurement/lab reference)
  const d4UpstreamOk = d3.satisfied;
  const d4Ms = parseIsoMs(record.d4RootCauseVerifiedAt);
  const d4FieldsOk =
    hasText(record.rootCauseSummary, 12) &&
    hasText(record.rootCauseEvidenceRef, 3) &&
    Number.isFinite(d4Ms);
  const d4Satisfied = d4UpstreamOk && d4FieldsOk;
  const d4 = {
    code: "D4",
    label: "Verified Root Cause",
    weight: DISCIPLINE_WEIGHTS.D4,
    satisfied: d4Satisfied,
    upstreamBlocked: !d4UpstreamOk,
    score: d4Satisfied ? DISCIPLINE_WEIGHTS.D4 : 0,
    evidenceRef: d4FieldsOk ? record.rootCauseEvidenceRef : "None",
    reason: !d4UpstreamOk
      ? "Waiting on Step 3 (Lot Containment)"
      : d4FieldsOk
        ? `Lab/Test Ref ${record.rootCauseEvidenceRef} verified ${record.d4RootCauseVerifiedAt}`
        : "Needs Root Cause explanation (>=12 chars), Lab/Measurement Report ID, and verification time",
  };
  if (!d4.satisfied) {
    pushBlocker({
      code: "D4_ROOT_CAUSE_REQUIRED",
      step: "Step 4 — Verified Root Cause",
      whatIsMissing: !d4UpstreamOk
        ? "Blocked until Step 3 (Lot Containment Hold) is verified."
        : "Missing verified Root Cause summary (>=12 chars), Lab/Measurement Report ID, or timestamp.",
      whyItMatters: "Shipping without proving what broke on the line causes repeat failures on the next shift.",
      whereToFix: "Enter 'Root Cause Summary' and 'Lab / Measurement Report ID' below and save.",
    });
  }

  // D5: Permanent Fix (requires D4 + Engineering Change / ECN reference)
  const d5UpstreamOk = d4.satisfied;
  const d5FieldsOk = hasText(record.permanentActionSummary, 12) && hasText(record.changeOrderRef, 3);
  const d5Satisfied = d5UpstreamOk && d5FieldsOk;
  const d5 = {
    code: "D5",
    label: "Permanent Fix (ECN)",
    weight: DISCIPLINE_WEIGHTS.D5,
    satisfied: d5Satisfied,
    upstreamBlocked: !d5UpstreamOk,
    score: d5Satisfied ? DISCIPLINE_WEIGHTS.D5 : 0,
    evidenceRef: d5FieldsOk ? record.changeOrderRef : "None",
    reason: !d5UpstreamOk
      ? "Waiting on Step 4 (Verified Root Cause)"
      : d5FieldsOk
        ? `Change Ref ${record.changeOrderRef} documented`
        : "Needs Permanent Fix summary (>=12 chars) and Engineering Change Number (ECN/Work Order)",
  };
  if (!d5.satisfied) {
    pushBlocker({
      code: "D5_PCA_REQUIRED",
      step: "Step 5 — Permanent Fix",
      whatIsMissing: !d5UpstreamOk
        ? "Blocked until Step 4 (Root Cause) is verified."
        : "Missing Permanent Fix description or Engineering Change Number (ECN / Work Order).",
      whyItMatters: "Temporary sorting stops escapes today, but a traceable station fix prevents tomorrow's scrap.",
      whereToFix: "Enter 'Permanent Fix Description' and 'Engineering Change Number (ECN)' below.",
    });
  }

  // D6: Clean Run Verification (requires D5 + Inspection Report ID, >=30 samples, 0 escapes)
  const d6UpstreamOk = d5.satisfied;
  const sampleSz = Number(record.verificationSampleSize);
  const escapes = Number(record.verificationEscapes);
  const d6FieldsOk =
    hasText(record.verificationReportRef, 3) &&
    Number.isFinite(sampleSz) &&
    sampleSz >= 30 &&
    Number.isFinite(escapes) &&
    escapes === 0;
  const d6Satisfied = d6UpstreamOk && d6FieldsOk;
  const d6 = {
    code: "D6",
    label: "Clean Run Check (>=30)",
    weight: DISCIPLINE_WEIGHTS.D6,
    satisfied: d6Satisfied,
    upstreamBlocked: !d6UpstreamOk,
    score: d6Satisfied ? DISCIPLINE_WEIGHTS.D6 : 0,
    evidenceRef: d6FieldsOk ? `${record.verificationReportRef} (n=${sampleSz})` : "None",
    reason: !d6UpstreamOk
      ? "Waiting on Step 5 (Permanent Fix)"
      : d6FieldsOk
        ? `Report ${record.verificationReportRef}: ${sampleSz} clean units, 0 escapes`
        : "Needs Inspection Run Report ID, sample size >= 30, and 0 escapes",
  };
  if (!d6.satisfied) {
    pushBlocker({
      code: "D6_VERIFICATION_REQUIRED",
      step: "Step 6 — Clean Run Check",
      whatIsMissing: !d6UpstreamOk
        ? "Blocked until Step 5 (Permanent Fix) is documented."
        : "Requires Inspection Run Report ID, >= 30 inspected clean units, and 0 repeat defects.",
      whyItMatters: "We verify the fix on at least 30 real production parts before risking customer shipments.",
      whereToFix: "Enter 'Inspection Run Report ID' and set Clean Sample Size >= 30 (with 0 escapes) below.",
    });
  }

  // D7: Work Instruction / Control Plan Sync (requires D4 AND Confluence SOP updated > D4 timestamp)
  const d7UpstreamOk = d4.satisfied;
  const hasSopLink = hasText(record.sopPageId, 1);
  const sopUpdatedMs = parseIsoMs(sopInfo?.lastUpdatedIso);
  let d7Satisfied = false;
  let d7Reason = "";

  if (!d7UpstreamOk) {
    d7Reason = "Waiting on Step 4 (Verified Root Cause)";
  } else if (!hasSopLink) {
    d7Reason = "Link the Confluence Work Instruction / Control Plan Page ID";
  } else if (!sopInfo?.found) {
    d7Reason = `Linked Confluence Work Instruction '${record.sopPageId}' could not be found`;
  } else if (!Number.isFinite(sopUpdatedMs)) {
    d7Reason = `Confluence page '${record.sopPageId}' is missing a valid update timestamp`;
  } else if (sopUpdatedMs <= d4Ms) {
    sopDriftDetected = true;
    d7Reason = `Work Instruction '${sopInfo.title || record.sopPageId}' (v${sopInfo.version ?? "?"}, ${sopInfo.lastUpdatedIso}) has NOT been updated since Root Cause was verified (${record.d4RootCauseVerifiedAt})`;
  } else {
    d7Satisfied = true;
    d7Reason = `Work Instruction '${sopInfo.title || record.sopPageId}' updated to v${sopInfo.version ?? "?"} after D4 root cause`;
  }

  const d7 = {
    code: "D7",
    label: "Work Instruction Sync",
    weight: DISCIPLINE_WEIGHTS.D7,
    satisfied: d7Satisfied,
    upstreamBlocked: !d7UpstreamOk,
    score: d7Satisfied ? DISCIPLINE_WEIGHTS.D7 : 0,
    evidenceRef: d7Satisfied ? `${record.sopPageId} v${sopInfo?.version ?? "?"}` : hasSopLink ? record.sopPageId : "None",
    reason: d7Reason,
  };
  if (!d7.satisfied) {
    if (sopDriftDetected) {
      pushBlocker({
        code: "SOP_DRIFT_BLOCKED",
        step: "Step 7 — Update Confluence Work Instruction",
        whatIsMissing: d7.reason,
        whyItMatters: "Shop-floor operators follow the Confluence Control Plan. Leaving it stale causes the next shift to repeat the old mistake.",
        whereToFix: "Open the linked Confluence Work Instruction page, save a new revision addressing the root cause, then refresh LineGuard (or click 'Simulate SOP Update' in demo mode).",
      });
      warnings.push(d7.reason);
    } else {
      pushBlocker({
        code: "D7_SOP_SYNC_REQUIRED",
        step: "Step 7 — Link Confluence Work Instruction",
        whatIsMissing: d7.reason,
        whyItMatters: "Permanent prevention requires tying the fix to the live operator Work Instruction in Confluence.",
        whereToFix: "Enter a valid Confluence Work Instruction Page ID below.",
      });
    }
  }

  const disciplines = [d1, d2, d3, d4, d5, d6, d7];
  const score = disciplines.reduce((acc, item) => acc + item.score, 0);
  const evidenceComplete = score === 100 && detailedBlockers.length === 0 && !sopDriftDetected;
  const currentEvidenceHash = computeEvidenceSnapshotHash(record, sopInfo);

  // Explicit 3-State Release Machine: BLOCKED -> READY_FOR_REVIEW -> AUTHORIZED
  const auth = record.releaseAuthorization || null;
  let authorizationRevoked = false;
  let lotState = "BLOCKED";

  if (!evidenceComplete) {
    if (auth && hasText(auth.authorizedBy, 2)) {
      authorizationRevoked = true;
      warnings.push("Prior Quality Lead authorization was invalidated because required 8D evidence is missing or drifted.");
    }
    lotState = "BLOCKED";
  } else if (!auth || !hasText(auth.authorizedBy, 2) || !Number.isFinite(parseIsoMs(auth.authorizedAtIso))) {
    lotState = "READY_FOR_REVIEW";
  } else if (auth.evidenceSnapshotHash !== currentEvidenceHash) {
    authorizationRevoked = true;
    warnings.push("Evidence or Work Instruction changed after sign-off — fresh Quality Lead review is required.");
    lotState = "READY_FOR_REVIEW";
  } else {
    lotState = "AUTHORIZED";
  }

  const canReleaseLot = lotState === "AUTHORIZED";

  let nextAction;
  if (lotState === "BLOCKED") {
    const first = detailedBlockers[0];
    nextAction = {
      state: "BLOCKED",
      title: `Action Needed (${first.step})`,
      why: first.whatIsMissing,
      whereToFix: first.whereToFix,
      actionType: "FIX_EVIDENCE",
    };
  } else if (lotState === "READY_FOR_REVIEW") {
    nextAction = {
      state: "READY_FOR_REVIEW",
      title: "Ready for Quality Lead Sign-Off",
      why: "All 7 quality checks passed (100/100), but evidence completion is NOT final shipping approval.",
      whereToFix: "Have the Quality Lead review the evidence below and click 'Authorize Lot Release'.",
      actionType: "AUTHORIZE_RELEASE",
    };
  } else {
    nextAction = {
      state: "AUTHORIZED",
      title: "Lot Authorized to Ship",
      why: `Signed off by ${auth.authorizedBy} at ${auth.authorizedAtIso} against verified snapshot ${currentEvidenceHash.slice(0, 12)}.`,
      whereToFix: "You can now transition this Jira issue to Closed / Released or compile the Closure Certificate.",
      actionType: "CLOSE_TICKET",
    };
  }

  return {
    lotState,
    score,
    evidenceComplete,
    canReleaseLot,
    sopDriftDetected,
    authorizationRevoked,
    currentEvidenceHash,
    releaseAuthorization: canReleaseLot ? auth : null,
    blockers: detailedBlockers.map((b) => `${b.code}: ${b.whatIsMissing}`),
    detailedBlockers,
    warnings,
    nextAction,
    disciplines,
    evaluatedAt: nowIso,
  };
}

function hashLedgerPayload(payload) {
  const canonical = JSON.stringify({
    index: payload.index,
    prevHash: payload.prevHash,
    timestampIso: payload.timestampIso,
    actor: payload.actor,
    action: payload.action,
    summary: payload.summary,
    readinessScore: payload.readinessScore,
    lotState: payload.lotState || "BLOCKED",
    canReleaseLot: payload.canReleaseLot,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Appends a tamper-evident SHA-256 hash-chained ledger entry.
 */
export function appendLedgerEntry(existingEntries = [], event = {}) {
  const index = existingEntries.length;
  const prevHash = index === 0 ? "GENESIS" : existingEntries[index - 1].hash;
  const payload = {
    index,
    prevHash,
    timestampIso: event.timestampIso || new Date().toISOString(),
    actor: String(event.actor || "system"),
    action: String(event.action || "STATE_UPDATE"),
    summary: String(event.summary || ""),
    readinessScore: Number(event.readinessScore ?? 0),
    lotState: String(event.lotState || (event.canReleaseLot ? "AUTHORIZED" : "BLOCKED")),
    canReleaseLot: Boolean(event.canReleaseLot),
  };
  const hash = hashLedgerPayload(payload);
  return [...existingEntries, { ...payload, hash }];
}

/**
 * Verifies the entire append-only SHA-256 hash chain from genesis to tip.
 */
export function verifyLedgerChain(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { valid: true, brokenIndex: null, tipHash: "GENESIS", length: 0 };
  }
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const expectedPrev = i === 0 ? "GENESIS" : entries[i - 1].hash;
    if (entry.index !== i || entry.prevHash !== expectedPrev) {
      return { valid: false, brokenIndex: i, tipHash: entry.hash || "", length: entries.length };
    }
    const expectedHash = hashLedgerPayload(entry);
    if (entry.hash !== expectedHash) {
      return { valid: false, brokenIndex: i, tipHash: entry.hash || "", length: entries.length };
    }
  }
  return {
    valid: true,
    brokenIndex: null,
    tipHash: entries[entries.length - 1].hash,
    length: entries.length,
  };
}

/**
 * Traces historical repeat defects matching the same stationId or partNumber within windowDays.
 */
export function analyzeStationRepeatDefects(
  currentRecord = {},
  historicalIssues = [],
  windowDays = 90,
  nowIso = new Date().toISOString()
) {
  const nowMs = Date.parse(nowIso);
  const cutoffMs = nowMs - windowDays * 86_400_000;
  const targetStation = (currentRecord.stationId || "").trim().toUpperCase();
  const targetPart = (currentRecord.partNumber || "").trim().toUpperCase();
  const currentKey = (currentRecord.issueKey || "").trim().toUpperCase();

  const matchedKeys = [];
  for (const h of historicalIssues) {
    const hKey = (h.issueKey || "").trim().toUpperCase();
    if (currentKey && hKey === currentKey) continue;
    const hMs = parseIsoMs(h.createdAtIso);
    if (Number.isFinite(hMs) && hMs < cutoffMs) continue;

    const hStation = (h.stationId || "").trim().toUpperCase();
    const hPart = (h.partNumber || "").trim().toUpperCase();
    const sameStation = targetStation && hStation === targetStation;
    const samePart = targetPart && hPart === targetPart;
    if (sameStation || samePart) {
      matchedKeys.push({
        issueKey: h.issueKey,
        stationId: h.stationId,
        partNumber: h.partNumber,
        createdAtIso: h.createdAtIso,
        status: h.status || "Unknown",
      });
    }
  }

  const repeatCount = matchedKeys.length;
  let severity = "NONE";
  if (repeatCount >= 2) {
    severity = "CRITICAL_REPEAT_ESCAPE";
  } else if (repeatCount === 1) {
    severity = "ELEVATED";
  }

  return {
    repeatCount,
    severity,
    windowDays,
    matchedKeys,
    summary:
      repeatCount === 0
        ? `No prior escapes recorded for ${targetStation || "station"} / ${targetPart || "part"} in past ${windowDays}d.`
        : `${repeatCount} prior defect(s) in past ${windowDays}d on ${targetStation || "?"} / ${targetPart || "?"}: ${matchedKeys.map((m) => m.issueKey).join(", ")}`,
  };
}

/**
 * Builds a deterministic Lot Blast-Radius Graph linking Ticket -> Station -> Part -> Lots -> SOP -> Repeat Issues.
 */
export function buildLotBlastRadiusGraph({
  issueKey = "DEMO-8D-1",
  record = {},
  sopInfo = null,
  historicalIssues = [],
  nowIso = new Date().toISOString(),
}) {
  const repeatTrace = analyzeStationRepeatDefects({ ...record, issueKey }, historicalIssues, 90, nowIso);
  const nodes = [{ id: `ISSUE:${issueKey}`, kind: "ISSUE", label: issueKey }];
  const edges = [];

  if (hasText(record.stationId)) {
    const stNode = `STATION:${record.stationId}`;
    nodes.push({ id: stNode, kind: "STATION", label: record.stationId });
    edges.push({ from: `ISSUE:${issueKey}`, to: stNode, relation: "OCCURRED_AT" });
  }
  if (hasText(record.partNumber)) {
    const partNode = `PART:${record.partNumber}`;
    nodes.push({ id: partNode, kind: "PART", label: record.partNumber });
    edges.push({ from: `ISSUE:${issueKey}`, to: partNode, relation: "AFFECTS_PART" });
  }
  if (hasText(record.containmentLotRange)) {
    const lotNode = `LOT:${record.containmentLotRange}`;
    nodes.push({ id: lotNode, kind: "LOT", label: `${record.containmentLotRange} (${record.quarantinedQty || 0} held)` });
    edges.push({ from: `ISSUE:${issueKey}`, to: lotNode, relation: "QUARANTINES_LOT" });
  }
  if (hasText(record.sopPageId)) {
    const sopNode = `SOP:${record.sopPageId}`;
    nodes.push({
      id: sopNode,
      kind: "SOP",
      label: sopInfo?.found ? `${sopInfo.title || record.sopPageId} v${sopInfo.version ?? "?"}` : record.sopPageId,
    });
    edges.push({ from: `ISSUE:${issueKey}`, to: sopNode, relation: "GOVERNED_BY_SOP" });
  }
  for (const rep of repeatTrace.matchedKeys) {
    const repNode = `ISSUE:${rep.issueKey}`;
    nodes.push({ id: repNode, kind: "REPEAT_ISSUE", label: `${rep.issueKey} (${rep.status})` });
    if (hasText(record.stationId)) {
      edges.push({ from: repNode, to: `STATION:${record.stationId}`, relation: "SHARED_STATION" });
    }
  }

  return { nodes, edges, repeatTrace };
}

/**
 * Renders a deterministic, citation-bound Confluence 8D Closure Report.
 */
export function renderConfluence8DClosureReport({
  issueKey,
  record,
  sopInfo,
  evaluation,
  ledgerVerification,
  repeatTrace,
  lotGraph,
}) {
  const authLine = evaluation.releaseAuthorization
    ? `${evaluation.releaseAuthorization.authorizedBy} at ${evaluation.releaseAuthorization.authorizedAtIso} (snapshot \`${evaluation.releaseAuthorization.evidenceSnapshotHash.slice(0, 12)}\`)`
    : "NOT YET AUTHORIZED (Pending Quality Lead sign-off)";

  const rows = evaluation.disciplines
    .map(
      (d) =>
        `| ${d.code} | ${d.label} | ${d.satisfied ? "PASS" : "BLOCKED"} (${d.score}/${d.weight}) | ${d.evidenceRef} | ${d.reason} |`
    )
    .join("\n");

  const repeatSection =
    repeatTrace?.matchedKeys?.length > 0
      ? repeatTrace.matchedKeys.map((m) => `- ${m.issueKey} (${m.stationId} / ${m.partNumber}, ${m.createdAtIso})`).join("\n")
      : "- None within 90-day lookback window.";

  return `# LineGuard 8D Closure Certificate — ${issueKey}

- **Lot Release State:** \`${evaluation.lotState}\`
- **Readiness Score:** \`${evaluation.score} / 100\`
- **Quality Lead Authorization:** ${authLine}
- **Part / Station:** \`${record.partNumber || "N/A"}\` @ \`${record.stationId || "N/A"}\`
- **Linked Work Instruction:** ${sopInfo?.title || record.sopPageId || "N/A"} (v${sopInfo?.version ?? "?"}, updated \`${sopInfo?.lastUpdatedIso || "N/A"}\`)
- **D4 Root Cause Verified At:** \`${record.d4RootCauseVerifiedAt || "N/A"}\` (Ref: \`${record.rootCauseEvidenceRef || "N/A"}\`)
- **Append-Only Ledger Integrity:** \`${ledgerVerification.valid ? "VERIFIED" : "TAMPER_ALERT"}\` (entries: ${ledgerVerification.length}, tip SHA-256: \`${ledgerVerification.tipHash}\`)

## 1. Evidence-Gated Discipline Checklist
| Step | Requirement | Status | Reference ID | Cited Evidence |
|---|---|---|---|---|
${rows}

## 2. Lot Blast-Radius & Repeat-Defect Trace (${repeatTrace?.severity || "NONE"})
- **Graph Scope:** ${lotGraph ? `${lotGraph.nodes.length} connected entities, ${lotGraph.edges.length} relationships` : "Single-ticket scope"}
${repeatTrace?.summary || ""}
${repeatSection}

## 3. Root Cause & Containment Summary
- **D3 Containment Hold:** Tag \`${record.containmentTagRef || "N/A"}\`, Lot \`${record.containmentLotRange || "N/A"}\` (${record.quarantinedQty ?? 0} quarantined, ${record.sortedCleanQty ?? 0} sorted clean).
- **D4 Root Cause:** ${record.rootCauseSummary || "N/A"} (Ref: \`${record.rootCauseEvidenceRef || "N/A"}\`)
- **D5 Permanent Fix:** ${record.permanentActionSummary || "N/A"} (Change Ref: \`${record.changeOrderRef || "N/A"}\`)
- **D6 Clean Run Check:** Report \`${record.verificationReportRef || "N/A"}\` — ${record.verificationSampleSize ?? 0} inspected units with ${record.verificationEscapes ?? "N/A"} escape(s).
`;
}
