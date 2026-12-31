import { test, expect } from "@playwright/test";
import { selectHomologTestOrganization } from "./organization-test-scope.js";

for (const initial of ["dialog", "workspace"]) {
  test(`seleciona vÃ­nculo de teste pelo ${initial}`, async ({ page }) => {
    await page.route("https://synthetic.test/**", async (route) => {
      if (route.request().url().includes("/rpc/")) {
        await route.fulfill({ json: { organizations: [
          { organization_id: "other", name: "Outra", role: "Administrador" },
          { organization_id: "test", name: "GLL Teste Multiempresa", role: "Administrador" },
        ] } });
      } else {
        await route.fulfill({ contentType: "text/html", body: `
          <meta charset="utf-8"><main id="appView" ${initial === "dialog" ? "hidden" : ""}>
          <button id="workspaceSummary" title="Outra" onclick="document.querySelector('#organizationMenu').hidden=false">Outra</button>
          <span id="currentUserRole">Administrador</span>
          <div id="organizationMenu" hidden><button onclick="selectOrg()">GLL Teste Multiempresa · Administrador</button></div></main>
          <dialog id="organizationChoiceDialog"><button onclick="selectOrg()">GLL Teste Multiempresa · Administrador</button></dialog>
          <script>function selectOrg(){document.querySelector('#organizationChoiceDialog').close();document.querySelector('#appView').hidden=false;document.querySelector('#workspaceSummary').title='GLL Teste Multiempresa'};${initial === "dialog" ? "document.querySelector('dialog').showModal()" : ""}</script>
        ` });
      }
    });
    await page.goto("https://synthetic.test/");
    const id = await selectHomologTestOrganization(page, {
      supabaseUrl: "https://synthetic.test", supabaseAnonKey: "synthetic",
    }, { access_token: "synthetic" });
    expect(id).toBe("test");
  });
}
