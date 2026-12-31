import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";

// Select an active administrator membership returned by the server.
export async function selectHomologTestOrganization(page, runtime, session) {
  const memberships = await page.evaluate(async ({ url, key, token }) => {
    const response = await fetch(`${url}/rest/v1/rpc/list_my_organizations`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!response.ok) throw new Error("Falha ao listar vínculos de teste.");
    return response.json();
  }, { url: runtime.supabaseUrl, key: runtime.supabaseAnonKey, token: session.access_token });
  const expectedName = process.env.GLL_E2E_TEST_ORGANIZATION_NAME?.trim() || "GLL Teste Multiempresa";
  const matches = Array.isArray(memberships.organizations)
    ? memberships.organizations.filter((org) => org.name === expectedName && org.role === "Administrador" && org.organization_id)
    : [];
  if (matches.length !== 1) throw new Error("Vínculo administrador da organização de teste ausente ou ambíguo.");
  const org = matches[0];
  const dialog = page.locator("#organizationChoiceDialog");
  const app = page.locator("#appView");
  await expect.poll(async () => (await dialog.isVisible()) || (await app.isVisible()), { timeout: 35_000 }).toBe(true);
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: `${org.name} \u00b7 ${org.role}`, exact: true }).click();
  } else {
    const summary = page.locator("#workspaceSummary");
    if ((await summary.getAttribute("title"))?.trim() !== org.name) {
      await summary.click();
      await page.locator("#organizationMenu").getByRole("button", { name: new RegExp(org.name) }).click();
    }
  }
  await expect(page.locator("#workspaceSummary")).toHaveAttribute("title", org.name, { timeout: 35_000 });
  await expect(page.locator("#currentUserRole")).toHaveText("Administrador");
  return org.organization_id;
}

export async function verifyUnauthorizedOrganizationDenied(page, runtime, session) {
  const result = await page.evaluate(async ({ url, key, token, deniedId }) => {
    const headers = {
      apikey: key, Authorization: `Bearer ${token}`, "X-Organization-Id": deniedId,
      "Content-Type": "application/json",
    };
    const [bids, users] = await Promise.all([
      fetch(`${url}/rest/v1/bids?select=id,organization_id&limit=1`, { headers }),
      fetch(`${url}/rest/v1/rpc/list_organization_users`, { method: "POST", headers, body: "{}" }),
    ]);
    const rows = bids.ok ? await bids.json() : null;
    return {
      bidsDenied: [401, 403].includes(bids.status) || (bids.ok && Array.isArray(rows) && rows.length === 0),
      usersDenied: [401, 403].includes(users.status),
    };
  }, { url: runtime.supabaseUrl, key: runtime.supabaseAnonKey, token: session.access_token, deniedId: randomUUID() });
  expect(result).toEqual({ bidsDenied: true, usersDenied: true });
}
