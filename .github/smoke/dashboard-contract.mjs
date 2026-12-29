import { assertHomologSupabaseUrl } from "../../e2e/radar-readonly-contract.js";

export const DASHBOARD_BASE = "https://www.xn--licigesto-s2a.com.br/homolog/";
export const DASHBOARD_SUPABASE = "https://dwotbzrjcetizyygzoty.supabase.co";

export function assertDashboardTarget(base, runtime, expected) {
  if (base !== DASHBOARD_BASE || expected !== "homolog" ||
      runtime.environment !== "homolog" || runtime.badge !== "homolog" ||
      runtime.label !== "Homologação" || !runtime.anonKey) {
    throw new Error("Ambiente de homologação não confirmado.");
  }
  assertHomologSupabaseUrl(runtime.supabaseUrl);
}

// The SQL read functions below are SELECT-only in the homolog migrations.
// Other RPCs and Edge actions remain blocked.
const readOnlyRpcs = new Set([
  "list_bid_message_notifications",
  "has_unread_bid_process_messages",
  "list_expiring_organization_documents",
  "list_expired_organization_documents",
  "list_organization_document_expiry_notifications"
]);

export function allowDashboardRequest(method, url, body) {
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return true;
  if (method !== "POST") return false;
  let target;
  try { target = new URL(url); } catch { return false; }
  if (target.origin !== DASHBOARD_SUPABASE) return false;
  if (target.pathname.startsWith("/rest/v1/rpc/")) {
    const name = target.pathname.slice("/rest/v1/rpc/".length);
    return !target.search && !target.hash && readOnlyRpcs.has(name);
  }
  if (target.pathname === "/functions/v1/user-invitations") {
    if (target.search || target.hash) return false;
    try {
      const payload = JSON.parse(body || "");
      return payload.action === "list" && Object.keys(payload).length === 1;
    } catch { return false; }
  }
  if (target.pathname === "/auth/v1/token") {
    return ["password", "refresh_token"].includes(target.searchParams.get("grant_type"));
  }
  if (target.pathname === "/auth/v1/logout") return true;
  if (target.pathname === "/storage/v1/object/sign/profile-avatars"
      || target.pathname.startsWith("/storage/v1/object/sign/profile-avatars/")) return true;
  if (target.pathname === "/functions/v1/file-storage") {
    try {
      const payload = JSON.parse(body || "");
      return payload.action === "download-url" && payload.bucket === "profile-avatars";
    } catch { return false; }
  }
  if (target.pathname === "/functions/v1/complete-first-access") {
    try {
      const payload = JSON.parse(body || "");
      return payload.action === "status" && Object.keys(payload).length === 1;
    } catch { return false; }
  }
  return false;
}

export function validDeployment(metadata) {
  return metadata?.environment === "homolog" && /^[0-9a-f]{40}$/.test(metadata?.commit || "");
}

export function matchesExpectedDeployment(metadata, expectedSha) {
  return /^[0-9a-f]{40}$/.test(expectedSha || "") &&
    validDeployment(metadata) && metadata.commit === expectedSha;
}

// Report only known route names. Never include query strings, object paths,
// headers, request bodies or unknown identifiers in diagnostics.
const diagnosticTables = new Set([
  "organization_chat_presence", "organization_message_reads", "organization_messages",
  "user_notification_states", "app_users", "organizations", "bids", "items",
  "quotations", "quotation_items", "bid_item_fulfillments", "bid_item_commitments",
  "bid_item_deliveries", "bid_item_invoices"
]);
const diagnosticRpcs = new Set([
  "get_bid_history_page", "get_cashflow_invoice_receipt_summary",
  "change_bid_status", "save_bid_item_consistently"
]);
const diagnosticFunctions = new Set(["complete-first-access", "password-reset-status", "file-storage"]);

export function describeBlockedRequest(method, url) {
  const safeMethod = ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].includes(method) ? method : "OTHER";
  let target;
  try { target = new URL(url); } catch { return safeMethod + " unknown"; }
  if (target.origin !== DASHBOARD_SUPABASE) return safeMethod + " external";
  const parts = target.pathname.split("/");
  if (parts[1] === "rest" && parts[2] === "v1") {
    if (parts[3] === "rpc") return safeMethod + " /rest/v1/rpc/" + (diagnosticRpcs.has(parts[4]) ? parts[4] : "unknown");
    return safeMethod + " /rest/v1/" + (diagnosticTables.has(parts[3]) ? parts[3] : "unknown");
  }
  if (parts[1] === "functions" && parts[2] === "v1") {
    return safeMethod + " /functions/v1/" + (diagnosticFunctions.has(parts[3]) ? parts[3] : "unknown");
  }
  if (parts[1] === "auth" && parts[2] === "v1") {
    return safeMethod + " /auth/v1/" + (["token", "logout", "user"].includes(parts[3]) ? parts[3] : "unknown");
  }
  return safeMethod + (parts[1] === "storage" ? " /storage/[redacted]" : " unknown");
}
