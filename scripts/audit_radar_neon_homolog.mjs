import {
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
const audit = await fetchJson(
  `${supabaseUrl}/functions/v1/radar-neon-backfill`,
  {
    method: "POST",
    headers: { ...headers, authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ audit: true }),
  },
  "Auditoria de leitura do Radar",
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
      process.stdout.write("tenders diagnóstico (amostra segura): indisponível.\n");
      continue;
    }
    process.stdout.write(
      `tenders diagnóstico (amostra segura): amostras=${diagnostics.sampleSize}/${diagnostics.totalMismatches ?? "desconhecido"}; `
      + `campos=${diagnostics.differingFieldNames.join(",") || "nenhum identificado"}; `
      + `revisão_Neon_mais_alta=${diagnostics.neonRevisionHigherRows}/${diagnostics.sampleSize}; `
      + `atualizado_em_Neon_mais_recente=${diagnostics.neonUpdatedAtLaterRows}/${diagnostics.sampleSize}.\n`,
    );
  }
  if (check.collection === "item_sync" && check.contentMismatches > 0) {
    const diagnostics = radarAuditItemSyncMismatchDiagnostics(check);
    if (!diagnostics) {
      process.stdout.write("item_sync diagnóstico (amostra segura): indisponível.\n");
      continue;
    }
    process.stdout.write(
      `item_sync diagnóstico (amostra segura): amostras=${diagnostics.sampleSize}/${diagnostics.totalMismatches ?? "desconhecido"}; `
      + `campos=${diagnostics.differingFieldNames.join(",") || "nenhum identificado"}; `
      + `atualizado_em_Neon_mais_recente=${diagnostics.neonUpdatedAtLaterRows}/${diagnostics.sampleSize}.\n`,
    );
  }
}
if (audit.reconciled !== true) process.exitCode = 2;
