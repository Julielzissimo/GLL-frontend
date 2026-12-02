import assert from "node:assert/strict";
import test from "node:test";

import {
  isRadarBackfillFinalized,
  radarBackfillReconciliationDiagnostics,
  radarNeonCollectionsMissingCoverage,
  reconcileRadarCollection,
  reconcileRadarCollections,
  unverifiedRadarCollections,
} from "./backfill_radar_neon_homolog.mjs";

test("selective readiness skips broad writes only when every Neon collection already covers its source", () => {
  const collections = ["modalities", "states", "municipalities", "platforms", "domains", "tenders", "item_sync", "items", "coverage"];
  const checks = collections.map((collection) => ({
    collection,
    sourceCount: 10,
    neonCount: 12,
    neonCountAtLeastSourceCount: true,
  }));

  assert.deepEqual(radarNeonCollectionsMissingCoverage(checks), []);
  assert.deepEqual(radarNeonCollectionsMissingCoverage(checks.slice(1)), collections);
  assert.deepEqual(radarNeonCollectionsMissingCoverage(
    checks.map((check, index) => index === 1 ? { ...check, collection: "modalities" } : check),
  ), collections);
  assert.deepEqual(radarNeonCollectionsMissingCoverage(
    checks.map((check) => check.collection === "tenders" ? { ...check, neonCount: 9 } : check),
  ), ["tenders"]);
  assert.deepEqual(radarNeonCollectionsMissingCoverage(
    checks.map((check) => check.collection === "items" ? { ...check, neonCountAtLeastSourceCount: false } : check),
  ), ["items"]);
});

function withPageProof(body, page) {
  return {
    ...page,
    proof: {
      payload: {
        version: 1,
        runId: body.runId,
        passNumber: body.passNumber,
        collection: body.collection,
        cursor: body.cursor,
        nextCursor: page.nextCursor,
        checkedRows: page.checkedRows,
        missingRows: page.missingRows,
        contentMismatches: page.contentMismatches,
        watermarkRegressions: page.watermarkRegressions,
        pageDigest: page.pageDigest,
        readSource: "supabase",
        done: page.done,
      },
      signature: "e".repeat(64),
    },
  };
}

test("backfill reconciliation accepts only known collections from HTTP 409", () => {
  const error = Object.assign(new Error("incomplete"), {
    status: 409,
    payload: { unverifiedCollections: ["items", "coverage", "unknown", "items", "tenders"] },
  });

  assert.deepEqual(unverifiedRadarCollections(error), ["items", "coverage", "tenders"]);
});

test("backfill reconciliation ignores non-conflict and malformed responses", () => {
  assert.deepEqual(unverifiedRadarCollections({ status: 503, payload: { unverifiedCollections: ["items"] } }), []);
  assert.deepEqual(unverifiedRadarCollections({ status: 409, payload: { unverifiedCollections: "items" } }), []);
  assert.deepEqual(unverifiedRadarCollections({ status: 409, payload: { unverifiedCollections: ["radar_licitacoes"] } }), []);
});

test("content reconciliation retries the collection returned by the finalizer", () => {
  assert.deepEqual(unverifiedRadarCollections({ status: 409, payload: { collection: "items" } }), ["items"]);
  assert.deepEqual(unverifiedRadarCollections({ status: 409, payload: { collection: "unknown" } }), []);
});

test("reconciliation diagnostics expose only safe collection counts", () => {
  const details = radarBackfillReconciliationDiagnostics({
    status: 409,
    payload: {
      collection: "items",
      sourceCount: 65_481,
      neonCount: 65_481,
      checkedRows: 65_481,
      missingRows: 0,
      contentMismatches: 1,
      stableDuringReconciliation: false,
      rowKey: "must not be exposed",
      sourceValue: "must not be exposed",
    },
  });

  assert.deepEqual(details, {
    collection: "items",
    sourceCount: 65_481,
    neonCount: 65_481,
    checkedRows: 65_481,
    missingRows: 0,
    contentMismatches: 1,
    mismatchDiagnosticsAvailable: false,
    diagnosedMismatchRows: null,
    differingFieldCounts: {},
    differingFieldNames: [],
    neonRevisionHigherRows: null,
    neonRevisionNotHigherRows: null,
    neonUpdatedAtLaterRows: null,
    neonUpdatedAtNotLaterRows: null,
    neonEngineIdentityMatchesRows: null,
    neonEngineRevisionMatchesRows: null,
    neonEnginePayloadMatchesRows: null,
    neonSourceFreshnessNotOlderRows: null,
    neonSyncWatermarkNotOlderRows: null,
    neonSequenceMatchesOfficialControlRows: null,
    neonManualClassificationRows: null,
    neonManualClassificationPreservedRows: null,
    neonTargetAheadCoreSafeRows: null,
    neonTargetAheadCoreSafeWithWatermarkRows: null,
    stableDuringReconciliation: false,
  });
  assert.equal(radarBackfillReconciliationDiagnostics({
    status: 409,
    payload: { collection: "unknown", contentMismatches: 1 },
  }), null);
  assert.equal(radarBackfillReconciliationDiagnostics({
    status: 503,
    payload: { collection: "items", contentMismatches: 1 },
  }), null);
});

test("backfill finalization validates every collection from the content reconciliation response", () => {
  const collections = ["modalities", "states", "municipalities", "platforms", "domains", "tenders", "item_sync", "items", "coverage"];
  const result = {
    ready: true,
    reconciliation: "source_content_matches_and_target_watermarks_are_monotonic",
    stableAcrossPasses: true,
    verifiedCollections: collections.map((collection) => ({ collection, checkedRows: 1 })),
  };

  assert.equal(isRadarBackfillFinalized(result), true);
  assert.equal(isRadarBackfillFinalized({ ...result, reconciliation: "source_rows_and_contract_fields_match" }), false);
  assert.equal(isRadarBackfillFinalized({ ...result, verifiedCollections: collections.length }), false);
  assert.equal(isRadarBackfillFinalized({ ...result, verifiedCollections: result.verifiedCollections.slice(1) }), false);
  assert.equal(isRadarBackfillFinalized({ ...result, verifiedCollections: [...result.verifiedCollections.slice(1), result.verifiedCollections[1]] }), false);
  assert.equal(isRadarBackfillFinalized({ ...result, stableAcrossPasses: false }), false);
});

test("tender diagnostics expose aggregate engine identity and freshness evidence only", () => {
  const diagnostics = radarBackfillReconciliationDiagnostics({
    status: 409,
    payload: {
      collection: "tenders",
      contentMismatches: 2,
      mismatchDiagnosticsAvailable: true,
      mismatchFieldSummary: {
        diagnosedRows: 2,
        differingFieldCounts: { atualizado_em: 2 },
        neonRevisionHigherRows: 0,
        neonUpdatedAtLaterRows: 2,
        neonEngineIdentityMatchesRows: 2,
        neonEngineRevisionMatchesRows: 2,
        neonEnginePayloadMatchesRows: 2,
        neonSourceFreshnessNotOlderRows: 2,
        neonSyncWatermarkNotOlderRows: 1,
        neonSequenceMatchesOfficialControlRows: 2,
        neonManualClassificationRows: 0,
        neonManualClassificationPreservedRows: 0,
        neonTargetAheadCoreSafeRows: 2,
        neonTargetAheadCoreSafeWithWatermarkRows: 1,
      },
    },
  });

  assert.equal(diagnostics.neonEngineIdentityMatchesRows, 2);
  assert.equal(diagnostics.neonEngineRevisionMatchesRows, 2);
  assert.equal(diagnostics.neonEnginePayloadMatchesRows, 2);
  assert.equal(diagnostics.neonSourceFreshnessNotOlderRows, 2);
  assert.equal(diagnostics.neonSyncWatermarkNotOlderRows, 1);
  assert.equal(diagnostics.neonSequenceMatchesOfficialControlRows, 2);
  assert.equal(diagnostics.neonManualClassificationRows, 0);
  assert.equal(diagnostics.neonManualClassificationPreservedRows, 0);
  assert.equal(diagnostics.neonTargetAheadCoreSafeRows, 2);
  assert.equal(diagnostics.neonTargetAheadCoreSafeWithWatermarkRows, 1);
  assert.equal(JSON.stringify(diagnostics).includes("numero_controle_pncp"), false);
  assert.equal(JSON.stringify(diagnostics).includes("sourceValue"), false);
});

test("reconciliation walks each page twice and compares stable content digests", async () => {
  const pageCalls = [];
  const request = async (body) => {
    if (body.verify) {
      return { collection: "items", sourceCount: 1001, neonCount: 1200, neonCountAtLeastSourceCount: true };
    }
    pageCalls.push({ cursor: body.cursor, passPage: pageCalls.length % 2 });
    const firstPage = body.cursor === null;
    return withPageProof(body, {
      collection: "items",
      checkedRows: firstPage ? 1000 : 1,
      missingRows: 0,
      contentMismatches: 0,
      watermarkRegressions: 0,
      pageDigest: firstPage ? "a".repeat(64) : "b".repeat(64),
      nextCursor: firstPage ? "cursor-1000" : null,
      done: !firstPage,
    });
  };

  const check = await reconcileRadarCollection("items", request);

  assert.equal(check.stable, true);
  assert.equal(check.checkedRows, 1001);
  assert.equal(check.neonCount, 1200);
  assert.deepEqual(pageCalls.map(({ cursor }) => cursor), [null, "cursor-1000", null, "cursor-1000"]);
  assert.equal(check.reconciliationProofs.length, 4);
  assert.deepEqual(check.reconciliationProofs.map(({ payload }) => payload.passNumber), [1, 1, 2, 2]);
});

test("reconciliation stops before the second pass when a page has missing or divergent rows", async () => {
  let pageCalls = 0;
  const request = async (body) => {
    if (body.verify) {
      return { collection: "items", sourceCount: 2, neonCount: 2, neonCountAtLeastSourceCount: true };
    }
    pageCalls += 1;
    return withPageProof(body, {
      collection: "items",
      checkedRows: 2,
      missingRows: 1,
      contentMismatches: 1,
      watermarkRegressions: 1,
      pageDigest: "c".repeat(64),
      nextCursor: null,
      done: true,
    });
  };

  const check = await reconcileRadarCollection("items", request);

  assert.equal(check.stable, false);
  assert.equal(check.missingRows, 1);
  assert.equal(check.contentMismatches, 1);
  assert.equal(check.watermarkRegressions, 1);
  assert.equal(pageCalls, 1);
});

test("all Radar collections are reconciled without bypassing a failed collection", async () => {
  const checks = await reconcileRadarCollections(async (body) => {
    if (body.verify) {
      return { collection: body.collection, sourceCount: 0, neonCount: 0, neonCountAtLeastSourceCount: true };
    }
    return withPageProof(body, {
      collection: body.collection,
      checkedRows: 0,
      missingRows: 0,
      contentMismatches: 0,
      watermarkRegressions: 0,
      pageDigest: "d".repeat(64),
      nextCursor: null,
      done: true,
    });
  });

  assert.equal(checks.length, 9);
  assert.equal(checks.every((check) => check.stable), true);
});
