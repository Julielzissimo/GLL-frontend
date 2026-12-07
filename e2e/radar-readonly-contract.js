function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const HOMOLOG_SUPABASE_ORIGIN = "https://dwotbzrjcetizyygzoty.supabase.co";
const HOMOLOG_SUPABASE_URLS = new Set([
  HOMOLOG_SUPABASE_ORIGIN,
  HOMOLOG_SUPABASE_ORIGIN + "/",
  HOMOLOG_SUPABASE_ORIGIN + ":443",
  HOMOLOG_SUPABASE_ORIGIN + ":443/",
]);

export function assertHomologSupabaseUrl(value) {
  if (typeof value !== "string" || !HOMOLOG_SUPABASE_URLS.has(value)) {
    throw new Error("O smoke Radar aceita somente a origem Supabase documentada para homologação.");
  }

  let target;
  try {
    target = new URL(value);
  } catch {
    throw new Error("O smoke Radar aceita somente a origem Supabase documentada para homologação.");
  }
  if (target.protocol !== "https:"
    || target.origin !== HOMOLOG_SUPABASE_ORIGIN
    || target.username !== ""
    || target.password !== ""
    || target.pathname !== "/"
    || target.search !== ""
    || target.hash !== ""
    || target.port !== "") {
    throw new Error("O smoke Radar aceita somente a origem Supabase documentada para homologação.");
  }
  return target.origin;
}

export function buildRadarReadOnlySearchPayload(page) {
  if (!Number.isSafeInteger(page) || page < 1) {
    throw new TypeError("A página da pesquisa Radar deve ser um inteiro positivo.");
  }
  return {
    action: "search",
    dateFilterMode: "bid_phase",
    proposalReceiptState: "open",
    page,
    pageSize: 50,
    sortBy: "bidPhaseStartAt",
    sortDirection: "desc",
    modalities: [6, 8, 9],
    refreshCoverage: false,
  };
}

export async function postWithoutRedirects(requestContext, endpoint, options, failureMessage) {
  try {
    return await requestContext.post(endpoint, {
      ...options,
      failOnStatusCode: false,
      maxRedirects: 0,
    });
  } catch {
    throw new Error(failureMessage);
  }
}

export function assertRadarAuthenticationSucceeded(response) {
  if (!response || typeof response.ok !== "function" || typeof response.status !== "function") {
    throw new Error("A autenticação de teste não retornou uma resposta HTTP válida.");
  }
  if (!response.ok()) {
    throw new Error("A autenticação de teste em homologação foi recusada (HTTP " + response.status() + ").");
  }
}

export async function readRadarSearchPage(response, expectedPage) {
  if (!response || typeof response.ok !== "boolean") {
    throw new Error("A pesquisa Radar não retornou uma resposta HTTP válida.");
  }
  if (!response.ok) {
    const status = Number.isSafeInteger(response.status) ? response.status : 0;
    throw new Error("A pesquisa Radar falhou (HTTP " + status + ").");
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("A pesquisa Radar retornou JSON inválido.");
  }
  if (!isRecord(payload) || !Array.isArray(payload.results)) {
    throw new Error("A pesquisa Radar retornou uma estrutura incompatível.");
  }
  if (payload.results.some((result) => !isRecord(result)
    || typeof result.numberControlPncp !== "string"
    || result.numberControlPncp.trim().length === 0)) {
    throw new Error("A pesquisa Radar retornou itens incompatíveis.");
  }

  const pagination = payload.pagination;
  if (!isRecord(pagination)
    || pagination.page !== expectedPage
    || pagination.pageSize !== 50
    || typeof pagination.hasMore !== "boolean"
    || !(pagination.totalCount === null
      || (Number.isSafeInteger(pagination.totalCount) && pagination.totalCount >= 0))
    || payload.results.length > pagination.pageSize
    || (pagination.hasMore && payload.results.length !== pagination.pageSize)) {
    throw new Error("A pesquisa Radar retornou paginação incompatível.");
  }

  const coverage = payload.coverage;
  if (!isRecord(coverage)
    || typeof coverage.status !== "string"
    || typeof coverage.complete !== "boolean") {
    throw new Error("A pesquisa Radar retornou cobertura incompatível.");
  }

  const metadata = payload.metadata;
  if (!isRecord(metadata)
    || typeof metadata.queriedAt !== "string"
    || metadata.queriedAt.trim().length === 0
    || typeof metadata.latencyMs !== "number"
    || !Number.isFinite(metadata.latencyMs)
    || metadata.latencyMs < 0) {
    throw new Error("A pesquisa Radar retornou metadados incompatíveis.");
  }
  // Confere o campo recebido no contrato; URL e branch não provam origem.
  if (metadata.catalogSource !== "ubuntu") {
    throw new Error("A origem Ubuntu do catálogo não foi comprovada pelo contrato.");
  }

  return Object.freeze({
    page: pagination.page,
    pageSize: pagination.pageSize,
    totalCount: pagination.totalCount,
    hasMore: pagination.hasMore,
    resultCount: payload.results.length,
    catalogSource: metadata.catalogSource,
  });
}
