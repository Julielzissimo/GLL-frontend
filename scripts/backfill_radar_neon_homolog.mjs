import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const SUPABASE_CONFIG_PATH = new URL("./build-web.mjs", import.meta.url);
const FUNCTION_NAME = "radar-neon-backfill";
const MAX_FINALIZATION_RECONCILIATION_ROUNDS = 2;
const SUPABASE_PROJECTS = {
  homolog: "dwotbzrjcetizyygzoty",
  production: "siqsjxohpcrujobkbshn",
};
const COLLECTIONS = [
  "modalities",
  "states",
  "municipalities",
  "platforms",
  "domains",
  "tenders",
  "item_sync",
  "items",
  "coverage",
];
const MAX_PAGES_PER_COLLECTION = 100_000;

class RadarHttpError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = "RadarHttpError";
    this.status = status;
    this.payload = payload;
  }
}

export function unverifiedRadarCollections(error) {
  if (error?.status !== 409) return [];
  const candidates = Array.isArray(error.payload?.unverifiedCollections)
    ? [...error.payload.unverifiedCollections]
    : [];
  if (typeof error.payload?.collection === "string") candidates.push(error.payload.collection);
  return [...new Set(candidates.filter((value) => COLLECTIONS.includes(value)))];
}

export function radarBackfillReconciliationDiagnostics(error) {
  if (error?.status !== 409 || !COLLECTIONS.includes(error.payload?.collection)) return null;
  const payload = error.payload;
  const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const contentMismatches = count(payload.contentMismatches);
  const rawSummary = payload.mismatchFieldSummary;
  const diagnosedRows = count(rawSummary?.diagnosedRows);
  const differingFieldCounts = {};
  let fieldCountsValid = rawSummary?.differingFieldCounts
    && typeof rawSummary.differingFieldCounts === "object"
    && !Array.isArray(rawSummary.differingFieldCounts);
  if (fieldCountsValid) {
    for (const [field, rows] of Object.entries(rawSummary.differingFieldCounts)) {
      const safeCount = count(rows);
      if (!/^[a-z][a-z0-9_]{0,63}$/u.test(field) || safeCount === null
        || diagnosedRows === null || safeCount > diagnosedRows) {
        fieldCountsValid = false;
      } else {
        differingFieldCounts[field] = safeCount;
      }
    }
  }
  const neonRevisionHigherRows = count(rawSummary?.neonRevisionHigherRows);
  const neonUpdatedAtLaterRows = count(rawSummary?.neonUpdatedAtLaterRows);
  const neonEngineIdentityMatchesRows = count(rawSummary?.neonEngineIdentityMatchesRows);
  const neonEngineRevisionMatchesRows = count(rawSummary?.neonEngineRevisionMatchesRows);
  const neonEnginePayloadMatchesRows = count(rawSummary?.neonEnginePayloadMatchesRows);
  const neonSourceFreshnessNotOlderRows = count(rawSummary?.neonSourceFreshnessNotOlderRows);
  const neonSyncWatermarkNotOlderRows = count(rawSummary?.neonSyncWatermarkNotOlderRows);
  const neonSequenceMatchesOfficialControlRows = count(rawSummary?.neonSequenceMatchesOfficialControlRows);
  const neonManualClassificationRows = count(rawSummary?.neonManualClassificationRows);
  const neonManualClassificationPreservedRows = count(rawSummary?.neonManualClassificationPreservedRows);
  const neonTargetAheadCoreSafeRows = count(rawSummary?.neonTargetAheadCoreSafeRows);
  const neonTargetAheadCoreSafeWithWatermarkRows = count(rawSummary?.neonTargetAheadCoreSafeWithWatermarkRows);
  const mismatchDiagnosticsComplete = payload.mismatchDiagnosticsAvailable === true
    && contentMismatches !== null
    && contentMismatches > 0
    && diagnosedRows === contentMismatches
    && fieldCountsValid
    && (payload.collection !== "tenders"
      || (neonRevisionHigherRows !== null && neonRevisionHigherRows <= diagnosedRows))
    && neonUpdatedAtLaterRows !== null && neonUpdatedAtLaterRows <= diagnosedRows
    && (payload.collection !== "tenders"
      || [
        neonEngineIdentityMatchesRows,
        neonEngineRevisionMatchesRows,
        neonEnginePayloadMatchesRows,
        neonSourceFreshnessNotOlderRows,
        neonSyncWatermarkNotOlderRows,
        neonSequenceMatchesOfficialControlRows,
        neonManualClassificationRows,
        neonManualClassificationPreservedRows,
        neonTargetAheadCoreSafeRows,
        neonTargetAheadCoreSafeWithWatermarkRows,
      ].every((rows) => rows !== null && rows <= diagnosedRows))
    && (payload.collection !== "tenders"
      || (neonManualClassificationRows !== null
        && neonManualClassificationPreservedRows !== null
        && neonManualClassificationPreservedRows <= neonManualClassificationRows));
  return {
    collection: payload.collection,
    sourceCount: count(payload.sourceCount),
    neonCount: count(payload.neonCount),
    checkedRows: count(payload.checkedRows),
    missingRows: count(payload.missingRows),
    contentMismatches,
    mismatchDiagnosticsAvailable: mismatchDiagnosticsComplete,
    diagnosedMismatchRows: mismatchDiagnosticsComplete ? diagnosedRows : null,
    differingFieldCounts: mismatchDiagnosticsComplete ? differingFieldCounts : {},
    differingFieldNames: mismatchDiagnosticsComplete ? Object.keys(differingFieldCounts).sort() : [],
    neonRevisionHigherRows: mismatchDiagnosticsComplete && payload.collection === "tenders" ? neonRevisionHigherRows : null,
    neonRevisionNotHigherRows: mismatchDiagnosticsComplete && payload.collection === "tenders" && neonRevisionHigherRows !== null
      ? diagnosedRows - neonRevisionHigherRows
      : null,
    neonUpdatedAtLaterRows: mismatchDiagnosticsComplete ? neonUpdatedAtLaterRows : null,
    neonUpdatedAtNotLaterRows: mismatchDiagnosticsComplete && neonUpdatedAtLaterRows !== null
      ? diagnosedRows - neonUpdatedAtLaterRows
      : null,
    neonEngineIdentityMatchesRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonEngineIdentityMatchesRows !== null && neonEngineIdentityMatchesRows <= diagnosedRows
      ? neonEngineIdentityMatchesRows
      : null,
    neonEngineRevisionMatchesRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonEngineRevisionMatchesRows !== null && neonEngineRevisionMatchesRows <= diagnosedRows
      ? neonEngineRevisionMatchesRows
      : null,
    neonEnginePayloadMatchesRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonEnginePayloadMatchesRows !== null && neonEnginePayloadMatchesRows <= diagnosedRows
      ? neonEnginePayloadMatchesRows
      : null,
    neonSourceFreshnessNotOlderRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonSourceFreshnessNotOlderRows !== null && neonSourceFreshnessNotOlderRows <= diagnosedRows
      ? neonSourceFreshnessNotOlderRows
      : null,
    neonSyncWatermarkNotOlderRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonSyncWatermarkNotOlderRows !== null && neonSyncWatermarkNotOlderRows <= diagnosedRows
      ? neonSyncWatermarkNotOlderRows
      : null,
    neonSequenceMatchesOfficialControlRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonSequenceMatchesOfficialControlRows !== null
        && neonSequenceMatchesOfficialControlRows <= diagnosedRows
      ? neonSequenceMatchesOfficialControlRows
      : null,
    neonManualClassificationRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonManualClassificationRows !== null && neonManualClassificationRows <= diagnosedRows
      ? neonManualClassificationRows
      : null,
    neonManualClassificationPreservedRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonManualClassificationPreservedRows !== null
        && neonManualClassificationRows !== null
        && neonManualClassificationPreservedRows <= neonManualClassificationRows
      ? neonManualClassificationPreservedRows
      : null,
    neonTargetAheadCoreSafeRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonTargetAheadCoreSafeRows !== null && neonTargetAheadCoreSafeRows <= diagnosedRows
      ? neonTargetAheadCoreSafeRows
      : null,
    neonTargetAheadCoreSafeWithWatermarkRows: mismatchDiagnosticsComplete && payload.collection === "tenders"
        && neonTargetAheadCoreSafeWithWatermarkRows !== null
        && neonTargetAheadCoreSafeWithWatermarkRows <= diagnosedRows
      ? neonTargetAheadCoreSafeWithWatermarkRows
      : null,
    stableDuringReconciliation: typeof payload.stableDuringReconciliation === "boolean"
      ? payload.stableDuringReconciliation
      : null,
  };
}

export function radarAuditTenderMismatchDiagnostics(check) {
  if (check?.collection !== "tenders") return null;
  const summary = radarBackfillReconciliationDiagnostics({
    status: 409,
    payload: check,
  });
  if (!summary?.mismatchDiagnosticsAvailable || summary.diagnosedMismatchRows === null) return null;
  return {
    diagnosedRows: summary.diagnosedMismatchRows,
    totalMismatches: summary.contentMismatches,
    differingFieldCounts: summary.differingFieldCounts,
    differingFieldNames: summary.differingFieldNames,
    neonRevisionHigherRows: summary.neonRevisionHigherRows,
    neonRevisionNotHigherRows: summary.neonRevisionNotHigherRows,
    neonUpdatedAtLaterRows: summary.neonUpdatedAtLaterRows,
    neonUpdatedAtNotLaterRows: summary.neonUpdatedAtNotLaterRows,
    neonEngineIdentityMatchesRows: summary.neonEngineIdentityMatchesRows,
    neonEngineRevisionMatchesRows: summary.neonEngineRevisionMatchesRows,
    neonEnginePayloadMatchesRows: summary.neonEnginePayloadMatchesRows,
    neonSourceFreshnessNotOlderRows: summary.neonSourceFreshnessNotOlderRows,
    neonSyncWatermarkNotOlderRows: summary.neonSyncWatermarkNotOlderRows,
    neonSequenceMatchesOfficialControlRows: summary.neonSequenceMatchesOfficialControlRows,
    neonManualClassificationRows: summary.neonManualClassificationRows,
    neonManualClassificationPreservedRows: summary.neonManualClassificationPreservedRows,
    neonTargetAheadCoreSafeRows: summary.neonTargetAheadCoreSafeRows,
    neonTargetAheadCoreSafeWithWatermarkRows: summary.neonTargetAheadCoreSafeWithWatermarkRows,
  };
}

export function radarAuditItemSyncMismatchDiagnostics(check) {
  if (check?.collection !== "item_sync") return null;
  const summary = radarBackfillReconciliationDiagnostics({
    status: 409,
    payload: check,
  });
  if (!summary?.mismatchDiagnosticsAvailable || summary.diagnosedMismatchRows === null) return null;
  return {
    diagnosedRows: summary.diagnosedMismatchRows,
    totalMismatches: summary.contentMismatches,
    differingFieldCounts: summary.differingFieldCounts,
    differingFieldNames: summary.differingFieldNames,
    neonUpdatedAtLaterRows: summary.neonUpdatedAtLaterRows,
    neonUpdatedAtNotLaterRows: summary.neonUpdatedAtNotLaterRows,
  };
}

export function isRadarBackfillFinalized(result) {
  if (result?.ready !== true
    || result?.reconciliation !== "source_content_matches_and_target_watermarks_are_monotonic"
    || result?.stableAcrossPasses !== true
    || !Array.isArray(result?.verifiedCollections)) return false;
  const verified = result.verifiedCollections.map((entry) =>
    typeof entry === "string" ? entry : entry?.collection
  );
  return verified.length === COLLECTIONS.length
    && new Set(verified).size === COLLECTIONS.length
    && COLLECTIONS.every((collection) => verified.includes(collection));
}

function requiredEnvironment(name, environment) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configure ${name} no ambiente ${environment}.`);
  return value;
}

export async function readSupabaseConfig(environment) {
  if (!Object.hasOwn(SUPABASE_PROJECTS, environment)) throw new Error("Ambiente de backfill inválido.");
  const source = await readFile(SUPABASE_CONFIG_PATH, "utf8");
  const block = source.match(new RegExp(`${environment}:\\s*\\{([\\s\\S]*?)\\n\\s{2}\\},`, "u"))?.[1];
  if (!block) throw new Error(`Não foi possível identificar a configuração Supabase de ${environment}.`);
  const supabaseUrl = block.match(/supabaseUrl:\s*["']([^"']+)["']/u)?.[1];
  const publishableKey = block.match(/supabaseAnonKey:\s*["']([^"']+)["']/u)?.[1];
  const expectedHost = `${SUPABASE_PROJECTS[environment]}.supabase.co`;
  if (!supabaseUrl || new URL(supabaseUrl).hostname !== expectedHost
    || !publishableKey?.startsWith("sb_publishable_")) {
    throw new Error(`A configuração pública Supabase de ${environment} está incompleta ou aponta a outro projeto.`);
  }
  return { supabaseUrl, publishableKey };
}

export async function fetchJson(url, options, label) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, options);
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const message = typeof result?.error === "string" ? result.error : `HTTP ${response.status}`;
        throw new RadarHttpError(`${label}: ${message}`, response.status, result);
      }
      return result;
    } catch (error) {
      if (error instanceof RadarHttpError && error.status < 500 && error.status !== 429) throw error;
      lastError = error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`${label}: falha de rede.`);
}

async function syncCollection(collection, supabaseUrl, functionHeaders) {
  let cursor = null;
  let totalProcessed = 0;
  for (let page = 1; page <= MAX_PAGES_PER_COLLECTION; page += 1) {
    const result = await fetchJson(
      `${supabaseUrl}/functions/v1/${FUNCTION_NAME}`,
      {
        method: "POST",
        headers: functionHeaders,
        body: JSON.stringify({ collection, cursor }),
      },
      `Backfill ${collection}`,
    );
    totalProcessed += Number(result?.processed || 0);
    process.stdout.write(`${collection}: lote ${page}, ${Number(result?.read || 0)} lidos, ${totalProcessed} aplicados.\n`);
    if (result?.done === true) return;
    if (!result?.nextCursor || JSON.stringify(result.nextCursor) === JSON.stringify(cursor)) {
      throw new Error(`O cursor de ${collection} não avançou; o backfill foi interrompido com segurança.`);
    }
    cursor = result.nextCursor;
    if (page === MAX_PAGES_PER_COLLECTION) throw new Error(`Limite de páginas atingido em ${collection}.`);
  }
}

async function verifyCollection(collection, supabaseUrl, functionHeaders) {
  const result = await fetchJson(
    `${supabaseUrl}/functions/v1/${FUNCTION_NAME}`,
    {
      method: "POST",
      headers: functionHeaders,
      body: JSON.stringify({ collection, verify: true }),
    },
    `Conferência ${collection}`,
  );
  process.stdout.write(`${collection}: Supabase ${result?.sourceCount}; Neon ${result?.neonCount}.\n`);
  return result;
}

function isNonnegativeSafeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function radarNeonCollectionsMissingCoverage(checks, collections = COLLECTIONS) {
  if (!Array.isArray(checks) || checks.length !== collections.length) return [...collections];
  const byCollection = new Map();
  for (const check of checks) {
    if (!check || typeof check !== "object" || Array.isArray(check)
      || typeof check.collection !== "string" || !collections.includes(check.collection)
      || byCollection.has(check.collection)) return [...collections];
    byCollection.set(check.collection, check);
  }
  return collections.filter((collection) => {
    const check = byCollection.get(collection);
    return !check
      || !isNonnegativeSafeInteger(check.sourceCount)
      || !isNonnegativeSafeInteger(check.neonCount)
      || check.neonCount < check.sourceCount
      || check.neonCountAtLeastSourceCount !== true;
  });
}

function hasNoRadarReconciliationDivergence(check) {
  return check?.stable === true
    && isNonnegativeSafeInteger(check.sourceCount)
    && isNonnegativeSafeInteger(check.neonCount)
    && check.neonCount >= check.sourceCount
    && check.checkedRows === check.sourceCount
    && check.missingRows === 0
    && check.contentMismatches === 0
    && check.watermarkRegressions === 0;
}

async function scanRadarReconciliationPass(collection, request, runId, passNumber) {
  let cursor = null;
  let checkedRows = 0;
  let missingRows = 0;
  let contentMismatches = 0;
  let watermarkRegressions = 0;
  let mismatchDiagnosticsAvailable = true;
  const mismatchFieldSummary = {
    diagnosedRows: 0,
    differingFieldCounts: {},
    neonRevisionHigherRows: 0,
    neonUpdatedAtLaterRows: 0,
    neonEngineIdentityMatchesRows: 0,
    neonEngineRevisionMatchesRows: 0,
    neonEnginePayloadMatchesRows: 0,
    neonSourceFreshnessNotOlderRows: 0,
    neonSyncWatermarkNotOlderRows: 0,
    neonSequenceMatchesOfficialControlRows: 0,
    neonManualClassificationRows: 0,
    neonManualClassificationPreservedRows: 0,
    neonTargetAheadCoreSafeRows: 0,
    neonTargetAheadCoreSafeWithWatermarkRows: 0,
  };
  const tenderEvidenceFields = [
    "neonEngineIdentityMatchesRows",
    "neonEngineRevisionMatchesRows",
    "neonEnginePayloadMatchesRows",
    "neonSourceFreshnessNotOlderRows",
    "neonSyncWatermarkNotOlderRows",
    "neonSequenceMatchesOfficialControlRows",
    "neonManualClassificationRows",
    "neonManualClassificationPreservedRows",
    "neonTargetAheadCoreSafeRows",
    "neonTargetAheadCoreSafeWithWatermarkRows",
  ];
  const pageDigests = [];
  const proofs = [];

  for (let pageNumber = 1; pageNumber <= MAX_PAGES_PER_COLLECTION; pageNumber += 1) {
    const page = await request(
      { collection, reconciliationPage: true, cursor, runId, passNumber },
      `Reconciliação ${collection}, página ${pageNumber}`,
    );
    if (page?.collection !== collection
      || !isNonnegativeSafeInteger(page.checkedRows)
      || page.checkedRows > 1000
      || !isNonnegativeSafeInteger(page.missingRows)
      || !isNonnegativeSafeInteger(page.contentMismatches)
      || !isNonnegativeSafeInteger(page.watermarkRegressions)
      || typeof page.done !== "boolean"
      || typeof page.pageDigest !== "string"
      || !/^[a-f0-9]{64}$/iu.test(page.pageDigest)
      || page.proof?.payload?.runId !== runId
      || page.proof?.payload?.passNumber !== passNumber
      || page.proof?.payload?.collection !== collection
      || typeof page.proof?.signature !== "string"
      || !/^[a-f0-9]{64}$/iu.test(page.proof.signature)) {
      throw new Error(`A reconciliação de ${collection} retornou uma página inválida.`);
    }

    checkedRows += page.checkedRows;
    missingRows += page.missingRows;
    contentMismatches += page.contentMismatches;
    watermarkRegressions += page.watermarkRegressions;
    if (page.checkedRows > 0) pageDigests.push(page.pageDigest);
    proofs.push(page.proof);
    if (page.contentMismatches > 0 && (collection === "tenders" || collection === "item_sync")) {
      const pageSummary = page.mismatchFieldSummary;
      const pageDiagnosedRows = isNonnegativeSafeInteger(pageSummary?.diagnosedRows)
        ? pageSummary.diagnosedRows
        : null;
      const pageRevisionHigherRows = isNonnegativeSafeInteger(pageSummary?.neonRevisionHigherRows)
        ? pageSummary.neonRevisionHigherRows
        : null;
      const pageUpdatedLaterRows = isNonnegativeSafeInteger(pageSummary?.neonUpdatedAtLaterRows)
        ? pageSummary.neonUpdatedAtLaterRows
        : null;
      const pageTenderEvidence = Object.fromEntries(tenderEvidenceFields.map((field) => [
        field,
        isNonnegativeSafeInteger(pageSummary?.[field]) ? pageSummary[field] : null,
      ]));
      const validPageTenderEvidence = collection !== "tenders"
        || Object.values(pageTenderEvidence).every((rows) => rows !== null && rows <= pageDiagnosedRows);
      const fieldCounts = pageSummary?.differingFieldCounts;
      const validFieldCounts = fieldCounts && typeof fieldCounts === "object" && !Array.isArray(fieldCounts)
        && Object.entries(fieldCounts).every(([field, rows]) => /^[a-z][a-z0-9_]{0,63}$/u.test(field)
          && isNonnegativeSafeInteger(rows) && rows <= pageDiagnosedRows);
      if (page.mismatchDiagnosticsAvailable !== true || pageDiagnosedRows !== page.contentMismatches
        || pageRevisionHigherRows === null || pageRevisionHigherRows > pageDiagnosedRows
        || pageUpdatedLaterRows === null || pageUpdatedLaterRows > pageDiagnosedRows
        || !validPageTenderEvidence
        || !validFieldCounts) {
        mismatchDiagnosticsAvailable = false;
      } else {
        mismatchFieldSummary.diagnosedRows += pageDiagnosedRows;
        mismatchFieldSummary.neonRevisionHigherRows += pageRevisionHigherRows;
        mismatchFieldSummary.neonUpdatedAtLaterRows += pageUpdatedLaterRows;
        if (collection === "tenders") {
          for (const field of tenderEvidenceFields) mismatchFieldSummary[field] += pageTenderEvidence[field];
        }
        for (const [field, rows] of Object.entries(fieldCounts)) {
          mismatchFieldSummary.differingFieldCounts[field] =
            (mismatchFieldSummary.differingFieldCounts[field] ?? 0) + rows;
        }
      }
    }

    if (page.done) break;
    if (!page.nextCursor || JSON.stringify(page.nextCursor) === JSON.stringify(cursor)) {
      throw new Error(`O cursor da reconciliação de ${collection} não avançou.`);
    }
    cursor = page.nextCursor;
    if (pageNumber === MAX_PAGES_PER_COLLECTION) {
      throw new Error(`Limite de páginas atingido na reconciliação de ${collection}.`);
    }
  }

  return {
    checkedRows,
    missingRows,
    contentMismatches,
    watermarkRegressions,
    pageDigests,
    proofs,
    mismatchDiagnosticsAvailable: (collection === "tenders" || collection === "item_sync")
      && contentMismatches > 0 && mismatchDiagnosticsAvailable
      && mismatchFieldSummary.diagnosedRows === contentMismatches,
    mismatchFieldSummary: (collection === "tenders" || collection === "item_sync")
        && contentMismatches > 0 && mismatchDiagnosticsAvailable
        && mismatchFieldSummary.diagnosedRows === contentMismatches
      ? mismatchFieldSummary
      : null,
  };
}

export async function reconcileRadarCollection(collection, request, runId = crypto.randomUUID()) {
  if (!COLLECTIONS.includes(collection) || typeof request !== "function"
    || typeof runId !== "string" || !/^[0-9a-f-]{36}$/iu.test(runId)) {
    throw new Error("Coleção ou cliente de reconciliação inválido.");
  }

  const before = await request({ collection, verify: true }, `Contagem inicial ${collection}`);
  if (!isNonnegativeSafeInteger(before?.sourceCount)
    || !isNonnegativeSafeInteger(before?.neonCount)
    || typeof before?.neonCountAtLeastSourceCount !== "boolean") {
    throw new Error(`A contagem inicial de ${collection} é inválida.`);
  }
  if (!before.neonCountAtLeastSourceCount) {
    return {
      ...before,
      checkedRows: 0,
      missingRows: before.sourceCount,
      contentMismatches: 0,
      watermarkRegressions: 0,
      mismatchDiagnosticsAvailable: false,
      mismatchFieldSummary: null,
      stable: false,
    };
  }

  const firstPass = await scanRadarReconciliationPass(collection, request, runId, 1);
  const firstPassClean = firstPass.checkedRows === before.sourceCount
    && firstPass.missingRows === 0
    && firstPass.contentMismatches === 0
    && firstPass.watermarkRegressions === 0;
  if (!firstPassClean) {
    const after = await request({ collection, verify: true }, `Contagem final ${collection}`);
    return {
      ...after,
      ...firstPass,
      mismatchDiagnosticsAvailable: firstPass.mismatchDiagnosticsAvailable,
      stable: false,
    };
  }

  const secondPass = await scanRadarReconciliationPass(collection, request, runId, 2);
  const after = await request({ collection, verify: true }, `Contagem final ${collection}`);
  const stable = after?.sourceCount === before.sourceCount
    && after?.neonCountAtLeastSourceCount === true
    && secondPass.checkedRows === before.sourceCount
    && secondPass.missingRows === 0
    && secondPass.contentMismatches === 0
    && secondPass.watermarkRegressions === 0
    && JSON.stringify(firstPass.pageDigests) === JSON.stringify(secondPass.pageDigests);
  return {
    ...after,
    ...secondPass,
    reconciliationProofs: [...firstPass.proofs, ...secondPass.proofs],
    stable,
  };
}

export async function reconcileRadarCollections(request, runId = crypto.randomUUID()) {
  return Promise.all(COLLECTIONS.map((collection) => reconcileRadarCollection(collection, request, runId)));
}

export async function auditRadarNeonCollections(supabaseUrl, functionHeaders) {
  const request = (body, label) => fetchJson(
    `${supabaseUrl}/functions/v1/${FUNCTION_NAME}`,
    { method: "POST", headers: functionHeaders, body: JSON.stringify(body) },
    label,
  );
  const [ingestion, checks] = await Promise.all([
    request({ ingestionDiagnostics: true }, "Recibos de publicação do Radar Engine"),
    reconcileRadarCollections(request),
  ]);
  return {
    readSource: ingestion?.readSource,
    engineIngestion: ingestion?.engineIngestion,
    reconciled: ingestion?.readSource === "supabase" && checks.every(hasNoRadarReconciliationDivergence),
    checks,
  };
}

export async function runRadarNeonBackfill(environment, suppliedAuthorization = null, options = {}) {
  const skipSynchronization = options?.skipSynchronization === true;
  if (skipSynchronization && environment !== "homolog") {
    throw new Error("A validação seletiva sem sincronização está disponível somente em homologação.");
  }
  const { supabaseUrl, publishableKey } = await readSupabaseConfig(environment);
  const headers = { apikey: publishableKey, "content-type": "application/json" };
  let functionHeaders = headers;
  if (environment === "homolog") {
    if (suppliedAuthorization !== null) {
      if (typeof suppliedAuthorization !== "string" || !/^Bearer\s+\S+$/u.test(suppliedAuthorization)) {
        throw new Error("A sessão E2E compartilhada não é válida.");
      }
      functionHeaders = { ...headers, authorization: suppliedAuthorization };
    } else {
      const email = requiredEnvironment("GLL_E2E_EMAIL", environment);
      const password = requiredEnvironment("GLL_E2E_PASSWORD", environment);
      const session = await fetchJson(
        `${supabaseUrl}/auth/v1/token?grant_type=password`,
        { method: "POST", headers, body: JSON.stringify({ email, password }) },
        "Autenticação do administrador E2E",
      );
      const accessToken = session?.access_token;
      if (typeof accessToken !== "string" || !accessToken) throw new Error("A autenticação não retornou uma sessão válida.");
      functionHeaders = { ...headers, authorization: `Bearer ${accessToken}` };
    }
  } else if (environment === "production") {
    if (suppliedAuthorization !== null) throw new Error("Uma sessão E2E não pode ser usada em produção.");
    const backfillToken = requiredEnvironment("GLL_RADAR_BACKFILL_TOKEN", environment);
    functionHeaders = { ...headers, "x-radar-backfill-token": backfillToken };
  } else {
    throw new Error("Ambiente de backfill inválido.");
  }

  const requestFunction = (body, label) => fetchJson(
    `${supabaseUrl}/functions/v1/${FUNCTION_NAME}`,
    { method: "POST", headers: functionHeaders, body: JSON.stringify(body) },
    label,
  );

  let preverifiedChecks = null;
  if (skipSynchronization) {
    preverifiedChecks = await Promise.all(
      COLLECTIONS.map((collection) => verifyCollection(collection, supabaseUrl, functionHeaders)),
    );
    const incompleteCollections = radarNeonCollectionsMissingCoverage(preverifiedChecks);
    if (incompleteCollections.length) {
      throw new Error(
        `A cobertura do Neon está incompleta em: ${incompleteCollections.join(", ")}; `
        + "o backfill amplo não foi executado por esta operação seletiva.",
      );
    }
    process.stdout.write("As coleções do Neon já cobrem a origem; a validação seguirá sem regravar os dados.\n");
  } else {
    for (const collection of COLLECTIONS) await syncCollection(collection, supabaseUrl, functionHeaders);
  }

  let pendingCollections = COLLECTIONS;
  for (let round = 0; round <= MAX_FINALIZATION_RECONCILIATION_ROUNDS; round += 1) {
    if (round > 0) {
      if (skipSynchronization) {
        throw new Error(
          `A reconciliação mudou em: ${pendingCollections.join(", ")}; `
          + "o backfill amplo não foi repetido pelo caminho seletivo.",
        );
      }
      process.stdout.write(
        `Reconciliando coleções do Radar após novas alterações na origem: ${pendingCollections.join(", ")} (tentativa ${round}/${MAX_FINALIZATION_RECONCILIATION_ROUNDS}).\n`,
      );
      for (const collection of pendingCollections) await syncCollection(collection, supabaseUrl, functionHeaders);
    }

    const checks = preverifiedChecks ?? await Promise.all(
      COLLECTIONS.map((collection) => verifyCollection(collection, supabaseUrl, functionHeaders)),
    );
    preverifiedChecks = null;
    pendingCollections = checks
      .filter((check) => check?.neonCountAtLeastSourceCount !== true)
      .map((check) => check.collection)
      .filter((collection) => COLLECTIONS.includes(collection));
    if (pendingCollections.length) {
      if (skipSynchronization || round === MAX_FINALIZATION_RECONCILIATION_ROUNDS) {
        throw new Error(`A contagem do Neon continua incompleta em: ${pendingCollections.join(", ")}.`);
      }
      continue;
    }

    if (environment === "homolog") {
      const ingestion = await requestFunction(
        { ingestionDiagnostics: true },
        "Conferência da origem de leitura e recibos do Engine",
      );
      if (ingestion?.readSource !== "supabase") {
        throw new Error("A origem de leitura da homologação não é Supabase; readiness não foi alterada.");
      }

      const reconciliationRunId = crypto.randomUUID();
      const reconciledCollections = await reconcileRadarCollections(requestFunction, reconciliationRunId);
      pendingCollections = reconciledCollections
        .filter((check) => !hasNoRadarReconciliationDivergence(check))
        .map((check) => check.collection);
      for (const check of reconciledCollections) {
        process.stdout.write(
          `Reconciliação ${check.collection}: Supabase=${check.sourceCount}; Neon=${check.neonCount}; `
          + `verificadas=${check.checkedRows}; ausentes=${check.missingRows}; `
          + `divergências=${check.contentMismatches}; watermarks_regredidos=${check.watermarkRegressions}; `
          + `estável=${check.stable}.\n`,
        );
      }
      if (pendingCollections.length) {
        if (skipSynchronization) {
          throw new Error(
            `A reconciliação estrita segue pendente em: ${pendingCollections.join(", ")}; `
            + "o backfill amplo não foi repetido pelo caminho seletivo.",
          );
        }
        if (round === MAX_FINALIZATION_RECONCILIATION_ROUNDS) {
          throw new Error(`A reconciliação continua pendente em: ${pendingCollections.join(", ")}.`);
        }
        continue;
      }

      const finalized = await requestFunction({
        markReady: true,
        runId: reconciliationRunId,
        reconciliationProofs: reconciledCollections.flatMap((check) => check.reconciliationProofs ?? []),
      }, "Marcação de readiness do Neon após reconciliação estável");
      if (!isRadarBackfillFinalized(finalized) || finalized.readSource !== "supabase") {
        throw new Error("O Neon não confirmou readiness; a origem de leitura continua no Supabase.");
      }
      process.stdout.write(
        `Backfill conferido; readiness do Neon confirmada em homologação. `
        + `Origem de leitura: ${finalized.readSource}.\n`,
      );
      return;
    }

    let finalized;
    try {
      finalized = await fetchJson(
        `${supabaseUrl}/functions/v1/${FUNCTION_NAME}`,
        {
          method: "POST",
          headers: functionHeaders,
          body: JSON.stringify({ finalize: true }),
        },
        "Ativação da leitura Neon",
      );
    } catch (error) {
      const diagnostics = radarBackfillReconciliationDiagnostics(error);
      if (diagnostics) {
        process.stdout.write(
          `Reconciliação ${diagnostics.collection}: `
          + `Supabase=${diagnostics.sourceCount ?? "indisponível"}; `
          + `Neon=${diagnostics.neonCount ?? "indisponível"}; `
          + `verificadas=${diagnostics.checkedRows ?? "indisponível"}; `
          + `ausentes=${diagnostics.missingRows ?? "indisponível"}; `
          + `divergências=${diagnostics.contentMismatches ?? "indisponível"}; `
          + `diagnosticadas=${diagnostics.diagnosedMismatchRows ?? "indisponível"}; `
          + `campos=${Object.entries(diagnostics.differingFieldCounts).map(([field, rows]) => `${field}:${rows}`).join(",")
            || (diagnostics.mismatchDiagnosticsAvailable ? "nenhum identificado" : "indisponível")}; `
          + `neonRevisionMaior=${diagnostics.neonRevisionHigherRows ?? "indisponível"}/${diagnostics.diagnosedMismatchRows ?? "indisponível"}; `
          + `neonAtualizacaoPosterior=${diagnostics.neonUpdatedAtLaterRows ?? "indisponível"}/${diagnostics.diagnosedMismatchRows ?? "indisponível"}; `
          + `estável=${diagnostics.stableDuringReconciliation ?? "indisponível"}.\n`,
        );
      }
      pendingCollections = unverifiedRadarCollections(error);
      if (pendingCollections.length && round < MAX_FINALIZATION_RECONCILIATION_ROUNDS) continue;
      throw error;
    }
    if (!isRadarBackfillFinalized(finalized)) {
      throw new Error("O backfill não confirmou todas as coleções; a leitura continua no Supabase.");
    }
    process.stdout.write(`Backfill conferido; readiness do Neon confirmada em ${environment}.\n`);
    return;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runRadarNeonBackfill("homolog").catch((error) => {
    process.stderr.write((error instanceof Error ? error.message : "Falha no backfill Neon do Radar.") + "\n");
    process.exitCode = 1;
  });
}
