import { expect } from "@playwright/test";

// Select an active administrator membership returned by the server.
export async function selectHomologTestOrganization(page, runtime, session) {
  const memberships = await page.evaluate(async ({ url, key, token }) => {
    const response = await fetch(`${url}/rest/v1/rpc/list_my_organizations`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!response.ok) throw new Error("Falha ao listar vÃ­nculos de teste.");
    return response.json();
  }, { url: runtime.supabaseUrl, key: runtime.supabaseAnonKey, token: session.access_token });
  const admins = Array.isArray(memberships.organizations)
    ? memberships.organizations.filter((org) => org.role === "Administrador" && org.organization_id)
    : [];
  const org = admins.find((item) => item.name === "GLL Teste Multiempresa")
    || admins.find((item) => item.organization_id === memberships.last_organization_id)
    || admins[0];
  if (!org) throw new Error("Nenhum vínculo administrador ativo disponível para teste.");
  const dialog = page.locator("#organizationChoiceDialog");
  const app = page.locator("#appView");
  await expect.poll(async () => (await dialog.isVisible()) || (await app.isVisible()), { timeout: 35_000 }).toBe(true);
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: `${org.name} · ${org.role}`, exact: true }).click();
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
