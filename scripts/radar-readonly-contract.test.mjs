import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { request as playwrightRequest } from "@playwright/test";
import {
  assertRadarAuthenticationSucceeded,
  assertHomologSupabaseUrl,
  assertRadarSearchPageSequence,
  buildRadarReadOnlyDetailsPayload,
  buildRadarReadOnlySearchPayload,
  postWithoutRedirects,
  readRadarDetails,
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

function collectRequest(server, handler) {
  server.on("request", (request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => handler(request, response, body));
  });
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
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

test("307 e 308 não encaminham body nem headers autenticados a um destino secundário", async () => {
  const fixtureEmail = "smoke-user@example.invalid";
  const fixturePassword = "FAKE-PASSWORD-FOR-LOCAL-TEST";
  const fixtureAnonKey = "FAKE-ANON-KEY-FOR-LOCAL-TEST";
  const fixtureAccessToken = "FAKE-ACCESS-TOKEN-FOR-LOCAL-TEST";

  for (const status of [307, 308]) {
    const sourceRequests = [];
    const destinationRequests = [];
    const destination = createServer();
    collectRequest(destination, (request, response, body) => {
      destinationRequests.push({ headers: request.headers, body });
      response.end("fixture destination");
    });
    const destinationPort = await listen(destination);
    const redirectingSource = createServer();
    collectRequest(redirectingSource, (request, response, body) => {
      sourceRequests.push({
        path: request.url,
        authorization: request.headers.authorization,
        apikey: request.headers.apikey,
        body,
      });
      response.statusCode = status;
      response.setHeader("Location", "http://127.0.0.1:" + destinationPort + "/capture");
      response.end("fixture redirect body");
    });
    const sourcePort = await listen(redirectingSource);
    const context = await playwrightRequest.newContext();

    try {
      const authResponse = await postWithoutRedirects(
        context,
        "http://127.0.0.1:" + sourcePort + "/auth/v1/token",
        {
          headers: {
            apikey: fixtureAnonKey,
            Authorization: "Bearer " + fixtureAnonKey,
            "Content-Type": "application/json",
          },
          data: { email: fixtureEmail, password: fixturePassword },
        },
        "fixture auth request failed",
      );
      assert.throws(
        () => assertRadarAuthenticationSucceeded(authResponse),
        (error) => {
          assert.match(error.message, new RegExp("HTTP " + status, "u"));
          assert.doesNotMatch(error.message, /FAKE-PASSWORD|example\.invalid|127\.0\.0\.1|fixture redirect body/u);
          return true;
        },
      );

      const searchResponse = await postWithoutRedirects(
        context,
        "http://127.0.0.1:" + sourcePort + "/functions/v1/radar-search",
        {
          headers: {
            apikey: fixtureAnonKey,
            Authorization: "Bearer " + fixtureAccessToken,
            "Content-Type": "application/json",
          },
          data: buildRadarReadOnlySearchPayload(1),
        },
        "fixture search request failed",
      );
      await assert.rejects(
        readRadarSearchPage({
          ok: searchResponse.ok(),
          status: searchResponse.status(),
          json: () => searchResponse.json(),
        }, 1),
        (error) => {
          assert.match(error.message, new RegExp("HTTP " + status, "u"));
          assert.doesNotMatch(error.message, /FAKE-ACCESS-TOKEN|127\.0\.0\.1|fixture redirect body/u);
          return true;
        },
      );

      assert.equal(sourceRequests.length, 2);
      assert.deepEqual(JSON.parse(sourceRequests[0].body), {
        email: fixtureEmail,
        password: fixturePassword,
      });
      assert.equal(sourceRequests[0].authorization, "Bearer " + fixtureAnonKey);
      assert.deepEqual(JSON.parse(sourceRequests[1].body), buildRadarReadOnlySearchPayload(1));
      assert.equal(sourceRequests[1].authorization, "Bearer " + fixtureAccessToken);
      assert.equal(destinationRequests.length, 0);
    } finally {
      await context.dispose();
      await close(redirectingSource);
      await close(destination);
    }
  }
});

test("payload usa pesquisa pela fase de lances e desativa qualquer atualização", () => {
  const payload = buildRadarReadOnlySearchPayload(2, {
    bidPhaseFrom: "2026-12-01",
    bidPhaseTo: "2026-12-31",
  });

  assert.deepEqual(payload, {
    action: "search",
    dateFilterMode: "bid_phase",
    proposalReceiptState: "open",
    page: 2,
    pageSize: 50,
    bidPhaseFrom: "2026-12-01",
    bidPhaseTo: "2026-12-31",
    sortBy: "bidPhaseStartAt",
    sortDirection: "desc",
    modalities: [6, 8, 9],
    refreshCoverage: false,
  });
  assert.equal("publishedFrom" in payload, false);
  assert.equal("publishedTo" in payload, false);
  assert.throws(() => buildRadarReadOnlySearchPayload(0), /inteiro positivo/u);
  assert.throws(() => buildRadarReadOnlySearchPayload(1, {
    bidPhaseFrom: "2026-12-31",
    bidPhaseTo: "2026-12-01",
  }), /período.*inválido/u);
  assert.throws(() => buildRadarReadOnlySearchPayload(1, {
    bidPhaseFrom: "2026-02-30",
    bidPhaseTo: "2026-03-01",
  }), /período.*inválido/u);
});

test("payload de detalhes solicita somente leitura do contrato e dos itens", () => {
  assert.deepEqual(buildRadarReadOnlyDetailsPayload("  00000000-0-000001/2026  "), {
    action: "details",
    numberControlPncp: "00000000-0-000001/2026",
  });
  assert.throws(() => buildRadarReadOnlyDetailsPayload("  "), /obrigatório/u);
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
  const incompleteFullPage = validPayload();
  incompleteFullPage.results = [{ numberControlPncp: "00000000-0-000001/2026" }];
  incompleteFullPage.pagination.hasMore = true;
  await assert.rejects(
    readRadarSearchPage(response(200, incompleteFullPage), 1),
    /paginação incompatível/u,
  );
});

test("aceita data da fase ausente ou ambígua sem usar a data final das propostas", async () => {
  const payload = validPayload();
  payload.results = [
    {
      numberControlPncp: "00000000-0-000001/2026",
      bidPhaseStartAt: "2026-12-15T12:00:00Z",
      bidPhaseDateStatus: "ambiguous",
      proposalsEndAt: "2026-12-31T23:59:00Z",
    },
  ];
  await assert.rejects(
    readRadarSearchPage(response(200, payload), 1, {
      bidPhaseFrom: "2026-12-01",
      bidPhaseTo: "2026-12-31",
    }),
    /ausente, ambígua ou fora do período/u,
  );
  assert.equal("publishedFrom" in buildRadarReadOnlySearchPayload(1, {
    bidPhaseFrom: "2026-12-01",
    bidPhaseTo: "2026-12-31",
  }), false);
});

test("compara o instante UTC com o dia civil de São Paulo no limite inclusivo", async () => {
  const payload = validPayload();
  payload.results = [{
    numberControlPncp: "00000000-0-000005/2026",
    bidPhaseStartAt: "2027-01-01T02:30:00Z",
  }];

  const summary = await readRadarSearchPage(response(200, payload), 1, {
    bidPhaseFrom: "2026-12-01",
    bidPhaseTo: "2026-12-31",
  });
  assert.equal(summary.resultCount, 1);
});

test("inclui os limites do período e mantém a ordem decrescente entre páginas", async () => {
  const from = "2026-12-01";
  const to = "2026-12-31";
  const firstPayload = validPayload(1);
  firstPayload.pagination.hasMore = true;
  firstPayload.results = Array.from({ length: 50 }, (_, index) => ({
    numberControlPncp: "00000000-0-" + String(index + 1).padStart(6, "0") + "/2026",
    bidPhaseStartAt: index === 0 ? "2027-01-01T02:59:00Z" : "2026-12-01T03:00:00Z",
  }));
  const secondPayload = validPayload(2);
  secondPayload.results = [
    { numberControlPncp: "00000000-0-000003/2026", bidPhaseStartAt: "2026-12-01T03:00:00Z" },
  ];
  const page1 = await readRadarSearchPage(response(200, firstPayload), 1, {
    bidPhaseFrom: from,
    bidPhaseTo: to,
  });
  const page2 = await readRadarSearchPage(response(200, secondPayload), 2, {
    bidPhaseFrom: from,
    bidPhaseTo: to,
  });

  assertRadarSearchPageSequence(page1, page2);
  await assert.rejects(
    readRadarSearchPage(response(200, {
      ...validPayload(1),
      results: [{ numberControlPncp: "00000000-0-000004/2026", bidPhaseStartAt: "2027-01-01T03:00:00Z" }],
    }), 1, { bidPhaseFrom: from, bidPhaseTo: to }),
    /fora do período/u,
  );
  assert.throws(() => assertRadarSearchPageSequence(page2, page1), /sequência de páginas/u);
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

test("valida detalhes, itens e origem Ubuntu sem devolver conteúdo do edital", async () => {
  const id = "00000000-0-000001/2026";
  const payload = {
    status: "available",
    numberControlPncp: id,
    contract: { numeroControlePNCP: id, objeto: "CONTEUDO-FICTICIO-NAO-REGISTRAR" },
    catalogSource: "ubuntu",
    items: { items: [{ number: 1, description: "CONTEUDO-FICTICIO-NAO-REGISTRAR" }] },
    itemSync: { status: "complete" },
  };
  const summary = await readRadarDetails(response(200, payload), id);

  assert.deepEqual(summary, {
    catalogSource: "ubuntu",
    itemCount: 1,
    itemSyncStatus: "complete",
  });
  assert.equal(JSON.stringify(summary).includes("CONTEUDO-FICTICIO-NAO-REGISTRAR"), false);
});

test("aceita o estado de itens not_started retornado pelo Engine", async () => {
  const id = "00000000-0-000006/2026";
  const summary = await readRadarDetails(response(200, {
    status: "available",
    contract: { numeroControlePNCP: id },
    catalogSource: "ubuntu",
    items: { items: [] },
    itemSync: { status: "not_started" },
  }), id);

  assert.equal(summary.itemSyncStatus, "not_started");
});

test("rejeita detalhes de outra contratação, outra origem ou estado de itens desconhecido", async () => {
  const id = "00000000-0-000001/2026";
  const payload = {
    status: "available",
    numberControlPncp: id,
    contract: { numeroControlePNCP: id },
    catalogSource: "ubuntu",
    items: { items: [] },
  };
  await assert.rejects(
    readRadarDetails(response(200, payload), "00000000-0-000002/2026"),
    /não correspondem/u,
  );
  await assert.rejects(
    readRadarDetails(response(200, { ...payload, catalogSource: "neon" }), id),
    /origem Ubuntu/u,
  );
  await assert.rejects(
    readRadarDetails(response(200, { ...payload, itemSync: { status: "unknown" } }), id),
    /estado de itens desconhecido/u,
  );
});
