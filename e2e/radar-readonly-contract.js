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

function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function calendarDateInSaoPaulo(timestamp) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return values.year + "-" + values.month + "-" + values.day;
}

export function buildRadarReadOnlySearchPayload(page, { bidPhaseFrom, bidPhaseTo } = {}) {
  if (!Number.isSafeInteger(page) || page < 1) {
    throw new TypeError("A página da pesquisa Radar deve ser um inteiro positivo.");
  }
  if ((bidPhaseFrom === undefined) !== (bidPhaseTo === undefined)
    || (bidPhaseFrom !== undefined
      && (!isCalendarDate(bidPhaseFrom) || !isCalendarDate(bidPhaseTo) || bidPhaseFrom > bidPhaseTo))) {
    throw new TypeError("O período da fase de lances é inválido.");
  }
  const payload = {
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
  if (bidPhaseFrom !== undefined) {
    payload.bidPhaseFrom = bidPhaseFrom;
    payload.bidPhaseTo = bidPhaseTo;
  }
  return payload;
}

export function buildRadarReadOnlyDetailsPayload(numberControlPncp) {
  if (typeof numberControlPncp !== "string" || !numberControlPncp.trim()) {
    throw new TypeError("O identificador PNCP dos detalhes é obrigatório.");
  }
  return { action: "details", numberControlPncp: numberControlPncp.trim() };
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

export async function readRadarSearchPage(response, expectedPage, dateRange = null) {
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
  const bidPhaseTimestamps = [];
  if (dateRange) {
    let previousTimestamp = Number.POSITIVE_INFINITY;
    for (const result of payload.results) {
      const value = result.bidPhaseStartAt;
      const timestamp = typeof value === "string" ? Date.parse(value) : Number.NaN;
      const date = Number.isFinite(timestamp) ? calendarDateInSaoPaulo(timestamp) : "";
      if (result.bidPhaseDateStatus === "ambiguous"
        || !Number.isFinite(timestamp) || !isCalendarDate(date)
        || date < dateRange.bidPhaseFrom || date > dateRange.bidPhaseTo) {
        throw new Error("A pesquisa Radar retornou data da fase de lances ausente, ambígua ou fora do período.");
      }
      if (timestamp > previousTimestamp) {
        throw new Error("A pesquisa Radar não respeitou a ordenação decrescente da fase de lances.");
      }
      previousTimestamp = timestamp;
      bidPhaseTimestamps.push(timestamp);
    }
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

  const summary = {
    page: pagination.page,
    pageSize: pagination.pageSize,
    totalCount: pagination.totalCount,
    hasMore: pagination.hasMore,
    resultCount: payload.results.length,
    catalogSource: metadata.catalogSource,
  };
  Object.defineProperty(summary, "firstResultNumberControlPncp", {
    value: payload.results[0]?.numberControlPncp ?? null,
    enumerable: false,
  });
  Object.defineProperty(summary, "firstBidPhaseTimestamp", {
    value: bidPhaseTimestamps[0] ?? null,
    enumerable: false,
  });
  Object.defineProperty(summary, "lastBidPhaseTimestamp", {
    value: bidPhaseTimestamps.at(-1) ?? null,
    enumerable: false,
  });
  return Object.freeze(summary);
}

export function assertRadarSearchPageSequence(previousPage, nextPage) {
  if (previousPage?.page !== 1 || nextPage?.page !== 2) {
    throw new Error("A pesquisa Radar não avançou na sequência de páginas esperada.");
  }
  if (previousPage.lastBidPhaseTimestamp !== null && nextPage.firstBidPhaseTimestamp !== null
    && nextPage.firstBidPhaseTimestamp > previousPage.lastBidPhaseTimestamp) {
    throw new Error("A paginação Radar não preservou a ordenação da fase de lances.");
  }
}

export async function readRadarDetails(response, expectedNumberControlPncp) {
  if (!response || typeof response.ok !== "boolean") {
    throw new Error("A leitura dos detalhes do Radar não retornou uma resposta HTTP válida.");
  }
  if (!response.ok) {
    const status = Number.isSafeInteger(response.status) ? response.status : 0;
    throw new Error("A leitura dos detalhes do Radar falhou (HTTP " + status + ").");
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("A leitura dos detalhes do Radar retornou JSON inválido.");
  }
  if (!isRecord(payload)
    || payload.status !== "available"
    || !isRecord(payload.contract)
    || payload.contract.numeroControlePNCP !== expectedNumberControlPncp) {
    throw new Error("Os detalhes do Radar não correspondem ao resultado da pesquisa.");
  }
  if (payload.catalogSource !== "ubuntu") {
    throw new Error("A origem Ubuntu dos detalhes não foi comprovada pelo contrato.");
  }

  if (!isRecord(payload.items) || !Array.isArray(payload.items.items)) {
    throw new Error("Os itens dos detalhes do Radar retornaram uma estrutura incompatível.");
  }
  const itemRows = payload.items.items;
  if (itemRows.some((item) => !isRecord(item))) {
    throw new Error("Os itens dos detalhes do Radar retornaram uma estrutura incompatível.");
  }
  const itemSyncStatus = payload.itemSync?.status;
  if (itemSyncStatus !== undefined && itemSyncStatus !== null
    && !["not_started", "pending", "processing", "complete", "partial", "failed"].includes(itemSyncStatus)) {
    throw new Error("Os detalhes do Radar retornaram um estado de itens desconhecido.");
  }

  return Object.freeze({
    catalogSource: payload.catalogSource,
    itemCount: Array.isArray(itemRows) ? itemRows.length : null,
    itemSyncStatus: typeof itemSyncStatus === "string" ? itemSyncStatus : null,
  });
}
