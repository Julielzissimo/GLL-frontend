import {
  auditRadarNeonCollections,
  fetchJson,
  radarAuditItemSyncMismatchDiagnostics,
  radarAuditTenderMismatchDiagnostics,
  readSupabaseConfig,
} from "./backfill_radar_neon_homolog.mjs";

const { supabaseUrl, publishableKey } = await readSupabaseConfig("homolog");
const email = process.env.GLL_E2E_EMAIL?.trim();
const password = process.env.GLL_E2E_PASSWORD?.trim();
if (!email || !password) throw new Error("Credenciais do administrador E2E de homologação indisponíveis.");
const headers = { apikey: publishableKey, "content-type": "application/json" };
const session = await fetchJson(
  `${supabaseUrl}/auth/v1/token?grant_type=password`,
  { method: "POST", headers, body: JSON.stringify({ email, password }) },
  "Autenticação do administrador E2E",
);
if (typeof session?.access_token !== "string" || !session.access_token) {
  throw new Error("A autenticação não retornou uma sessão válida.");
}
const audit = await auditRadarNeonCollections(
  supabaseUrl,
  { ...headers, authorization: `Bearer ${session.access_token}` },
);
if (!["supabase", "neon"].includes(audit?.readSource) || !Array.isArray(audit?.checks)) {
  throw new Error("A auditoria retornou um resultado inválido.");
}
process.stdout.write(`Origem de leitura configurada: ${audit.readSource}. Reconciliação: ${audit.reconciled === true ? "estável" : "pendente"}.\n`);
const ingestion = audit.engineIngestion;
if (!ingestion || typeof ingestion !== "object" || !ingestion.records || !ingestion.batches) {
  throw new Error("A auditoria não retornou os totais dos recibos de publicação do Engine.");
}
process.stdout.write(
  `Publicação Engine→Neon: lotes recebidos=${ingestion.batches.total}; `
  + `aceitos=${ingestion.batches.accepted}; rejeitados=${ingestion.batches.rejected}; `
  + `parciais=${ingestion.batches.partial}; pendentes=${ingestion.batches.pending}; `
  + `registros rejeitados=${ingestion.records.rejected}.\n`,
);
for (const rejection of Array.isArray(ingestion.rejections) ? ingestion.rejections : []) {
  if (typeof rejection?.errorCode !== "string" || !/^[A-Z0-9_]{1,64}$/u.test(rejection.errorCode)
    || !Number.isSafeInteger(rejection.records) || rejection.records < 0
    || !Number.isSafeInteger(rejection.batches) || rejection.batches < 0) {
    throw new Error("A auditoria retornou um código ou total de rejeição inválido.");
  }
  process.stdout.write(
    `Rejeição ${rejection.errorCode}: ${rejection.records} registros em ${rejection.batches} lotes; `
    + `primeira=${rejection.firstSeen ?? "n/d"}; última=${rejection.lastSeen ?? "n/d"}.\n`,
  );
}
for (const check of audit.checks) {
  process.stdout.write(
    `${check.collection}: Supabase=${check.sourceCount}; Neon=${check.neonCount}; `
    + `verificados=${check.checkedRows}; ausentes=${check.missingRows}; `
    + `divergentes=${check.contentMismatches}; watermarks_regredidos=${check.watermarkRegressions}; `
    + `estável=${check.stable}.\n`,
  );
  if (check.collection === "tenders" && check.contentMismatches > 0) {
    const diagnostics = radarAuditTenderMismatchDiagnostics(check);
    if (!diagnostics) {
      process.stdout.write("tenders diagnóstico completo: indisponível.\n");
      continue;
    }
    const fieldCounts = Object.entries(diagnostics.differingFieldCounts)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([field, rows]) => `${field}:${rows}`)
      .join(",");
    process.stdout.write(
      `tenders diagnóstico (todas as divergências): diagnosticados=${diagnostics.diagnosedRows}/${diagnostics.totalMismatches}; `
      + `campos_contagem=${fieldCounts || "nenhum identificado"}; `
      + `revisão_Neon_mais_alta=${diagnostics.neonRevisionHigherRows}/${diagnostics.diagnosedRows}; `
      + `atualizado_em_Neon_mais_recente=${diagnostics.neonUpdatedAtLaterRows}/${diagnostics.diagnosedRows}; `
      + `identidade_engine_confirmada=${diagnostics.neonEngineIdentityMatchesRows ?? "n/d"}/${diagnostics.diagnosedRows}; `
      + `revisão_engine_confirmada=${diagnostics.neonEngineRevisionMatchesRows ?? "n/d"}/${diagnostics.diagnosedRows}; `
      + `hash_engine_confirmado=${diagnostics.neonEnginePayloadMatchesRows ?? "n/d"}/${diagnostics.diagnosedRows}; `
      + `atualização_fonte_Neon_não_mais_antiga=${diagnostics.neonSourceFreshnessNotOlderRows ?? "n/d"}/${diagnostics.diagnosedRows}; `
      + `watermark_sincronização_Neon_não_mais_antigo=${diagnostics.neonSyncWatermarkNotOlderRows ?? "n/d"}/${diagnostics.diagnosedRows}; `
      + `sequencial_confere_com_identificador_oficial=${diagnostics.neonSequenceMatchesOfficialControlRows ?? "n/d"}/${diagnostics.diagnosedRows}; `
      + `classificação_manual_preservada=${diagnostics.neonManualClassificationPreservedRows ?? "n/d"}/${diagnostics.neonManualClassificationRows ?? "n/d"}; `
      + `divergências_core_seguras=${diagnostics.neonTargetAheadCoreSafeRows ?? "n/d"}/${diagnostics.diagnosedRows}; `
      + `divergências_core_seguras_com_watermark=${diagnostics.neonTargetAheadCoreSafeWithWatermarkRows ?? "n/d"}/${diagnostics.diagnosedRows}.\n`,
    );
  }
  if (check.collection === "item_sync" && check.contentMismatches > 0) {
    const diagnostics = radarAuditItemSyncMismatchDiagnostics(check);
    if (!diagnostics) {
      process.stdout.write("item_sync diagnóstico completo: indisponível.\n");
      continue;
    }
    const fieldCounts = Object.entries(diagnostics.differingFieldCounts)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([field, rows]) => `${field}:${rows}`)
      .join(",");
    process.stdout.write(
      `item_sync diagnóstico (todas as divergências): diagnosticados=${diagnostics.diagnosedRows}/${diagnostics.totalMismatches}; `
      + `campos_contagem=${fieldCounts || "nenhum identificado"}; `
      + `atualizado_em_Neon_mais_recente=${diagnostics.neonUpdatedAtLaterRows}/${diagnostics.diagnosedRows}.\n`,
    );
  }
}
if (audit.reconciled !== true) process.exitCode = 2;
