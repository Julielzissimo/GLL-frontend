import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(new URL("../workflows/login-isolation.yml", import.meta.url), "utf8");

test("login workflow is independent of publication", () => {
  assert.doesNotMatch(workflow, /deploy-pages|pages: write|build:prod|supabase db|secrets set/);
  assert.match(workflow, /permissions:\s+contents: read/);
  assert.match(workflow, /needs: \[contract, validate-request\]/);
});

test("production requires main and explicit confirmation", () => {
  assert.match(workflow, /"\$REF" = main.*"\$CONFIRMATION" = PRODUCAO/);
  assert.match(workflow, /secrets\.GLL_E2E_EMAIL_PROD/);
  assert.match(workflow, /secrets\.GLL_E2E_PASSWORD_PROD/);
  assert.equal((workflow.match(/run: npm run test:e2e:login/g) || []).length, 1);
});
