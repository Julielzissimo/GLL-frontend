import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { runTargetAheadReconciliation } from "./reconcile_radar_neon_target_ahead.mjs";

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return payload; },
  };
}

test("target-ahead preview is read-only and always closes the Homolog session", async () => {
  const originalFetch = globalThis.fetch;
  const originalEmail = process.env.GLL_E2E_EMAIL;
  const originalPassword = process.env.GLL_E2E_PASSWORD;
  process.env.GLL_E2E_EMAIL = "admin@example.test";
  process.env.GLL_E2E_PASSWORD = "fixture-only";
  const calls = [];

  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).includes("/auth/v1/token?grant_type=password")) {
      return response({ access_token: "fixture-access-token" });
    }
    if (String(url).includes("/functions/v1/radar-neon-backfill")) {
      return response({
        operation: "target_ahead_engine_proven_reconciliation",
        execute: false,
        readSource: "supabase",
        scannedRows: 0,
        matchedRows: 0,
        processedRows: 0,
        missingNeonRows: 0,
        neonCreatedAt: { expected: 0, eligible: 0, updated: 0, skipped: 0, skip_reasons: {} },
        supabaseTenderFields: { expected: 0, eligible: 0, updated: 0, skipped: 0, skip_reasons: {} },
        done: true,
        nextCursor: null,
      });
    }
    if (String(url).includes("/auth/v1/logout")) return response(null, 204);
    throw new Error("Unexpected request in isolated preview test.");
  };

  try {
    const result = await runTargetAheadReconciliation("preview");
    assert.equal(result.scannedRows, 0);
    assert.equal(result.supabaseTenderFields.updated, 0);
    assert.equal(calls.filter(({ url }) => url.includes("/auth/v1/logout")).length, 1);
    const request = calls.find(({ url }) => url.includes("/functions/v1/radar-neon-backfill"));
    assert.equal(JSON.parse(request.options.body).execute, false);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEmail === undefined) delete process.env.GLL_E2E_EMAIL;
    else process.env.GLL_E2E_EMAIL = originalEmail;
    if (originalPassword === undefined) delete process.env.GLL_E2E_PASSWORD;
    else process.env.GLL_E2E_PASSWORD = originalPassword;
  }
});

test("target-ahead preview rejects a changed read source and still closes the session", async () => {
  const originalFetch = globalThis.fetch;
  const originalEmail = process.env.GLL_E2E_EMAIL;
  const originalPassword = process.env.GLL_E2E_PASSWORD;
  process.env.GLL_E2E_EMAIL = "admin@example.test";
  process.env.GLL_E2E_PASSWORD = "fixture-only";
  let logoutCalls = 0;

  globalThis.fetch = async (url) => {
    if (String(url).includes("/auth/v1/token?grant_type=password")) {
      return response({ access_token: "fixture-access-token" });
    }
    if (String(url).includes("/functions/v1/radar-neon-backfill")) {
      return response({
        operation: "target_ahead_engine_proven_reconciliation",
        execute: false,
        readSource: "neon",
        scannedRows: 0,
        matchedRows: 0,
        processedRows: 0,
        missingNeonRows: 0,
        neonCreatedAt: { expected: 0, eligible: 0, updated: 0, skipped: 0, skip_reasons: {} },
        supabaseTenderFields: { expected: 0, eligible: 0, updated: 0, skipped: 0, skip_reasons: {} },
        done: true,
        nextCursor: null,
      });
    }
    if (String(url).includes("/auth/v1/logout")) {
      logoutCalls += 1;
      return response(null, 204);
    }
    throw new Error("Unexpected request in source-change test.");
  };

  try {
    await assert.rejects(runTargetAheadReconciliation("preview"), /página inválida/u);
    assert.equal(logoutCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEmail === undefined) delete process.env.GLL_E2E_EMAIL;
    else process.env.GLL_E2E_EMAIL = originalEmail;
    if (originalPassword === undefined) delete process.env.GLL_E2E_PASSWORD;
    else process.env.GLL_E2E_PASSWORD = originalPassword;
  }
});

test("the mutation workflow is bound to Homolog and requires a second apply confirmation", async () => {
  const workflow = await readFile(new URL("../.github/workflows/reconcile-radar-neon-homolog.yml", import.meta.url), "utf8");

  assert.match(workflow, /github\.ref_name == 'homolog'/u);
  assert.match(workflow, /inputs\.confirm_environment == 'HOMOLOG'/u);
  assert.match(workflow, /inputs\.apply_confirmation == 'APPLY_HOMOLOG'/u);
  assert.match(workflow, /GLL_E2E_EMAIL: \$\{\{ secrets\.GLL_E2E_EMAIL \}\}/u);
  assert.match(workflow, /GLL_E2E_PASSWORD: \$\{\{ secrets\.GLL_E2E_PASSWORD \}\}/u);
  assert.doesNotMatch(workflow.toLowerCase(), /production/u);
  assert.match(workflow, /workflow_call:/u);

  const dispatcher = await readFile(new URL("../.github/workflows/backfill-neon-homolog.yml", import.meta.url), "utf8");
  assert.match(dispatcher, /target-ahead-preview/u);
  assert.match(dispatcher, /target-ahead-apply/u);
  assert.match(dispatcher, /inputs\.apply_confirmation == 'APPLY_HOMOLOG'/u);
  assert.match(dispatcher, /uses: \.\/\.github\/workflows\/reconcile-radar-neon-homolog\.yml/u);
  assert.match(dispatcher, /secrets: inherit/u);
  const runner = await readFile(new URL("./reconcile_radar_neon_target_ahead.mjs", import.meta.url), "utf8");
  assert.match(runner, /runRadarNeonBackfill\("homolog", session\.headers\.authorization, \{ skipSynchronization: true \}\)/u);
});
