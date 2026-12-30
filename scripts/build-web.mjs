import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TARGETS = {
  homolog: {
    outputDir: "homolog",
    environment: "homolog",
    label: "Homologação",
    description: "Ambiente web de homologação",
    storageLabel: "Supabase homologação",
    storageSuffix: "homolog",
    supabaseUrl: "https://dwotbzrjcetizyygzoty.supabase.co",
    supabaseAnonKey: "sb_publishable_Xud-GtYCKZdIsXkAaa43rA_pXPqGTPn",
    authRedirectUrl: "https://xn--licigesto-s2a.com.br/homolog/",
    sessionIdleTimeoutMinutes: 120,
    sessionMaxLifetimeHours: 8,
    commercialProposalsEnabled: true,
    radarDetailsFallbackEnabled: false,
    radarDocumentsFallbackEnabled: true,
    organizationDocumentsEnabled: true,
  },
  production: {
    outputDir: "prod",
    environment: "production",
    label: "Produção",
    description: "Ambiente web de produção",
    storageLabel: "Supabase produção",
    storageSuffix: "production",
    supabaseUrl: "https://siqsjxohpcrujobkbshn.supabase.co",
    supabaseAnonKey: "sb_publishable_MiojjcG8vXoQxn3NBcRgUQ_ymOMWAkW",
    authRedirectUrl: "https://www.xn--licigesto-s2a.com.br/",
    sessionIdleTimeoutMinutes: 120,
    sessionMaxLifetimeHours: 8,
    commercialProposalsEnabled: false,
    radarDetailsFallbackEnabled: false,
    radarDocumentsFallbackEnabled: true,
    organizationDocumentsEnabled: true,
  },
  prod: null,
};

TARGETS.prod = TARGETS.production;

const targetName = process.argv[2];
const target = TARGETS[targetName];

if (!target) {
  console.error("Uso: node scripts/build-web.mjs <homolog|production>");
  process.exit(1);
}

const publicationMethod = process.env.GLL_PUBLICATION_METHOD?.trim() || "";
const sourceCommit = process.env.GLL_SOURCE_COMMIT?.trim() || "";
if (publicationMethod && (publicationMethod !== "manual-cloudflare" || target.environment !== "homolog")) {
  throw new Error("Método de publicação inválido para este ambiente.");
}
if (publicationMethod && !/^[0-9a-f]{40}$/.test(sourceCommit)) {
  throw new Error("Informe o SHA completo do commit em GLL_SOURCE_COMMIT.");
}

const configuredUrl = process.env.GLL_SUPABASE_URL?.trim();
if (configuredUrl && configuredUrl !== target.supabaseUrl) {
  throw new Error(`GLL_SUPABASE_URL não corresponde ao projeto Supabase de ${target.environment}.`);
}
const configuredKey = (process.env.GLL_SUPABASE_ANON_KEY || process.env.GLL_SUPABASE_PUBLISHABLE_KEY || "").trim();
if (configuredKey && !configuredKey.startsWith("sb_publishable_")) {
  throw new Error("O frontend aceita somente uma chave pública sb_publishable_ do Supabase.");
}
const otherTarget = target.environment === "homolog" ? TARGETS.production : TARGETS.homolog;
if (configuredKey && configuredKey === otherTarget.supabaseAnonKey) {
  throw new Error(`A chave pública Supabase de ${otherTarget.environment} não pode ser usada em ${target.environment}.`);
}
const storageProvider = process.env[`GLL_STORAGE_PROVIDER_${target.environment === "homolog" ? "HOMOLOG" : "PRODUCTION"}`] || "supabase";
if (!["supabase", "r2"].includes(storageProvider)) throw new Error("Provedor de armazenamento inválido.");
const fallbackEnvironment = target.environment === "homolog" ? "HOMOLOG" : "PRODUCTION";
const fallbackSetting = (process.env[`GLL_RADAR_DETAILS_FALLBACK_${fallbackEnvironment}`] || String(target.radarDetailsFallbackEnabled)).trim().toLowerCase();
if (!["true", "false"].includes(fallbackSetting)) throw new Error("A flag de contingência do Radar deve ser true ou false.");
const documentsFallbackSetting = (process.env[`GLL_RADAR_DOCUMENTS_FALLBACK_${fallbackEnvironment}`] || String(target.radarDocumentsFallbackEnabled)).trim().toLowerCase();
if (!["true", "false"].includes(documentsFallbackSetting)) throw new Error("A flag de consulta de documentos do Radar deve ser true ou false.");

const scriptDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(scriptDir, "..");
const sourceDir = resolve(rootDir, "web");
const outputDir = resolve(rootDir, "dist", target.outputDir);

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });
await cp(sourceDir, outputDir, { recursive: true });

const runtimeConfig = {
  environment: target.environment,
  label: target.label,
  description: target.description,
  storageLabel: storageProvider === "r2" ? `Cloudflare R2 ${target.label.toLowerCase()}` : target.storageLabel,
  storageSuffix: target.storageSuffix,
  storageProvider,
  appName: "LiciGestão",
  supabaseUrl: target.supabaseUrl,
  supabaseAnonKey: configuredKey || target.supabaseAnonKey,
  authRedirectUrl: target.authRedirectUrl,
  sessionIdleTimeoutMinutes: Number(process.env.GLL_SESSION_IDLE_TIMEOUT_MINUTES || target.sessionIdleTimeoutMinutes),
  sessionMaxLifetimeHours: Number(process.env.GLL_SESSION_MAX_LIFETIME_HOURS || target.sessionMaxLifetimeHours),
  commercialProposalsEnabled: target.commercialProposalsEnabled,
  radarDetailsFallbackEnabled: fallbackSetting === "true",
  radarDocumentsFallbackEnabled: documentsFallbackSetting === "true",
  organizationDocumentsEnabled: target.organizationDocumentsEnabled,
};

await writeFile(
  resolve(outputDir, "env.js"),
  `window.GLL_CONFIG = ${JSON.stringify(runtimeConfig, null, 2)};\n`,
  "utf8",
);

const assetVersion = createHash("sha256")
  .update(await readFile(resolve(sourceDir, "app.js")))
  .update(await readFile(resolve(sourceDir, "download-button.js")))
  .update(await readFile(resolve(sourceDir, "file-storage.js")))
  .update(await readFile(resolve(sourceDir, "finance.js")))
  .update(await readFile(resolve(sourceDir, "finance-service.js")))
  .update(await readFile(resolve(sourceDir, "finance.css")))
  .update(await readFile(resolve(sourceDir, "organization-chat.js")))
  .update(await readFile(resolve(sourceDir, "declarations.js")))
  .update(await readFile(resolve(sourceDir, "company-data.js")))
  .update(await readFile(resolve(sourceDir, "organization-documents.js")))
  .update(await readFile(resolve(sourceDir, "commercial-proposals.js")))
  .update(await readFile(resolve(sourceDir, "radar-details.js")))
  .update(await readFile(resolve(sourceDir, "radar-preprocessed.js")))
  .update(await readFile(resolve(sourceDir, "radar-item-sync.js")))
  .update(await readFile(resolve(sourceDir, "billing.js")))
  .update(await readFile(resolve(sourceDir, "styles.css")))
  .update(await readFile(resolve(sourceDir, "design-system", "tokens.css")))
  .update(await readFile(resolve(sourceDir, "design-system", "design-system.css")))
  .update(await readFile(resolve(sourceDir, "design-system", "prototype-theme.css")))
  .update(await readFile(resolve(sourceDir, "design-system", "components.js")))
  .digest("hex")
  .slice(0, 12);
const outputFinancePath = resolve(outputDir, "finance.js");
const outputFinance = await readFile(outputFinancePath, "utf8");
await writeFile(
  outputFinancePath,
  outputFinance.replace('from "./finance-service.js"', `from "./finance-service.js?v=${assetVersion}"`),
  "utf8",
);
const outputIndexPath = resolve(outputDir, "index.html");
for (const file of ["app.js", "commercial-proposals.js"]) {
  const path = resolve(outputDir, file);
  const source = await readFile(path, "utf8");
  await writeFile(path, source.replaceAll('"./download-button.js"', `"./download-button.js?v=${assetVersion}"`), "utf8");
}
const outputDetailsPath = resolve(outputDir, "radar-details.js");
const outputDetails = await readFile(outputDetailsPath, "utf8");
await writeFile(
  outputDetailsPath,
  outputDetails
    .replaceAll('"./radar-preprocessed.js"', `"./radar-preprocessed.js?v=${assetVersion}"`)
    .replaceAll('"./radar-item-sync.js"', `"./radar-item-sync.js?v=${assetVersion}"`),
  "utf8",
);
const outputIndex = await readFile(outputIndexPath, "utf8");
await writeFile(
  outputIndexPath,
  outputIndex
    .replace("<title>LiciGestão</title>", `<title>${runtimeConfig.appName}${target.environment === "production" ? "" : ` - ${target.label}`}</title>`)
    .replace('./design-system/tokens.css', `./design-system/tokens.css?v=${assetVersion}`)
    .replace('./finance.css', `./finance.css?v=${assetVersion}`)
    .replace('./styles.css', `./styles.css?v=${assetVersion}`)
    .replace('./design-system/design-system.css', `./design-system/design-system.css?v=${assetVersion}`)
    .replace('./design-system/prototype-theme.css', `./design-system/prototype-theme.css?v=${assetVersion}`)
    .replace('./design-system/components.js', `./design-system/components.js?v=${assetVersion}`)
    .replace('./billing.js', `./billing.js?v=${assetVersion}`)
    .replace('./declarations.js', `./declarations.js?v=${assetVersion}`)
    .replace('./company-data.js', `./company-data.js?v=${assetVersion}`)
    .replace('./organization-documents.js', `./organization-documents.js?v=${assetVersion}`)
    .replace('./commercial-proposals.js', `./commercial-proposals.js?v=${assetVersion}`)
    .replace('./organization-chat.js', `./organization-chat.js?v=${assetVersion}`)
    .replace('./finance-service.js', `./finance-service.js?v=${assetVersion}`)
    .replace('./app.js', `./app.js?v=${assetVersion}`)
    .replace('./file-storage.js', `./file-storage.js?v=${assetVersion}`)
    .replace('./finance.js', `./finance.js?v=${assetVersion}`)
    .replace('./radar-details.js', `./radar-details.js?v=${assetVersion}`),
  "utf8",
);

if (publicationMethod) {
  await writeFile(
    resolve(outputDir, "deployment.json"),
    JSON.stringify({ environment: target.environment, commit: sourceCommit, publication_method: publicationMethod }, null, 2) + "\n",
    "utf8",
  );
}

console.log(`GLL Web ${target.label} gerado em ${outputDir}`);
