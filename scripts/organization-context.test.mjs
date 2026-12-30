import test from "node:test";
import assert from "node:assert/strict";
import {
  chooseOrganization, organizationPreferenceKey, readTabOrganization,
  rememberTabOrganization, organizationFetch,
} from "../web/organization-context.js";

const organizations = [
  { organization_id: "a", name: "A", role: "Administrador" },
  { organization_id: "b", name: "B", role: "Analista" },
];

test("selection revalidates tab and last preferences against active memberships", () => {
  assert.equal(chooseOrganization(organizations, "a", "b").organization_id, "a");
  assert.equal(chooseOrganization(organizations, "revoked", "b").role, "Analista");
  assert.equal(chooseOrganization(organizations, "revoked"), null);
  assert.equal(chooseOrganization([organizations[0]], "revoked"), organizations[0]);
  assert.equal(chooseOrganization([], "a"), null);
});

test("tab preferences are isolated and keyed by environment and identity", () => {
  const storage = () => {
    const map = new Map();
    return { getItem: (key) => map.get(key), setItem: (key, value) => map.set(key, value) };
  };
  const first = storage(), second = storage();
  const key = organizationPreferenceKey("homolog", "uid");
  rememberTabOrganization(first, key, "a");
  rememberTabOrganization(second, key, "b");
  assert.equal(readTabOrganization(first, key), "a");
  assert.equal(readTabOrganization(second, key), "b");
  assert.equal(readTabOrganization(first, organizationPreferenceKey("production", "uid")), null);
  assert.equal(readTabOrganization(first, organizationPreferenceKey("homolog", "other")), null);
});

test("scoped fetch sends header and rejects a body completed after a switch", async () => {
  let current = true, finishBody, seen;
  const body = new Promise((resolve) => { finishBody = resolve; });
  const fetcher = async (_input, init) => {
    seen = init;
    return { status: 200, statusText: "OK", headers: new Headers(), arrayBuffer: () => body };
  };
  const scoped = organizationFetch(fetcher, "a", () => current);
  const pending = scoped("https://example.test", { method: "POST", headers: { authorization: "test" } });
  await Promise.resolve();
  assert.equal(seen.headers.get("X-Organization-Id"), "a");
  assert.equal(seen.headers.get("authorization"), "test");
  current = false;
  finishBody(new TextEncoder().encode('{"old":true}').buffer);
  await assert.rejects(pending, /contexto/);
});

test("pending writes are counted until the response body completes", async () => {
  let finish;
  const requests = { pendingWrites: 0 };
  const scoped = organizationFetch(() => new Promise((resolve) => { finish = resolve; }), "a", () => true, requests);
  const pending = scoped("https://example.test", { method: "PATCH" });
  assert.equal(requests.pendingWrites, 1);
  finish(new Response("ok"));
  assert.equal(await (await pending).text(), "ok");
  assert.equal(requests.pendingWrites, 0);
});
