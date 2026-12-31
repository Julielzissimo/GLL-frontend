import { requireSyntheticOrganization, skipWithoutSyntheticFixture, verifyUnauthorizedOrganizationDenied } from "./organization-test-scope.js";
import { expect, test } from "@playwright/test";

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configuração obrigatória ausente: ${name}.`);
  return value;
}

test("ambiente configurado envia, lê e exclui somente um arquivo sintético no R2", async ({ page }) => {
  skipWithoutSyntheticFixture();
  const baseUrl = required("GLL_E2E_BASE_URL");
  const email = required("GLL_E2E_EMAIL");
  const password = required("GLL_E2E_PASSWORD");
  const expectedEnvironment = required("GLL_E2E_EXPECTED_ENVIRONMENT");
  const expectedProjectRef = expectedEnvironment === "production"
    ? "siqsjxohpcrujobkbshn"
    : "dwotbzrjcetizyygzoty";
  if (!["homolog", "production"].includes(expectedEnvironment)) {
    throw new Error("Ambiente R2 esperado inválido.");
  }
  test.skip(expectedEnvironment === "production", "Produção permanece somente leitura.");
  test.setTimeout(120_000);
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  const config = await page.evaluate(() => window.GLL_CONFIG);
  if (config?.environment !== expectedEnvironment || config.storageProvider !== "r2" ||
    new URL(config.supabaseUrl).hostname !== `${expectedProjectRef}.supabase.co`) {
    throw new Error(`O teste R2 não está no ambiente ${expectedEnvironment} ativado.`);
  }
  await page.waitForFunction((environment) => {
    const badge = document.querySelector("#environmentBadge");
    const loadingModal = document.querySelector("#blockingLoadingModal");
    return badge?.dataset.environment === environment && !loadingModal?.open &&
      Boolean(document.querySelector("#loginForm button[type='submit']"));
  }, expectedEnvironment, { timeout: 30_000 });

  await page.locator("#loginEmail").fill(email);
  await page.locator("#loginPassword").fill(password);
  const authResponsePromise = page.waitForResponse(
    (response) => response.url().includes("/auth/v1/token") && response.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.locator("#loginForm button[type='submit']").click();
  const authResponse = await authResponsePromise;
  if (!authResponse.ok()) throw new Error("Login da conta de teste foi recusado.");
  const session = await authResponse.json();
  if (!session.access_token || session.user?.email?.toLowerCase() !== email.toLowerCase()) {
    throw new Error("A sessão não corresponde à conta de teste.");
  }
  const selectedOrganizationId = await requireSyntheticOrganization(page, {
    supabaseUrl: config.supabaseUrl, supabaseAnonKey: config.supabaseAnonKey,
  }, session);
  await verifyUnauthorizedOrganizationDenied(page, config, session);
  await page.waitForFunction(() => {
    const appView = document.querySelector("#appView");
    const loadingModal = document.querySelector("#blockingLoadingModal");
    return appView && !appView.classList.contains("hidden") && !loadingModal?.open;
  }, null, { timeout: 35_000 });
  let signedPutUrl = "";
  const networkFailures = [];
  const r2Requests = new Map();
  const browserErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /cors|failed to load resource/i.test(message.text())) {
      browserErrors.push(message.text().replace(/https?:\/\/[^\s'"()]+/g, "[url]"));
    }
  });
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Network.enable");
  devtools.on("Network.requestWillBeSent", (event) => {
    try {
      if (new URL(event.request.url).hostname.endsWith(".r2.cloudflarestorage.com")) {
        r2Requests.set(event.requestId, event.request.method);
      }
    } catch { /* ignore non-URL browser events */ }
  });
  devtools.on("Network.loadingFailed", (event) => {
    if (!r2Requests.has(event.requestId)) return;
    networkFailures.push({
      method: r2Requests.get(event.requestId),
      error: event.errorText,
      cors: event.corsErrorStatus?.corsError || "",
      blocked: event.blockedReason || "",
    });
  });
  page.on("request", (request) => {
    if (request.method() === "PUT" && new URL(request.url()).hostname.endsWith(".r2.cloudflarestorage.com")) {
      signedPutUrl = request.url();
    }
  });

  try {
    let result;
    try {
      result = await page.evaluate(async ({ supabaseUrl, anonKey, accessToken, selectedOrganizationId }) => {
      const authHeaders = { apikey: anonKey, Authorization: `Bearer ${accessToken}`, "X-Organization-Id": selectedOrganizationId };
      const fetchStage = async (stage, url, options) => {
        try { return await fetch(url, options); }
        catch (error) { throw new Error(`${stage}: ${error instanceof Error ? error.message : "falha de rede"}`); }
      };
      const orgResponse = await fetchStage("organização", `${supabaseUrl}/rest/v1/organizations?select=id`, { headers: authHeaders });
      const organizations = orgResponse.ok ? await orgResponse.json() : [];
      if (organizations.length !== 1 || organizations[0].id !== selectedOrganizationId) throw new Error("Organização de teste não está isolada.");

      const endpoint = `${supabaseUrl}/functions/v1/file-storage`;
      const bucket = "declaration-assets";
      let uploadedPath = "";
      const invoke = async (action, path, extra = {}) => {
        const response = await fetchStage(action, endpoint, {
          method: "POST",
          headers: { ...authHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ action, bucket, path, ...extra }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || body.error) throw new Error(`${action}: HTTP ${response.status} ${body.error || "erro"}`);
        return body;
      };
        // PNG de 1×1 pixel; nunca contém dados de usuários ou arquivos reais.
        const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII="), (char) => char.charCodeAt(0));
        const requestedPath = `${organizations[0].id}/test-r2-smoke-${crypto.randomUUID()}.png`;
        const upload = await invoke("request-upload", requestedPath, {
          fileName: "test-r2-smoke.png", size: png.length,
        });
        window.__gllR2SmokeUpload = { url: upload.url, path: upload.path };
        uploadedPath = upload.path;
        const put = await fetchStage("PUT R2", upload.url, {
          method: "PUT",
          headers: { "Content-Type": upload.contentType, "If-None-Match": "*" },
          body: png,
        });
        if (!put.ok) throw new Error(`PUT R2: HTTP ${put.status}`);
        await invoke("complete-upload", uploadedPath);
        const download = await invoke("download-url", uploadedPath);
        if (download.legacy) throw new Error("Arquivo novo foi classificado como legado.");
        const get = await fetchStage("GET R2", download.url);
        if (!get.ok) throw new Error(`GET R2: HTTP ${get.status}`);
        const received = new Uint8Array(await get.arrayBuffer());
        if (received.length !== png.length || received.some((byte, index) => byte !== png[index])) {
          throw new Error("O conteúdo baixado difere do arquivo de teste.");
        }
        await invoke("delete", uploadedPath);
        const exists = await invoke("exists", uploadedPath);
        if (exists.exists) throw new Error("Arquivo continua disponível após exclusão.");
        uploadedPath = "";
        return { uploaded: true, downloaded: true, deleted: true };
      }, { supabaseUrl: config.supabaseUrl, anonKey: config.supabaseAnonKey, accessToken: session.access_token, selectedOrganizationId });
    } catch (error) {
      for (const failure of networkFailures.slice(-3)) {
        console.log(`Falha R2 ${failure.method}: ${failure.error}; CORS=${failure.cors || "não indicado"}; bloqueio=${failure.blocked || "não indicado"}`);
      }
      for (const browserError of browserErrors.slice(-3)) console.log(`Console navegador: ${browserError}`);
      signedPutUrl ||= await page.evaluate(() => window.__gllR2SmokeUpload?.url || "");
      if (signedPutUrl) {
        const preflight = await page.request.fetch(signedPutUrl, {
          method: "OPTIONS",
          headers: {
            Origin: "https://julielzissimo.github.io",
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "content-type,if-none-match",
          },
        });
        console.log(`R2 preflight: HTTP ${preflight.status()}, origin=${preflight.headers()["access-control-allow-origin"] || "ausente"}, headers=${preflight.headers()["access-control-allow-headers"] || "ausentes"}`);
        const directPut = await page.request.fetch(signedPutUrl, {
          method: "PUT",
          headers: {
            Origin: "https://julielzissimo.github.io",
            "Content-Type": "image/png",
            "If-None-Match": "*",
          },
          data: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=", "base64"),
        });
        const code = (await directPut.text()).match(/<Code>([^<]+)<\/Code>/)?.[1] || "sem código XML";
        console.log(`R2 PUT direto: HTTP ${directPut.status()}, código=${code}, CORS=${directPut.headers()["access-control-allow-origin"] || "ausente"}`);
      }
      throw error;
    }
    if (!result.uploaded || !result.downloaded || !result.deleted) throw new Error("Fluxo R2 incompleto.");
    console.log(`R2 ${expectedEnvironment}: upload, download, exclusão e leitura após exclusão validados com PNG sintético.`);
  } finally {
    await page.evaluate(async ({ supabaseUrl, anonKey, accessToken, selectedOrganizationId }) => {
      const upload = window.__gllR2SmokeUpload;
      if (upload?.path) {
        await fetch(`${supabaseUrl}/functions/v1/file-storage`, {
          method: "POST",
          headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}`, "X-Organization-Id": selectedOrganizationId, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete", bucket: "declaration-assets", path: upload.path }),
        }).catch(() => undefined);
      }
      delete window.__gllR2SmokeUpload;
      await fetch(`${supabaseUrl}/auth/v1/logout?scope=local`, {
        method: "POST", headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
      }).catch(() => undefined);
      localStorage.clear();
      sessionStorage.clear();
    }, { supabaseUrl: config.supabaseUrl, anonKey: config.supabaseAnonKey, accessToken: session.access_token, selectedOrganizationId });
  }
});

test("homologação anexa e baixa um arquivo de edital pela interface usando R2", async ({ page }) => {
  skipWithoutSyntheticFixture();
  test.skip(required("GLL_E2E_EXPECTED_ENVIRONMENT") !== "homolog", "Exclusivo de homologacao.");
  const baseUrl = required("GLL_E2E_BASE_URL");
  const email = required("GLL_E2E_EMAIL");
  const password = required("GLL_E2E_PASSWORD");
  test.skip(required("GLL_E2E_EXPECTED_ENVIRONMENT") !== "homolog", "O teste de anexos pela interface é exclusivo de homologação.");
  if (required("GLL_E2E_EXPECTED_ENVIRONMENT") !== "homolog") {
    throw new Error("O teste de anexos R2 só pode executar em homologação.");
  }

  test.setTimeout(180_000);
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  const config = await page.evaluate(() => window.GLL_CONFIG);
  if (config?.environment !== "homolog" || config.storageProvider !== "r2" ||
    new URL(config.supabaseUrl).hostname !== "dwotbzrjcetizyygzoty.supabase.co") {
    throw new Error("O teste de anexos R2 não está na homologação com R2 ativado.");
  }

  await page.waitForFunction(() => {
    const badge = document.querySelector("#environmentBadge");
    const loadingModal = document.querySelector("#blockingLoadingModal");
    return badge?.dataset.environment === "homolog" && !loadingModal?.open &&
      Boolean(document.querySelector("#loginForm button[type='submit']"));
  }, null, { timeout: 30_000 });
  await page.locator("#loginEmail").fill(email);
  await page.locator("#loginPassword").fill(password);
  const authResponsePromise = page.waitForResponse(
    (response) => response.url().includes("/auth/v1/token") && response.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.locator("#loginForm button[type='submit']").click();
  const authResponse = await authResponsePromise;
  if (!authResponse.ok()) throw new Error("Login da conta de teste foi recusado.");
  const session = await authResponse.json();
  if (!session.access_token || session.user?.email?.toLowerCase() !== email.toLowerCase()) {
    throw new Error("A sessão não corresponde à conta de teste.");
  }

  const selectedOrganizationId = await requireSyntheticOrganization(page, {
    supabaseUrl: config.supabaseUrl, supabaseAnonKey: config.supabaseAnonKey,
  }, session);

  await verifyUnauthorizedOrganizationDenied(page, config, session);
  let createdBid = false;
  try {
    await page.waitForFunction(() => {
      const appView = document.querySelector("#appView");
      const loadingModal = document.querySelector("#blockingLoadingModal");
      return appView && !appView.classList.contains("hidden") && !loadingModal?.open;
    }, null, { timeout: 35_000 });

    const organizations = await page.evaluate(async ({ supabaseUrl, anonKey, accessToken, selectedOrganizationId }) => {
      const response = await fetch(`${supabaseUrl}/rest/v1/organizations?select=id`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}`, "X-Organization-Id": selectedOrganizationId },
      });
      return response.ok ? response.json() : null;
    }, { supabaseUrl: config.supabaseUrl, anonKey: config.supabaseAnonKey, accessToken: session.access_token, selectedOrganizationId });
    if (!Array.isArray(organizations) || organizations.length !== 1 || organizations[0].id !== selectedOrganizationId) {
      throw new Error("A conta de teste não está isolada em uma única organização.");
    }

    const r2Methods = [];
    page.on("request", (request) => {
      try {
        if (new URL(request.url()).hostname.endsWith(".r2.cloudflarestorage.com")) {
          r2Methods.push(request.method());
        }
      } catch { /* ignore non-URL browser requests */ }
    });

    const bidNumber = `R2-E2E-${Date.now()}`;
    const fileName = `anexo-r2-teste-${Date.now()}.png`;
    const fileBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=",
      "base64",
    );

    await page.locator("#navBidsButton").click();
    await expect(page.locator("#bidCatalogPage")).toBeVisible();
    await page.locator("#bidCatalogPage [data-open-new]").click();
    await expect(page.locator("#bidForm")).toBeVisible();
    const futureSession = await page.evaluate(() => {
      const date = new Date(Date.now() + 48 * 60 * 60 * 1000);
      const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
      return localDate.toISOString().slice(0, 16);
    });
    await page.locator("#bidId").fill(bidNumber);
    await page.locator("#buyerAgency").fill("QA automatizado — dados sintéticos");
    await page.locator("#sessionDatetime").fill(futureSession);
    await page.locator("#bidForm button[type='submit']").click();
    await expect(page.locator("#currentBidTitle")).toHaveText(bidNumber, { timeout: 35_000 });
    await expect(page.locator("#selectedBidLabel")).toHaveCount(0);
    createdBid = true;

    await page.locator("#editalFile").setInputFiles({ name: fileName, mimeType: "image/png", buffer: fileBytes });
    await page.locator("#bidForm button[type='submit']").click();
    const savedAttachment = page.locator("#editalAttachmentList .attachment-panel:not(.attachment-panel-pending)");
    await expect(savedAttachment).toHaveCount(1, { timeout: 45_000 });
    await expect(savedAttachment.locator("span:first-child strong")).toHaveText(fileName);

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30_000 }),
      page.locator("#editalAttachmentList [data-attachment-action='download']").click(),
    ]);
    expect(download.suggestedFilename()).toBe(fileName);
    const downloadStream = await download.createReadStream();
    if (!downloadStream) throw new Error("O navegador não disponibilizou o arquivo baixado para validação.");
    const chunks = [];
    for await (const chunk of downloadStream) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks)).toEqual(fileBytes);
    expect(r2Methods).toEqual(expect.arrayContaining(["PUT", "GET"]));

    console.log("Anexo de edital validado na interface: upload PUT e download GET no R2 com conteúdo íntegro.");
  } finally {
    try {
      const removeAttachment = page.locator("#editalAttachmentList [data-attachment-action='delete']");
      if (await removeAttachment.count()) {
        await removeAttachment.first().click();
        await page.locator("#confirmDeleteBidAttachmentButton").click();
        await expect(page.locator("#editalAttachmentList .attachment-panel")).toHaveCount(0, { timeout: 30_000 });
      }
      if (createdBid && await page.locator("#deleteBidButton").isEnabled()) {
        await page.locator("#deleteBidButton").click();
        await page.locator("#confirmDeleteBidButton").click();
        await expect(page.locator("#homePage")).toBeVisible({ timeout: 30_000 });
      }
    } finally {
      await page.evaluate(async ({ supabaseUrl, anonKey, accessToken }) => {
        await fetch(`${supabaseUrl}/auth/v1/logout?scope=local`, {
          method: "POST",
          headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
        }).catch(() => undefined);
        localStorage.clear();
        sessionStorage.clear();
      }, { supabaseUrl: config.supabaseUrl, anonKey: config.supabaseAnonKey, accessToken: session.access_token }).catch(() => undefined);
    }
  }
});
