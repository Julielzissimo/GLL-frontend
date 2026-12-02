import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  radarAuditItemSyncMismatchDiagnostics,
  radarAuditTenderMismatchDiagnostics,
  radarBackfillReconciliationDiagnostics,
} from "./backfill_radar_neon_homolog.mjs";

const script = await readFile(new URL("./backfill_radar_neon_homolog.mjs", import.meta.url), "utf8");
const productionScript = await readFile(new URL("./backfill_radar_neon_production.mjs", import.meta.url), "utf8");
const auditScript = await readFile(new URL("./audit_radar_neon_homolog.mjs", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/backfill-neon-homolog.yml", import.meta.url), "utf8");

test("Radar Neon backfill is restricted to homolog and an explicit run marker", () => {
  assert.match(workflow, /workflow_dispatch:/u);
  assert.match(workflow, /push:\s*branches:\s*-\s*homolog\s*paths:/u);
  assert.match(workflow, /if:\s*>-\s*github\.ref_name == 'homolog'/u);
  assert.match(workflow, /github\.event_name == 'workflow_dispatch'/u);
  assert.match(workflow, /github\.event_name == 'push'/u);
  assert.match(workflow, /contains\(github\.event\.head_commit\.message, '\[RADAR_NEON_BACKFILL\]'\)/u);
  assert.match(workflow, /environment: homolog/u);
  assert.match(workflow, /GLL_E2E_EMAIL: \$\{\{ secrets\.GLL_E2E_EMAIL \}\}/u);
  assert.match(workflow, /GLL_E2E_PASSWORD: \$\{\{ secrets\.GLL_E2E_PASSWORD \}\}/u);
  assert.doesNotMatch(workflow, /GLL_E2E_(?:EMAIL|PASSWORD)_PROD|PRODUCAO|production/u);
});

test("backfill uses the public homolog Supabase endpoint and the authenticated Edge Function", () => {
  assert.match(script, /readSupabaseConfig\(environment\)/u);
  assert.match(script, /SUPABASE_PROJECTS\s*=\s*\{/u);
  assert.match(script, /supabaseAnonKey/u);
  assert.match(script, /sb_publishable_/u);
  assert.match(script, /new URL\(supabaseUrl\)\.hostname !== expectedHost/u);
  assert.match(script, /functions\/v1\/\$\{FUNCTION_NAME\}/u);
  assert.match(script, /authorization:\s*`Bearer \$\{accessToken\}`/u);
  assert.match(script, /x-radar-backfill-token/u);
  assert.doesNotMatch(script, /postgres(?:ql)?:\/\/|GLL_RADAR_NEON_(?:READ|INGEST|MIGRATION)_URL/u);
  assert.match(productionScript, /runRadarNeonBackfill\("production"\)/u);
});

test("all collections are verified before the backfill readiness gate is enabled", () => {
  assert.match(script, /neonCountAtLeastSourceCount !== true/u);
  assert.match(script, /JSON\.stringify\(\{ finalize: true \}\)/u);
  assert.match(script, /isRadarBackfillFinalized\(finalized\)/u);
  assert.match(script, /verified\.includes\(collection\)/u);
  assert.match(script, /error\.payload\?\.collection/u);
  assert.match(script, /error\.status < 500 && error\.status !== 429/u);
});

test("backfill failure output includes complete, safe tender field counts", () => {
  const diagnostics = radarBackfillReconciliationDiagnostics({
    status: 409,
    payload: {
      collection: "tenders",
      contentMismatches: 2,
      mismatchDiagnosticsAvailable: true,
      mismatchFieldSummary: {
        diagnosedRows: 2,
        differingFieldCounts: { radar_engine_revision: 1, atualizado_em: 2, objeto_compra: 1 },
        neonRevisionHigherRows: 2,
        neonUpdatedAtLaterRows: 2,
        neonEngineIdentityMatchesRows: 2,
        neonEngineRevisionMatchesRows: 1,
        neonEnginePayloadMatchesRows: 2,
        neonSourceFreshnessNotOlderRows: 2,
        neonSyncWatermarkNotOlderRows: 1,
        neonSequenceMatchesOfficialControlRows: 2,
        neonManualClassificationRows: 1,
        neonManualClassificationPreservedRows: 1,
        neonTargetAheadCoreSafeRows: 1,
        neonTargetAheadCoreSafeWithWatermarkRows: 1,
      },
      sourceValue: "sensitive source data",
      targetValue: "sensitive target data",
      numero_controle_pncp: "identifier",
    },
  });

  assert.deepEqual(diagnostics.differingFieldNames, ["atualizado_em", "objeto_compra", "radar_engine_revision"]);
  assert.deepEqual(diagnostics.differingFieldCounts, { radar_engine_revision: 1, atualizado_em: 2, objeto_compra: 1 });
  assert.equal(diagnostics.diagnosedMismatchRows, 2);
  assert.equal(diagnostics.mismatchDiagnosticsAvailable, true);
  assert.equal(diagnostics.neonRevisionHigherRows, 2);
  assert.equal(diagnostics.neonUpdatedAtLaterRows, 2);
  assert.equal(diagnostics.neonEngineIdentityMatchesRows, 2);
  assert.equal(diagnostics.neonEngineRevisionMatchesRows, 1);
  assert.equal(diagnostics.neonEnginePayloadMatchesRows, 2);
  assert.equal(diagnostics.neonSourceFreshnessNotOlderRows, 2);
  assert.equal(diagnostics.neonSyncWatermarkNotOlderRows, 1);
  assert.equal(diagnostics.neonSequenceMatchesOfficialControlRows, 2);
  assert.equal(diagnostics.neonManualClassificationRows, 1);
  assert.equal(diagnostics.neonManualClassificationPreservedRows, 1);
  assert.equal(diagnostics.neonTargetAheadCoreSafeRows, 1);
  assert.equal(diagnostics.neonTargetAheadCoreSafeWithWatermarkRows, 1);
  assert.equal(Object.hasOwn(diagnostics, "sourceValue"), false);
  assert.equal(Object.hasOwn(diagnostics, "targetValue"), false);
  assert.equal(Object.hasOwn(diagnostics, "numero_controle_pncp"), false);
});

test("diagnostics remain unavailable when the aggregated mismatch count is incomplete", () => {
  const diagnostics = radarBackfillReconciliationDiagnostics({
    status: 409,
    payload: {
      collection: "tenders",
      contentMismatches: 6,
      mismatchDiagnosticsAvailable: true,
      mismatchFieldSummary: {
        diagnosedRows: 1,
        differingFieldCounts: { radar_engine_revision: 1 },
        neonRevisionHigherRows: 1,
        neonUpdatedAtLaterRows: 1,
      },
    },
  });

  assert.equal(diagnostics.diagnosedMismatchRows, null);
  assert.deepEqual(diagnostics.differingFieldCounts, {});
});

test("read-only homolog audit prints complete tender diagnostics without identifiers or values", () => {
  assert.match(auditScript, /radarAuditTenderMismatchDiagnostics/u);
  assert.match(auditScript, /Object\.entries\(diagnostics\.differingFieldCounts\)/u);
  assert.match(auditScript, /diagnostics\.diagnosedRows/u);
  const diagnosticsOutput = auditScript.split("tenders diagnóstico", 2)[1] ?? "";
  assert.doesNotMatch(diagnosticsOutput, /numero_controle_pncp|sourceValue|targetValue/u);
});

test("read-only audit summarizes every tender mismatch by field and revision", () => {
  const diagnostics = radarAuditTenderMismatchDiagnostics({
    collection: "tenders",
    contentMismatches: 1010,
    mismatchDiagnosticsAvailable: true,
    mismatchFieldSummary: {
      diagnosedRows: 1010,
      differingFieldCounts: { atualizado_em: 1000, numero_compra: 30, radar_engine_revision: 12 },
      neonRevisionHigherRows: 85,
      neonUpdatedAtLaterRows: 900,
    neonEngineIdentityMatchesRows: 800,
    neonEngineRevisionMatchesRows: 700,
    neonEnginePayloadMatchesRows: 600,
    neonSourceFreshnessNotOlderRows: 500,
    neonSyncWatermarkNotOlderRows: 400,
    neonSequenceMatchesOfficialControlRows: 300,
    neonManualClassificationRows: 260,
    neonManualClassificationPreservedRows: 250,
    neonTargetAheadCoreSafeRows: 200,
    neonTargetAheadCoreSafeWithWatermarkRows: 180,
    },
    numero_controle_pncp: "identifier",
    sourceValue: "sensitive data",
  });

  assert.deepEqual(diagnostics, {
    diagnosedRows: 1010,
    totalMismatches: 1010,
    differingFieldCounts: { atualizado_em: 1000, numero_compra: 30, radar_engine_revision: 12 },
    differingFieldNames: ["atualizado_em", "numero_compra", "radar_engine_revision"],
    neonRevisionHigherRows: 85,
    neonRevisionNotHigherRows: 925,
    neonUpdatedAtLaterRows: 900,
    neonUpdatedAtNotLaterRows: 110,
    neonEngineIdentityMatchesRows: 800,
    neonEngineRevisionMatchesRows: 700,
    neonEnginePayloadMatchesRows: 600,
    neonSourceFreshnessNotOlderRows: 500,
    neonSyncWatermarkNotOlderRows: 400,
    neonSequenceMatchesOfficialControlRows: 300,
    neonManualClassificationRows: 260,
    neonManualClassificationPreservedRows: 250,
    neonTargetAheadCoreSafeRows: 200,
    neonTargetAheadCoreSafeWithWatermarkRows: 180,
  });
  assert.equal(Object.hasOwn(diagnostics, "numero_controle_pncp"), false);
  assert.equal(Object.hasOwn(diagnostics, "sourceValue"), false);
});

test("read-only audit summarizes all item-sync fields and timestamps without values", () => {
  const diagnostics = radarAuditItemSyncMismatchDiagnostics({
    collection: "item_sync",
    contentMismatches: 114,
    mismatchDiagnosticsAvailable: true,
    mismatchFieldSummary: {
      diagnosedRows: 114,
      differingFieldCounts: { atualizado_em: 80, status: 20, ultima_tentativa_em: 18 },
      neonRevisionHigherRows: 0,
      neonUpdatedAtLaterRows: 70,
    },
    numero_controle_pncp: "identifier",
    sourceValue: "sensitive data",
  });

  assert.deepEqual(diagnostics, {
    diagnosedRows: 114,
    totalMismatches: 114,
    differingFieldCounts: { atualizado_em: 80, status: 20, ultima_tentativa_em: 18 },
    differingFieldNames: ["atualizado_em", "status", "ultima_tentativa_em"],
    neonUpdatedAtLaterRows: 70,
    neonUpdatedAtNotLaterRows: 44,
  });
  assert.equal(Object.hasOwn(diagnostics, "numero_controle_pncp"), false);
  assert.equal(Object.hasOwn(diagnostics, "sourceValue"), false);
});

test("paged reconciliation aggregates every mismatch without retaining row keys", async () => {
  const { reconcileRadarCollection } = await import("./backfill_radar_neon_homolog.mjs");
  const requests = [];
  const result = await reconcileRadarCollection("tenders", async (body) => {
    requests.push(body);
    if (body.verify) {
      return { sourceCount: 1001, neonCount: 1001, neonCountAtLeastSourceCount: true };
    }
    if (body.reconciliationPage) {
      const firstPage = body.cursor === null;
      const mismatches = firstPage ? 3 : 1;
      return {
        collection: "tenders",
        checkedRows: firstPage ? 1000 : 1,
        missingRows: 0,
        contentMismatches: mismatches,
        watermarkRegressions: 0,
        pageDigest: (firstPage ? "a" : "b").repeat(64),
        nextCursor: firstPage ? "cursor-next" : null,
        done: !firstPage,
        proof: {
          payload: { runId: body.runId, passNumber: body.passNumber, collection: "tenders" },
          signature: "c".repeat(64),
        },
        mismatchDiagnosticsAvailable: true,
        mismatchFieldSummary: {
          diagnosedRows: mismatches,
          differingFieldCounts: firstPage ? { atualizado_em: 2, objeto_compra: 1 } : { numero_compra: 1 },
          neonRevisionHigherRows: firstPage ? 2 : 0,
          neonUpdatedAtLaterRows: firstPage ? 2 : 1,
          neonEngineIdentityMatchesRows: firstPage ? 3 : 1,
          neonEngineRevisionMatchesRows: firstPage ? 2 : 1,
          neonEnginePayloadMatchesRows: firstPage ? 2 : 0,
          neonSourceFreshnessNotOlderRows: firstPage ? 3 : 1,
          neonSyncWatermarkNotOlderRows: firstPage ? 2 : 1,
          neonSequenceMatchesOfficialControlRows: firstPage ? 1 : 1,
          neonManualClassificationRows: firstPage ? 2 : 1,
          neonManualClassificationPreservedRows: firstPage ? 2 : 1,
          neonTargetAheadCoreSafeRows: firstPage ? 1 : 0,
          neonTargetAheadCoreSafeWithWatermarkRows: firstPage ? 1 : 0,
        },
      };
    }
    throw new Error("unexpected request");
  }, "11111111-1111-4111-8111-111111111111");

  assert.equal(result.contentMismatches, 4);
  assert.equal(result.mismatchDiagnosticsAvailable, true);
  assert.deepEqual(result.mismatchFieldSummary, {
    diagnosedRows: 4,
    differingFieldCounts: { atualizado_em: 2, objeto_compra: 1, numero_compra: 1 },
    neonRevisionHigherRows: 2,
    neonUpdatedAtLaterRows: 3,
    neonEngineIdentityMatchesRows: 4,
    neonEngineRevisionMatchesRows: 3,
    neonEnginePayloadMatchesRows: 2,
    neonSourceFreshnessNotOlderRows: 4,
    neonSyncWatermarkNotOlderRows: 3,
    neonSequenceMatchesOfficialControlRows: 2,
    neonManualClassificationRows: 3,
    neonManualClassificationPreservedRows: 3,
    neonTargetAheadCoreSafeRows: 1,
    neonTargetAheadCoreSafeWithWatermarkRows: 1,
  });
  assert.equal(JSON.stringify(result).includes("cursor-next"), false);
  assert.equal(requests.filter((body) => body.reconciliationPage).length, 2);
});

test("paged tender reconciliation rejects incomplete Engine evidence", async () => {
  const { reconcileRadarCollection } = await import("./backfill_radar_neon_homolog.mjs");
  const result = await reconcileRadarCollection("tenders", async (body) => {
    if (body.verify) return { sourceCount: 1, neonCount: 1, neonCountAtLeastSourceCount: true };
    if (body.reconciliationPage) {
      return {
        collection: "tenders",
        checkedRows: 1,
        missingRows: 0,
        contentMismatches: 1,
        watermarkRegressions: 0,
        pageDigest: "d".repeat(64),
        nextCursor: null,
        done: true,
        proof: {
          payload: { runId: body.runId, passNumber: body.passNumber, collection: "tenders" },
          signature: "e".repeat(64),
        },
        mismatchDiagnosticsAvailable: true,
        mismatchFieldSummary: {
          diagnosedRows: 1,
          differingFieldCounts: { atualizado_em: 1 },
          neonRevisionHigherRows: 0,
          neonUpdatedAtLaterRows: 1,
          neonEngineIdentityMatchesRows: 1,
          neonEngineRevisionMatchesRows: 1,
          neonEnginePayloadMatchesRows: 1,
          neonSourceFreshnessNotOlderRows: 1,
          neonSyncWatermarkNotOlderRows: 1,
        },
      };
    }
    throw new Error("unexpected request");
  }, "22222222-2222-4222-8222-222222222222");

  assert.equal(result.mismatchDiagnosticsAvailable, false);
  assert.equal(result.mismatchFieldSummary, null);
});
