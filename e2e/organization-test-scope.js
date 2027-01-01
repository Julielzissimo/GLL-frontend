import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

// Select an active administrator membership returned by the server.
export async function selectHomologTestOrganization(page, runtime, session, { fixture = true, singleMembershipOnly = false } = {}) {
  const memberships = await page.evaluate(async ({ url, key, token }) => {
    const response = await fetch(`${url}/rest/v1/rpc/list_my_organizations`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!response.ok) throw new Error("Falha ao listar vínculos de teste.");
    return response.json();
  }, { url: runtime.supabaseUrl, key: runtime.supabaseAnonKey, token: session.access_token });
  if (singleMembershipOnly && (!Array.isArray(memberships?.organizations)
    || memberships.organizations.length !== 1 || memberships.organizations[0].role !== "Administrador")) {
    throw new Error("A conta de produção deve ter um único vínculo de administrador.");
  }
  const expectedName = process.env.GLL_E2E_TEST_ORGANIZATION_NAME?.trim() || "GLL Teste Multiempresa";
  const matches = Array.isArray(memberships.organizations)
    ? memberships.organizations.filter((org) => org.name === expectedName && org.role === "Administrador" && org.organization_id)
    : [];
  if (fixture && matches.length !== 1) return null;
  const org = fixture ? matches[0] : memberships.organizations?.find((item) =>
    item.role === "Administrador" && item.organization_id &&
    item.organization_id === memberships.last_organization_id)
    || memberships.organizations?.find((item) => item.role === "Administrador" && item.organization_id);
  if (!org) throw new Error("Nenhum vinculo administrador ativo.");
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

export function skipWithoutSyntheticFixture() {
  const enabled = process.env.GLL_E2E_SYNTHETIC_FIXTURE_ENABLED === "true";
  if (!enabled) console.log("SKIP: fixture sintetica nao habilitada; escritas nao executadas.");
  test.skip(!enabled, "SKIP: fixture sintetica nao habilitada; escritas nao executadas.");
}

export async function requireSyntheticOrganization(page, runtime, session) {
  const id = await selectHomologTestOrganization(page, runtime, session);
  if (id) return id;
  let revoked = false;
  try {
    revoked = await page.evaluate(async ({ url, key, token }) => {
      try {
        const response = await fetch(`${url}/auth/v1/logout?scope=local`, {
          method: "POST", headers: { apikey: key, Authorization: `Bearer ${token}` },
        });
        return response.ok;
      } finally {
        localStorage.clear();
        sessionStorage.clear();
      }
    }, { url: runtime.supabaseUrl, key: runtime.supabaseAnonKey, token: session.access_token });
  } catch {
    // A falha de rede nao deve impedir o skip nem expor a sessao.
  } finally {
    console.log(`Encerramento da sessao da fixture: ${revoked ? "confirmado" : "nao confirmado"}.`);
  }
  console.log("SKIP: vinculo da fixture sintetica ausente ou ambiguo.");
  test.skip(true, "SKIP: vinculo administrador da fixture sintetica ausente ou ambiguo.");
}
