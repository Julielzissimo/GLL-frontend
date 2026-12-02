import { pathToFileURL } from "node:url";

import { runRadarNeonBackfill, fetchJson, readSupabaseConfig } from "./backfill_radar_neon_homolog.mjs";

const FUNCTION_NAME = "radar-neon-backfill";
const MAX_PAGES = 100_000;
const PNCP_ID = /^\d{14}-\d-\d{6}\/\d{4}$/u;

function requiredEnvironment(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configure ${name} no ambiente homolog.`);
  return value;
}

function newTotals() {
  return { expected: 0, eligible: 0, updated: 0, skipped: 0, skipReasons: {} };
}

function addTotals(target, value, label) {
  for (const key of ["expected", "eligible", "updated", "skipped"]) {
    if (!Number.isSafeInteger(value?.[key]) || value[key] < 0) {
      throw new Error(`A operação ${label} retornou uma contagem inválida.`);
    }
    target[key] += value[key];
  }
  const reasons = value?.skip_reasons;
  if (!reasons || typeof reasons !== "object" || Array.isArray(reasons)) {
    throw new Error(`A operação ${label} retornou motivos de bloqueio inválidos.`);
  }
  for (const [reason, count] of Object.entries(reasons)) {
    if (!/^[a-z][a-z0-9_]{0,63}$/u.test(reason)
      || !Number.isSafeInteger(count) || count < 0) {
      throw new Error(`A operação ${label} retornou motivos de bloqueio inválidos.`);
    }
    target.skipReasons[reason] = (target.skipReasons[reason] ?? 0) + count;
  }
}

async function createHomologSession(supabaseUrl, publishableKey) {
  const email = requiredEnvironment("GLL_E2E_EMAIL");
  const password = requiredEnvironment("GLL_E2E_PASSWORD");
  const headers = { apikey: publishableKey, "content-type": "application/json" };
  const session = await fetchJson(
    `${supabaseUrl}/auth/v1/token?grant_type=password`,
    { method: "POST", headers, body: JSON.stringify({ email, password }) },
    "Autenticação do administrador E2E",
  );
  if (typeof session?.access_token !== "string" || !session.access_token) {
    throw new Error("A autenticação não retornou uma sessão válida.");
  }
  return {
    headers: { ...headers, authorization: `Bearer ${session.access_token}` },
  };
}

async function scanTargetAhead({ supabaseUrl, headers, execute }) {
  let cursor = null;
  let done = false;
  let pages = 0;
  let scannedRows = 0;
  let matchedRows = 0;
  let processedRows = 0;
  let missingNeonRows = 0;
  const neonCreatedAt = newTotals();
  const supabaseTenderFields = newTotals();

  while (!done) {
    pages += 1;
    if (pages > MAX_PAGES) throw new Error("Limite de páginas atingido; a reconciliação foi interrompida com segurança.");
    const page = await fetchJson(
      `${supabaseUrl}/functions/v1/${FUNCTION_NAME}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          reconcileTargetAhead: true,
          execute,
          batchSize: 100,
          cursor,
        }),
      },
      execute ? "Execução da reconciliação seletiva" : "Prévia da reconciliação seletiva",
    );

    if (page?.operation !== "target_ahead_engine_proven_reconciliation"
      || page.execute !== execute
      || page.readSource !== "supabase"
      || !Number.isSafeInteger(page.scannedRows) || page.scannedRows < 0 || page.scannedRows > 100
      || !Number.isSafeInteger(page.matchedRows) || page.matchedRows < 0 || page.matchedRows > page.scannedRows
      || !Number.isSafeInteger(page.processedRows) || page.processedRows < 0 || page.processedRows > page.matchedRows
      || !Number.isSafeInteger(page.missingNeonRows) || page.missingNeonRows < 0
      || typeof page.done !== "boolean"
      || (page.nextCursor !== null && (typeof page.nextCursor !== "string" || !PNCP_ID.test(page.nextCursor)))) {
      throw new Error("A reconciliação seletiva retornou uma página inválida.");
    }

    scannedRows += page.scannedRows;
    matchedRows += page.matchedRows;
    processedRows += page.processedRows;
    missingNeonRows += page.missingNeonRows;
    addTotals(neonCreatedAt, page.neonCreatedAt, "data de criação do Neon");
    addTotals(supabaseTenderFields, page.supabaseTenderFields, "campos da licitação no Supabase");
    done = page.done;
    if (!done && (!page.nextCursor || page.nextCursor === cursor)) {
      throw new Error("O cursor não avançou; a reconciliação foi interrompida com segurança.");
    }
    cursor = page.nextCursor;
  }

  return { pages, scannedRows, matchedRows, processedRows, missingNeonRows, neonCreatedAt, supabaseTenderFields };
}

function writeSummary(title, result) {
  process.stdout.write(`${title}: ${JSON.stringify(result)}\n`);
}

export async function runTargetAheadReconciliation(mode) {
  if (mode !== "preview" && mode !== "apply") throw new Error("Use somente preview ou apply.");
  const { supabaseUrl, publishableKey } = await readSupabaseConfig("homolog");
  const session = await createHomologSession(supabaseUrl, publishableKey);
  try {
    const preview = await scanTargetAhead({ supabaseUrl, headers: session.headers, execute: false });
    writeSummary("Prévia", preview);
    if (mode === "preview") return preview;
    if (preview.missingNeonRows > 0) {
      throw new Error("Há registros da origem ausentes no Neon; a escrita foi cancelada antes de qualquer atualização.");
    }

    const applied = await scanTargetAhead({ supabaseUrl, headers: session.headers, execute: true });
    writeSummary("Execução seletiva", applied);
    if (applied.missingNeonRows > 0) {
      throw new Error("A origem e o Neon divergiram durante a execução; a prontidão não será confirmada.");
    }

    await runRadarNeonBackfill("homolog", session.headers.authorization, { skipSynchronization: true });
    process.stdout.write("Reconciliação estável e readiness do Neon confirmadas; a leitura continua no Supabase.\n");
    return { preview, applied, readiness: "confirmed", readSource: "supabase" };
  } finally {
    await fetchJson(
      `${supabaseUrl}/auth/v1/logout`,
      { method: "POST", headers: session.headers },
      "Encerramento da sessão E2E",
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runTargetAheadReconciliation(process.env.GLL_RADAR_RECONCILIATION_MODE)
    .catch((error) => {
      process.stderr.write((error instanceof Error ? error.message : "Falha na reconciliação do Radar Neon.") + "\n");
      process.exitCode = 1;
    });
}
