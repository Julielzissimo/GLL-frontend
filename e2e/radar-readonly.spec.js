import { test } from "@playwright/test";
import {
  buildRadarReadOnlySearchPayload,
  readRadarSearchPage,
} from "./radar-readonly-contract.js";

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
  if (typeof runtime.supabaseUrl !== "string" || !runtime.supabaseUrl.startsWith("https://")
    || typeof runtime.supabaseAnonKey !== "string" || !runtime.supabaseAnonKey) {
    throw new Error("A configuração pública do Supabase não está disponível em homologação.");
  }
  return runtime;
}

async function callRadarSearch(page, endpoint, headers, pageNumber) {
  const payload = buildRadarReadOnlySearchPayload(pageNumber);
  let result;
  try {
    result = await page.evaluate(async ({ endpointUrl, requestHeaders, requestPayload }) => {
      try {
        const response = await fetch(endpointUrl, {
          method: "POST",
          headers: requestHeaders,
          body: JSON.stringify(requestPayload),
          cache: "no-store",
          credentials: "omit",
        });
        if (!response.ok) return { ok: false, status: response.status, body: null };
        let body;
        try {
          body = await response.json();
        } catch {
          body = null;
        }
        return { ok: true, status: response.status, body };
      } catch {
        return { ok: false, status: 0, body: null };
      }
    }, { endpointUrl: endpoint, requestHeaders: headers, requestPayload: payload });
  } catch {
    throw new Error("A chamada de pesquisa Radar não foi concluída.");
  }

  return readRadarSearchPage({
    ok: result.ok,
    status: result.status,
    json: async () => result.body,
  }, pageNumber);
}

test("busca Radar autenticada de homologação é somente leitura e confirma a origem", async ({ page, request }) => {
  test.setTimeout(120_000);
  if (requiredSetting("GLL_E2E_EXPECTED_ENVIRONMENT") !== "homolog") {
    throw new Error("O smoke Radar está restrito ao ambiente de homologação.");
  }
  const baseUrl = requiredSetting("GLL_E2E_BASE_URL");
  const email = requiredSetting("GLL_E2E_EMAIL");
  const password = requiredSetting("GLL_E2E_PASSWORD");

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

  const supabaseBaseUrl = runtime.supabaseUrl.replace(/\/+$/u, "");
  let authResponse;
  try {
    authResponse = await request.post(supabaseBaseUrl + "/auth/v1/token?grant_type=password", {
      headers: {
        apikey: runtime.supabaseAnonKey,
        Authorization: "Bearer " + runtime.supabaseAnonKey,
        "Content-Type": "application/json",
      },
      data: { email, password },
      failOnStatusCode: false,
      timeout: 30_000,
    });
  } catch {
    throw new Error("A autenticação de teste em homologação não foi concluída.");
  }
  if (!authResponse.ok()) {
    throw new Error("A autenticação de teste em homologação foi recusada (HTTP " + authResponse.status() + ").");
  }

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
  await callRadarSearch(page, endpoint, headers, 1);
  await callRadarSearch(page, endpoint, headers, 2);
});
