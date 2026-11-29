import { fetchJson, readSupabaseConfig } from "./backfill_radar_neon_homolog.mjs";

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
for (const check of audit.checks) {
  process.stdout.write(
    `${check.collection}: Supabase=${check.sourceCount}; Neon=${check.neonCount}; `
    + `verificados=${check.checkedRows}; ausentes=${check.missingRows}; `
    + `divergentes=${check.contentMismatches}; watermarks_regredidos=${check.watermarkRegressions}; `
    + `estável=${check.stable}.\n`,
  );
}
if (audit.reconciled !== true) process.exitCode = 2;
