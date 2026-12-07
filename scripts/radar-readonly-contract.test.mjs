import assert from "node:assert/strict";
import test from "node:test";
import {
  assertHomologSupabaseUrl,
  buildRadarReadOnlySearchPayload,
  readRadarSearchPage,
} from "../e2e/radar-readonly-contract.js";

function validPayload(page = 1, catalogSource = "ubuntu") {
  return {
    results: [],
    pagination: { page, pageSize: 50, totalCount: null, hasMore: false },
    coverage: { status: "unconfirmed", complete: false },
    metadata: {
      queriedAt: "2026-12-06T12:00:00Z",
      latencyMs: 1,
      catalogSource,
    },
  };
}

function response(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

test("aceita somente a origem Supabase HTTPS exata de homologação", () => {
  assert.equal(
    assertHomologSupabaseUrl("https://dwotbzrjcetizyygzoty.supabase.co"),
    "https://dwotbzrjcetizyygzoty.supabase.co",
  );
  assert.equal(
    assertHomologSupabaseUrl("https://dwotbzrjcetizyygzoty.supabase.co/"),
    "https://dwotbzrjcetizyygzoty.supabase.co",
  );
  assert.equal(
    assertHomologSupabaseUrl("https://dwotbzrjcetizyygzoty.supabase.co:443"),
    "https://dwotbzrjcetizyygzoty.supabase.co",
  );
});

test("rejeita URLs de produção, lookalike e qualquer componente fora da origem permitida", () => {
  const invalidUrls = [
    "http://dwotbzrjcetizyygzoty.supabase.co",
    "https://siqsjxohpcrujobkbshn.supabase.co",
    "https://dwotbzrjcetizyygzoty.supabase.co.evil.example",
    "https://dwotbzrjcetizyygzoty.supabase.co@evil.example",
    "https://user@dwotbzrjcetizyygzoty.supabase.co",
    "https://dwotbzrjcetizyygzoty.supabase.co/path",
    "https://dwotbzrjcetizyygzoty.supabase.co/?query=1",
    "https://dwotbzrjcetizyygzoty.supabase.co:443?",
    "https://dwotbzrjcetizyygzoty.supabase.co#",
    "https://dwotbzrjcetizyygzoty.supabase.co:8443",
    "not a URL",
    null,
  ];

  for (const url of invalidUrls) {
    assert.throws(
      () => assertHomologSupabaseUrl(url),
      (error) => {
        assert.match(error.message, /origem Supabase documentada/u);
        assert.equal(error.message.includes(String(url)), false);
        return true;
      },
    );
  }
});

test("payload usa pesquisa pela fase de lances e desativa qualquer atualização", () => {
  const payload = buildRadarReadOnlySearchPayload(2);

  assert.deepEqual(payload, {
    action: "search",
    dateFilterMode: "bid_phase",
    proposalReceiptState: "open",
    page: 2,
    pageSize: 50,
    sortBy: "bidPhaseStartAt",
    sortDirection: "desc",
    modalities: [6, 8, 9],
    refreshCoverage: false,
  });
  assert.equal("publishedFrom" in payload, false);
  assert.equal("publishedTo" in payload, false);
  assert.throws(() => buildRadarReadOnlySearchPayload(0), /inteiro positivo/u);
});

test("aceita resposta vazia válida sem incluir dados de editais no resumo", async () => {
  const summary = await readRadarSearchPage(response(200, validPayload()), 1);

  assert.deepEqual(summary, {
    page: 1,
    pageSize: 50,
    totalCount: null,
    hasMore: false,
    resultCount: 0,
    catalogSource: "ubuntu",
  });
});

test("falha HTTP nunca se transforma em busca vazia nem expõe o corpo da resposta", async () => {
  const fixtureBody = { message: "CONTEUDO-FICTICIO-NAO-REGISTRAR" };

  await assert.rejects(
    readRadarSearchPage(response(503, fixtureBody), 1),
    (error) => {
      assert.match(error.message, /HTTP 503/u);
      assert.doesNotMatch(error.message, /CONTEUDO-FICTICIO-NAO-REGISTRAR/u);
      return true;
    },
  );
});

test("não confirma origem ausente, alternativa ou ambiente diferente de Ubuntu", async () => {
  for (const source of ["neon", "homolog", "production", ""]) {
    await assert.rejects(
      readRadarSearchPage(response(200, validPayload(1, source)), 1),
      /origem Ubuntu/u,
    );
  }

  const missingSource = validPayload();
  delete missingSource.metadata.catalogSource;
  await assert.rejects(
    readRadarSearchPage(response(200, missingSource), 1),
    /origem Ubuntu/u,
  );
});

test("rejeita formato ou número de página incompatível", async () => {
  await assert.rejects(
    readRadarSearchPage(response(200, { results: [], coverage: {}, metadata: {} }), 1),
    /paginação incompatível/u,
  );
  await assert.rejects(
    readRadarSearchPage(response(200, validPayload(1)), 2),
    /paginação incompatível/u,
  );
});

test("resume somente metadados estruturais dos resultados", async () => {
  const payload = validPayload();
  payload.results = [{ numberControlPncp: "00000000-0-000001/2026" }];
  const summary = await readRadarSearchPage(response(200, payload), 1);

  assert.equal(summary.resultCount, 1);
  assert.equal("results" in summary, false);
  assert.equal(JSON.stringify(summary).includes("00000000-0-000001/2026"), false);

  payload.results = [{ numberControlPncp: 123 }];
  await assert.rejects(
    readRadarSearchPage(response(200, payload), 1),
    /itens incompatíveis/u,
  );
});
