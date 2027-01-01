import { expect, test } from "@playwright/test";
import { selectHomologTestOrganization, verifyUnauthorizedOrganizationDenied } from "./organization-test-scope.js";
import { revokeLoginTestSession } from "./login-session-cleanup.js";

test("homolog login and isolation without business data writes", async ({ page, request }) => {
  test.skip(process.env.GLL_E2E_EXPECTED_ENVIRONMENT !== "homolog", "Gate exclusivo de homologacao.");
  const required = (name) => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`Configuracao obrigatoria ausente: ${name}`);
    return value;
  };
  const baseUrl = required("GLL_E2E_BASE_URL");
  const email = required("GLL_E2E_EMAIL");
  const password = required("GLL_E2E_PASSWORD");
  let session;
  let runtime;
  let loggedOut = false;
  try {
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#loginForm")).toBeVisible({ timeout: 30_000 });
    runtime = await page.evaluate(() => ({
      environment: window.GLL_CONFIG?.environment,
      supabaseUrl: window.GLL_CONFIG?.supabaseUrl,
      supabaseAnonKey: window.GLL_CONFIG?.supabaseAnonKey,
    }));
    expect(runtime.environment).toBe("homolog");
    expect(new URL(runtime.supabaseUrl).hostname).toBe("dwotbzrjcetizyygzoty.supabase.co");
    await page.locator("#loginEmail").fill(email);
    await page.locator("#loginPassword").fill(password);
    const responsePromise = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/auth/v1/token" && response.request().method() === "POST");
    await page.locator("#loginForm button[type=submit]").click();
    const response = await responsePromise;
    expect(response.ok()).toBe(true);
    session = await response.json();
    expect(Boolean(session.access_token && session.user?.id)).toBe(true);
    expect(session.user.email?.toLowerCase() === email.toLowerCase()).toBe(true);
    const organizationId = await selectHomologTestOrganization(page, runtime, session, { fixture: false });
    await verifyUnauthorizedOrganizationDenied(page, runtime, session);
    const scoped = await page.evaluate(async ({ url, key, token, organizationId }) => {
      const headers = {
        apikey: key, Authorization: `Bearer ${token}`,
        "X-Organization-Id": organizationId, "Content-Type": "application/json",
      };
      const [profile, organizations, users, bids] = await Promise.all([
        fetch(`${url}/rest/v1/rpc/get_my_organization_profile`, { method: "POST", headers, body: "{}" }),
        fetch(`${url}/rest/v1/organizations?select=id`, { headers }),
        fetch(`${url}/rest/v1/rpc/list_organization_users`, { method: "POST", headers, body: "{}" }),
        fetch(`${url}/rest/v1/bids?select=id,organization_id`, { headers }),
      ]);
      if (![profile, organizations, users, bids].every((response) => response.ok)) return null;
      return {
        profile: await profile.json(), organizations: await organizations.json(),
        users: await users.json(), bids: await bids.json(),
      };
    }, { url: runtime.supabaseUrl, key: runtime.supabaseAnonKey, token: session.access_token, organizationId });
    expect(scoped !== null).toBe(true);
    expect(scoped.profile.auth_user_id === session.user.id).toBe(true);
    expect(scoped.profile.organization_id).toBe(organizationId);
    expect(scoped.profile.role).toBe("Administrador");
    expect(scoped.organizations.map((org) => org.id)).toEqual([organizationId]);
    expect(scoped.users.some((user) => user.auth_user_id === session.user.id)).toBe(true);
    expect(scoped.users.every((user) => user.organization_id === organizationId)).toBe(true);
    expect(scoped.bids.every((bid) => bid.organization_id === organizationId)).toBe(true);
    await page.locator("#profileMenuButton").click();
    const logout = page.waitForResponse((r) => new URL(r.url()).pathname === "/auth/v1/logout" && r.request().method() === "POST");
    await page.locator("#logoutButton").click();
    const confirm = page.locator("#confirmLogoutButton");
    if (await confirm.isVisible()) await confirm.click();
    expect((await logout).ok()).toBe(true);
    await expect(page.locator("#loginForm")).toBeVisible();
    loggedOut = true;
  } finally {
    if (session?.access_token && !loggedOut && runtime) {
      await revokeLoginTestSession(request, runtime, session.access_token);
    }
  }
});
