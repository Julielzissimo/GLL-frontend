import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { allowDashboardRequest, assertDashboardTarget, DASHBOARD_BASE, DASHBOARD_SUPABASE, validDeployment, matchesExpectedDeployment, describeBlockedRequest } from "../smoke/dashboard-contract.mjs";

test("target and deployment must be homolog", () => {
  const runtime = { environment: "homolog", badge: "homolog", label: "Homologação", supabaseUrl: DASHBOARD_SUPABASE, anonKey: "public-test-key" };
  assert.doesNotThrow(() => assertDashboardTarget(DASHBOARD_BASE, runtime, "homolog"));
  assert.throws(() => assertDashboardTarget("https://example.test/", runtime, "homolog"));
  assert.throws(() => assertDashboardTarget(DASHBOARD_BASE, { ...runtime, supabaseUrl: "https://example.test" }, "homolog"));
  assert.throws(() => assertDashboardTarget(DASHBOARD_BASE, runtime, "production"));
  assert.equal(validDeployment({ environment: "homolog", commit: "a".repeat(40) }), true);
  assert.equal(validDeployment({ environment: "production", commit: "a".repeat(40) }), false);
  assert.equal(validDeployment({ environment: "homolog", commit: "main" }), false);
});

test("allows session and read requests while rejecting business and storage writes", () => {
  const url = path => DASHBOARD_SUPABASE + path;
  assert.equal(allowDashboardRequest("GET", url("/rest/v1/bids")), true);
  assert.equal(allowDashboardRequest("POST", url("/auth/v1/token?grant_type=password")), true);
  assert.equal(allowDashboardRequest("POST", url("/auth/v1/logout?scope=local")), true);
  assert.equal(allowDashboardRequest("POST", url("/functions/v1/complete-first-access"), '{"action":"status"}'), true);
  assert.equal(allowDashboardRequest("POST", url("/functions/v1/file-storage"), '{"action":"download-url","bucket":"profile-avatars"}'), true);
  assert.equal(allowDashboardRequest("POST", url("/rest/v1/bids")), false);
  assert.equal(allowDashboardRequest("PATCH", url("/rest/v1/app_users")), false);
  assert.equal(allowDashboardRequest("POST", url("/functions/v1/complete-first-access"), '{"action":"complete"}'), false);
  assert.equal(allowDashboardRequest("POST", url("/functions/v1/file-storage"), '{"action":"delete","bucket":"profile-avatars"}'), false);
  assert.equal(allowDashboardRequest("PUT", url("/storage/v1/object/profile-avatars/file")), false);
  assert.equal(allowDashboardRequest("POST", "https://example.test/auth/v1/token?grant_type=password"), false);
});

test("permits only reviewed SELECT-only RPCs and invitation list", () => {
  const base = DASHBOARD_SUPABASE;
  for (const name of [
    "list_bid_message_notifications", "has_unread_bid_process_messages",
    "list_expiring_organization_documents", "list_expired_organization_documents",
    "list_organization_document_expiry_notifications"
  ]) {
    assert.equal(allowDashboardRequest("POST", base + "/rest/v1/rpc/" + name, "{}"), true, name);
    assert.equal(allowDashboardRequest("POST", base + "/rest/v1/rpc/" + name.toUpperCase(), "{}"), false);
    assert.equal(allowDashboardRequest("POST", base + "/rest/v1/rpc/" + name + "?extra=1", "{}"), false);
  }
  for (const name of [
    "create_bid_process_message", "create_organization_document",
    "update_organization_document", "archive_organization_document",
    "sync_organization_document_expiry_notifications", "unknown"
  ]) {
    assert.equal(allowDashboardRequest("POST", base + "/rest/v1/rpc/" + name, "{}"), false, name);
  }
  const edge = base + "/functions/v1/user-invitations";
  assert.equal(allowDashboardRequest("POST", edge, '{"action":"list"}'), true);
  for (const body of ['{"action":"send"}', '{"action":"resend"}', '{"action":"revoke"}',
    '{"action":"unknown"}', '{"action":"list","extra":true}', "null", "invalid"]) {
    assert.equal(allowDashboardRequest("POST", edge, body), false);
  }
  assert.equal(allowDashboardRequest("POST", edge + "?action=list", '{"action":"list"}'), false);
  assert.equal(allowDashboardRequest("PUT", edge, '{"action":"list"}'), false);
  assert.equal(allowDashboardRequest("POST", edge + "-other", '{"action":"list"}'), false);
});

test("deployment gate rejects an older ancestor and accepts only the expected SHA", () => {
  const expected = "b".repeat(40);
  assert.equal(matchesExpectedDeployment({ environment: "homolog", commit: "a".repeat(40) }, expected), false);
  assert.equal(matchesExpectedDeployment({ environment: "homolog", commit: expected }, expected), true);
  assert.equal(matchesExpectedDeployment({ environment: "production", commit: expected }, expected), false);
  assert.equal(matchesExpectedDeployment({ environment: "homolog", commit: expected }, "main"), false);
});

test("blocked request diagnostics contain only known methods and route names", () => {
  const base = DASHBOARD_SUPABASE;
  assert.equal(describeBlockedRequest("POST", base + "/rest/v1/organization_chat_presence?user_id=private"),
    "POST /rest/v1/organization_chat_presence");
  assert.equal(describeBlockedRequest("POST", base + "/rest/v1/rpc/change_bid_status?secret=private"),
    "POST /rest/v1/rpc/change_bid_status");
  assert.equal(describeBlockedRequest("DELETE", base + "/storage/v1/object/private/file?token=private"),
    "DELETE /storage/[redacted]");
  assert.equal(describeBlockedRequest("POST", base + "/rest/v1/private_identifier?token=private"),
    "POST /rest/v1/unknown");
  assert.equal(describeBlockedRequest("POST", "https://private.example/path?token=private"), "POST external");
  assert.equal(describeBlockedRequest("private", "invalid"), "OTHER unknown");
});

test("workflow exposes credentials only in the homolog job", () => {
  const workflow = readFileSync(new URL("../workflows/dashboard-readonly-smoke.yml", import.meta.url), "utf8");
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/homolog'/);
  assert.match(workflow, /environment: homolog/);
  assert.match(workflow, /secrets\.GLL_E2E_EMAIL\b/);
  assert.match(workflow, /secrets\.GLL_E2E_PASSWORD\b/);
  assert.match(workflow, /github\.event_name == 'push' && github\.sha \|\| inputs\.expected_sha/);
  assert.doesNotMatch(workflow, /_PROD|upload-artifact|deploy-pages|pages: write/);
});
