import { expect, test } from "@playwright/test";

test("anexos podem ser baixados sem bloquear a navegação, inclusive após falha", async ({ page }) => {
  // Delay only the local IndexedDB download, keeping the real page and handlers.
  await page.route("**/web/app.js", async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const marker = "async downloadBidAttachment(attachment) {";
    expect(source).toContain(marker);
    const delayed = source.replace(marker, `${marker}
      await new Promise((resolve, reject) => (window.downloadGates ||= []).push({ resolve, reject }));`);
    await route.fulfill({ response, body: delayed });
  });
  await page.goto("http://127.0.0.1:4187/web/index.html");
  await expect(page.locator("#loginEmail")).toBeVisible();
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("gll-web-data-v4-local");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction(["bids", "meta"], "readwrite");
      tx.objectStore("bids").put({
        id: "PE-TESTE", edital_number: "PE TESTE", buyer_agency: "Órgão fictício",
        bid_type: "Pregao Eletronico", status: "Em Analise",
        edital_files: ["A", "B"].map((name) => ({
          path: `indexeddb:${name}`, name: `Anexo ${name}.pdf`, size: 4,
          blob: new Blob(["teste"], { type: "application/pdf" }),
        })),
      });
      tx.objectStore("meta").put({ key: "seeded", value: true });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.locator("#loginEmail").fill("demo@gll.local");
  await page.locator("#loginPassword").fill("gll-demo-local");
  await page.locator("#loginSubmitButton").click();
  await page.locator("#navBidsButton").click();
  await page.locator('[data-bid-id="PE-TESTE"]').click();
  const buttons = page.locator('[data-attachment-action="download"]');
  await expect(buttons).toHaveCount(2);
  await buttons.nth(0).click();
  await expect(buttons.nth(0)).toHaveAttribute("aria-busy", "true");
  await expect(buttons.nth(0)).toContainText("Baixando…");
  await expect(buttons.nth(1)).toBeEnabled();
  await expect(page.locator("#blockingLoadingModal")).not.toBeVisible();
  await buttons.nth(1).click();
  await expect.poll(() => page.evaluate(() => window.downloadGates.length)).toBe(2);
  await page.locator("#navHomeButton").click();
  await page.locator("#navBidsButton").click();
  await page.locator('[data-bid-id="PE-TESTE"]').click();
  await expect(buttons.nth(0)).toHaveAttribute("aria-busy", "true");
  await expect(buttons.nth(1)).toHaveAttribute("aria-busy", "true");
  const downloaded = page.waitForEvent("download");
  await page.evaluate(() => window.downloadGates[0].resolve());
  expect((await downloaded).suggestedFilename()).toBe("Anexo A.pdf");
  await expect(buttons.nth(0)).toBeEnabled();
  await page.evaluate(() => window.downloadGates[1].reject(new Error("Falha de teste")));
  await expect(buttons.nth(1)).toBeEnabled();
  await expect(page.locator("#toastMessage")).toContainText("Falha de teste", { timeout: 15000 });
  await buttons.nth(1).click();
  await expect.poll(() => page.evaluate(() => window.downloadGates.length)).toBe(3);
  const retry = page.waitForEvent("download");
  await page.evaluate(() => window.downloadGates[2].resolve());
  expect((await retry).suggestedFilename()).toBe("Anexo B.pdf");
});

test("PDFs de proposta usam o botão e preservam a versão durante a navegação", async ({ page }) => {
  await page.route("https://cdn.jsdelivr.net/npm/jspdf@2.5.2/+esm", (route) => route.fulfill({
    contentType: "text/javascript",
    headers: { "access-control-allow-origin": "*" },
    body: `export class jsPDF {
      splitTextToSize(text) { return [String(text)]; }
      getTextWidth(text) { return String(text).length; }
      getNumberOfPages() { return 1; }
      output() { return new Blob(["pdf"], {type: "application/pdf"}); }
      save(name) { window.savedPdf = name; }
      addPage() {} setPage() {} setFont() {} setFontSize() {} text() {} line() {}
      rect() {} setDrawColor() {} setFillColor() {} addImage() {}
    }`,
  }));
  await page.goto("http://127.0.0.1:4187/");
  await page.evaluate(async () => {
    document.body.innerHTML = '<button id="leave">Outra página</button><div id="commercialProposalsRoot"></div>';
    const root = document.getElementById("commercialProposalsRoot");
    document.getElementById("leave").onclick = () => { root.hidden = !root.hidden; };
    const editor = {
      proposal: { id: "proposal-1", version: 1, status: "draft", proposal_date: "2026-01-01", delivery_term: "5 dias" },
      bid: { id: "bid-1", edital_number: "PE TESTE", buyer_agency: "Órgão fictício" },
      organization: { name: "Empresa fictícia" }, representatives: [], declaration_settings: {},
      items: [{ id: "item-1", quotation_item_id: 1, item_number: 1, selected: true, position: 0, quantity: 2, final_bid: 50 }],
      columns: [{ id: "col-1", source_field: "item_number", display_name: "Item", width: 20, position: 0, enabled: true }],
      sections: [{ id: "text", type: "text_block", configuration: { primary_text: true }, position: 0 },
        { id: "table", type: "items_table", enabled: true, position: 1 }],
      custom_values: [], reusable_columns: [], generations: [], price_history: [],
    };
    const bucket = {
      download: () => new Promise((resolve) => { window.finishDownload = () => resolve({ data: new Blob(["pdf"]) }); }),
      upload: (path) => new Promise((resolve) => { window.finishUpload = () => resolve({ data: { path } }); }),
      remove: async () => ({ data: [] }),
    };
    const api = {
      storage: { from: () => bucket },
      rpc: async (name, args) => {
        if (name === "list_commercial_proposals") return { data: [{ id: "proposal-1", bid_id: "bid-1", edital_number: "PE TESTE", status: "draft", updated_at: "2026-01-01T12:00:00Z", last_generation_reference: "file.pdf" }] };
        if (name === "list_commercial_proposal_bids") return { data: [] };
        if (name === "get_commercial_proposal_editor") return { data: structuredClone(editor) };
        if (name === "save_commercial_proposal") {
          window.savedPayload = args.p_payload;
          editor.proposal = { ...editor.proposal, ...args.p_payload, version: editor.proposal.version + 1 };
          return { data: structuredClone(editor.proposal) };
        }
        if (name === "record_commercial_proposal_generation") { window.recordedSnapshot = args.p_snapshot; return { data: "generation-1" }; }
        throw new Error(`RPC inesperada: ${name}`);
      },
    };
    const { createCommercialProposalsFeature } = await import("/web/commercial-proposals.js");
    window.busyCalls = 0;
    const feature = createCommercialProposalsFeature({
      getClient: () => api, getContext: () => ({ organizationId: "org-test" }), toast: () => {},
      runBusy: (operation) => { window.busyCalls++; return operation(); },
    });
    await feature.showPage();
  });
  const existing = page.locator('[data-download-reference="file.pdf"]');
  await existing.click();
  await expect(existing).toHaveAttribute("aria-busy", "true");
  await page.locator("#leave").click();
  const downloaded = page.waitForEvent("download");
  await page.evaluate(() => window.finishDownload());
  expect((await downloaded).suggestedFilename()).toBe("file.pdf");
  await page.locator("#leave").click();
  await page.locator("[data-preview-proposal]").click();
  await expect(page.locator("#commercialProposalPreviewDialog")).toBeVisible();
  const busyCalls = await page.evaluate(() => window.busyCalls);
  await page.locator('#commercialProposalPreviewDialog [data-proposal-action="download"]').click();
  await expect(page.locator("#commercialProposalPreviewDialog")).not.toBeVisible();
  await expect(page.locator('[data-proposal-panel="review"]')).toBeVisible();
  await expect(page.locator('.commercial-final-check [data-proposal-action="download"]')).toHaveAttribute("aria-busy", "true");
  await expect.poll(() => page.evaluate(() => typeof window.finishUpload)).toBe("function");
  await page.locator("#leave").click();
  await page.locator("#leave").click();
  await page.locator('[data-proposal-tab="commercial"]').click();
  await page.locator('[data-proposal-field="delivery_term"]').fill("10 dias");
  await page.evaluate(() => window.finishUpload());
  await expect.poll(() => page.evaluate(() => window.savedPdf)).toBe("Proposta Final - PE TESTE.pdf");
  expect(await page.evaluate(() => window.recordedSnapshot.delivery_term)).toBe("5 dias");
  await expect(page.locator('[data-proposal-field="delivery_term"]')).toHaveValue("10 dias");
  expect(await page.evaluate(() => window.busyCalls)).toBe(busyCalls);

  await page.locator('[data-proposal-tab="review"]').click();
  await page.evaluate(() => { window.finishUpload = null; });
  await page.locator('.commercial-final-check [data-proposal-action="download"]').click();
  await expect.poll(() => page.evaluate(() => typeof window.finishUpload)).toBe("function");
  expect(await page.evaluate(() => window.savedPayload.delivery_term)).toBe("10 dias");
  await page.locator('[data-proposal-tab="commercial"]').click();
  await page.locator('[data-proposal-field="delivery_term"]').fill("20 dias");
  await page.evaluate(() => { window.savedPdf = null; window.finishUpload(); });
  await expect.poll(() => page.evaluate(() => window.savedPdf)).toBe("Proposta Final - PE TESTE.pdf");
  expect(await page.evaluate(() => window.recordedSnapshot.delivery_term)).toBe("10 dias");
  await expect(page.locator('[data-proposal-field="delivery_term"]')).toHaveValue("20 dias");
});
