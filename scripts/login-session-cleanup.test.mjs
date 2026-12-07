import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { request } from "@playwright/test";
import { revokeLoginTestSession } from "../e2e/login-session-cleanup.js";

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

async function close(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function withRequestContext(run) {
  const apiRequest = await request.newContext();
  try {
    await run(apiRequest);
  } finally {
    await apiRequest.dispose();
  }
}

test("confirma logout local sem seguir redirects", async () => {
  let receivedAuthorization = false;
  let receivedBody = false;
  const server = createServer((incoming, response) => {
    receivedAuthorization = incoming.headers.authorization === "Bearer synthetic-access-token";
    incoming.on("data", () => { receivedBody = true; });
    response.writeHead(204).end();
  });
  const supabaseUrl = await listen(server);

  try {
    await withRequestContext(async (apiRequest) => {
      const confirmed = await revokeLoginTestSession(apiRequest, {
        supabaseUrl,
        supabaseAnonKey: "synthetic-anon-key",
      }, "synthetic-access-token");
      assert.equal(confirmed, true);
      assert.equal(receivedAuthorization, true);
      assert.equal(receivedBody, false);
    });
  } finally {
    await close(server);
  }
});

for (const status of [307, 308]) {
  test(`bloqueia redirect HTTP ${status} e nao encaminha credenciais`, async () => {
    let destinationRequests = 0;
    let destinationAuthorization = null;
    let destinationBody = "";
    const destination = createServer((incoming, response) => {
      destinationRequests += 1;
      destinationAuthorization = incoming.headers.authorization || null;
      incoming.setEncoding("utf8");
      incoming.on("data", (chunk) => { destinationBody += chunk; });
      incoming.on("end", () => response.writeHead(204).end());
    });
    const destinationUrl = await listen(destination);
    const source = createServer((_incoming, response) => {
      response.writeHead(status, { Location: `${destinationUrl}/capture` }).end();
    });
    const supabaseUrl = await listen(source);

    try {
      await withRequestContext(async (apiRequest) => {
        const confirmed = await revokeLoginTestSession(apiRequest, {
          supabaseUrl,
          supabaseAnonKey: "synthetic-anon-key",
        }, "synthetic-access-token");
        assert.equal(confirmed, false);
        assert.equal(destinationRequests, 0);
        assert.equal(destinationAuthorization, null);
        assert.equal(destinationBody, "");
      });
    } finally {
      await Promise.all([close(source), close(destination)]);
    }
  });
}

test("cleanup sem sucesso nao substitui a falha original do teste", async () => {
  const server = createServer((_incoming, response) => response.writeHead(503).end());
  const supabaseUrl = await listen(server);
  const originalError = new Error("synthetic test failure");

  try {
    await withRequestContext(async (apiRequest) => {
      await assert.rejects(async () => {
        try {
          throw originalError;
        } finally {
          await revokeLoginTestSession(apiRequest, {
            supabaseUrl,
            supabaseAnonKey: "synthetic-anon-key",
          }, "synthetic-access-token");
        }
      }, (error) => error === originalError);
    });
  } finally {
    await close(server);
  }
});

test("recusa URL de Supabase com caminho, query, credenciais ou origem insegura", async () => {
  await withRequestContext(async (apiRequest) => {
    for (const supabaseUrl of [
      "https://project.supabase.co/unexpected",
      "https://project.supabase.co/?unexpected=1",
      "https://user:pass@project.supabase.co",
      "http://project.supabase.co",
    ]) {
      const confirmed = await revokeLoginTestSession(apiRequest, {
        supabaseUrl,
        supabaseAnonKey: "synthetic-anon-key",
      }, "synthetic-access-token");
      assert.equal(confirmed, false);
    }
  });
});
