import { appendFile } from "node:fs/promises";
import { test } from "@playwright/test";
import {
  assertRadarAuthenticationSucceeded,
  assertHomologSupabaseUrl,
  assertRadarSearchPageSequence,
  buildRadarDetailsEvidence,
  buildRadarReadOnlyDetailsPayload,
  buildRadarReadOnlySearchPayload,
  formatRadarDetailsEvidence,
  postWithoutRedirects,
  readRadarDetails,
  readRadarSearchPage,
} from "./radar-readonly-contract.js";

async function recordRadarEvidence(evidence) {
  const summary = formatRadarDetailsEvidence(evidence);
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    await appendFile(summaryPath, summary, { encoding: "utf8" });
    return;
  }
  process.stdout.write(summary);
}

function gapMessage(gate) {
  const messages = {
    gap_no_search_result: "A busca não retornou resultados; o gate de leitura real de itens permanece aberto.",
    gap_details_unread: "Os detalhes e itens não foram comprovados; o gate permanece aberto.",
    gap_no_items: "Os detalhes não continham itens; o gate de leitura real de itens permanece aberto.",
    gap_item_sync_not_started: "A sincronização de itens ainda não começou; o gate permanece aberto.",
    gap_item_sync_unconfirmed: "O estado da sincronização de itens não foi comprovado; o gate permanece aberto.",
  };
  return messages[gate] ?? "O gate de leitura real de itens permanece aberto.";
}

function requiredSetting(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error("Configuração obrigatória ausente: " + name + ".");
  return value;
}

function assertHomologTarget(baseUrl, runtime) {
  let target;
  try {
    target = new URL(baseUrl);
  } catch {
    throw new Error("A URL do smoke Radar não é válida.");
  }
  const homologPath = target.pathname.toLocaleLowerCase("pt-BR").split("/").includes("homolog");
  if (target.protocol !== "https:" || !homologPath) {
    throw new Error("O smoke Radar aceita somente a URL HTTPS de homologação.");
  }
  if (runtime.environment !== "homolog"
    || runtime.badgeEnvironment !== "homolog"
    || runtime.badgeLabel !== "Homologação") {
    throw new Error("O frontend aberto não confirmou o ambiente de homologação.");
  }
  assertHomologSupabaseUrl(runtime.supabaseUrl);
  if (typeof runtime.supabaseAnonKey !== "string" || !runtime.supabaseAnonKey) {
    throw new Error("A configuração pública do Supabase não está disponível em homologação.");
  }
  return runtime;
}

function dateInSaoPaulo(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return values.year + "-" + values.month + "-" + values.day;
}

function addCalendarDays(value, days) {
  const date = new Date(value + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function radarBidPhaseRange() {
  const bidPhaseFrom = dateInSaoPaulo(new Date());
  return { bidPhaseFrom, bidPhaseTo: addCalendarDays(bidPhaseFrom, 30) };
}

async function callRadarSearch(requestContext, endpoint, headers, pageNumber, dateRange) {
  const payload = buildRadarReadOnlySearchPayload(pageNumber, dateRange);
  const response = await postWithoutRedirects(
    requestContext,
    endpoint,
    { headers, data: payload, timeout: 30_000 },
    "A chamada de pesquisa Radar não foi concluída.",
  );

  return readRadarSearchPage({
    ok: response.ok(),
    status: response.status(),
    json: async () => {
      try {
        return await response.json();
      } catch {
        return null;
      }
    },
  }, pageNumber, dateRange);
}

async function callRadarDetails(requestContext, endpoint, headers, numberControlPncp) {
  const response = await postWithoutRedirects(
    requestContext,
    endpoint,
    {
      headers,
      data: buildRadarReadOnlyDetailsPayload(numberControlPncp),
      timeout: 30_000,
    },
    "A leitura dos detalhes e itens do Radar não foi concluída.",
  );

  return readRadarDetails({
    ok: response.ok(),
    status: response.status(),
    json: async () => {
      try {
        return await response.json();
      } catch {
        return null;
      }
    },
  }, numberControlPncp);
}

test("busca Radar autenticada de homologação é somente leitura e confirma a origem", async ({ page, request }) => {
  test.setTimeout(120_000);
  if (requiredSetting("GLL_E2E_EXPECTED_ENVIRONMENT") !== "homolog") {
    throw new Error("O smoke Radar está restrito ao ambiente de homologação.");
  }
  const baseUrl = requiredSetting("GLL_E2E_BASE_URL");

  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.GLL_CONFIG?.supabaseUrl)
    && Boolean(document.querySelector("#environmentBadge")), null, { timeout: 30_000 });
  const runtime = assertHomologTarget(baseUrl, await page.evaluate(() => ({
    environment: window.GLL_CONFIG?.environment,
    supabaseUrl: window.GLL_CONFIG?.supabaseUrl,
    supabaseAnonKey: window.GLL_CONFIG?.supabaseAnonKey,
    badgeEnvironment: document.querySelector("#environmentBadge")?.dataset.environment,
    badgeLabel: document.querySelector("#environmentBadge")?.textContent?.trim(),
  })));

  const supabaseBaseUrl = assertHomologSupabaseUrl(runtime.supabaseUrl);
  const email = requiredSetting("GLL_E2E_EMAIL");
  const password = requiredSetting("GLL_E2E_PASSWORD");
  const authResponse = await postWithoutRedirects(
    request,
    supabaseBaseUrl + "/auth/v1/token?grant_type=password",
    {
      headers: {
        apikey: runtime.supabaseAnonKey,
        Authorization: "Bearer " + runtime.supabaseAnonKey,
        "Content-Type": "application/json",
      },
      data: { email, password },
      timeout: 30_000,
    },
    "A autenticação de teste em homologação não foi concluída.",
  );
  assertRadarAuthenticationSucceeded(authResponse);

  let session;
  try {
    session = await authResponse.json();
  } catch {
    throw new Error("A autenticação de teste não retornou uma sessão válida.");
  }
  if (typeof session?.access_token !== "string" || !session.access_token
    || typeof session.user?.email !== "string"
    || session.user.email.toLocaleLowerCase("pt-BR") !== email.toLocaleLowerCase("pt-BR")) {
    throw new Error("A autenticação não correspondeu à conta de teste configurada.");
  }

  const endpoint = supabaseBaseUrl + "/functions/v1/radar-search";
  const headers = {
    apikey: runtime.supabaseAnonKey,
    Authorization: "Bearer " + session.access_token,
    "Content-Type": "application/json",
  };
  const dateRange = radarBidPhaseRange();
  const page1 = await callRadarSearch(request, endpoint, headers, 1, dateRange);
  const page2 = await callRadarSearch(request, endpoint, headers, 2, dateRange);
  assertRadarSearchPageSequence(page1, page2);
  const resultCount = page1.resultCount + page2.resultCount;
  if (resultCount === 0) {
    const evidence = buildRadarDetailsEvidence({
      detailsRead: false,
      noSearchResult: true,
    });
    await recordRadarEvidence(evidence);
    throw new Error(gapMessage(evidence.gate));
  }

  const firstResultId = page1.firstResultNumberControlPncp ?? page2.firstResultNumberControlPncp;
  if (!firstResultId) {
    const evidence = buildRadarDetailsEvidence({ detailsRead: false });
    await recordRadarEvidence(evidence);
    throw new Error(gapMessage(evidence.gate));
  }

  let details;
  try {
    details = await callRadarDetails(
      request,
      supabaseBaseUrl + "/functions/v1/radar-details",
      headers,
      firstResultId,
    );
  } catch {
    const evidence = buildRadarDetailsEvidence({ detailsRead: false });
    await recordRadarEvidence(evidence);
    throw new Error("A leitura de detalhes falhou na validação estrutural; o gate permanece aberto.");
  }

  const evidence = buildRadarDetailsEvidence({
    detailsRead: true,
    itemCount: details.itemCount,
    itemSyncStatus: details.itemSyncStatus,
  });
  await recordRadarEvidence(evidence);
  if (evidence.gate !== "satisfied") throw new Error(gapMessage(evidence.gate));
});
