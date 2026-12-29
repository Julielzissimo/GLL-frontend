import { execFileSync } from "node:child_process";
import { chromium, request } from "@playwright/test";
import { revokeLoginTestSession, validateLoginTestSessionIdentity } from "../../e2e/login-session-cleanup.js";
import { allowDashboardRequest, assertDashboardTarget, DASHBOARD_BASE, DASHBOARD_SUPABASE, describeBlockedRequest, matchesExpectedDeployment } from "./dashboard-contract.mjs";

// Deliberately outside the Playwright test runner. Errors, browser state and
// response bodies must never be written to reports, logs or artifacts.
let stage = "configuration";
let browser, page, cleanupConfig, accessToken;
let logoutConfirmed = false;
let result = "failed";
let blockedWrite = false;
const blockedRoutes = new Set();

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const requireCondition = (condition) => { if (!condition) throw new Error("check failed"); };
const isLogout = response => {
  const url = new URL(response.url());
  return url.origin === DASHBOARD_SUPABASE && url.pathname === "/auth/v1/logout" && response.request().method() === "POST";
};

async function logout() {
  if (!page) return false;
  try {
    const response = page.waitForResponse(isLogout, { timeout: 12_000 });
    const click = (async () => {
      await page.locator("#profileMenuButton").click({ timeout: 5_000 });
      await page.locator("#logoutButton").click({ timeout: 5_000 });
      const confirm = page.locator("#confirmLogoutButton");
      if (await confirm.isVisible()) await confirm.click();
    })();
    const [answer] = await Promise.all([response, click]);
    await page.locator("#loginForm").waitFor({ state: "visible", timeout: 10_000 });
    return answer.ok();
  } catch { return false; }
}

try {
  const email = process.env.GLL_E2E_EMAIL;
  const password = process.env.GLL_E2E_PASSWORD;
  requireCondition(email && password && process.env.GLL_E2E_EXPECTED_ENVIRONMENT === "homolog"
    && process.env.GLL_E2E_BASE_URL === DASHBOARD_BASE);

  stage = "deployment";
  const expectedSha = process.env.GLL_EXPECTED_DEPLOYMENT_SHA;
  requireCondition(/^[0-9a-f]{40}$/.test(expectedSha || ""));
  // Verify the requested commit belongs to homolog before polling or login.
  git("merge-base", "--is-ancestor", expectedSha, "HEAD");
  const dashboardSource = git("show", expectedSha + ":web/dashboard.js");
  requireCondition(dashboardSource.includes("portfolioSection") && dashboardSource.includes("financeSummaryTitle"));
  let deploymentMatched = false;
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const response = await fetch(new URL("deployment.json?smoke=" + Date.now(), DASHBOARD_BASE), {
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000)
      });
      if (response.ok && matchesExpectedDeployment(await response.json(), expectedSha)) {
        deploymentMatched = true;
        break;
      }
    } catch { /* Retry without logging response contents. */ }
    if (attempt < 11) await new Promise(resolve => setTimeout(resolve, 10_000));
  }
  requireCondition(deploymentMatched);

  stage = "browser";
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false });
  await context.route("**/*", async route => {
    const req = route.request();
    if (allowDashboardRequest(req.method(), req.url(), req.postData())) return route.continue();
    blockedWrite = true;
    if (blockedRoutes.size < 8) blockedRoutes.add(describeBlockedRequest(req.method(), req.url()));
    return route.abort("blockedbyclient");
  });
  page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(DASHBOARD_BASE, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await page.waitForFunction(() => Boolean(window.GLL_CONFIG?.supabaseUrl)
    && Boolean(document.querySelector("#environmentBadge")?.dataset.environment), null, { timeout: 30_000 });
  const runtime = await page.evaluate(() => ({
    environment: window.GLL_CONFIG?.environment,
    badge: document.querySelector("#environmentBadge")?.dataset.environment,
    label: document.querySelector("#environmentBadge")?.textContent?.trim(),
    supabaseUrl: window.GLL_CONFIG?.supabaseUrl,
    anonKey: window.GLL_CONFIG?.supabaseAnonKey
  }));
  assertDashboardTarget(DASHBOARD_BASE, runtime, process.env.GLL_E2E_EXPECTED_ENVIRONMENT);
  cleanupConfig = { supabaseUrl: runtime.supabaseUrl, supabaseAnonKey: runtime.anonKey };
  requireCondition(new URL(page.url()).origin === new URL(DASHBOARD_BASE).origin
    && new URL(page.url()).pathname.startsWith("/homolog/"));

  stage = "authentication";
  await page.locator("#loginEmail").fill(email);
  await page.locator("#loginPassword").fill(password);
  const authResponse = page.waitForResponse(answer => {
    const url = new URL(answer.url());
    return url.origin === DASHBOARD_SUPABASE && url.pathname === "/auth/v1/token"
      && url.searchParams.get("grant_type") === "password" && answer.request().method() === "POST";
  }, { timeout: 30_000 });
  const [auth] = await Promise.all([authResponse, page.locator("#loginForm button[type=submit]").click()]);
  requireCondition(auth.ok());
  validateLoginTestSessionIdentity(await auth.json(), email, token => { accessToken = token; });
  await page.locator("#appView").waitFor({ state: "visible", timeout: 35_000 });
  await page.locator("#currentUserRole").filter({ hasText: /^Administrador$/ }).waitFor({ state: "visible", timeout: 35_000 });
  await page.locator("#blockingLoadingModal[open]").waitFor({ state: "hidden", timeout: 35_000 });

  stage = "dashboard";
  await page.locator("#navDashboardButton").click();
  await page.locator("#dashboardPage").waitFor({ state: "visible" });
  await page.locator(".finance-summary").waitFor({ state: "visible" });
  await page.locator(".finance-portfolio").waitFor({ state: "visible" });
  const rows = page.locator("[data-portfolio-bid]");
  if (await rows.count()) {
    stage = "selection";
    const selected = rows.nth((await rows.count()) > 1 ? 1 : 0);
    const bidId = await selected.getAttribute("data-portfolio-bid");
    requireCondition(bidId);
    await selected.click();
    await page.locator(".finance-portfolio-detail h3").waitFor({ state: "visible" });
    requireCondition(await selected.getAttribute("aria-pressed") === "true");
    stage = "bid detail";
    await page.locator(".finance-portfolio-detail [data-dashboard-bid]").click();
    await page.locator("#bidWorkspaceHeader").waitFor({ state: "visible" });
    await page.locator("#itemsPanel").waitFor({ state: "visible" });
    requireCondition(new URL(page.url()).searchParams.get("licitacao") === bidId);
    stage = "return";
    await page.locator("#navDashboardButton").click();
    await page.locator(".finance-portfolio-detail").waitFor({ state: "visible" });
    const selectedAfter = page.locator('[data-portfolio-bid][aria-pressed="true"]');
    requireCondition(await selectedAfter.getAttribute("data-portfolio-bid") === bidId);
    result = "selection-and-return";
  } else {
    stage = "empty portfolio";
    await page.locator(".finance-portfolio").getByText("Nenhum edital no recorte financeiro").waitFor({ state: "visible" });
    result = "empty-portfolio-detail-not-verified";
  }
  requireCondition(!blockedWrite);
} catch {
  result = "failed";
} finally {
  if (accessToken) {
    logoutConfirmed = await logout();
    if (!logoutConfirmed) {
      try {
        const api = await request.newContext();
        try { logoutConfirmed = await revokeLoginTestSession(api, cleanupConfig, accessToken); }
        finally { await api.dispose(); }
      } catch { logoutConfirmed = false; }
    }
  }
  if (browser) await browser.close().catch(() => {});
  accessToken = null;
}

if (result === "failed" || !logoutConfirmed || blockedWrite) {
  console.error("Dashboard smoke failed. Stage: " + stage + "; logout confirmed: " + logoutConfirmed + "; blocked write: " + blockedWrite
    + "; blocked routes: " + ([...blockedRoutes].join(", ") || "none"));
  process.exitCode = 1;
} else {
  console.log("Dashboard smoke: " + result + "; environment and administrator verified; session closed.");
}
