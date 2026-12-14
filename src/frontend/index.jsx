import React, { useEffect, useRef, useState } from "react";
import ForgeReconciler, {
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Textfield,
} from "@forge/react";
import { invoke } from "@forge/bridge";

const STATE_BADGE = {
  BLOCKED: { label: "Blocked — Hold", shortLabel: "Blocked", appearance: "removed", banner: "error" },
  READY_FOR_REVIEW: { label: "Needs Sign-Off", shortLabel: "Review", appearance: "inprogress", banner: "warning" },
  AUTHORIZED: { label: "Authorized", shortLabel: "Authorized", appearance: "success", banner: "success" },
};

const REPEAT_LABELS = {
  CRITICAL_REPEAT_ESCAPE: "High Repeat Risk",
  ELEVATED: "Repeat Watch",
};

const AUDIT_ACTION_LABELS = {
  DEMO_INCIDENT_LOADED: "Sample Loaded",
  DEMO_SOP_UPDATED_V5: "Control Plan Updated",
  SHOP_FLOOR_EVIDENCE_SAVED: "Evidence Saved",
  DISCIPLINE_EVIDENCE_UPDATED: "Evidence Updated",
  D3_CONTAINMENT_HOLD_STAGED: "Hold Tag Logged",
  ROVO_CONTAINMENT_HOLD_STAGED: "Hold Staged (Rovo)",
  LOT_RELEASE_AUTHORIZED: "Release Signed Off",
  RELEASE_AUTHORIZATION_REVOKED: "Approval Revoked",
  CLOSURE_CERTIFICATE_COMPILED: "Certificate Built",
};

function formatHumanAction(action) {
  if (!action) return "Event";
  if (AUDIT_ACTION_LABELS[action]) return AUDIT_ACTION_LABELS[action];
  return String(action)
    .toLowerCase()
    .split("_")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

function formatStepLabel(code, label) {
  const num = String(code || "").replace(/^D/i, "");
  return num ? `Step ${num} — ${label}` : label;
}

const EVIDENCE_GROUPS = [
  {
    title: "Steps 1–2: Shift Owner, Part & Station",
    fields: [
      { name: "teamLead", label: "Quality Team Lead", placeholder: "e.g. M. Alvarez" },
      { name: "shiftCode", label: "Shift Code", placeholder: "e.g. Shift-B" },
      { name: "partNumber", label: "Part Number", placeholder: "e.g. APD-7740-Housing" },
      { name: "stationId", label: "Work Station", placeholder: "e.g. ST-14" },
      { name: "defectDescription", label: "Problem Description", placeholder: "Plain description of the defect" },
    ],
  },
  {
    title: "Step 3: Physical Containment Hold",
    fields: [
      { name: "containmentLotRange", label: "Quarantined Lot Range", placeholder: "e.g. LOT-20261209-B01..B18" },
      { name: "containmentTagRef", label: "Physical Hold Tag Number", placeholder: "e.g. HOLD-TAG-2026-409" },
      { name: "quarantinedQty", label: "Quarantined Unit Count", placeholder: "e.g. 48" },
    ],
  },
  {
    title: "Steps 4–6: Root Cause, Permanent Fix & Clean Run",
    fields: [
      { name: "rootCauseSummary", label: "Verified Root Cause Summary (Step 4)", placeholder: "What caused this failure on the line?" },
      { name: "rootCauseEvidenceRef", label: "Lab / Measurement Report ID (Step 4)", placeholder: "e.g. CMM-LAB-8841" },
      { name: "permanentActionSummary", label: "Permanent Fix Description (Step 5)", placeholder: "What permanently prevents this failure?" },
      { name: "changeOrderRef", label: "Engineering Change Number / ECN (Step 5)", placeholder: "e.g. ECN-2026-119" },
      { name: "verificationReportRef", label: "Inspection Run Report ID (Step 6)", placeholder: "e.g. QA-LOT-RUN-50" },
      { name: "verificationSampleSize", label: "Clean Units Checked (Minimum 30, Step 6)", placeholder: "30 or higher" },
    ],
  },
  {
    title: "Step 7: Confluence Control Plan Link",
    fields: [
      { name: "sopPageId", label: "Confluence Control Plan Page ID", placeholder: "e.g. live Confluence Page ID 327691 or SOP-402" },
    ],
  },
];

function DisciplineChecklistTable({ disciplines }) {
  const rows = (disciplines || []).map((d) => ({
    key: d.code,
    cells: [
      { key: "check", content: <Text>{formatStepLabel(d.code, d.label)}</Text> },
      {
        key: "status",
        content: (
          <Lozenge appearance={d.satisfied ? "success" : d.upstreamBlocked ? "moved" : "removed"}>
            {d.satisfied ? `Pass ${d.score}/${d.weight}` : d.upstreamBlocked ? "Waiting" : "Missing"}
          </Lozenge>
        ),
      },
      { key: "ref", content: <Text>{d.evidenceRef || "None"}</Text> },
    ],
  }));

  const head = {
    cells: [
      { key: "check", content: "Check" },
      { key: "status", content: "Status" },
      { key: "ref", content: "Proof ID" },
    ],
  };

  return <DynamicTable head={head} rows={rows} />;
}

function AuditTrailTable({ ledger }) {
  const recent = [...(ledger || [])].slice(-6).reverse();
  const rows = recent.map((entry) => {
    const badge = STATE_BADGE[entry.lotState] || STATE_BADGE.BLOCKED;
    const seal = String(entry.hash || "").slice(0, 8);
    return {
      key: String(entry.index),
      cells: [
        { key: "event", content: <Text>#{entry.index + 1} {formatHumanAction(entry.action)}</Text> },
        {
          key: "state",
          content: <Lozenge appearance={badge.appearance}>{badge.shortLabel}</Lozenge>,
        },
        { key: "details", content: <Text>{entry.summary} ({seal})</Text> },
      ],
    };
  });

  const head = {
    cells: [
      { key: "event", content: "Event" },
      { key: "state", content: "State" },
      { key: "details", content: "Details & Seal" },
    ],
  };

  return <DynamicTable head={head} rows={rows} />;
}

const App = () => {
  const [bundle, setBundle] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [closurePreview, setClosurePreview] = useState("");
  const [showEvidenceForm, setShowEvidenceForm] = useState(false);
  const [formVersion, setFormVersion] = useState(0);

  // Refs store live input edits without re-rendering on each keystroke across the async Forge bridge
  const evidenceRef = useRef({});
  const signerRef = useRef({ signerName: "", signerNote: "" });

  const hydrate = (data) => {
    setBundle(data);
    const r = data?.record || {};
    evidenceRef.current = {
      teamLead: r.teamLead || "",
      shiftCode: r.shiftCode || "",
      partNumber: r.partNumber || "",
      stationId: r.stationId || "",
      defectDescription: r.defectDescription || "",
      containmentLotRange: r.containmentLotRange || "",
      containmentTagRef: r.containmentTagRef || "",
      quarantinedQty: r.quarantinedQty != null ? String(r.quarantinedQty) : "",
      rootCauseSummary: r.rootCauseSummary || "",
      rootCauseEvidenceRef: r.rootCauseEvidenceRef || "",
      permanentActionSummary: r.permanentActionSummary || "",
      changeOrderRef: r.changeOrderRef || "",
      verificationReportRef: r.verificationReportRef || "",
      verificationSampleSize: r.verificationSampleSize != null ? String(r.verificationSampleSize) : "30",
      sopPageId: r.sopPageId || "",
    };
    signerRef.current = {
      signerName: r.releaseAuthorization?.authorizedBy || "",
      signerNote: r.releaseAuthorization?.note || "",
    };
    setFormVersion((v) => v + 1);
  };

  useEffect(() => {
    setIsLoading(true);
    invoke("getLineGuardState")
      .then((res) => {
        hydrate(res);
        setErrorMsg("");
      })
      .catch((err) => setErrorMsg(`Could not load LineGuard check: ${String(err)}`))
      .finally(() => setIsLoading(false));
  }, []);

  const runAction = async (label, fnName, payload, onDoneMsg) => {
    setBusyAction(label);
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const res = await invoke(fnName, payload);
      if (res?.ok === false && res?.error) {
        setErrorMsg(res.error);
      } else {
        setSuccessMsg(onDoneMsg);
      }
      if (res?.closureMarkdown) {
        setClosurePreview(res.closureMarkdown);
      }
      if (res?.evaluation) {
        hydrate(res);
      }
    } catch (err) {
      setErrorMsg(`Action failed: ${String(err)}`);
    } finally {
      setBusyAction("");
    }
  };

  if (isLoading) {
    return (
      <Stack space="space.150">
        <Inline space="space.100" alignBlock="center">
          <Spinner size="medium" />
          <Text>Loading LineGuard 8D Release Gate...</Text>
        </Inline>
      </Stack>
    );
  }

  if (!bundle) {
    return (
      <SectionMessage title="Unable to Open LineGuard" appearance="error">
        <Text>{errorMsg || "Unexpected error loading issue state."}</Text>
      </SectionMessage>
    );
  }

  const { evaluation, ledger, ledgerVerification, lotGraph, repeatTrace, record, issueKey } = bundle;
  const stateUi = STATE_BADGE[evaluation.lotState] || STATE_BADGE.BLOCKED;
  const isEmptyRecord = !record.partNumber && !record.stationId && !record.teamLead;
  const isBusy = Boolean(busyAction);

  const handleSaveEvidence = () => {
    const f = evidenceRef.current;
    const nowIso = new Date().toISOString();
    runAction(
      "Saving evidence...",
      "updateDisciplineData",
      {
        issueKey,
        actionLabel: "SHOP_FLOOR_EVIDENCE_SAVED",
        summary: `Updated evidence for ${f.partNumber || "part"} @ ${f.stationId || "station"}`,
        patch: {
          teamLead: f.teamLead || "",
          shiftCode: f.shiftCode || "",
          partNumber: f.partNumber || "",
          stationId: f.stationId || "",
          defectDescription: f.defectDescription || "",
          containmentLotRange: f.containmentLotRange || "",
          containmentTagRef: f.containmentTagRef || "",
          quarantinedQty: Number(f.quarantinedQty) || 0,
          sortedCleanQty: Number(record.sortedCleanQty ?? 0),
          containmentVerifiedAt:
            (f.containmentTagRef || "").trim() && Number(f.quarantinedQty) > 0
              ? record.containmentVerifiedAt || nowIso
              : "",
          rootCauseSummary: f.rootCauseSummary || "",
          rootCauseEvidenceRef: f.rootCauseEvidenceRef || "",
          d4RootCauseVerifiedAt:
            (f.rootCauseSummary || "").trim().length >= 12 && (f.rootCauseEvidenceRef || "").trim()
              ? record.d4RootCauseVerifiedAt || nowIso
              : "",
          permanentActionSummary: f.permanentActionSummary || "",
          changeOrderRef: f.changeOrderRef || "",
          verificationReportRef: f.verificationReportRef || "",
          verificationSampleSize: Number(f.verificationSampleSize) || 0,
          verificationEscapes: 0,
          sopPageId: f.sopPageId || "",
        },
      },
      "Evidence saved and re-checked against release rules."
    );
  };

  const certificateUnlockHint =
    evaluation.lotState === "READY_FOR_REVIEW"
      ? "Closure Certificate unlocks once a Quality Lead clicks Authorize Lot Release above."
      : "Closure Certificate unlocks once all 7 steps pass and a Quality Lead authorizes release.";

  return (
    <Stack space="space.200">
      {/* First-Screen Header & Unmistakable Three-State Status */}
      <Stack space="space.075">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Heading size="medium">LineGuard 8D Release Gate ({issueKey})</Heading>
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={evaluation.score === 100 ? "success" : "moved"}>
              Score: {evaluation.score}/100
            </Lozenge>
            <Lozenge appearance={stateUi.appearance}>{stateUi.label}</Lozenge>
          </Inline>
        </Inline>
        <Text>
          Manufacturing 8D Control-Plan Gate — stops defective tickets from reaching Done until the control plan is current and a Quality Lead authorizes release, then auto-revokes if the Confluence SOP changes.
        </Text>
      </Stack>

      {/* Action Failure Error (only when a user action fails) */}
      {errorMsg ? (
        <SectionMessage title="Action Blocked" appearance="error">
          <Text>{errorMsg}</Text>
        </SectionMessage>
      ) : null}

      {/* Compact Inline Update Confirmation (avoids stacked banners) */}
      {successMsg ? (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance="success">Updated</Lozenge>
          <Text>{successMsg}</Text>
        </Inline>
      ) : null}

      {/* Single Primary Status Card — One Clear Answer for the Quality Lead */}
      {isEmptyRecord ? (
        <SectionMessage title="Start a 60-Second Lot Release Check" appearance="information">
          <Stack space="space.100">
            <Text>
              No quality check is logged on this ticket yet. Load a sample plant incident to walk through all three release states, or enter your own shop-floor proof.
            </Text>
            <Inline space="space.100" shouldWrap>
              <Button
                appearance="primary"
                isDisabled={isBusy}
                onClick={() =>
                  runAction(
                    "Loading sample incident...",
                    "loadDemoIncident",
                    { issueKey, stage: "STALE_SOP" },
                    "Sample ST-14 incident loaded with stale Control Plan v4."
                  )
                }
              >
                {busyAction === "Loading sample incident..." ? "Loading..." : "Load Sample Plant Incident"}
              </Button>
              <Button
                appearance="default"
                isDisabled={isBusy}
                onClick={() => setShowEvidenceForm(true)}
              >
                Enter Evidence Manually
              </Button>
            </Inline>
          </Stack>
        </SectionMessage>
      ) : evaluation.lotState === "BLOCKED" ? (
        <SectionMessage title={evaluation.nextAction.title} appearance="error">
          <Stack space="space.075">
            <Text>{evaluation.nextAction.why}</Text>
            <Text>Next step: {evaluation.nextAction.whereToFix}</Text>
            {evaluation.sopDriftDetected ? (
              <Inline space="space.100" shouldWrap>
                <Button
                  appearance="warning"
                  isDisabled={isBusy}
                  onClick={() =>
                    runAction(
                      "Syncing SOP v5...",
                      "loadDemoIncident",
                      { issueKey, stage: "UPDATED_SOP" },
                      "Control Plan updated to v5 — ready for Quality Lead sign-off."
                    )
                  }
                >
                  {busyAction === "Syncing SOP v5..." ? "Updating..." : "Simulate SOP Update to v5 (Demo)"}
                </Button>
              </Inline>
            ) : null}
          </Stack>
        </SectionMessage>
      ) : evaluation.lotState === "READY_FOR_REVIEW" ? (
        <SectionMessage title="Quality Lead Final Approval Required — Perfect Score Isn't Permission" appearance="warning">
          <Stack space="space.100">
            {evaluation.authorizationRevoked ? (
              <Text>
                Prior approval was auto-revoked because evidence or the linked Confluence Control Plan changed since the last sign-off.
              </Text>
            ) : null}
            <Text>
              All 7 checks passed (100/100), but this lot stays held until a named Quality Lead signs off below. Sign-off binds to a SHA-256 snapshot of the evidence and Confluence SOP — any future change automatically revokes permission.
            </Text>
            <Label labelFor="signerName">Quality Lead Full Name (Required)</Label>
            <Textfield
              key={`${formVersion}-signerName`}
              id="signerName"
              name="signerName"
              placeholder="e.g. R. Chen (Quality Manager)"
              defaultValue={signerRef.current.signerName}
              onChange={(e) => {
                signerRef.current.signerName = e?.target?.value ?? "";
              }}
              onBlur={(e) => {
                signerRef.current.signerName = e?.target?.value ?? signerRef.current.signerName;
              }}
            />
            <Label labelFor="signerNote">Release Note (Optional)</Label>
            <Textfield
              key={`${formVersion}-signerNote`}
              id="signerNote"
              name="signerNote"
              placeholder="Verified clean 50-piece run and updated Control Plan"
              defaultValue={signerRef.current.signerNote}
              onChange={(e) => {
                signerRef.current.signerNote = e?.target?.value ?? "";
              }}
              onBlur={(e) => {
                signerRef.current.signerNote = e?.target?.value ?? signerRef.current.signerNote;
              }}
            />
            <Button
              appearance="primary"
              isDisabled={isBusy}
              onClick={() =>
                runAction(
                  "Authorizing lot...",
                  "authorizeLotRelease",
                  {
                    issueKey,
                    authorizedBy: signerRef.current.signerName,
                    note: signerRef.current.signerNote,
                  },
                  "Lot release AUTHORIZED and sealed to audit trail."
                )
              }
            >
              {busyAction === "Authorizing lot..." ? "Authorizing..." : "Authorize Lot Release"}
            </Button>
          </Stack>
        </SectionMessage>
      ) : (
        <SectionMessage title="Lot Authorized to Ship" appearance="success">
          <Stack space="space.050">
            <Text>{evaluation.nextAction.why}</Text>
            <Text>Next step: {evaluation.nextAction.whereToFix}</Text>
          </Stack>
        </SectionMessage>
      )}

      {/* Compact Repeat-Escape Line (replaces extra stacked red banner) */}
      {repeatTrace?.severity && repeatTrace.severity !== "NONE" ? (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance="removed">{REPEAT_LABELS[repeatTrace.severity] || "Repeat Risk"}</Lozenge>
          <Text>{repeatTrace.summary}</Text>
        </Inline>
      ) : null}

      {/* Plain-English Blocker Breakdown (only when blocked and ticket has started) */}
      {!isEmptyRecord && evaluation.detailedBlockers?.length > 0 ? (
        <Box padding="space.100">
          <Stack space="space.075">
            <Heading size="small">Open Release Blockers ({evaluation.detailedBlockers.length})</Heading>
            {evaluation.detailedBlockers.map((b) => (
              <Stack key={b.code} space="space.025">
                <Text>• {b.step}: {b.whatIsMissing}</Text>
                <Text>  Why it matters: {b.whyItMatters}</Text>
                <Text>  Where to fix: {b.whereToFix}</Text>
              </Stack>
            ))}
          </Stack>
        </Box>
      ) : null}

      {/* Narrow-Safe 3-Column Checklist */}
      <Stack space="space.075">
        <Heading size="small">7-Step Release Checklist</Heading>
        <DisciplineChecklistTable disciplines={evaluation.disciplines} />
      </Stack>

      {/* Primary Action Bar + Clear Explanation of Disabled Closure Certificate */}
      <Stack space="space.075">
        <Inline space="space.100" shouldWrap>
          <Button
            appearance={evaluation.canReleaseLot ? "primary" : "default"}
            isDisabled={isBusy || !evaluation.canReleaseLot}
            onClick={() =>
              runAction(
                "Compiling certificate...",
                "publishClosureReport",
                { issueKey },
                "Citation-bound 8D Closure Certificate compiled."
              )
            }
          >
            {busyAction === "Compiling certificate..." ? "Compiling..." : "Compile Closure Certificate"}
          </Button>
          <Button
            appearance="default"
            isDisabled={isBusy}
            onClick={() => setShowEvidenceForm((prev) => !prev)}
          >
            {showEvidenceForm ? "Hide Evidence Form" : "Edit Evidence & Reference IDs"}
          </Button>
          {!isEmptyRecord ? (
            <Button
              appearance="subtle"
              isDisabled={isBusy}
              onClick={() => {
                setClosurePreview("");
                runAction(
                  "Resetting ticket...",
                  "resetDemoIncident",
                  { issueKey },
                  "Ticket cleared back to blank 0/100 baseline."
                );
              }}
            >
              {busyAction === "Resetting ticket..." ? "Resetting..." : "Reset Ticket"}
            </Button>
          ) : null}
        </Inline>
        {!evaluation.canReleaseLot ? <Text>{certificateUnlockHint}</Text> : null}
      </Stack>

      {/* Grouped, Collapsible Evidence Editor (keeps first screen focused) */}
      {showEvidenceForm ? (
        <Box padding="space.150">
          <Stack space="space.150">
            <Heading size="small">Edit 8D Evidence &amp; Reference IDs</Heading>
            {EVIDENCE_GROUPS.map((group) => (
              <Stack key={group.title} space="space.075">
                <Heading size="xsmall">{group.title}</Heading>
                {group.fields.map((field) => (
                  <Stack key={`${formVersion}-${field.name}`} space="space.025">
                    <Label labelFor={field.name}>{field.label}</Label>
                    <Textfield
                      id={field.name}
                      name={field.name}
                      placeholder={field.placeholder}
                      defaultValue={evidenceRef.current[field.name] ?? ""}
                      onChange={(e) => {
                        evidenceRef.current[field.name] = e?.target?.value ?? "";
                      }}
                      onBlur={(e) => {
                        evidenceRef.current[field.name] = e?.target?.value ?? evidenceRef.current[field.name];
                      }}
                    />
                  </Stack>
                ))}
              </Stack>
            ))}

            <Inline space="space.100" shouldWrap>
              <Button appearance="primary" isDisabled={isBusy} onClick={handleSaveEvidence}>
                {busyAction === "Saving evidence..." ? "Saving..." : "Save Evidence & Check Gate"}
              </Button>
              <Button
                appearance="default"
                isDisabled={isBusy}
                onClick={() => {
                  const f = evidenceRef.current;
                  runAction(
                    "Staging hold...",
                    "stageContainmentHold",
                    {
                      issueKey,
                      containmentLotRange: f.containmentLotRange || "LOT-HOLD-001",
                      containmentTagRef: f.containmentTagRef || "HOLD-TAG-001",
                      quarantinedQty: Number(f.quarantinedQty) || 24,
                    },
                    "Physical containment hold logged."
                  );
                }}
              >
                {busyAction === "Staging hold..." ? "Staging..." : "Stage Hold Tag"}
              </Button>
            </Inline>
          </Stack>
        </Box>
      ) : null}

      {/* Connected Lot Graph Summary */}
      {lotGraph ? (
        <Text>
          Shop-Floor Trace: {lotGraph.nodes.length} linked records across {lotGraph.edges.length} relationships.
        </Text>
      ) : null}

      {/* Narrow-Width Safe Append-Only SHA-256 Audit Trail */}
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading size="small">Audit Trail</Heading>
          <Lozenge appearance={ledgerVerification?.valid ? "success" : "removed"}>
            {ledgerVerification?.valid ? `Chain Verified (${ledger?.length || 0})` : "Tamper Detected"}
          </Lozenge>
        </Inline>
        {ledger?.length > 0 ? (
          <AuditTrailTable ledger={ledger} />
        ) : (
          <Text>No audit entries yet. Every hold, evidence update, and release approval is hash-chained here.</Text>
        )}
      </Stack>

      {closurePreview ? (
        <SectionMessage title="Compiled 8D Closure Certificate" appearance="success">
          <Text>{closurePreview}</Text>
        </SectionMessage>
      ) : null}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
