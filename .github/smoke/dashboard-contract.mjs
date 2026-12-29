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

// Authentication, first-access status and avatar URL signing can use POST.
// Business data and storage mutations remain blocked in the browser.
export function allowDashboardRequest(method, url, body) {
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return true;
  if (method !== "POST") return false;
  let target;
  try { target = new URL(url); } catch { return false; }
  if (target.origin !== DASHBOARD_SUPABASE) return false;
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
