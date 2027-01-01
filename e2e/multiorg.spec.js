import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";

const root = resolve("web");
let server, origin;
const organizations = [
  { organization_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", name: "Organização A", role: "Administrador" },
  { organization_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", name: "Organização B", role: "Analista" },
];

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    try {
      const path = resolve(root, "." + new URL(req.url, "http://localhost").pathname);
      if (!path.startsWith(root + "\\") && !path.startsWith(root + "/")) throw new Error("path");
      const body = await readFile(path);
      res.setHeader("content-type", ({ ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".svg": "image/svg+xml" })[extname(path)] || "application/octet-stream");
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async () => { await new Promise((done) => server.close(done)); });

test("uma única organização aparece sem controle de seleção", async ({ context }) => {
  const org = { ...organizations[0], role: "Analista" };
  await context.route("**/env.js", (route) => route.fulfill({
    contentType: "text/javascript",
    body: 'window.GLL_CONFIG={environment:"local",storageSuffix:"test",supabaseUrl:"https://test.supabase.co",supabaseAnonKey:"test",appName:"LiciGestão",sessionIdleTimeoutMinutes:30,sessionMaxLifetimeHours:8};',
  }));
  const sdk = await readFile(new URL("./fixtures/mock-multiorg-sdk.js", import.meta.url), "utf8");
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.fulfill({
    contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: sdk,
  }));
  let selectionWrites = 0;
  await context.route("**/mock-api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.split("/").pop();
    if (path === "select_my_organization") selectionWrites += 1;
    let data = [];
    if (path === "list_my_organizations") data = { organizations: [org], last_organization_id: null };
    if (path === "select_my_organization") data = org;
    if (path === "get_my_organization_profile") data = {
      auth_user_id: "user-1", email: "test@example.test", name: "Teste", role: org.role,
      organization_id: org.organization_id, organization: { id: org.organization_id, name: org.name }, auth_access_status: "active",
    };
    if (path === "complete-first-access" || path === "password-reset-status") data = { firstAccessRequired: false, mustChangePassword: false };
    await route.fulfill({ json: { data, error: null } });
  });
  const page = await context.newPage();
  await page.goto(origin + "/index.html");
  await expect(page.locator("#workspaceName")).toHaveText(org.name);
  await expect(page.locator("#currentUserRole")).toHaveText("Analista");
  await expect(page.locator("#workspaceSwitchButton")).toBeHidden();
  await expect(page.locator("#workspaceChevron")).toBeHidden();
  await expect(page.getByRole("button", { name: /Selecionar organização/ })).toHaveCount(0);
  await page.locator("#workspaceSummary").click();
  await expect(page.locator("#organizationMenu")).toBeHidden();
  await page.keyboard.press("Tab");
  await expect(page.locator("#workspaceSwitchButton")).not.toBeFocused();
  expect(selectionWrites).toBe(0);
});

test("abas mantêm organização e papel independentes", async ({ context }) => {
  let last = organizations[0].organization_id;
  let active = [...organizations];
  const requests = [];
  await context.route("**/env.js", (route) => route.fulfill({
    contentType: "text/javascript",
    body: 'window.GLL_CONFIG={environment:"local",storageSuffix:"test",supabaseUrl:"https://test.supabase.co",supabaseAnonKey:"test",appName:"LiciGestão",sessionIdleTimeoutMinutes:30,sessionMaxLifetimeHours:8};',
  }));
  const sdk = await readFile(new URL("./fixtures/mock-multiorg-sdk.js", import.meta.url), "utf8");
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.fulfill({
    contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: sdk,
  }));
  await context.route("**/mock-api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.split("/").pop();
    const id = req.headers()["x-organization-id"];
    requests.push({ path, id });
    let data = [];
    if (path === "list_my_organizations") data = { organizations: active, last_organization_id: last };
    if (path === "select_my_organization") {
      last = req.postDataJSON().p_organization_id;
      data = organizations.find((org) => org.organization_id === last);
    }
    if (path === "accept_organization_invitation") {
      expect(req.postDataJSON().p_token).toBe("test-only");
      active = [...organizations];
      data = { organization_id: organizations[0].organization_id, role: "Administrador" };
    }
    if (path === "get_my_organization_profile") {
      const org = active.find((item) => item.organization_id === id);
      if (!org) {
        await route.fulfill({ json: { data: null, error: { code: "42501", message: "Acesso revogado" } } });
        return;
      }
      data = org ? { auth_user_id: "user-1", email: "test@example.test", name: "Teste", role: org.role,
        organization_id: id, organization: { id, name: org.name, cnpj: "" }, auth_access_status: "active" } : null;
    }
    if (path === "list_organization_users") data = [{ auth_user_id: "user-1", email: "test@example.test", name: "Teste", role: "Administrador", organization_id: organizations[0].organization_id }];
    if (path === "list_organization_directory") data = [{ auth_user_id: "user-1", name: "Teste", role: "Analista" }];
    if (path === "complete-first-access" || path === "password-reset-status") data = { firstAccessRequired: false, mustChangePassword: false };
    if (path === "user-invitations") data = { invitations: [] };
    await route.fulfill({ json: { data, error: null } });
  });
  const first = await context.newPage();
  const second = await context.newPage();
  await first.goto(origin + "/index.html");
  await expect(first.locator("#workspaceName")).toHaveText("Organização A");
  await second.goto(origin + "/index.html");
  await expect(second.locator("#workspaceName")).toHaveText("Organização A");
  await second.locator("#workspaceSwitchButton").focus();
  await second.keyboard.press("Enter");
  await expect(second.locator("#organizationMenu")).toBeVisible();
  await second.keyboard.press("Escape");
  await expect(second.locator("#organizationMenu")).toBeHidden();
  await second.locator("#workspaceSwitchButton").click();
  await second.getByRole("button", { name: /Organização B/ }).click();
  await expect(second.locator("#workspaceName")).toHaveText("Organização B");
  await expect(first.locator("#workspaceName")).toHaveText("Organização A");
  await expect(second.locator("#currentUserRole")).toHaveText("Analista");
  await second.reload();
  await expect(second.locator("#workspaceName")).toHaveText("Organização B");
  expect(requests.filter((request) => request.path === "get_my_organization_profile").map((request) => request.id))
    .toEqual(expect.arrayContaining(organizations.map((org) => org.organization_id)));
  active = [organizations[1]];
  await first.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(first.locator("#workspaceName")).toHaveText("Organização B");
  await expect(second.locator("#workspaceName")).toHaveText("Organização B");
  await expect(first.locator("#workspaceSwitchButton")).toBeHidden();
  await expect(first.locator("#workspaceChevron")).toBeHidden();
  await first.locator("#workspaceSummary").click();
  await expect(first.locator("#organizationMenu")).toBeHidden();
  expect(requests.some((request) => request.path === "signout")).toBe(false);
  const invited = await context.newPage();
  await invited.goto(origin + "/index.html#gll_membership_invite=test-only");
  await expect(invited.getByRole("button", { name: "Aceitar convite" })).toBeVisible();
  expect(new URL(invited.url()).hash).toBe("");
  expect(requests.some((request) => request.path === "accept_organization_invitation")).toBe(false);
  await invited.getByRole("button", { name: "Aceitar convite" }).click();
  await expect(invited.locator("#workspaceName")).toHaveText("Organização A");
  await expect(second.locator("#workspaceName")).toHaveText("Organização B");
});

test("escolha inicial sem preferência permanece válida após a espera da pessoa", async ({ context }) => {
  await context.route("**/env.js", (route) => route.fulfill({
    contentType: "text/javascript",
    body: 'window.GLL_CONFIG={environment:"local",storageSuffix:"test",supabaseUrl:"https://test.supabase.co",supabaseAnonKey:"test",appName:"LiciGestão",sessionIdleTimeoutMinutes:30,sessionMaxLifetimeHours:8};',
  }));
  const sdk = await readFile(new URL("./fixtures/mock-multiorg-sdk.js", import.meta.url), "utf8");
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.fulfill({
    contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: sdk,
  }));
  await context.route("**/mock-api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.split("/").pop();
    const id = req.headers()["x-organization-id"];
    const org = organizations.find((item) => item.organization_id === id);
    let data = [];
    if (path === "list_my_organizations") data = { organizations, last_organization_id: null };
    if (path === "select_my_organization") data = organizations.find((item) => item.organization_id === req.postDataJSON().p_organization_id);
    if (path === "get_my_organization_profile") data = org && { auth_user_id: "user-1", email: "test@example.test", name: "Teste", role: org.role, organization_id: id, organization: { id, name: org.name }, auth_access_status: "active" };
    if (path === "complete-first-access" || path === "password-reset-status") data = { firstAccessRequired: false, mustChangePassword: false };
    await route.fulfill({ json: { data, error: null } });
  });
  const page = await context.newPage();
  await page.goto(origin + "/index.html");
  await expect(page.getByRole("heading", { name: "Escolha uma organização" })).toBeVisible();
  await page.waitForTimeout(22_000);
  await page.getByRole("button", { name: /Organização B/ }).click();
  await expect(page.locator("#workspaceName")).toHaveText("Organização B");
});

test("logout bloqueado na restauração termina em falha de acesso", async ({ context }) => {
  await context.addInitScript(() => {
    const original = window.setTimeout.bind(window);
    window.setTimeout = (handler, delay, ...args) => original(handler, delay === 20_000 ? 1500 : delay, ...args);
  });
  await context.route("**/env.js", (route) => route.fulfill({
    contentType: "text/javascript",
    body: 'window.GLL_CONFIG={environment:"local",storageSuffix:"test",supabaseUrl:"https://test.supabase.co",supabaseAnonKey:"test"};',
  }));
  const sdk = (await readFile(new URL("./fixtures/mock-multiorg-sdk.js", import.meta.url), "utf8"))
    .replace('email: "test@example.test"', 'email: ""');
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.fulfill({
    contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: sdk,
  }));
  let signoutRequested = false;
  await context.route("**/mock-api/signout", () => { signoutRequested = true; });
  const page = await context.newPage();
  await page.goto(origin + "/index.html");
  await expect.poll(() => signoutRequested).toBe(true);
  await expect(page.locator("#authBootstrapView")).toHaveAttribute("data-auth-status", "error");
  await expect(page.locator("#authBootstrapError")).toContainText("Não foi possível confirmar seu acesso");
});
